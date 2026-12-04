-- =====================================================================
-- Campus Canteen Pre-Order System
-- 02_functions_triggers.sql  —  Business rules enforced in the database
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
-- Reports (FR15) — Live Views & Materialized Analytics View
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
