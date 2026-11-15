-- =====================================================================
-- Campus Canteen Pre-Order System — COMPLETE SETUP (paste this whole file
-- into Supabase > SQL Editor > New query > Run). Same as running
-- 01_schema.sql, 02_functions_triggers.sql and 03_seed.sql in order.
-- =====================================================================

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

-- =====================================================================
-- Campus Canteen Pre-Order System
-- 03_seed.sql  —  Sample data (users, categories, menu, past orders)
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

-- ---------- MENU_ITEM ----------
INSERT INTO menu_item (item_name, description, price, is_veg, is_available, category_id)
SELECT v.item_name, v.description, v.price, v.is_veg, TRUE, c.category_id
FROM (VALUES
  ('Samosa (2 pcs)',      'With green chutney',                               20.00, TRUE,  'Snacks'),
  ('Vada Pav',            'Spicy potato vada in pav',                         18.00, TRUE,  'Snacks'),
  ('Paneer Roll',         'Soft roll stuffed with spiced paneer and veggies', 40.00, TRUE,  'Snacks'),
  ('Masala Chai',         'Hot ginger-cardamom tea',                          12.00, TRUE,  'Beverages'),
  ('Lemon Tea',           'Black tea with fresh lemon',                       15.00, TRUE,  'Beverages'),
  ('Cold Coffee',         'Chilled coffee with milk and ice cream',           35.00, TRUE,  'Beverages'),
  ('Iced Tea',            'Chilled peach iced tea',                           25.00, TRUE,  'Beverages'),
  ('Veg Thali',           '2 chapatis, steamed rice, dal, seasonal sabzi, salad and pickle', 70.00, TRUE, 'Meals'),
  ('Chicken Biryani',     'Dum biryani with raita',                           90.00, FALSE, 'Meals'),
  ('Kanda Poha',          'Flattened rice with onion and peanuts',            25.00, TRUE,  'Breakfast'),
  ('Idli Sambar (3 pcs)', 'Steamed idli with sambar and chutney',             30.00, TRUE,  'Breakfast'),
  ('Gulab Jamun (2 pcs)', 'Warm syrup-soaked dumplings',                      30.00, TRUE,  'Desserts'),
  ('Chai + Bun Maska',    'Tea with buttered bun',                            30.00, TRUE,  'Combos')
) AS v(item_name, description, price, is_veg, cat)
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
    END LOOP;
  END LOOP;
END $$;

-- Two items shown as Out of Stock in the wireframes
UPDATE menu_item SET is_available = FALSE
WHERE item_name IN ('Iced Tea', 'Gulab Jamun (2 pcs)');
