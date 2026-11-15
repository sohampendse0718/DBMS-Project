-- =====================================================================
-- Campus Canteen Pre-Order System
-- 04_sample_queries.sql  —  Queries used by the app / for the viva.
-- NOT required for setup. Run any of these individually to demo.
-- =====================================================================

-- 1. Daily menu by category (FR3)
SELECT c.category_name, m.item_name, m.price, m.is_veg, m.is_available
FROM menu_item m JOIN category c ON c.category_id = m.category_id
ORDER BY c.category_name, m.item_name;

-- 2. Search + filter: veg items containing "tea" (FR4)
SELECT item_name, price FROM menu_item
WHERE item_name ILIKE '%tea%' AND is_veg = TRUE AND is_available = TRUE;

-- 3. Place an order (FR6) — returns the new order_id and token
SELECT * FROM place_order(
  (SELECT user_id FROM users WHERE email = '24bco068@college.edu'),
  NULL,
  jsonb_build_array(
    jsonb_build_object('item_id', (SELECT item_id FROM menu_item WHERE item_name = 'Samosa (2 pcs)'), 'quantity', 2),
    jsonb_build_object('item_id', (SELECT item_id FROM menu_item WHERE item_name = 'Masala Chai'),    'quantity', 1))
);

-- 4. Order status + derived total_amount (FR7)
SELECT token_no, status, payment_status, total_amount
FROM order_summary WHERE order_id = (SELECT MAX(order_id) FROM orders);

-- 5. A student's order history (FR8)
SELECT token_no, order_time, status, total_amount
FROM order_summary
WHERE user_id = (SELECT user_id FROM users WHERE email = '24bco068@college.edu')
ORDER BY order_time DESC;

-- 6. Kitchen queue: active orders sorted by time (FR12)
SELECT token_no, student_name, status, order_time, total_amount
FROM order_summary
WHERE status IN ('PENDING','PREPARING','READY')
ORDER BY order_time;

-- 7. Status transitions (FR13) — the trigger rejects illegal moves
UPDATE orders SET status = 'PREPARING', handled_by = (SELECT user_id FROM users WHERE role = 'STAFF' LIMIT 1) WHERE order_id = (SELECT MAX(order_id) FROM orders);
-- UPDATE orders SET status = 'COMPLETED' WHERE order_id = (SELECT MAX(order_id) FROM orders);  -- ERROR: must be READY + PAID

-- 8. Mark payment received at the counter (FR13)
UPDATE orders SET payment_status = 'PAID' WHERE order_id = (SELECT MAX(order_id) FROM orders);

-- 9. Student cancels a pending order (FR9) — affects 0 rows here, the order is no longer PENDING
UPDATE orders SET status = 'CANCELLED'
WHERE order_id = (SELECT MAX(order_id) FROM orders) AND status = 'PENDING';

-- 10. Daily sales report (FR15)
SELECT * FROM daily_sales ORDER BY sale_date DESC;

-- 11. Most-ordered items (FR15)
SELECT item_name, category_name, total_qty, revenue
FROM popular_items ORDER BY total_qty DESC LIMIT 5;

-- 12. Order count by status for today
SELECT status, COUNT(*)
FROM orders
WHERE order_time::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
GROUP BY status;

-- 13. Users with their roles (user report)
SELECT user_id, first_name || ' ' || last_name AS name, email, role, is_active
FROM users ORDER BY role, first_name;

-- 14. Categories with item counts (a category with items cannot be deleted)
SELECT c.category_name, COUNT(m.item_id) AS items
FROM category c LEFT JOIN menu_item m ON m.category_id = c.category_id
GROUP BY c.category_id ORDER BY c.category_id;
