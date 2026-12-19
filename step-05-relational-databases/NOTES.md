# Step 05 — Relational Databases and Normal Forms with Neon

- **Live MCP URL:** `https://learn-mcp-step-05.hashim-imran.workers.dev/mcp`

## 1. Normalization Walkthrough (Staging -> 1NF -> 2NF -> 3NF)

### `001_staging_flat_sales.sql` (`staging.flat_sales`)
A messy spreadsheet table holding one row per order line with repeated customer fields (`customer_name`, `customer_email`, `customer_city`) and product/category fields (`product_names`, `category_name`, `unit_price_cents`).
- **Update Anomaly:** `Karachi Foods` appears with `Karachi` on earlier rows and `Lahore` on later rows because updating the city in one row does not update older rows.
- **1NF Violation:** `ORD-1002` and `ORD-1005` store comma-separated product lists (`"Sugar 5kg, Black Tea 900g"`) in `product_names`.

### `002_1nf_sales.sql` (`sales_1nf`) — First Normal Form (1NF)
- **Rule:** Every cell holds one atomic value; no repeating groups.
- **Fix:** Split multi-product cells into separate rows keyed by `(org_id, order_id, line_no)`.

### `003_2nf_sales.sql` (`orders_2nf`, `order_items_2nf`) — Second Normal Form (2NF)
- **Rule:** Every non-key column must depend on the **whole** composite key `(org_id, order_id, line_no)`.
- **Fix:** `order_date`, `order_status`, and `customer_*` depended only on `(org_id, order_id)`, so they moved to `orders_2nf`, while line items stay in `order_items_2nf`.

### `004_3nf_sales.sql` (`customers`, `categories`, `products`, `orders`, `order_items`) — Third Normal Form (3NF)
- **Rule:** No non-key column depends on another non-key column. Every table carries `org_id` in its primary key and composite foreign keys, plus `NOT NULL`, `UNIQUE`, and `CHECK` constraints.
- **Fix:** Customer facts move to `customers`, category facts to `categories`, and product facts to `products`.
- **Copy on Purpose:** `order_items.unit_price_cents` is deliberately kept on each order line so historical invoices never change when `products.catalog_price_cents` is updated.

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    customers ||--o{ orders : places
    orders ||--|{ order_items : contains
    categories ||--o{ products : groups
    products ||--o{ order_items : appears_in

    customers {
        text org_id PK
        text customer_id PK
        text name
        text email
        text city
    }
    categories {
        text org_id PK
        text category_id PK
        text name
    }
    products {
        text org_id PK
        text product_id PK
        text category_id FK
        text name
        int catalog_price_cents
    }
    orders {
        text org_id PK
        text order_id PK
        text customer_id FK
        date order_date
        text status
    }
    order_items {
        text org_id PK
        text order_id PK,FK
        int line_no PK
        text product_id FK
        int quantity
        int unit_price_cents
    }
```

## 3. Verification
- `npm run db:migrate`: Applied `001`–`004` cleanly on Neon Postgres.
- `npm run typecheck`: Passed (`cf workers types && tsc`).
- `npm test`: **3/3 passed** (`test/sales-mcp.test.ts`).
- `npm run build`: Passed (`cf build`).
- Live verified in **Claude** (`claude.png`) and **ChatGPT** (`chatgpt.png`).

## Reflection
I learned how 1NF, 2NF, and 3NF eliminate update anomalies and why keeping `unit_price_cents` on `order_items` as a deliberate copy protects historical invoices. The hardest part was configuring `@cloudflare/vitest-plugin` with `pg` and setting up a dedicated Neon organization, which we solved with lazy `import("pg")` and a personal Neon project. Next, I will move to Step 06 to add Hyperdrive pooling, write tools, and Postgres Row-Level Security.
