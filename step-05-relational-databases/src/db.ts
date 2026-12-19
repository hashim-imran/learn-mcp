import type pg from "pg";

export const BUSINESS_QUESTIONS = [
  "monthly_revenue",
  "top_products",
  "best_customers",
  "revenue_by_category",
  "revenue_by_city",
  "order_count_by_status",
  "average_order_value",
  "repeat_customers",
  "catalog_vs_sold_price_diffs",
  "recent_orders",
] as const;

export type BusinessQuestion = (typeof BUSINESS_QUESTIONS)[number];

export const DESIGN_COMPARISONS = [
  "customer_city_anomaly",
  "multi_product_cell_1nf",
  "price_change_history",
  "revenue_comparison",
] as const;

export type DesignComparison = (typeof DESIGN_COMPARISONS)[number];

export async function withPgClient<T>(
  databaseUrl: string,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const { default: pgMod } = await import("pg");
  const client = new pgMod.Client({ connectionString: databaseUrl });
  client.on("error", (err) => {
    console.error("Postgres client error:", err.message);
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end().catch((err) => {
      console.error("Postgres client close error:", err instanceof Error ? err.message : err);
    });
  }
}

/**
 * Copies the demo company's staging + 3NF sales rows into a newly signed-up
 * tenant org_id once so every signed-in user immediately sees scoped data.
 */
export async function ensureOrgSalesSeeded(
  client: pg.Client,
  orgId: string,
): Promise<void> {
  const { rows } = await client.query<{ exists: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM customers WHERE org_id = $1) AS exists`,
    [orgId],
  );
  if (rows[0]?.exists) return;

  await client.query("BEGIN");
  try {
    await client.query(
      `INSERT INTO staging.flat_sales (
         org_id, order_id, order_date, order_status,
         customer_id, customer_name, customer_email, customer_city,
         product_names, category_name, quantity, unit_price_cents
       )
       SELECT $1, order_id, order_date, order_status,
              customer_id, customer_name, customer_email, customer_city,
              product_names, category_name, quantity, unit_price_cents
       FROM staging.flat_sales
       WHERE org_id = 'demo-company'
         AND NOT EXISTS (SELECT 1 FROM staging.flat_sales WHERE org_id = $1)`,
      [orgId],
    );
    await client.query(
      `INSERT INTO customers (org_id, customer_id, name, email, city)
       SELECT $1, customer_id, name, email, city FROM customers WHERE org_id = 'demo-company'
       ON CONFLICT DO NOTHING`,
      [orgId],
    );
    await client.query(
      `INSERT INTO categories (org_id, category_id, name)
       SELECT $1, category_id, name FROM categories WHERE org_id = 'demo-company'
       ON CONFLICT DO NOTHING`,
      [orgId],
    );
    await client.query(
      `INSERT INTO products (org_id, product_id, category_id, name, catalog_price_cents)
       SELECT $1, product_id, category_id, name, catalog_price_cents FROM products WHERE org_id = 'demo-company'
       ON CONFLICT DO NOTHING`,
      [orgId],
    );
    await client.query(
      `INSERT INTO orders (org_id, order_id, customer_id, order_date, status)
       SELECT $1, order_id, customer_id, order_date, status FROM orders WHERE org_id = 'demo-company'
       ON CONFLICT DO NOTHING`,
      [orgId],
    );
    await client.query(
      `INSERT INTO order_items (org_id, order_id, line_no, product_id, quantity, unit_price_cents)
       SELECT $1, order_id, line_no, product_id, quantity, unit_price_cents FROM order_items WHERE org_id = 'demo-company'
       ON CONFLICT DO NOTHING`,
      [orgId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
}

export async function describeSchema(client: pg.Client) {
  const { rows: columns } = await client.query<{
    table_name: string;
    column_name: string;
    data_type: string;
    is_nullable: string;
  }>(
    `SELECT table_name, column_name, data_type, is_nullable
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name IN ('customers', 'categories', 'products', 'orders', 'order_items')
     ORDER BY table_name, ordinal_position`,
  );

  return {
    normalForm: "3NF (with deliberate copy-on-purpose unit_price_cents on order_items)",
    tenantIsolation: "Every table includes org_id in its primary key and composite foreign keys.",
    tables: columns.reduce<Record<string, Array<{ column: string; type: string; nullable: boolean }>>>(
      (acc, row) => {
        if (!acc[row.table_name]) acc[row.table_name] = [];
        acc[row.table_name].push({
          column: row.column_name,
          type: row.data_type,
          nullable: row.is_nullable === "YES",
        });
        return acc;
      },
      {},
    ),
    keysAndConstraints: {
      customers: "PK (org_id, customer_id), UNIQUE (org_id, email)",
      categories: "PK (org_id, category_id), UNIQUE (org_id, name)",
      products: "PK (org_id, product_id), FK (org_id, category_id) -> categories, CHECK (catalog_price_cents >= 0)",
      orders: "PK (org_id, order_id), FK (org_id, customer_id) -> customers, CHECK (status IN ...)",
      order_items:
        "PK (org_id, order_id, line_no), FK (org_id, order_id) -> orders, FK (org_id, product_id) -> products, CHECK (quantity > 0)",
    },
  };
}

const QUESTION_SQL: Record<BusinessQuestion, string> = {
  monthly_revenue: `
    SELECT TO_CHAR(o.order_date, 'YYYY-MM') AS month,
           COUNT(DISTINCT o.order_id)::int AS orders_count,
           SUM(oi.quantity * oi.unit_price_cents)::int AS revenue_cents
    FROM orders o
    JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
    WHERE o.org_id = $1 AND o.status <> 'cancelled'
    GROUP BY TO_CHAR(o.order_date, 'YYYY-MM')
    ORDER BY month`,

  top_products: `
    SELECT p.product_id, p.name AS product_name,
           SUM(oi.quantity)::int AS total_units,
           SUM(oi.quantity * oi.unit_price_cents)::int AS revenue_cents
    FROM order_items oi
    JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
    WHERE oi.org_id = $1
    GROUP BY p.product_id, p.name
    ORDER BY revenue_cents DESC`,

  best_customers: `
    SELECT c.customer_id, c.name AS customer_name, c.city,
           COUNT(DISTINCT o.order_id)::int AS orders_count,
           SUM(oi.quantity * oi.unit_price_cents)::int AS total_spent_cents
    FROM customers c
    JOIN orders o ON o.org_id = c.org_id AND o.customer_id = c.customer_id
    JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
    WHERE c.org_id = $1
    GROUP BY c.customer_id, c.name, c.city
    ORDER BY total_spent_cents DESC`,

  revenue_by_category: `
    SELECT cat.name AS category,
           SUM(oi.quantity)::int AS total_units,
           SUM(oi.quantity * oi.unit_price_cents)::int AS revenue_cents
    FROM order_items oi
    JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
    JOIN categories cat ON cat.org_id = p.org_id AND cat.category_id = p.category_id
    WHERE oi.org_id = $1
    GROUP BY cat.name
    ORDER BY revenue_cents DESC`,

  revenue_by_city: `
    SELECT c.city,
           COUNT(DISTINCT o.order_id)::int AS orders_count,
           SUM(oi.quantity * oi.unit_price_cents)::int AS revenue_cents
    FROM customers c
    JOIN orders o ON o.org_id = c.org_id AND o.customer_id = c.customer_id
    JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
    WHERE c.org_id = $1
    GROUP BY c.city
    ORDER BY revenue_cents DESC`,

  order_count_by_status: `
    SELECT status, COUNT(*)::int AS order_count
    FROM orders
    WHERE org_id = $1
    GROUP BY status
    ORDER BY order_count DESC`,

  average_order_value: `
    SELECT COUNT(*)::int AS total_orders,
           COALESCE(ROUND(AVG(order_total)), 0)::int AS avg_order_cents
    FROM (
      SELECT o.order_id, SUM(oi.quantity * oi.unit_price_cents) AS order_total
      FROM orders o
      JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
      WHERE o.org_id = $1
      GROUP BY o.order_id
    ) t`,

  repeat_customers: `
    SELECT c.customer_id, c.name AS customer_name,
           COUNT(DISTINCT o.order_id)::int AS orders_count
    FROM customers c
    JOIN orders o ON o.org_id = c.org_id AND o.customer_id = c.customer_id
    WHERE c.org_id = $1
    GROUP BY c.customer_id, c.name
    HAVING COUNT(DISTINCT o.order_id) > 1
    ORDER BY orders_count DESC`,

  catalog_vs_sold_price_diffs: `
    SELECT o.order_id, o.order_date::text AS order_date, p.name AS product_name,
           oi.unit_price_cents AS sold_price_cents,
           p.catalog_price_cents AS current_catalog_price_cents,
           (p.catalog_price_cents - oi.unit_price_cents)::int AS diff_cents
    FROM order_items oi
    JOIN orders o ON o.org_id = oi.org_id AND o.order_id = oi.order_id
    JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
    WHERE oi.org_id = $1 AND oi.unit_price_cents <> p.catalog_price_cents
    ORDER BY o.order_date`,

  recent_orders: `
    SELECT o.order_id, o.order_date::text AS order_date, o.status,
           c.name AS customer_name,
           SUM(oi.quantity * oi.unit_price_cents)::int AS order_total_cents
    FROM orders o
    JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
    JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
    WHERE o.org_id = $1
    GROUP BY o.order_id, o.order_date, o.status, c.name
    ORDER BY o.order_date DESC
    LIMIT 5`,
};

export async function answerBusinessQuestion(
  client: pg.Client,
  orgId: string,
  question: BusinessQuestion,
) {
  const sql = QUESTION_SQL[question];
  const { rows } = await client.query(sql, [orgId]);
  return {
    question,
    orgId,
    rowCount: rows.length,
    rows,
  };
}

export async function compareDesigns(
  client: pg.Client,
  orgId: string,
  comparison: DesignComparison,
) {
  if (comparison === "customer_city_anomaly") {
    const flat = await client.query(
      `SELECT customer_name, ARRAY_AGG(DISTINCT customer_city ORDER BY customer_city) AS cities_seen,
              COUNT(*)::int AS row_count
       FROM staging.flat_sales
       WHERE org_id = $1
       GROUP BY customer_name
       HAVING COUNT(DISTINCT customer_city) > 1`,
      [orgId],
    );
    const norm = await client.query(
      `SELECT name AS customer_name, city AS single_source_of_truth_city
       FROM customers
       WHERE org_id = $1 AND name = 'Karachi Foods'`,
      [orgId],
    );
    return {
      comparison,
      flatSpreadsheetResult: flat.rows,
      normalized3nfResult: norm.rows,
      explanation:
        "In staging.flat_sales, Karachi Foods appears with both 'Karachi' and 'Lahore' (update anomaly). In 3NF customers, city lives in one row so it can never contradict itself.",
    };
  }

  if (comparison === "multi_product_cell_1nf") {
    const flat = await client.query(
      `SELECT order_id, product_names, quantity, unit_price_cents
       FROM staging.flat_sales
       WHERE org_id = $1 AND product_names LIKE '%,%'`,
      [orgId],
    );
    const norm = await client.query(
      `SELECT oi.order_id, oi.line_no, p.name AS product_name, oi.quantity, oi.unit_price_cents
       FROM order_items oi
       JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
       WHERE oi.org_id = $1 AND oi.order_id IN ('ORD-1002', 'ORD-1005')
       ORDER BY oi.order_id, oi.line_no`,
      [orgId],
    );
    return {
      comparison,
      flatSpreadsheetResult: flat.rows,
      normalized3nfResult: norm.rows,
      explanation:
        "In staging.flat_sales, ORD-1002 and ORD-1005 packed multiple products into one comma-separated cell (breaking 1NF). 3NF order_items splits each item into its own atomic row.",
    };
  }

  if (comparison === "price_change_history") {
    const norm = await client.query(QUESTION_SQL.catalog_vs_sold_price_diffs, [orgId]);
    return {
      comparison,
      normalized3nfResult: norm.rows,
      explanation:
        "products.catalog_price_cents holds the current price, while order_items.unit_price_cents keeps a deliberate copy on purpose so historical invoices never change when catalog prices rise.",
    };
  }

  const flatRev = await client.query(
    `SELECT SUM(quantity * unit_price_cents)::int AS flat_total_cents FROM staging.flat_sales WHERE org_id = $1`,
    [orgId],
  );
  const normRev = await client.query(
    `SELECT SUM(quantity * unit_price_cents)::int AS normalized_total_cents FROM order_items WHERE org_id = $1`,
    [orgId],
  );
  return {
    comparison,
    flatSpreadsheetResult: flatRev.rows[0],
    normalized3nfResult: normRev.rows[0],
    explanation:
      "Flat staging totals drift because multi-product cells (ORD-1002, ORD-1005) only recorded one combined price/quantity instead of per-item lines.",
  };
}
