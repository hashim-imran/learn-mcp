-- Migration 002: First Normal Form (1NF)
-- Rule: Every cell holds one atomic value; no comma-separated repeating groups.

CREATE TABLE IF NOT EXISTS sales_1nf (
  org_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  line_no INT NOT NULL CHECK (line_no > 0),
  order_date DATE NOT NULL,
  order_status TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_city TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  category_name TEXT NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price_cents INT NOT NULL CHECK (unit_price_cents >= 0),
  PRIMARY KEY (org_id, order_id, line_no)
);

INSERT INTO sales_1nf (
  org_id, order_id, line_no, order_date, order_status,
  customer_id, customer_name, customer_email, customer_city,
  product_id, product_name, category_name, quantity, unit_price_cents
) VALUES
  ('demo-company', 'ORD-1001', 1, '2026-01-15', 'delivered', 'cust-karachi-foods', 'Karachi Foods', 'orders@karachifoods.pk', 'Karachi', 'prod-rice', 'Basmati Rice 5kg', 'Grains', 10, 1800),
  ('demo-company', 'ORD-1001', 2, '2026-01-15', 'delivered', 'cust-karachi-foods', 'Karachi Foods', 'orders@karachifoods.pk', 'Karachi', 'prod-oil', 'Cooking Oil 5L', 'Pantry', 5, 2400),
  ('demo-company', 'ORD-1002', 1, '2026-02-10', 'delivered', 'cust-lahore-mart', 'Lahore Mart', 'buy@lahoremart.pk', 'Lahore', 'prod-sugar', 'Sugar 5kg', 'Pantry', 8, 950),
  ('demo-company', 'ORD-1002', 2, '2026-02-10', 'delivered', 'cust-lahore-mart', 'Lahore Mart', 'buy@lahoremart.pk', 'Lahore', 'prod-tea', 'Black Tea 900g', 'Beverages', 4, 1100),
  ('demo-company', 'ORD-1003', 1, '2026-03-05', 'delivered', 'cust-karachi-foods', 'Karachi Foods', 'orders@karachifoods.pk', 'Karachi', 'prod-flour', 'Wheat Flour 10kg', 'Grains', 20, 1400),
  ('demo-company', 'ORD-1004', 1, '2026-04-18', 'delivered', 'cust-isl-bakers', 'Islamabad Bakers', 'supply@islbakers.pk', 'Islamabad', 'prod-oil', 'Cooking Oil 5L', 'Pantry', 12, 2400),
  ('demo-company', 'ORD-1005', 1, '2026-05-22', 'delivered', 'cust-multan-traders', 'Multan Traders', 'sales@multantraders.pk', 'Multan', 'prod-rice', 'Basmati Rice 5kg', 'Grains', 6, 1800),
  ('demo-company', 'ORD-1005', 2, '2026-05-22', 'delivered', 'cust-multan-traders', 'Multan Traders', 'sales@multantraders.pk', 'Multan', 'prod-oil', 'Cooking Oil 5L', 'Pantry', 3, 2400),
  ('demo-company', 'ORD-1006', 1, '2026-06-14', 'delivered', 'cust-lahore-mart', 'Lahore Mart', 'buy@lahoremart.pk', 'Lahore', 'prod-tea', 'Black Tea 900g', 'Beverages', 15, 1100),
  ('demo-company', 'ORD-1007', 1, '2026-07-09', 'delivered', 'cust-karachi-foods', 'Karachi Foods', 'orders@karachifoods.pk', 'Lahore', 'prod-rice', 'Basmati Rice 5kg', 'Grains', 14, 2100),
  ('demo-company', 'ORD-1008', 1, '2026-08-19', 'delivered', 'cust-isl-bakers', 'Islamabad Bakers', 'supply@islbakers.pk', 'Islamabad', 'prod-sugar', 'Sugar 5kg', 'Pantry', 18, 950),
  ('demo-company', 'ORD-1009', 1, '2026-09-25', 'delivered', 'cust-peshawar-grocers', 'Peshawar Grocers', 'info@peshawargrocers.pk', 'Peshawar', 'prod-flour', 'Wheat Flour 10kg', 'Grains', 25, 1450),
  ('demo-company', 'ORD-1010', 1, '2026-10-11', 'shipped', 'cust-karachi-foods', 'Karachi Foods', 'orders@karachifoods.pk', 'Lahore', 'prod-oil', 'Cooking Oil 5L', 'Pantry', 9, 2550),
  ('demo-company', 'ORD-1011', 1, '2026-11-04', 'delivered', 'cust-multan-traders', 'Multan Traders', 'sales@multantraders.pk', 'Multan', 'prod-tea', 'Black Tea 900g', 'Beverages', 20, 1150),
  ('demo-company', 'ORD-1012', 1, '2026-12-08', 'pending', 'cust-lahore-mart', 'Lahore Mart', 'buy@lahoremart.pk', 'Lahore', 'prod-rice', 'Basmati Rice 5kg', 'Grains', 12, 2100)
ON CONFLICT DO NOTHING;
