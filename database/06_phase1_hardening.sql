-- =====================================================================
-- Campus Canteen Pre-Order System
-- 06_phase1_hardening.sql — Schema Summit Phase 1 (Idempotent Migration)
-- Safe to run on an existing Supabase database or after 00_full_setup.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Extensions
-- ---------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------------
-- 2. Singleton Canteen Settings Table
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS canteen_settings (
  id                            INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  is_accepting_orders           BOOLEAN NOT NULL DEFAULT TRUE,
  max_active_orders_per_student INT NOT NULL DEFAULT 3 CHECK (max_active_orders_per_student BETWEEN 1 AND 20),
  default_prep_mins             INT NOT NULL DEFAULT 10 CHECK (default_prep_mins BETWEEN 1 AND 120),
  banner_message                VARCHAR(160) NOT NULL DEFAULT 'Order now and pick up in ~10 min',
  updated_at                    TIMESTAMP NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')
);

INSERT INTO canteen_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE canteen_settings ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------
-- 3. Pickup Slots Table (replaces hardcoded checkout slots)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pickup_slot (
  slot_id    SERIAL PRIMARY KEY,
  slot_time  TIME NOT NULL UNIQUE,
  label      VARCHAR(40) NOT NULL,
  max_orders INT NOT NULL DEFAULT 25 CHECK (max_orders > 0),
  is_active  BOOLEAN NOT NULL DEFAULT TRUE
);

ALTER TABLE pickup_slot ENABLE ROW LEVEL SECURITY;

INSERT INTO pickup_slot (slot_time, label, max_orders) VALUES
  ('10:45'::TIME, '10:45 AM',         25),
  ('11:00'::TIME, '11:00 AM',         25),
  ('11:15'::TIME, '11:15 AM',         25),
  ('13:00'::TIME, '1:00 PM (Lunch)',  35),
  ('13:15'::TIME, '1:15 PM (Lunch)',  35),
  ('13:30'::TIME, '1:30 PM (Lunch)',  35),
  ('16:00'::TIME, '4:00 PM',          25)
ON CONFLICT (slot_time) DO NOTHING;

-- ---------------------------------------------------------------------
-- 4. Daily Token Counter (resets tokens to A-001 each day)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS daily_token_counter (
  token_date DATE PRIMARY KEY,
  last_seq   INT NOT NULL DEFAULT 0 CHECK (last_seq >= 0)
);

ALTER TABLE daily_token_counter ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------
-- 5. Table Alterations (menu_item & orders)
-- ---------------------------------------------------------------------
ALTER TABLE menu_item
  ADD COLUMN IF NOT EXISTS daily_stock INT CHECK (daily_stock IS NULL OR daily_stock >= 0),
  ADD COLUMN IF NOT EXISTS prep_mins   INT NOT NULL DEFAULT 5 CHECK (prep_mins BETWEEN 1 AND 120),
  ADD COLUMN IF NOT EXISTS image_url   VARCHAR(255);

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS special_note VARCHAR(140),
  ADD COLUMN IF NOT EXISTS slot_id      INT REFERENCES pickup_slot(slot_id) ON DELETE SET NULL;

-- Replace global UNIQUE(token_no) with per-day functional unique index
-- so daily token resets (A-001 each morning) never collide across days.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_token_no_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_daily_token
  ON orders ((order_time::DATE), token_no);

-- Backfill daily_token_counter from existing orders so today's counter
-- continues strictly above any token already issued today.
INSERT INTO daily_token_counter (token_date, last_seq)
SELECT o.order_time::DATE,
       GREATEST(
         COUNT(*)::INT,
         COALESCE(MAX(NULLIF(regexp_replace(o.token_no, '\D', '', 'g'), '')::INT), 0)
       )
FROM orders o
GROUP BY o.order_time::DATE
ON CONFLICT (token_date) DO UPDATE
  SET last_seq = GREATEST(daily_token_counter.last_seq, EXCLUDED.last_seq);

-- ---------------------------------------------------------------------
-- 6. Immutable Order Status Audit History
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_status_history (
  history_id SERIAL PRIMARY KEY,
  order_id   INT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
  old_status VARCHAR(15),
  new_status VARCHAR(15) NOT NULL CHECK (new_status IN ('PENDING','PREPARING','READY','COMPLETED','CANCELLED')),
  changed_by INT REFERENCES users(user_id) ON DELETE SET NULL,
  changed_at TIMESTAMP NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')
);

CREATE INDEX IF NOT EXISTS idx_osh_order_time ON order_status_history(order_id, changed_at);
ALTER TABLE order_status_history ENABLE ROW LEVEL SECURITY;

-- Backfill audit history for pre-existing orders that do not have any rows yet
INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, changed_at)
SELECT o.order_id, NULL, 'PENDING', o.user_id, o.order_time
FROM orders o
WHERE NOT EXISTS (SELECT 1 FROM order_status_history h WHERE h.order_id = o.order_id);

INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, changed_at)
SELECT o.order_id,
       'PENDING',
       o.status,
       COALESCE(o.handled_by, o.user_id),
       o.order_time + INTERVAL '4 minutes'
FROM orders o
WHERE o.status <> 'PENDING'
  AND NOT EXISTS (
    SELECT 1 FROM order_status_history h
    WHERE h.order_id = o.order_id AND h.new_status = o.status
  );

-- ---------------------------------------------------------------------
-- 7. Views (fix popular_items outer-join bug & expose new order fields)
-- ---------------------------------------------------------------------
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

-- Fixed: cancelled orders stay excluded via FILTER instead of WHERE,
-- so items whose only orders were cancelled still appear with 0 sold.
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

-- ---------------------------------------------------------------------
-- 8. Triggers & Functions
-- ---------------------------------------------------------------------

-- Daily-resetting atomic token generator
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

-- Auto-sync availability when daily_stock hits 0 or is restocked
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

-- Price snapshot + stock lock/decrement on order_item insert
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

-- Audit log + automatic stock restoration on order cancellation
CREATE OR REPLACE FUNCTION fn_order_status_audit_and_stock()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_now TIMESTAMP := CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata';
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, changed_at)
    VALUES (NEW.order_id, NULL, NEW.status, NEW.user_id, COALESCE(NEW.order_time, v_now));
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

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_status_audit ON orders;
CREATE TRIGGER trg_order_status_audit
AFTER INSERT OR UPDATE OF status ON orders
FOR EACH ROW EXECUTE FUNCTION fn_order_status_audit_and_stock();

-- ---------------------------------------------------------------------
-- 9. Hardened place_order() with Settings, Spam Cap, Slots & Deadlock-Safe Locking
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
  -- 1. Canteen open/close check
  SELECT cs.is_accepting_orders, cs.max_active_orders_per_student
    INTO v_accepting, v_max_active
    FROM canteen_settings cs
    WHERE cs.id = 1;

  IF COALESCE(v_accepting, TRUE) = FALSE THEN
    RAISE EXCEPTION 'The canteen is not accepting pre-orders right now';
  END IF;

  -- 2. Student account validation
  SELECT u.role, u.is_active INTO v_role, v_active FROM users u WHERE u.user_id = p_user_id;
  IF NOT FOUND OR NOT v_active THEN
    RAISE EXCEPTION 'User account not found or deactivated';
  END IF;
  IF v_role <> 'STUDENT' THEN
    RAISE EXCEPTION 'Only students can place orders';
  END IF;

  -- 3. Active-order spam cap per student
  SELECT COUNT(*) INTO v_cur_active
    FROM orders o
    WHERE o.user_id = p_user_id
      AND o.status IN ('PENDING', 'PREPARING', 'READY');
  IF v_cur_active >= COALESCE(v_max_active, 3) THEN
    RAISE EXCEPTION 'You already have % active orders. Wait for one to complete before placing another.', v_max_active;
  END IF;

  -- 4. Cart payload validation
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'An order must contain at least one item';
  END IF;

  -- 5. Pickup slot capacity lock OR ad-hoc pickup time validation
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

  -- 6. Deadlock-safe row-level locking on menu_item in ascending item_id order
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

  -- 7. Insert order + line items (trg_order_token & trg_order_item_price fire here)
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
-- 10. Advanced Indexes (Partial Active Queue + GIN Trigram Search)
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_orders_active_queue
  ON orders(order_time)
  WHERE status IN ('PENDING', 'PREPARING', 'READY');

CREATE INDEX IF NOT EXISTS idx_menu_item_trgm
  ON menu_item USING GIN (item_name gin_trgm_ops);

-- ---------------------------------------------------------------------
-- 11. Materialized View for Precomputed Daily Analytics
-- ---------------------------------------------------------------------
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

REFRESH MATERIALIZED VIEW mv_daily_analytics;

-- ---------------------------------------------------------------------
-- 12. Realistic Prep Times & Starter Stock Quotas (Non-destructive)
-- ---------------------------------------------------------------------
UPDATE menu_item SET prep_mins = 4  WHERE item_name IN ('Samosa (2 pcs)', 'Vada Pav', 'Masala Chai', 'Lemon Tea', 'Kanda Poha');
UPDATE menu_item SET prep_mins = 6  WHERE item_name IN ('Cold Coffee', 'Iced Tea', 'Idli Sambar (3 pcs)', 'Chai + Bun Maska', 'Gulab Jamun (2 pcs)');
UPDATE menu_item SET prep_mins = 10 WHERE item_name IN ('Paneer Roll', 'Veg Thali');
UPDATE menu_item SET prep_mins = 12 WHERE item_name IN ('Chicken Biryani');

-- Give a few items finite daily stock so concurrency locking & low-stock badges work out of the box
UPDATE menu_item SET daily_stock = 35 WHERE item_name = 'Samosa (2 pcs)'  AND daily_stock IS NULL AND is_available = TRUE;
UPDATE menu_item SET daily_stock = 20 WHERE item_name = 'Veg Thali'       AND daily_stock IS NULL AND is_available = TRUE;
UPDATE menu_item SET daily_stock = 15 WHERE item_name = 'Chicken Biryani' AND daily_stock IS NULL AND is_available = TRUE;
UPDATE menu_item SET daily_stock = 5  WHERE item_name = 'Paneer Roll'     AND daily_stock IS NULL AND is_available = TRUE;
