import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function loadDevVars() {
  const devVarsPath = path.join(rootDir, ".dev.vars");
  if (!fs.existsSync(devVarsPath)) return;
  for (const line of fs.readFileSync(devVarsPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const idx = trimmed.indexOf("=");
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadDevVars();

const targetOrgId = process.argv[2];
if (!targetOrgId) {
  console.error("Usage: npm run db:seed <org_id>");
  process.exit(1);
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("ERROR: DATABASE_URL is not set");
  process.exit(1);
}

const client = new Client({ connectionString: databaseUrl });
client.on("error", (err) => console.error("Postgres client error:", err.message));

await client.connect();
try {
  await client.query("BEGIN");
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
    [targetOrgId],
  );
  await client.query(
    `INSERT INTO customers (org_id, customer_id, name, email, city)
     SELECT $1, customer_id, name, email, city FROM customers WHERE org_id = 'demo-company'
     ON CONFLICT DO NOTHING`,
    [targetOrgId],
  );
  await client.query(
    `INSERT INTO categories (org_id, category_id, name)
     SELECT $1, category_id, name FROM categories WHERE org_id = 'demo-company'
     ON CONFLICT DO NOTHING`,
    [targetOrgId],
  );
  await client.query(
    `INSERT INTO products (org_id, product_id, category_id, name, catalog_price_cents)
     SELECT $1, product_id, category_id, name, catalog_price_cents FROM products WHERE org_id = 'demo-company'
     ON CONFLICT DO NOTHING`,
    [targetOrgId],
  );
  await client.query(
    `INSERT INTO orders (org_id, order_id, customer_id, order_date, status)
     SELECT $1, order_id, customer_id, order_date, status FROM orders WHERE org_id = 'demo-company'
     ON CONFLICT DO NOTHING`,
    [targetOrgId],
  );
  await client.query(
    `INSERT INTO order_items (org_id, order_id, line_no, product_id, quantity, unit_price_cents)
     SELECT $1, order_id, line_no, product_id, quantity, unit_price_cents FROM order_items WHERE org_id = 'demo-company'
     ON CONFLICT DO NOTHING`,
    [targetOrgId],
  );
  await client.query("COMMIT");
  console.log(`Seeded demo sales data into org_id: ${targetOrgId}`);
} catch (err) {
  await client.query("ROLLBACK");
  throw err;
} finally {
  await client.end();
}
