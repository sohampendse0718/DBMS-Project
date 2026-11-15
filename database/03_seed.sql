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
