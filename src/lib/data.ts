import "server-only";
import { sql, sqlOne, tx } from "./db";
import type { OrderStatus } from "./format";

export type MenuItem = {
  item_id: number;
  item_name: string;
  description: string | null;
  price: number;
  is_veg: boolean;
  is_available: boolean;
  daily_stock: number | null;
  prep_mins: number;
  image_url: string | null;
  category_id: number;
  category_name: string;
  similarity?: number;
};

export type Category = { category_id: number; category_name: string; description: string | null };

export type CanteenSettings = {
  id: number;
  is_accepting_orders: boolean;
  max_active_orders_per_student: number;
  default_prep_mins: number;
  banner_message: string;
  updated_at: string;
};

export type PickupSlot = {
  slot_id: number;
  slot_time: string;
  label: string;
  max_orders: number;
  is_active: boolean;
  used_today: number;
  remaining: number;
};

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
  special_note: string | null;
  slot_id: number | null;
  items_text: string;
};

export type OrderLine = { item_id: number; item_name: string; quantity: number; unit_price: number; amount: number; image_url?: string | null };

export type OrderEta = {
  orders_ahead: number;
  estimated_mins: number;
  avg_hist_prep_mins: number | null;
};

export type KitchenSla = {
  avg_wait_mins: number | null;
  avg_prep_mins: number | null;
  p50_prep_mins: number | null;
  sample_orders: number;
};

export function getMenu() {
  return sql<MenuItem>(
    `SELECT m.item_id, m.item_name, m.description, m.price, m.is_veg, m.is_available,
            m.daily_stock, m.prep_mins, m.image_url, m.category_id, c.category_name
     FROM menu_item m JOIN category c ON c.category_id = m.category_id
     ORDER BY c.category_id, m.item_name`,
  );
}

export function getCategories() {
  return sql<Category>("SELECT category_id, category_name, description FROM category ORDER BY category_id");
}

export async function getCanteenSettings(): Promise<CanteenSettings> {
  const row = await sqlOne<CanteenSettings>("SELECT * FROM canteen_settings WHERE id = 1");
  return (
    row ?? {
      id: 1,
      is_accepting_orders: true,
      max_active_orders_per_student: 3,
      default_prep_mins: 10,
      banner_message: "Order now and pick up in ~10 min",
      updated_at: "",
    }
  );
}

export function getPickupSlotsWithUsage() {
  return sql<PickupSlot>(
    `SELECT ps.slot_id,
            to_char(ps.slot_time, 'HH24:MI') AS slot_time,
            ps.label,
            ps.max_orders,
            ps.is_active,
            COUNT(o.order_id)::int AS used_today,
            GREATEST(0, ps.max_orders - COUNT(o.order_id)::int) AS remaining
     FROM pickup_slot ps
     LEFT JOIN orders o
       ON o.slot_id = ps.slot_id
      AND o.order_time::DATE = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::DATE
      AND o.status <> 'CANCELLED'
     GROUP BY ps.slot_id
     ORDER BY ps.slot_time`,
  );
}

/** Fuzzy + filtered search backed by PostgreSQL pg_trgm + GIN index. */
export async function searchMenuFuzzy(opts: {
  q?: string;
  veg?: boolean;
  cat?: number | null;
  cheap?: boolean;
  avail?: boolean;
}): Promise<MenuItem[]> {
  const term = (opts.q ?? "").trim();
  return tx(async (q) => {
    if (term) {
      await q("SET LOCAL pg_trgm.word_similarity_threshold = 0.35");
    }

    const where: string[] = [];
    const params: unknown[] = [];

    if (term) {
      params.push(term);
      const idx = params.length;
      where.push(
        `($${idx} <% m.item_name OR m.item_name ILIKE '%' || $${idx} || '%' OR COALESCE(m.description, '') ILIKE '%' || $${idx} || '%' OR c.category_name ILIKE '%' || $${idx} || '%')`,
      );
    }
    if (opts.veg) where.push("m.is_veg = TRUE");
    if (opts.avail) where.push("m.is_available = TRUE");
    if (opts.cheap) where.push("m.price < 30");
    if (opts.cat) {
      params.push(opts.cat);
      where.push(`m.category_id = $${params.length}`);
    }

    const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const simSelect = term ? `ROUND(GREATEST(word_similarity($1, m.item_name), similarity(m.item_name, $1))::numeric, 3) AS similarity` : `NULL::numeric AS similarity`;
    const orderBy = term ? `similarity DESC, m.is_available DESC, m.item_name` : `c.category_id, m.item_name`;

    return q<MenuItem>(
      `SELECT m.item_id, m.item_name, m.description, m.price, m.is_veg, m.is_available,
              m.daily_stock, m.prep_mins, m.image_url, m.category_id, c.category_name,
              ${simSelect}
       FROM menu_item m
       JOIN category c ON c.category_id = m.category_id
       ${w}
       ORDER BY ${orderBy}`,
      params,
    );
  });
}

/** Market-basket self-join: items most frequently ordered alongside itemIds. */
export function getFrequentlyOrderedTogether(itemIds: number[], limit = 3) {
  if (!itemIds.length) return Promise.resolve<MenuItem[]>([]);
  return sql<MenuItem>(
    `SELECT m.item_id, m.item_name, m.description, m.price, m.is_veg, m.is_available,
            m.daily_stock, m.prep_mins, m.image_url, m.category_id, c.category_name
     FROM order_item a
     JOIN order_item b ON b.order_id = a.order_id AND b.item_id <> a.item_id
     JOIN orders o     ON o.order_id = a.order_id AND o.status <> 'CANCELLED'
     JOIN menu_item m  ON m.item_id = b.item_id
     JOIN category c   ON c.category_id = m.category_id
     WHERE a.item_id = ANY($1::int[])
       AND b.item_id <> ALL($1::int[])
       AND m.is_available = TRUE
     GROUP BY m.item_id, c.category_name
     ORDER BY COUNT(DISTINCT b.order_id) DESC, m.item_name
     LIMIT $2`,
    [itemIds, limit],
  );
}

/** Queue-aware live ETA using active queue load + order_status_history window functions. */
export async function getOrderQueueEta(orderId: number): Promise<OrderEta | null> {
  return sqlOne<OrderEta>(
    `WITH target AS (
       SELECT order_id, order_time, status
       FROM orders WHERE order_id = $1
     ),
     ahead AS (
       SELECT COUNT(*)::int AS orders_ahead
       FROM orders o, target t
       WHERE o.status IN ('PENDING', 'PREPARING')
         AND o.order_time < t.order_time
     ),
     item_prep AS (
       SELECT COALESCE(MAX(m.prep_mins), 5)::int AS max_item_prep
       FROM order_item oi
       JOIN menu_item m ON m.item_id = oi.item_id
       WHERE oi.order_id = $1
     ),
     hist AS (
       SELECT order_id,
              new_status,
              changed_at,
              LAG(changed_at) OVER (PARTITION BY order_id ORDER BY changed_at, history_id) AS prev_at
       FROM order_status_history
     ),
     prep_avg AS (
       SELECT ROUND(AVG(EXTRACT(EPOCH FROM (changed_at - prev_at)) / 60.0)::numeric, 1) AS avg_hist_prep_mins
       FROM hist
       WHERE new_status = 'READY' AND prev_at IS NOT NULL AND changed_at > prev_at
     )
     SELECT a.orders_ahead,
            CASE
              WHEN t.status IN ('READY', 'COMPLETED', 'CANCELLED') THEN 0
              WHEN t.status = 'PREPARING' THEN GREATEST(2, ip.max_item_prep - 2)
              ELSE GREATEST(3, ip.max_item_prep + (a.orders_ahead * 2))
            END::int AS estimated_mins,
            p.avg_hist_prep_mins
     FROM target t, ahead a, item_prep ip, prep_avg p`,
    [orderId],
  );
}

/** SLA wait & prep times computed via SQL Window Functions over order_status_history. */
export async function getKitchenSlaStats(days = 7): Promise<KitchenSla> {
  const row = await sqlOne<KitchenSla>(
    `WITH transitions AS (
       SELECT h.order_id,
              h.new_status,
              h.changed_at,
              LAG(h.changed_at) OVER (PARTITION BY h.order_id ORDER BY h.changed_at, h.history_id) AS prev_at,
              LAG(h.new_status) OVER (PARTITION BY h.order_id ORDER BY h.changed_at, h.history_id) AS prev_status
       FROM order_status_history h
       JOIN orders o ON o.order_id = h.order_id
       WHERE o.order_time::DATE >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::DATE - ($1::int - 1)
         AND o.status <> 'CANCELLED'
     ),
     durations AS (
       SELECT order_id,
              new_status,
              prev_status,
              EXTRACT(EPOCH FROM (changed_at - prev_at)) / 60.0 AS mins
       FROM transitions
       WHERE prev_at IS NOT NULL AND changed_at >= prev_at
     )
     SELECT ROUND(AVG(mins) FILTER (WHERE prev_status = 'PENDING' AND new_status = 'PREPARING')::numeric, 1) AS avg_wait_mins,
            ROUND(AVG(mins) FILTER (WHERE prev_status = 'PREPARING' AND new_status = 'READY')::numeric, 1)  AS avg_prep_mins,
            ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY mins) FILTER (WHERE prev_status = 'PREPARING' AND new_status = 'READY'))::numeric, 1) AS p50_prep_mins,
            COUNT(DISTINCT order_id)::int AS sample_orders
     FROM durations`,
    [days],
  );
  return row ?? { avg_wait_mins: null, avg_prep_mins: null, p50_prep_mins: null, sample_orders: 0 };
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
    `SELECT oi.item_id, m.item_name, oi.quantity, oi.unit_price, oi.quantity * oi.unit_price AS amount, m.image_url
     FROM order_item oi JOIN menu_item m ON m.item_id = oi.item_id
     WHERE oi.order_id = $1 ORDER BY m.item_name`,
    [orderId],
  );
}
