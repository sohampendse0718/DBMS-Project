import "server-only";
import { sql, sqlOne } from "./db";
import type { OrderStatus } from "./format";

export type MenuItem = {
  item_id: number;
  item_name: string;
  description: string | null;
  price: number;
  is_veg: boolean;
  is_available: boolean;
  category_id: number;
  category_name: string;
};

export type Category = { category_id: number; category_name: string; description: string | null };

export type OrderRow = {
  order_id: number;
  token_no: string;
  order_time: string;
  pickup_time: string | null;
  status: OrderStatus;
  payment_status: "PAID" | "UNPAID";
  user_id: number;
  student_name: string;
  handled_by: number | null;
  handled_by_name: string | null;
  total_amount: number;
  item_count: number;
  items_text: string;
};

export type OrderLine = { item_id: number; item_name: string; quantity: number; unit_price: number; amount: number };

export function getMenu() {
  return sql<MenuItem>(
    `SELECT m.item_id, m.item_name, m.description, m.price, m.is_veg, m.is_available,
            m.category_id, c.category_name
     FROM menu_item m JOIN category c ON c.category_id = m.category_id
     ORDER BY c.category_id, m.item_name`,
  );
}

export function getCategories() {
  return sql<Category>("SELECT category_id, category_name, description FROM category ORDER BY category_id");
}

/** order_summary view + a "Samosa × 1, Vada Pav × 2" summary of its items */
export const ORDER_SELECT = `
  SELECT s.*,
         (SELECT STRING_AGG(m.item_name || ' × ' || oi.quantity, ', ' ORDER BY m.item_name)
            FROM order_item oi JOIN menu_item m ON m.item_id = oi.item_id
           WHERE oi.order_id = s.order_id) AS items_text
  FROM order_summary s`;

export function getOrder(orderId: number) {
  return sqlOne<OrderRow>(`${ORDER_SELECT} WHERE s.order_id = $1`, [orderId]);
}

export function getOrderLines(orderId: number) {
  return sql<OrderLine>(
    `SELECT oi.item_id, m.item_name, oi.quantity, oi.unit_price, oi.quantity * oi.unit_price AS amount
     FROM order_item oi JOIN menu_item m ON m.item_id = oi.item_id
     WHERE oi.order_id = $1 ORDER BY m.item_name`,
    [orderId],
  );
}
