-- Migration 003: Second Normal Form (2NF)
-- Rule: Every non-key attribute must depend on the WHOLE composite key (org_id, order_id, line_no).
-- Order-level fields (order_date, customer_*) depend only on (org_id, order_id), so we split them out.

CREATE TABLE IF NOT EXISTS orders_2nf (
  org_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  order_date DATE NOT NULL,
  order_status TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_city TEXT NOT NULL,
  PRIMARY KEY (org_id, order_id)
);

CREATE TABLE IF NOT EXISTS order_items_2nf (
  org_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  line_no INT NOT NULL CHECK (line_no > 0),
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  category_name TEXT NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price_cents INT NOT NULL CHECK (unit_price_cents >= 0),
  PRIMARY KEY (org_id, order_id, line_no),
  FOREIGN KEY (org_id, order_id) REFERENCES orders_2nf (org_id, order_id)
);

INSERT INTO orders_2nf (
  org_id, order_id, order_date, order_status,
  customer_id, customer_name, customer_email, customer_city
)
SELECT DISTINCT ON (org_id, order_id)
  org_id, order_id, order_date, order_status,
  customer_id, customer_name, customer_email, customer_city
FROM sales_1nf
ORDER BY org_id, order_id, line_no
ON CONFLICT DO NOTHING;

INSERT INTO order_items_2nf (
  org_id, order_id, line_no, product_id, product_name, category_name, quantity, unit_price_cents
)
SELECT
  org_id, order_id, line_no, product_id, product_name, category_name, quantity, unit_price_cents
FROM sales_1nf
ON CONFLICT DO NOTHING;
