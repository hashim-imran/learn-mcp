-- Migration 001: Messy flat spreadsheet in staging.flat_sales
-- Demonstrates 1NF, 2NF, 3NF violations and update/insert/delete anomalies.

CREATE SCHEMA IF NOT EXISTS staging;

CREATE TABLE IF NOT EXISTS staging.flat_sales (
  row_id SERIAL PRIMARY KEY,
  org_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  order_date DATE NOT NULL,
  order_status TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_city TEXT NOT NULL,
  product_names TEXT NOT NULL,
  category_name TEXT NOT NULL,
  quantity INT NOT NULL,
  unit_price_cents INT NOT NULL
);

INSERT INTO staging.flat_sales (
  org_id, order_id, order_date, order_status,
  customer_id, customer_name, customer_email, customer_city,
  product_names, category_name, quantity, unit_price_cents
) VALUES
  ('demo-company', 'ORD-1001', '2026-01-15', 'delivered', 'cust-karachi-foods', 'Karachi Foods', 'orders@karachifoods.pk', 'Karachi', 'Basmati Rice 5kg', 'Grains', 10, 1800),
  ('demo-company', 'ORD-1001', '2026-01-15', 'delivered', 'cust-karachi-foods', 'Karachi Foods', 'orders@karachifoods.pk', 'Karachi', 'Cooking Oil 5L', 'Pantry', 5, 2400),
  ('demo-company', 'ORD-1002', '2026-02-10', 'delivered', 'cust-lahore-mart', 'Lahore Mart', 'buy@lahoremart.pk', 'Lahore', 'Sugar 5kg, Black Tea 900g', 'Pantry', 8, 1200),
  ('demo-company', 'ORD-1003', '2026-03-05', 'delivered', 'cust-karachi-foods', 'Karachi Foods', 'orders@karachifoods.pk', 'Karachi', 'Wheat Flour 10kg', 'Grains', 20, 1400),
  ('demo-company', 'ORD-1004', '2026-04-18', 'delivered', 'cust-isl-bakers', 'Islamabad Bakers', 'supply@islbakers.pk', 'Islamabad', 'Cooking Oil 5L', 'Pantry', 12, 2400),
  ('demo-company', 'ORD-1005', '2026-05-22', 'delivered', 'cust-multan-traders', 'Multan Traders', 'sales@multantraders.pk', 'Multan', 'Basmati Rice 5kg, Cooking Oil 5L', 'Grains', 6, 1800),
  ('demo-company', 'ORD-1006', '2026-06-14', 'delivered', 'cust-lahore-mart', 'Lahore Mart', 'buy@lahoremart.pk', 'Lahore', 'Black Tea 900g', 'Beverages', 15, 1100),
  ('demo-company', 'ORD-1007', '2026-07-09', 'delivered', 'cust-karachi-foods', 'Karachi Foods', 'orders@karachifoods.pk', 'Lahore', 'Basmati Rice 5kg', 'Grains', 14, 2100),
  ('demo-company', 'ORD-1008', '2026-08-19', 'delivered', 'cust-isl-bakers', 'Islamabad Bakers', 'supply@islbakers.pk', 'Islamabad', 'Sugar 5kg', 'Pantry', 18, 950),
  ('demo-company', 'ORD-1009', '2026-09-25', 'delivered', 'cust-peshawar-grocers', 'Peshawar Grocers', 'info@peshawargrocers.pk', 'Peshawar', 'Wheat Flour 10kg', 'Grains', 25, 1450),
  ('demo-company', 'ORD-1010', '2026-10-11', 'shipped', 'cust-karachi-foods', 'Karachi Foods', 'orders@karachifoods.pk', 'Lahore', 'Cooking Oil 5L', 'Pantry', 9, 2550),
  ('demo-company', 'ORD-1011', '2026-11-04', 'delivered', 'cust-multan-traders', 'Multan Traders', 'sales@multantraders.pk', 'Multan', 'Black Tea 900g', 'Beverages', 20, 1150),
  ('demo-company', 'ORD-1012', '2026-12-08', 'pending', 'cust-lahore-mart', 'Lahore Mart', 'buy@lahoremart.pk', 'Lahore', 'Basmati Rice 5kg', 'Grains', 12, 2100);
