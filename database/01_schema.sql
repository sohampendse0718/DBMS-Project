-- =====================================================================
-- Campus Canteen Pre-Order System
-- 01_schema.sql  —  Tables, constraints, indexes, views
-- Run this FIRST in the Supabase SQL Editor.
-- =====================================================================
-- Matches Document 3 (ER Diagram & Relational Schema), plus:
--   * users.is_active  -> needed for FR14 "deactivate user accounts"
--   * all timestamps are stored as campus local time (Asia/Kolkata)
-- =====================================================================

-- ---------- USERS ----------
CREATE TABLE IF NOT EXISTS users (
  user_id       SERIAL PRIMARY KEY,
  first_name    VARCHAR(50)  NOT NULL,
  last_name     VARCHAR(50)  NOT NULL,
  email         VARCHAR(100) NOT NULL UNIQUE,
  phone         VARCHAR(15),
  password_hash VARCHAR(255) NOT NULL,
  role          VARCHAR(10)  NOT NULL CHECK (role IN ('ADMIN','STAFF','STUDENT')),
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE
);

-- ---------- CATEGORY ----------
CREATE TABLE IF NOT EXISTS category (
  category_id   SERIAL PRIMARY KEY,
  category_name VARCHAR(50) NOT NULL UNIQUE,
  description   VARCHAR(200)
);

-- ---------- MENU_ITEM ----------
CREATE TABLE IF NOT EXISTS menu_item (
  item_id      SERIAL PRIMARY KEY,
  item_name    VARCHAR(80)  NOT NULL,
  description  VARCHAR(200),
  price        NUMERIC(7,2) NOT NULL CHECK (price > 0),
  is_veg       BOOLEAN DEFAULT TRUE,
  is_available BOOLEAN DEFAULT TRUE,
  category_id  INT NOT NULL REFERENCES category(category_id) ON DELETE RESTRICT
);

-- ---------- ORDERS ----------
-- Token numbers come from this sequence (see 02_functions_triggers.sql)
CREATE SEQUENCE IF NOT EXISTS order_token_seq START 1;

CREATE TABLE IF NOT EXISTS orders (
  order_id       SERIAL PRIMARY KEY,
  token_no       VARCHAR(10) NOT NULL UNIQUE,
  order_time     TIMESTAMP DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata'),
  pickup_time    TIMESTAMP,
  status         VARCHAR(15) DEFAULT 'PENDING'
                 CHECK (status IN ('PENDING','PREPARING','READY','COMPLETED','CANCELLED')),
  payment_status VARCHAR(10) DEFAULT 'UNPAID' CHECK (payment_status IN ('UNPAID','PAID')),
  user_id        INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  handled_by     INT REFERENCES users(user_id) ON DELETE SET NULL,
  -- Business rule 9: an order is Completed only after payment is received
  CONSTRAINT chk_completed_paid CHECK (status <> 'COMPLETED' OR payment_status = 'PAID')
);

-- ---------- ORDER_ITEM ----------
CREATE TABLE IF NOT EXISTS order_item (
  order_id   INT REFERENCES orders(order_id) ON DELETE CASCADE,
  item_id    INT REFERENCES menu_item(item_id) ON DELETE RESTRICT,
  quantity   INT NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  unit_price NUMERIC(7,2) NOT NULL,
  PRIMARY KEY (order_id, item_id)
);

-- ---------- INDEXES ----------
CREATE INDEX IF NOT EXISTS idx_menu_item_category ON menu_item(category_id);
CREATE INDEX IF NOT EXISTS idx_orders_user        ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status_time ON orders(status, order_time);
CREATE INDEX IF NOT EXISTS idx_order_item_item    ON order_item(item_id);

-- ---------- VIEW: derived attribute total_amount ----------
-- total_amount is NOT stored (avoids redundancy, keeps BCNF);
-- it is computed here as SUM(quantity * unit_price).
CREATE OR REPLACE VIEW order_summary WITH (security_invoker = true) AS
SELECT o.order_id,
       o.token_no,
       o.order_time,
       o.pickup_time,
       o.status,
       o.payment_status,
       o.user_id,
       s.first_name || ' ' || s.last_name           AS student_name,
       o.handled_by,
       h.first_name || ' ' || h.last_name           AS handled_by_name,
       COALESCE(SUM(oi.quantity * oi.unit_price), 0) AS total_amount,
       COALESCE(SUM(oi.quantity), 0)                 AS item_count
FROM orders o
JOIN users s           ON s.user_id = o.user_id
LEFT JOIN users h      ON h.user_id = o.handled_by
LEFT JOIN order_item oi ON oi.order_id = o.order_id
GROUP BY o.order_id, s.first_name, s.last_name, h.first_name, h.last_name;

-- ---------- Supabase safety ----------
-- The app talks to Postgres directly (server-side, as the table owner),
-- so it is not affected by RLS. Enabling RLS with NO policies blocks
-- the public anon/REST API from reading password hashes etc.
ALTER TABLE users      ENABLE ROW LEVEL SECURITY;
ALTER TABLE category   ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_item  ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders     ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_item ENABLE ROW LEVEL SECURITY;
