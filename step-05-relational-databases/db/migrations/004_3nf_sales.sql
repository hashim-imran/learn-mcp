-- Migration 004: Third Normal Form (3NF) with Tenant-Scoped Composite Keys
-- Rule: No non-key attribute depends on another non-key attribute.
-- Customer facts -> customers; Category facts -> categories; Product facts -> products.
-- Deliberate 3NF exception ("copy on purpose"): order_items.unit_price_cents preserves the historical sale price.

CREATE TABLE IF NOT EXISTS customers (
  org_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  city TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (org_id, customer_id),
  UNIQUE (org_id, email)
);

CREATE TABLE IF NOT EXISTS categories (
  org_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (org_id, category_id),
  UNIQUE (org_id, name)
);

CREATE TABLE IF NOT EXISTS products (
  org_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  name TEXT NOT NULL,
  catalog_price_cents INT NOT NULL CHECK (catalog_price_cents >= 0),
  PRIMARY KEY (org_id, product_id),
  UNIQUE (org_id, name),
  FOREIGN KEY (org_id, category_id) REFERENCES categories (org_id, category_id)
);

CREATE TABLE IF NOT EXISTS orders (
  org_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  order_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'shipped', 'delivered', 'cancelled')),
  PRIMARY KEY (org_id, order_id),
  FOREIGN KEY (org_id, customer_id) REFERENCES customers (org_id, customer_id)
);

CREATE TABLE IF NOT EXISTS order_items (
  org_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  line_no INT NOT NULL CHECK (line_no > 0),
  product_id TEXT NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price_cents INT NOT NULL CHECK (unit_price_cents >= 0),
  PRIMARY KEY (org_id, order_id, line_no),
  FOREIGN KEY (org_id, order_id) REFERENCES orders (org_id, order_id),
  FOREIGN KEY (org_id, product_id) REFERENCES products (org_id, product_id)
);

INSERT INTO customers (org_id, customer_id, name, email, city) VALUES
  ('demo-company', 'cust-karachi-foods', 'Karachi Foods', 'orders@karachifoods.pk', 'Lahore'),
  ('demo-company', 'cust-lahore-mart', 'Lahore Mart', 'buy@lahoremart.pk', 'Lahore'),
  ('demo-company', 'cust-isl-bakers', 'Islamabad Bakers', 'supply@islbakers.pk', 'Islamabad'),
  ('demo-company', 'cust-multan-traders', 'Multan Traders', 'sales@multantraders.pk', 'Multan'),
  ('demo-company', 'cust-peshawar-grocers', 'Peshawar Grocers', 'info@peshawargrocers.pk', 'Peshawar')
ON CONFLICT DO NOTHING;

INSERT INTO categories (org_id, category_id, name) VALUES
  ('demo-company', 'cat-grains', 'Grains'),
  ('demo-company', 'cat-pantry', 'Pantry'),
  ('demo-company', 'cat-beverages', 'Beverages')
ON CONFLICT DO NOTHING;

INSERT INTO products (org_id, product_id, category_id, name, catalog_price_cents) VALUES
  ('demo-company', 'prod-rice', 'cat-grains', 'Basmati Rice 5kg', 2100),
  ('demo-company', 'prod-flour', 'cat-grains', 'Wheat Flour 10kg', 1450),
  ('demo-company', 'prod-oil', 'cat-pantry', 'Cooking Oil 5L', 2550),
  ('demo-company', 'prod-sugar', 'cat-pantry', 'Sugar 5kg', 950),
  ('demo-company', 'prod-tea', 'cat-beverages', 'Black Tea 900g', 1150)
ON CONFLICT DO NOTHING;

INSERT INTO orders (org_id, order_id, customer_id, order_date, status)
SELECT org_id, order_id, customer_id, order_date, order_status
FROM orders_2nf
ON CONFLICT DO NOTHING;

INSERT INTO order_items (org_id, order_id, line_no, product_id, quantity, unit_price_cents)
SELECT org_id, order_id, line_no, product_id, quantity, unit_price_cents
FROM order_items_2nf
ON CONFLICT DO NOTHING;
