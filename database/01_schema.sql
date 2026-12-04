-- =====================================================================
-- Campus Canteen Pre-Order System
-- 01_schema.sql  —  Tables, constraints, indexes, views
-- Run this FIRST in the Supabase SQL Editor.
-- =====================================================================
-- Matches Document 3 (ER Diagram & Relational Schema), plus:
--   * users.is_active       -> needed for FR14 "deactivate user accounts"
--   * canteen_settings      -> singleton open/close & order policy table
--   * pickup_slot           -> break windows with per-slot order capacity
--   * daily_token_counter   -> daily-resetting token sequence (A-001...)
--   * order_status_history  -> immutable audit trail of status transitions
--   * menu_item stock/prep  -> daily_stock, prep_mins, image_url
--   * all timestamps are stored as campus local time (Asia/Kolkata)
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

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

-- ---------- CANTEEN SETTINGS (singleton) ----------
CREATE TABLE IF NOT EXISTS canteen_settings (
  id                            INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  is_accepting_orders           BOOLEAN NOT NULL DEFAULT TRUE,
  max_active_orders_per_student INT NOT NULL DEFAULT 3 CHECK (max_active_orders_per_student BETWEEN 1 AND 20),
  default_prep_mins             INT NOT NULL DEFAULT 10 CHECK (default_prep_mins BETWEEN 1 AND 120),
  banner_message                VARCHAR(160) NOT NULL DEFAULT 'Order now and pick up in ~10 min',
  updated_at                    TIMESTAMP NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')
);

INSERT INTO canteen_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ---------- PICKUP SLOTS ----------
CREATE TABLE IF NOT EXISTS pickup_slot (
  slot_id    SERIAL PRIMARY KEY,
  slot_time  TIME NOT NULL UNIQUE,
  label      VARCHAR(40) NOT NULL,
  max_orders INT NOT NULL DEFAULT 25 CHECK (max_orders > 0),
  is_active  BOOLEAN NOT NULL DEFAULT TRUE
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
  daily_stock  INT CHECK (daily_stock IS NULL OR daily_stock >= 0),
  prep_mins    INT NOT NULL DEFAULT 5 CHECK (prep_mins BETWEEN 1 AND 120),
  image_url    VARCHAR(255),
  category_id  INT NOT NULL REFERENCES category(category_id) ON DELETE RESTRICT
);

-- ---------- ORDERS & DAILY TOKEN COUNTER ----------
CREATE SEQUENCE IF NOT EXISTS order_token_seq START 1;

CREATE TABLE IF NOT EXISTS daily_token_counter (
  token_date DATE PRIMARY KEY,
  last_seq   INT NOT NULL DEFAULT 0 CHECK (last_seq >= 0)
);

CREATE TABLE IF NOT EXISTS orders (
  order_id       SERIAL PRIMARY KEY,
  token_no       VARCHAR(10) NOT NULL,
  order_time     TIMESTAMP DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata'),
  pickup_time    TIMESTAMP,
  status         VARCHAR(15) DEFAULT 'PENDING'
                 CHECK (status IN ('PENDING','PREPARING','READY','COMPLETED','CANCELLED')),
  payment_status VARCHAR(10) DEFAULT 'UNPAID' CHECK (payment_status IN ('UNPAID','PAID')),
  special_note   VARCHAR(140),
  slot_id        INT REFERENCES pickup_slot(slot_id) ON DELETE SET NULL,
  user_id        INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  handled_by     INT REFERENCES users(user_id) ON DELETE SET NULL,
  -- Business rule 9: an order is Completed only after payment is received
  CONSTRAINT chk_completed_paid CHECK (status <> 'COMPLETED' OR payment_status = 'PAID')
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_daily_token
  ON orders ((order_time::DATE), token_no);

-- ---------- ORDER_ITEM ----------
CREATE TABLE IF NOT EXISTS order_item (
  order_id   INT REFERENCES orders(order_id) ON DELETE CASCADE,
  item_id    INT REFERENCES menu_item(item_id) ON DELETE RESTRICT,
  quantity   INT NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  unit_price NUMERIC(7,2) NOT NULL,
  PRIMARY KEY (order_id, item_id)
);

-- ---------- ORDER_STATUS_HISTORY (immutable audit log) ----------
CREATE TABLE IF NOT EXISTS order_status_history (
  history_id SERIAL PRIMARY KEY,
  order_id   INT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
  old_status VARCHAR(15),
  new_status VARCHAR(15) NOT NULL CHECK (new_status IN ('PENDING','PREPARING','READY','COMPLETED','CANCELLED')),
  changed_by INT REFERENCES users(user_id) ON DELETE SET NULL,
  changed_at TIMESTAMP NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')
);

-- ---------- INDEXES ----------
CREATE INDEX IF NOT EXISTS idx_menu_item_category  ON menu_item(category_id);
CREATE INDEX IF NOT EXISTS idx_menu_item_trgm      ON menu_item USING GIN (item_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_orders_user         ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status_time  ON orders(status, order_time);
CREATE INDEX IF NOT EXISTS idx_orders_active_queue ON orders(order_time)
  WHERE status IN ('PENDING', 'PREPARING', 'READY');
CREATE INDEX IF NOT EXISTS idx_order_item_item     ON order_item(item_id);
CREATE INDEX IF NOT EXISTS idx_osh_order_time      ON order_status_history(order_id, changed_at);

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
       COALESCE(SUM(oi.quantity), 0)                 AS item_count,
       o.special_note,
       o.slot_id
FROM orders o
JOIN users s           ON s.user_id = o.user_id
LEFT JOIN users h      ON h.user_id = o.handled_by
LEFT JOIN order_item oi ON oi.order_id = o.order_id
GROUP BY o.order_id, s.first_name, s.last_name, h.first_name, h.last_name;

-- ---------- Supabase safety ----------
-- The app talks to Postgres directly (server-side, as the table owner),
-- so it is not affected by RLS. Enabling RLS with NO policies blocks
-- the public anon/REST API from reading password hashes etc.
ALTER TABLE users                ENABLE ROW LEVEL SECURITY;
ALTER TABLE canteen_settings     ENABLE ROW LEVEL SECURITY;
ALTER TABLE pickup_slot          ENABLE ROW LEVEL SECURITY;
ALTER TABLE category             ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_item            ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_token_counter  ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders               ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_item           ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_status_history ENABLE ROW LEVEL SECURITY;
