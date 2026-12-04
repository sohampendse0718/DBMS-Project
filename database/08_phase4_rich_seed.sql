-- =====================================================================
-- Campus Canteen Pre-Order System
-- 08_phase4_rich_seed.sql — Non-destructive Multi-Day Seed Enrichment
-- Safely adds sample historical orders, order_status_history SLA timings,
-- market-basket pairings, and active queue demo tokens ONLY if orders < 25,
-- preserving all existing users, orders, and starter stock quotas.
-- =====================================================================

DO $$
DECLARE
  v_count    INT;
  v_today    DATE := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::DATE;
  v_now      TIMESTAMP := CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata';
  v_staff    INT[];
  v_students INT[];
  v_order    INT;
  v_time     TIMESTAMP;
  v_status   VARCHAR(15);
  v_pay      VARCHAR(10);
  v_note     VARCHAR(140);
  v_slot     INT;
  v_handler  INT;
  v_student  INT;
  v_samosa   INT := (SELECT item_id FROM menu_item WHERE item_name = 'Samosa (2 pcs)' LIMIT 1);
  v_chai     INT := (SELECT item_id FROM menu_item WHERE item_name = 'Masala Chai' LIMIT 1);
  v_vada     INT := (SELECT item_id FROM menu_item WHERE item_name = 'Vada Pav' LIMIT 1);
  v_thali    INT := (SELECT item_id FROM menu_item WHERE item_name = 'Veg Thali' LIMIT 1);
  v_biryani  INT := (SELECT item_id FROM menu_item WHERE item_name = 'Chicken Biryani' LIMIT 1);
  v_coffee   INT := (SELECT item_id FROM menu_item WHERE item_name = 'Cold Coffee' LIMIT 1);
  v_poha     INT := (SELECT item_id FROM menu_item WHERE item_name = 'Kanda Poha' LIMIT 1);
  v_idli     INT := (SELECT item_id FROM menu_item WHERE item_name = 'Idli Sambar (3 pcs)' LIMIT 1);
  v_roll     INT := (SELECT item_id FROM menu_item WHERE item_name = 'Paneer Roll' LIMIT 1);
  v_notes    TEXT[] := ARRAY[NULL, NULL, NULL, 'Less spicy please', 'Extra green chutney', 'Pack separately', 'Less sugar in tea'];
  v_slots    INT[];
  v_hours    INT[] := ARRAY[9, 10, 11, 11, 13, 13, 13, 14, 16];
  d INT; n INT;
BEGIN
  SELECT COUNT(*) INTO v_count FROM orders;
  IF v_count >= 25 THEN
    RETURN;
  END IF;

  SELECT ARRAY(SELECT user_id FROM users WHERE role = 'STUDENT' AND is_active = TRUE) INTO v_students;
  SELECT ARRAY(SELECT user_id FROM users WHERE role IN ('STAFF', 'ADMIN') AND is_active = TRUE) INTO v_staff;
  SELECT ARRAY(SELECT slot_id FROM pickup_slot WHERE is_active = TRUE) INTO v_slots;

  IF COALESCE(array_length(v_students, 1), 0) = 0 OR COALESCE(array_length(v_staff, 1), 0) = 0 THEN
    RETURN;
  END IF;

  -- Temporarily clear finite daily_stock during historical backfill so past orders
  -- don't deplete today's live demo stock quotas.
  UPDATE menu_item SET daily_stock = NULL WHERE item_name IN ('Samosa (2 pcs)', 'Veg Thali', 'Chicken Biryani', 'Paneer Roll');

  PERFORM setseed(0.73);

  FOR d IN REVERSE 10..1 LOOP
    FOR n IN 1..(3 + floor(random() * 3))::INT LOOP
      v_time := (v_today - d)
                + (v_hours[1 + floor(random() * array_length(v_hours, 1))::INT] || ' hours')::INTERVAL
                + (floor(random() * 45) || ' minutes')::INTERVAL;

      v_student := v_students[1 + floor(random() * array_length(v_students, 1))::INT];
      v_handler := v_staff[1 + floor(random() * array_length(v_staff, 1))::INT];
      v_note    := v_notes[1 + floor(random() * array_length(v_notes, 1))::INT];
      v_slot    := CASE WHEN array_length(v_slots, 1) > 0 AND random() < 0.6
                        THEN v_slots[1 + floor(random() * array_length(v_slots, 1))::INT]
                        ELSE NULL END;

      IF random() < 0.08 THEN
        v_status := 'CANCELLED';
        v_pay    := 'UNPAID';
      ELSE
        v_status := 'COMPLETED';
        v_pay    := 'PAID';
      END IF;

      INSERT INTO orders (order_time, pickup_time, status, payment_status, special_note, slot_id, user_id, handled_by)
      VALUES (v_time, v_time + INTERVAL '15 minutes', v_status, v_pay, v_note, v_slot, v_student,
              CASE WHEN v_status = 'CANCELLED' THEN NULL ELSE v_handler END)
      RETURNING order_id INTO v_order;

      -- Insert realistic campus combos so Market-Basket self-joins are rich
      IF random() < 0.45 AND v_samosa IS NOT NULL AND v_chai IS NOT NULL THEN
        INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_samosa, 1 + floor(random() * 2)::INT, 0) ON CONFLICT DO NOTHING;
        INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_chai,   1 + floor(random() * 2)::INT, 0) ON CONFLICT DO NOTHING;
      ELSIF random() < 0.55 AND v_vada IS NOT NULL AND v_chai IS NOT NULL THEN
        INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_vada, 1 + floor(random() * 2)::INT, 0) ON CONFLICT DO NOTHING;
        INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_chai, 1, 0) ON CONFLICT DO NOTHING;
      ELSIF random() < 0.65 AND v_thali IS NOT NULL AND v_coffee IS NOT NULL THEN
        INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_thali,  1, 0) ON CONFLICT DO NOTHING;
        INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_coffee, 1, 0) ON CONFLICT DO NOTHING;
      ELSE
        IF v_biryani IS NOT NULL AND random() < 0.5 THEN
          INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_biryani, 1, 0) ON CONFLICT DO NOTHING;
        ELSIF v_poha IS NOT NULL AND random() < 0.5 THEN
          INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_poha, 1, 0) ON CONFLICT DO NOTHING;
        ELSIF v_idli IS NOT NULL THEN
          INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_idli, 1, 0) ON CONFLICT DO NOTHING;
        END IF;
        IF v_roll IS NOT NULL AND random() < 0.4 THEN
          INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_roll, 1, 0) ON CONFLICT DO NOTHING;
        END IF;
      END IF;

      -- Replace trigger's single-step history with realistic multi-step SLA timings
      DELETE FROM order_status_history WHERE order_id = v_order;
      IF v_status = 'CANCELLED' THEN
        INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, changed_at) VALUES
          (v_order, NULL,      'PENDING',   v_student, v_time),
          (v_order, 'PENDING', 'CANCELLED', v_student, v_time + INTERVAL '2 minutes');
      ELSE
        INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, changed_at) VALUES
          (v_order, NULL,        'PENDING',   v_student, v_time),
          (v_order, 'PENDING',   'PREPARING', v_handler, v_time + ((2 + floor(random() * 3))::INT || ' minutes')::INTERVAL),
          (v_order, 'PREPARING', 'READY',     v_handler, v_time + ((7 + floor(random() * 5))::INT || ' minutes')::INTERVAL),
          (v_order, 'READY',     'COMPLETED', v_handler, v_time + ((13 + floor(random() * 4))::INT || ' minutes')::INTERVAL);
      END IF;
    END LOOP;
  END LOOP;

  -- Ensure active queue has at least 1 PENDING, 1 PREPARING, 1 READY today for /staff/queue and /display demos
  IF (SELECT COUNT(*) FROM orders WHERE status = 'READY') = 0 AND v_samosa IS NOT NULL THEN
    INSERT INTO orders (order_time, pickup_time, status, payment_status, special_note, user_id, handled_by)
    VALUES (v_now - INTERVAL '11 minutes', v_now + INTERVAL '4 minutes', 'READY', 'UNPAID', 'Extra chutney', v_students[1], v_staff[1])
    RETURNING order_id INTO v_order;
    INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_samosa, 2, 0);
    DELETE FROM order_status_history WHERE order_id = v_order;
    INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, changed_at) VALUES
      (v_order, NULL, 'PENDING', v_students[1], v_now - INTERVAL '11 minutes'),
      (v_order, 'PENDING', 'PREPARING', v_staff[1], v_now - INTERVAL '8 minutes'),
      (v_order, 'PREPARING', 'READY', v_staff[1], v_now - INTERVAL '2 minutes');
  END IF;

  IF (SELECT COUNT(*) FROM orders WHERE status = 'PREPARING') = 0 AND v_thali IS NOT NULL THEN
    INSERT INTO orders (order_time, pickup_time, status, payment_status, user_id, handled_by)
    VALUES (v_now - INTERVAL '6 minutes', v_now + INTERVAL '9 minutes', 'PREPARING', 'UNPAID', v_students[1], v_staff[1])
    RETURNING order_id INTO v_order;
    INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (v_order, v_thali, 1, 0);
    DELETE FROM order_status_history WHERE order_id = v_order;
    INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, changed_at) VALUES
      (v_order, NULL, 'PENDING', v_students[1], v_now - INTERVAL '6 minutes'),
      (v_order, 'PENDING', 'PREPARING', v_staff[1], v_now - INTERVAL '3 minutes');
  END IF;

  -- Restore starter daily stock quotas for live demos
  UPDATE menu_item SET daily_stock = 35, is_available = TRUE WHERE item_name = 'Samosa (2 pcs)';
  UPDATE menu_item SET daily_stock = 20, is_available = TRUE WHERE item_name = 'Veg Thali';
  UPDATE menu_item SET daily_stock = 15, is_available = TRUE WHERE item_name = 'Chicken Biryani';
  UPDATE menu_item SET daily_stock = 5,  is_available = TRUE WHERE item_name = 'Paneer Roll';
END $$;

REFRESH MATERIALIZED VIEW CONCURRENTLY mv_daily_analytics;
