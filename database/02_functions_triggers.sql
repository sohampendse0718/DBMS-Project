-- =====================================================================
-- Campus Canteen Pre-Order System
-- 02_functions_triggers.sql  —  Business rules enforced in the database
-- Run this SECOND (after 01_schema.sql).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Rule 4: every order gets a unique Order Token number (e.g. A-104)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_set_order_token()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.token_no IS NULL OR NEW.token_no = '' THEN
    NEW.token_no := 'A-' || LPAD(nextval('order_token_seq')::TEXT, 3, '0');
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
-- Rules 5 & 8: only Available items can be ordered, and the current
-- menu price is copied into order_item.unit_price at order time.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_order_item_price()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_price     NUMERIC(7,2);
  v_available BOOLEAN;
  v_name      VARCHAR(80);
BEGIN
  SELECT price, is_available, item_name
    INTO v_price, v_available, v_name
    FROM menu_item WHERE item_id = NEW.item_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Menu item % does not exist', NEW.item_id;
  END IF;
  IF NOT v_available THEN
    RAISE EXCEPTION '"%" is out of stock', v_name;
  END IF;

  NEW.unit_price := v_price;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_item_price ON order_item;
CREATE TRIGGER trg_order_item_price
BEFORE INSERT ON order_item
FOR EACH ROW EXECUTE FUNCTION fn_order_item_price();

-- ---------------------------------------------------------------------
-- place_order: turns a cart into an order in ONE transaction.
--   p_items  = '[{"item_id":1,"quantity":2}, ...]'
--   p_pickup = preferred pickup time today (NULL = as soon as possible)
-- Rules 1, 2, 10: placed by an active student, at least one item,
-- quantity between 1 and 10 (CHECK constraint).
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION place_order(p_user_id INT, p_pickup TIME, p_items JSONB)
RETURNS TABLE (order_id INT, token_no VARCHAR) LANGUAGE plpgsql AS $$
DECLARE
  v_role     VARCHAR(10);
  v_active   BOOLEAN;
  v_order_id INT;
  v_token    VARCHAR(10);
  v_now      TIMESTAMP := CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata';
  v_pickup   TIMESTAMP;
BEGIN
  SELECT u.role, u.is_active INTO v_role, v_active FROM users u WHERE u.user_id = p_user_id;
  IF NOT FOUND OR NOT v_active THEN
    RAISE EXCEPTION 'User account not found or deactivated';
  END IF;
  IF v_role <> 'STUDENT' THEN
    RAISE EXCEPTION 'Only students can place orders';
  END IF;
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'An order must contain at least one item';
  END IF;

  IF p_pickup IS NOT NULL THEN
    v_pickup := v_now::DATE + p_pickup;
    IF v_pickup < v_now - INTERVAL '1 minute' THEN
      RAISE EXCEPTION 'Pickup time must be later today';
    END IF;
  END IF;

  INSERT INTO orders (user_id, pickup_time, order_time)
  VALUES (p_user_id, v_pickup, v_now)
  RETURNING orders.order_id, orders.token_no INTO v_order_id, v_token;

  -- unit_price is filled in by trg_order_item_price
  INSERT INTO order_item (order_id, item_id, quantity, unit_price)
  SELECT v_order_id, (x->>'item_id')::INT, SUM((x->>'quantity')::INT), 0
  FROM jsonb_array_elements(p_items) AS x
  GROUP BY (x->>'item_id')::INT;

  RETURN QUERY SELECT v_order_id, v_token;
END;
$$;

-- ---------------------------------------------------------------------
-- Reports (FR15)
-- ---------------------------------------------------------------------
-- Daily sales: orders + revenue per day (cancelled orders excluded)
CREATE OR REPLACE VIEW daily_sales WITH (security_invoker = true) AS
SELECT o.order_time::DATE                          AS sale_date,
       COUNT(DISTINCT o.order_id)                  AS total_orders,
       COALESCE(SUM(oi.quantity * oi.unit_price),0) AS revenue,
       COUNT(DISTINCT o.order_id) FILTER (WHERE o.payment_status = 'PAID') AS paid_orders
FROM orders o
LEFT JOIN order_item oi ON oi.order_id = o.order_id
WHERE o.status <> 'CANCELLED'
GROUP BY o.order_time::DATE;

-- Popular items: total quantity ordered per item (cancelled excluded)
CREATE OR REPLACE VIEW popular_items WITH (security_invoker = true) AS
SELECT m.item_id,
       m.item_name,
       c.category_name,
       COALESCE(SUM(oi.quantity), 0)                 AS total_qty,
       COUNT(DISTINCT oi.order_id)                   AS times_ordered,
       COALESCE(SUM(oi.quantity * oi.unit_price), 0) AS revenue
FROM menu_item m
JOIN category c ON c.category_id = m.category_id
LEFT JOIN order_item oi ON oi.item_id = m.item_id
LEFT JOIN orders o      ON o.order_id = oi.order_id
WHERE o.order_id IS NULL OR o.status <> 'CANCELLED'
GROUP BY m.item_id, m.item_name, c.category_name;
