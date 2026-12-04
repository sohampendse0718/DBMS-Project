-- =====================================================================
-- Campus Canteen Pre-Order System — COMPLETE SETUP (paste this whole file
-- into Supabase > SQL Editor > New query > Run). Same as running
-- 01_schema.sql, 02_functions_triggers.sql and 03_seed.sql in order.
-- =====================================================================
-- =====================================================================
-- Campus Canteen Pre-Order System
-- 01_schema.sql  â€”  Tables, constraints, indexes, views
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

-- =====================================================================
-- Campus Canteen Pre-Order System
-- 02_functions_triggers.sql  â€”  Business rules enforced in the database
-- Run this SECOND (after 01_schema.sql).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Rule 4: every order gets a daily-resetting unique Order Token (A-001...)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_set_order_token()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_date DATE;
  v_seq  INT;
BEGIN
  IF NEW.order_time IS NULL THEN
    NEW.order_time := CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata';
  END IF;

  IF NEW.token_no IS NULL OR NEW.token_no = '' THEN
    v_date := NEW.order_time::DATE;
    INSERT INTO daily_token_counter (token_date, last_seq)
    VALUES (v_date, 1)
    ON CONFLICT (token_date) DO UPDATE
      SET last_seq = daily_token_counter.last_seq + 1
    RETURNING last_seq INTO v_seq;

    NEW.token_no := 'A-' || LPAD(v_seq::TEXT, 3, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_token ON orders;
CREATE TRIGGER trg_order_token
BEFORE INSERT ON orders
FOR EACH ROW EXECUTE FUNCTION fn_set_order_token();

-- ---------------------------------------------------------------------
-- Rules 6, 7, 9: order status may only move
--   PENDING -> PREPARING -> READY -> COMPLETED   (or PENDING -> CANCELLED)
-- COMPLETED requires payment_status = 'PAID'.
-- Completed / Cancelled orders are final.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_check_order_status()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('COMPLETED','CANCELLED')
     AND (NEW.status <> OLD.status OR NEW.payment_status <> OLD.payment_status) THEN
    RAISE EXCEPTION 'Order % is already % and cannot be changed', OLD.token_no, OLD.status;
  END IF;

  IF NEW.status <> OLD.status THEN
    IF NOT (
         (OLD.status = 'PENDING'   AND NEW.status IN ('PREPARING','CANCELLED'))
      OR (OLD.status = 'PREPARING' AND NEW.status = 'READY')
      OR (OLD.status = 'READY'     AND NEW.status = 'COMPLETED')
    ) THEN
      RAISE EXCEPTION 'Invalid status change % -> % for order %',
        OLD.status, NEW.status, OLD.token_no;
    END IF;
  END IF;

  IF NEW.status = 'COMPLETED' AND NEW.payment_status <> 'PAID' THEN
    RAISE EXCEPTION 'Order % must be paid at the counter before it is completed', OLD.token_no;
  END IF;

  IF NEW.status = 'CANCELLED' AND NEW.payment_status = 'PAID' THEN
    RAISE EXCEPTION 'A paid order cannot be cancelled';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_status ON orders;
CREATE TRIGGER trg_order_status
BEFORE UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION fn_check_order_status();

-- ---------------------------------------------------------------------
-- Auto-sync availability when daily_stock hits 0 or is restocked
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_sync_menu_item_stock()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.daily_stock IS NOT NULL THEN
    IF NEW.daily_stock = 0 THEN
      NEW.is_available := FALSE;
    ELSIF OLD.daily_stock = 0 AND NEW.daily_stock > 0 THEN
      NEW.is_available := TRUE;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_menu_item_stock_sync ON menu_item;
CREATE TRIGGER trg_menu_item_stock_sync
BEFORE UPDATE OF daily_stock ON menu_item
FOR EACH ROW EXECUTE FUNCTION fn_sync_menu_item_stock();

-- ---------------------------------------------------------------------
-- Rules 5 & 8: only Available items (with sufficient daily_stock) can be
-- ordered, and menu_item.price is copied into order_item.unit_price.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_order_item_price()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_price     NUMERIC(7,2);
  v_available BOOLEAN;
  v_name      VARCHAR(80);
  v_stock     INT;
BEGIN
  SELECT price, is_available, item_name, daily_stock
    INTO v_price, v_available, v_name, v_stock
    FROM menu_item
    WHERE item_id = NEW.item_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Menu item % does not exist', NEW.item_id;
  END IF;
  IF NOT v_available THEN
    RAISE EXCEPTION '"%" is out of stock', v_name;
  END IF;
  IF v_stock IS NOT NULL AND v_stock < NEW.quantity THEN
    IF v_stock = 0 THEN
      RAISE EXCEPTION '"%" is out of stock', v_name;
    END IF;
    RAISE EXCEPTION 'Only % left of "%"', v_stock, v_name;
  END IF;

  NEW.unit_price := v_price;

  IF v_stock IS NOT NULL THEN
    UPDATE menu_item
    SET daily_stock  = daily_stock - NEW.quantity,
        is_available = CASE WHEN daily_stock - NEW.quantity <= 0 THEN FALSE ELSE is_available END
    WHERE item_id = NEW.item_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_item_price ON order_item;
CREATE TRIGGER trg_order_item_price
BEFORE INSERT ON order_item
FOR EACH ROW EXECUTE FUNCTION fn_order_item_price();

-- ---------------------------------------------------------------------
-- Immutable Audit Log + Automatic Stock Restoration on Cancellation
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_order_status_audit_and_stock()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_now TIMESTAMP := CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata';
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, changed_at)
    VALUES (NEW.order_id, NULL, NEW.status, NEW.user_id, COALESCE(NEW.order_time, v_now));

    PERFORM pg_notify(
      'canteen_events',
      json_build_object('table', 'orders', 'op', 'INSERT', 'order_id', NEW.order_id, 'status', NEW.status)::text
    );
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, changed_at)
    VALUES (NEW.order_id, OLD.status, NEW.status, COALESCE(NEW.handled_by, NEW.user_id), v_now);

    IF OLD.status <> 'CANCELLED' AND NEW.status = 'CANCELLED' THEN
      UPDATE menu_item m
      SET daily_stock  = m.daily_stock + oi.quantity,
          is_available = TRUE
      FROM order_item oi
      WHERE oi.order_id = NEW.order_id
        AND m.item_id = oi.item_id
        AND m.daily_stock IS NOT NULL;
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status OR NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
    PERFORM pg_notify(
      'canteen_events',
      json_build_object('table', 'orders', 'op', 'UPDATE', 'order_id', NEW.order_id, 'status', NEW.status, 'payment_status', NEW.payment_status)::text
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_status_audit ON orders;
CREATE TRIGGER trg_order_status_audit
AFTER INSERT OR UPDATE OF status ON orders
FOR EACH ROW EXECUTE FUNCTION fn_order_status_audit_and_stock();

CREATE OR REPLACE FUNCTION fn_notify_menu_change()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify(
    'canteen_events',
    json_build_object('table', 'menu_item', 'op', TG_OP, 'item_id', COALESCE(NEW.item_id, OLD.item_id))::text
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_menu_item_notify ON menu_item;
CREATE TRIGGER trg_menu_item_notify
AFTER INSERT OR UPDATE OR DELETE ON menu_item
FOR EACH ROW EXECUTE FUNCTION fn_notify_menu_change();

CREATE OR REPLACE FUNCTION fn_notify_settings_change()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify(
    'canteen_events',
    json_build_object('table', 'canteen_settings', 'op', 'UPDATE', 'is_accepting_orders', NEW.is_accepting_orders)::text
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_canteen_settings_notify ON canteen_settings;
CREATE TRIGGER trg_canteen_settings_notify
AFTER UPDATE ON canteen_settings
FOR EACH ROW EXECUTE FUNCTION fn_notify_settings_change();

-- ---------------------------------------------------------------------
-- place_order: turns a cart into an order in ONE atomic transaction.
--   p_items        = '[{"item_id":1,"quantity":2}, ...]'
--   p_pickup       = preferred pickup time today (NULL = as soon as possible)
--   p_special_note = optional kitchen note
--   p_slot_id      = optional pickup_slot.slot_id
-- Enforces settings, active student, spam cap, slot capacity, and
-- deadlock-safe ascending item_id row locking (SELECT ... FOR UPDATE).
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS place_order(INT, TIME, JSONB);
DROP FUNCTION IF EXISTS place_order(INT, TIME, JSONB, VARCHAR, INT);

CREATE OR REPLACE FUNCTION place_order(
  p_user_id      INT,
  p_pickup       TIME,
  p_items        JSONB,
  p_special_note VARCHAR(140) DEFAULT NULL,
  p_slot_id      INT DEFAULT NULL
)
RETURNS TABLE (order_id INT, token_no VARCHAR) LANGUAGE plpgsql AS $$
DECLARE
  v_role        VARCHAR(10);
  v_active      BOOLEAN;
  v_order_id    INT;
  v_token       VARCHAR(10);
  v_now         TIMESTAMP := CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata';
  v_pickup      TIMESTAMP;
  v_accepting   BOOLEAN;
  v_max_active  INT;
  v_cur_active  INT;
  v_slot_time   TIME;
  v_slot_max    INT;
  v_slot_active BOOLEAN;
  v_slot_used   INT;
  v_note        VARCHAR(140) := NULLIF(TRIM(p_special_note), '');
  rec           RECORD;
  v_item_name   VARCHAR(80);
  v_item_avail  BOOLEAN;
  v_item_stock  INT;
BEGIN
  SELECT cs.is_accepting_orders, cs.max_active_orders_per_student
    INTO v_accepting, v_max_active
    FROM canteen_settings cs
    WHERE cs.id = 1;

  IF COALESCE(v_accepting, TRUE) = FALSE THEN
    RAISE EXCEPTION 'The canteen is not accepting pre-orders right now';
  END IF;

  SELECT u.role, u.is_active INTO v_role, v_active FROM users u WHERE u.user_id = p_user_id;
  IF NOT FOUND OR NOT v_active THEN
    RAISE EXCEPTION 'User account not found or deactivated';
  END IF;
  IF v_role <> 'STUDENT' THEN
    RAISE EXCEPTION 'Only students can place orders';
  END IF;

  SELECT COUNT(*) INTO v_cur_active
    FROM orders o
    WHERE o.user_id = p_user_id
      AND o.status IN ('PENDING', 'PREPARING', 'READY');
  IF v_cur_active >= COALESCE(v_max_active, 3) THEN
    RAISE EXCEPTION 'You already have % active orders. Wait for one to complete before placing another.', v_max_active;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'An order must contain at least one item';
  END IF;

  IF p_slot_id IS NOT NULL THEN
    SELECT ps.slot_time, ps.max_orders, ps.is_active
      INTO v_slot_time, v_slot_max, v_slot_active
      FROM pickup_slot ps
      WHERE ps.slot_id = p_slot_id
      FOR UPDATE;

    IF NOT FOUND OR NOT v_slot_active THEN
      RAISE EXCEPTION 'Selected pickup slot is not available';
    END IF;

    v_pickup := v_now::DATE + v_slot_time;
    IF v_pickup < v_now - INTERVAL '1 minute' THEN
      RAISE EXCEPTION 'Selected pickup slot has already passed';
    END IF;

    SELECT COUNT(*) INTO v_slot_used
      FROM orders o
      WHERE o.slot_id = p_slot_id
        AND o.order_time::DATE = v_now::DATE
        AND o.status <> 'CANCELLED';
    IF v_slot_used >= v_slot_max THEN
      RAISE EXCEPTION 'This pickup slot is full. Please choose another slot.';
    END IF;
  ELSIF p_pickup IS NOT NULL THEN
    v_pickup := v_now::DATE + p_pickup;
    IF v_pickup < v_now - INTERVAL '1 minute' THEN
      RAISE EXCEPTION 'Pickup time must be later today';
    END IF;
  END IF;

  FOR rec IN
    SELECT (x->>'item_id')::INT AS item_id,
           SUM((x->>'quantity')::INT) AS req_qty
    FROM jsonb_array_elements(p_items) AS x
    GROUP BY (x->>'item_id')::INT
    ORDER BY (x->>'item_id')::INT ASC
  LOOP
    IF rec.req_qty IS NULL OR rec.req_qty < 1 OR rec.req_qty > 10 THEN
      RAISE EXCEPTION 'Quantity per item must be between 1 and 10';
    END IF;

    SELECT m.item_name, m.is_available, m.daily_stock
      INTO v_item_name, v_item_avail, v_item_stock
      FROM menu_item m
      WHERE m.item_id = rec.item_id
      FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Menu item % does not exist', rec.item_id;
    END IF;
    IF NOT v_item_avail THEN
      RAISE EXCEPTION '"%" is out of stock', v_item_name;
    END IF;
    IF v_item_stock IS NOT NULL AND v_item_stock < rec.req_qty THEN
      IF v_item_stock = 0 THEN
        RAISE EXCEPTION '"%" is out of stock', v_item_name;
      END IF;
      RAISE EXCEPTION 'Only % left of "%"', v_item_stock, v_item_name;
    END IF;
  END LOOP;

  INSERT INTO orders (user_id, pickup_time, order_time, special_note, slot_id)
  VALUES (p_user_id, v_pickup, v_now, v_note, p_slot_id)
  RETURNING orders.order_id, orders.token_no INTO v_order_id, v_token;

  INSERT INTO order_item (order_id, item_id, quantity, unit_price)
  SELECT v_order_id, (x->>'item_id')::INT, SUM((x->>'quantity')::INT), 0
  FROM jsonb_array_elements(p_items) AS x
  GROUP BY (x->>'item_id')::INT;

  RETURN QUERY SELECT v_order_id, v_token;
END;
$$;

-- ---------------------------------------------------------------------
-- Reports (FR15) â€” Live Views & Materialized Analytics View
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW daily_sales WITH (security_invoker = true) AS
SELECT o.order_time::DATE                          AS sale_date,
       COUNT(DISTINCT o.order_id)                  AS total_orders,
       COALESCE(SUM(oi.quantity * oi.unit_price),0) AS revenue,
       COUNT(DISTINCT o.order_id) FILTER (WHERE o.payment_status = 'PAID') AS paid_orders
FROM orders o
LEFT JOIN order_item oi ON oi.order_id = o.order_id
WHERE o.status <> 'CANCELLED'
GROUP BY o.order_time::DATE;

CREATE OR REPLACE VIEW popular_items WITH (security_invoker = true) AS
SELECT m.item_id,
       m.item_name,
       c.category_name,
       COALESCE(SUM(oi.quantity) FILTER (WHERE o.status <> 'CANCELLED'), 0)                 AS total_qty,
       COUNT(DISTINCT oi.order_id) FILTER (WHERE o.status <> 'CANCELLED')                   AS times_ordered,
       COALESCE(SUM(oi.quantity * oi.unit_price) FILTER (WHERE o.status <> 'CANCELLED'), 0) AS revenue
FROM menu_item m
JOIN category c         ON c.category_id = m.category_id
LEFT JOIN order_item oi ON oi.item_id = m.item_id
LEFT JOIN orders o      ON o.order_id = oi.order_id
GROUP BY m.item_id, m.item_name, c.category_name;

CREATE MATERIALIZED VIEW IF NOT EXISTS mv_daily_analytics AS
SELECT o.order_time::DATE                                                  AS sale_date,
       COUNT(DISTINCT o.order_id) FILTER (WHERE o.status <> 'CANCELLED')   AS total_orders,
       COUNT(DISTINCT o.order_id) FILTER (WHERE o.status = 'CANCELLED')    AS cancelled_orders,
       COUNT(DISTINCT o.order_id) FILTER (WHERE o.payment_status = 'PAID') AS paid_orders,
       COALESCE(SUM(oi.quantity * oi.unit_price) FILTER (WHERE o.status <> 'CANCELLED'), 0) AS revenue
FROM orders o
LEFT JOIN order_item oi ON oi.order_id = o.order_id
GROUP BY o.order_time::DATE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_mv_daily_analytics_date
  ON mv_daily_analytics(sale_date);

-- =====================================================================
-- Campus Canteen Pre-Order System
-- 03_seed.sql  â€”  Sample data (users, categories, menu, past orders)
-- Run this THIRD. Safe to skip on a production database.
-- =====================================================================
-- Login accounts (passwords are bcrypt-hashed):
--   admin@college.edu       / Admin@123     (ADMIN)
--   ramesh.k@canteen.edu    / Staff@123     (STAFF)
--   sunita.n@canteen.edu    / Staff@123     (STAFF)
--   24bco068@college.edu    / Student@123   (STUDENT)  ... all students
-- =====================================================================

-- ---------- USERS ----------
INSERT INTO users (first_name, last_name, email, phone, password_hash, role) VALUES
('Admin',  'Office',    'admin@college.edu',        '0832 2400100', '$2b$10$OtXRWkNhFkq3lTHrEwQWROutTd5BEBFx/P.mw89h0l6oLSQus8ER6', 'ADMIN'),
('Ramesh', 'Kamat',     'ramesh.k@canteen.edu',     '98901 22334',  '$2b$10$rKfTIoBnEHHcr68hCX0ureV8u8s6SP6Tylno6KKB.a9hlV4ez7Bwy', 'STAFF'),
('Sunita', 'Naik',      'sunita.n@canteen.edu',     '97654 88990',  '$2b$10$rKfTIoBnEHHcr68hCX0ureV8u8s6SP6Tylno6KKB.a9hlV4ez7Bwy', 'STAFF'),
('Soham',  'Pendse',    '24bco068@college.edu',     '98765 43210',  '$2b$10$Z4RVezxBMLTf534ara3EwuUqFJ9HVyCMPri4AcNCcUorDkZBQCe6u', 'STUDENT'),
('Walsh',  'D''Souza',  '24bco080@college.edu',     '98220 11223',  '$2b$10$Z4RVezxBMLTf534ara3EwuUqFJ9HVyCMPri4AcNCcUorDkZBQCe6u', 'STUDENT'),
('Vibhu',  'Porob',     '24bco077@college.edu',     '90110 44556',  '$2b$10$Z4RVezxBMLTf534ara3EwuUqFJ9HVyCMPri4AcNCcUorDkZBQCe6u', 'STUDENT'),
('Priya',  'Shetty',    'priya.shetty@college.edu', '99230 55667',  '$2b$10$Z4RVezxBMLTf534ara3EwuUqFJ9HVyCMPri4AcNCcUorDkZBQCe6u', 'STUDENT'),
('Rohan',  'Gaonkar',   'rohan.g@college.edu',      '98505 77889',  '$2b$10$Z4RVezxBMLTf534ara3EwuUqFJ9HVyCMPri4AcNCcUorDkZBQCe6u', 'STUDENT'),
('Neha',   'Kamat',     'neha.k@college.edu',       '93700 12121',  '$2b$10$Z4RVezxBMLTf534ara3EwuUqFJ9HVyCMPri4AcNCcUorDkZBQCe6u', 'STUDENT'),
('Arjun',  'Naik',      'arjun.n@college.edu',      '94220 33445',  '$2b$10$Z4RVezxBMLTf534ara3EwuUqFJ9HVyCMPri4AcNCcUorDkZBQCe6u', 'STUDENT'),
('Sara',   'Fernandes', 'sara.f@college.edu',       '95610 66778',  '$2b$10$Z4RVezxBMLTf534ara3EwuUqFJ9HVyCMPri4AcNCcUorDkZBQCe6u', 'STUDENT')
ON CONFLICT (email) DO NOTHING;

-- ---------- CATEGORY ----------
INSERT INTO category (category_name, description) VALUES
('Snacks',    'Samosa, vada pav, rolls'),
('Beverages', 'Tea, coffee, cold drinks'),
('Meals',     'Thali, biryani, rice plates'),
('Breakfast', 'Poha, upma, idli'),
('Desserts',  'Gulab jamun, ice cream'),
('Combos',    'Value meals for break')
ON CONFLICT (category_name) DO NOTHING;

-- ---------- PICKUP SLOTS ----------
INSERT INTO pickup_slot (slot_time, label, max_orders) VALUES
  ('10:45'::TIME, '10:45 AM',         25),
  ('11:00'::TIME, '11:00 AM',         25),
  ('11:15'::TIME, '11:15 AM',         25),
  ('13:00'::TIME, '1:00 PM (Lunch)',  35),
  ('13:15'::TIME, '1:15 PM (Lunch)',  35),
  ('13:30'::TIME, '1:30 PM (Lunch)',  35),
  ('16:00'::TIME, '4:00 PM',          25)
ON CONFLICT (slot_time) DO NOTHING;

-- ---------- MENU_ITEM ----------
INSERT INTO menu_item (item_name, description, price, is_veg, is_available, prep_mins, category_id)
SELECT v.item_name, v.description, v.price, v.is_veg, TRUE, v.prep_mins, c.category_id
FROM (VALUES
  ('Samosa (2 pcs)',      'With green chutney',                               20.00, TRUE,  4,  'Snacks'),
  ('Vada Pav',            'Spicy potato vada in pav',                         18.00, TRUE,  4,  'Snacks'),
  ('Paneer Roll',         'Soft roll stuffed with spiced paneer and veggies', 40.00, TRUE,  10, 'Snacks'),
  ('Masala Chai',         'Hot ginger-cardamom tea',                          12.00, TRUE,  4,  'Beverages'),
  ('Lemon Tea',           'Black tea with fresh lemon',                       15.00, TRUE,  4,  'Beverages'),
  ('Cold Coffee',         'Chilled coffee with milk and ice cream',           35.00, TRUE,  6,  'Beverages'),
  ('Iced Tea',            'Chilled peach iced tea',                           25.00, TRUE,  6,  'Beverages'),
  ('Veg Thali',           '2 chapatis, steamed rice, dal, seasonal sabzi, salad and pickle', 70.00, TRUE, 10, 'Meals'),
  ('Chicken Biryani',     'Dum biryani with raita',                           90.00, FALSE, 12, 'Meals'),
  ('Kanda Poha',          'Flattened rice with onion and peanuts',            25.00, TRUE,  4,  'Breakfast'),
  ('Idli Sambar (3 pcs)', 'Steamed idli with sambar and chutney',             30.00, TRUE,  6,  'Breakfast'),
  ('Gulab Jamun (2 pcs)', 'Warm syrup-soaked dumplings',                      30.00, TRUE,  6,  'Desserts'),
  ('Chai + Bun Maska',    'Tea with buttered bun',                            30.00, TRUE,  6,  'Combos')
) AS v(item_name, description, price, is_veg, prep_mins, cat)
JOIN category c ON c.category_name = v.cat
WHERE NOT EXISTS (SELECT 1 FROM menu_item m WHERE m.item_name = v.item_name);

-- ---------- SAMPLE ORDERS (last 7 days, for reports & the live queue) ----------
DO $$
DECLARE
  v_today   DATE := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::DATE;
  v_staff   INT  := (SELECT user_id FROM users WHERE email = 'ramesh.k@canteen.edu');
  v_order   INT;
  v_time    TIMESTAMP;
  v_status  VARCHAR(15);
  v_pay     VARCHAR(10);
  v_items   INT[];
  v_student INT;
  d INT; n INT; k INT;
BEGIN
  IF EXISTS (SELECT 1 FROM orders) THEN RETURN; END IF;
  PERFORM setseed(0.42);

  FOR d IN REVERSE 6..0 LOOP
    FOR n IN 1..(8 + floor(random() * 8))::INT LOOP
      v_time := v_today - d + TIME '08:30'
                + (floor(random() * 420) || ' minutes')::INTERVAL;
      IF d = 0 AND v_time > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata') THEN
        v_time := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata') - (n || ' minutes')::INTERVAL;
      END IF;

      v_student := (SELECT user_id FROM users WHERE role = 'STUDENT'
                    ORDER BY random() LIMIT 1);

      IF d > 0 THEN
        IF random() < 0.08 THEN v_status := 'CANCELLED'; v_pay := 'UNPAID';
        ELSE v_status := 'COMPLETED'; v_pay := 'PAID'; END IF;
      ELSE
        v_status := (ARRAY['PENDING','PREPARING','READY','COMPLETED','COMPLETED'])[1 + floor(random()*5)::INT];
        v_pay := CASE WHEN v_status = 'COMPLETED' THEN 'PAID' ELSE 'UNPAID' END;
      END IF;

      INSERT INTO orders (order_time, pickup_time, status, payment_status, user_id, handled_by)
      VALUES (v_time, v_time + INTERVAL '15 minutes', v_status, v_pay, v_student,
              CASE WHEN v_status IN ('PENDING','CANCELLED') THEN NULL ELSE v_staff END)
      RETURNING order_id INTO v_order;

      SELECT ARRAY(SELECT item_id FROM menu_item ORDER BY random()
                   LIMIT 1 + floor(random() * 3)::INT) INTO v_items;
      FOREACH k IN ARRAY v_items LOOP
        INSERT INTO order_item (order_id, item_id, quantity, unit_price)
        VALUES (v_order, k, 1 + floor(random() * 2)::INT, 0);   -- price set by trigger
      END LOOP;

      IF v_status = 'COMPLETED' THEN
        DELETE FROM order_status_history WHERE order_id = v_order;
        INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, changed_at) VALUES
          (v_order, NULL,        'PENDING',   v_student, v_time),
          (v_order, 'PENDING',   'PREPARING', v_staff,   v_time + INTERVAL '3 minutes'),
          (v_order, 'PREPARING', 'READY',     v_staff,   v_time + INTERVAL '9 minutes'),
          (v_order, 'READY',     'COMPLETED', v_staff,   v_time + INTERVAL '14 minutes');
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- Two items shown as Out of Stock in the wireframes
UPDATE menu_item SET is_available = FALSE
WHERE item_name IN ('Iced Tea', 'Gulab Jamun (2 pcs)');

-- Starter daily stock quotas (set after historical sample orders)
UPDATE menu_item SET daily_stock = 35 WHERE item_name = 'Samosa (2 pcs)'  AND daily_stock IS NULL;
UPDATE menu_item SET daily_stock = 20 WHERE item_name = 'Veg Thali'       AND daily_stock IS NULL;
UPDATE menu_item SET daily_stock = 15 WHERE item_name = 'Chicken Biryani' AND daily_stock IS NULL;
UPDATE menu_item SET daily_stock = 5  WHERE item_name = 'Paneer Roll'     AND daily_stock IS NULL;

REFRESH MATERIALIZED VIEW mv_daily_analytics;
