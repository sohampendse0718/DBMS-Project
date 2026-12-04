-- =====================================================================
-- Campus Canteen Pre-Order System
-- 07_phase2_notify.sql — PostgreSQL LISTEN/NOTIFY Real-Time Event Push
-- Fires lightweight JSON notifications on 'canteen_events' whenever
-- orders or menu items change so connected UIs refresh immediately.
-- =====================================================================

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
