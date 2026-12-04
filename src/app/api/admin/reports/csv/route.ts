import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { sql } from "@/lib/db";
import { addDays, todayISO } from "@/lib/format";

export const dynamic = "force-dynamic";

function escCsv(val: unknown) {
  const s = String(val ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(headers: string[], rows: unknown[][]) {
  return [headers.map(escCsv).join(","), ...rows.map((r) => r.map(escCsv).join(","))].join("\r\n");
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const daysParam = Number(searchParams.get("days"));
  const days = [7, 14, 30].includes(daysParam) ? daysParam : 7;
  const tab = searchParams.get("tab") ?? "daily";

  const to = todayISO();
  const from = addDays(to, -(days - 1));

  let csv = "";
  if (tab === "items") {
    const rows = await sql<{ item_name: string; category_name: string; qty: number; orders: number; revenue: number }>(
      `SELECT m.item_name, c.category_name, SUM(oi.quantity) AS qty, COUNT(DISTINCT o.order_id) AS orders, SUM(oi.quantity * oi.unit_price) AS revenue
       FROM order_item oi
       JOIN orders o ON o.order_id = oi.order_id
       JOIN menu_item m ON m.item_id = oi.item_id
       JOIN category c ON c.category_id = m.category_id
       WHERE o.status <> 'CANCELLED' AND o.order_time::date BETWEEN $1 AND $2
       GROUP BY m.item_id, m.item_name, c.category_name ORDER BY qty DESC, revenue DESC`,
      [from, to],
    );
    csv = toCsv(
      ["Item", "Category", "Qty Sold", "Orders", "Revenue (INR)"],
      rows.map((r) => [r.item_name, r.category_name, r.qty, r.orders, r.revenue]),
    );
  } else if (tab === "categories") {
    const rows = await sql<{ category_name: string; qty: number; revenue: number }>(
      `SELECT c.category_name, COALESCE(SUM(oi.quantity), 0) AS qty, COALESCE(SUM(oi.quantity * oi.unit_price), 0) AS revenue
       FROM category c
       LEFT JOIN menu_item m ON m.category_id = c.category_id
       LEFT JOIN order_item oi ON oi.item_id = m.item_id
         AND oi.order_id IN (SELECT order_id FROM orders WHERE status <> 'CANCELLED' AND order_time::date BETWEEN $1 AND $2)
       GROUP BY c.category_id, c.category_name ORDER BY revenue DESC`,
      [from, to],
    );
    csv = toCsv(
      ["Category", "Qty Sold", "Revenue (INR)"],
      rows.map((r) => [r.category_name, r.qty, r.revenue]),
    );
  } else if (tab === "hours") {
    const rows = await sql<{ hr: number; orders: number; revenue: number }>(
      `SELECT g.hr::int AS hr,
              COUNT(s.order_id)::int AS orders,
              COALESCE(SUM(s.total_amount), 0)::numeric AS revenue
       FROM generate_series(8, 17) AS g(hr)
       LEFT JOIN order_summary s
         ON EXTRACT(HOUR FROM s.order_time)::int = g.hr
        AND s.status <> 'CANCELLED'
        AND s.order_time::date BETWEEN $1 AND $2
       GROUP BY g.hr ORDER BY g.hr`,
      [from, to],
    );
    csv = toCsv(
      ["Hour", "Orders", "Revenue (INR)"],
      rows.map((r) => [`${r.hr}:00`, r.orders, r.revenue]),
    );
  } else if (tab === "staff") {
    const rows = await sql<{ staff_name: string; role: string; handled: number; completed: number; revenue: number }>(
      `SELECT u.first_name || ' ' || u.last_name AS staff_name, u.role,
              COUNT(s.order_id)::int AS handled,
              COUNT(s.order_id) FILTER (WHERE s.status = 'COMPLETED')::int AS completed,
              COALESCE(SUM(s.total_amount) FILTER (WHERE s.status <> 'CANCELLED'), 0)::numeric AS revenue
       FROM users u
       LEFT JOIN order_summary s ON s.handled_by = u.user_id AND s.order_time::date BETWEEN $1 AND $2
       WHERE u.role IN ('STAFF', 'ADMIN')
       GROUP BY u.user_id, u.first_name, u.last_name, u.role ORDER BY handled DESC`,
      [from, to],
    );
    csv = toCsv(
      ["Staff", "Role", "Orders Handled", "Completed", "Revenue (INR)"],
      rows.map((r) => [r.staff_name, r.role, r.handled, r.completed, r.revenue]),
    );
  } else if (tab === "cancelled") {
    const rows = await sql<{ token_no: string; student_name: string; order_time: string; total_amount: number }>(
      `SELECT token_no, student_name, order_time, total_amount FROM order_summary
       WHERE status = 'CANCELLED' AND order_time::date BETWEEN $1 AND $2 ORDER BY order_time DESC`,
      [from, to],
    );
    csv = toCsv(
      ["Token", "Student", "Order Time", "Amount (INR)"],
      rows.map((r) => [r.token_no, r.student_name, r.order_time, r.total_amount]),
    );
  } else {
    const rows = await sql<{ d: string; orders: number; revenue: number; cancelled: number }>(
      `SELECT g.d::date::text AS d,
              COALESCE(mv.total_orders, 0) AS orders,
              COALESCE(mv.revenue, 0) AS revenue,
              COALESCE(mv.cancelled_orders, 0) AS cancelled
       FROM generate_series($1::date, $2::date, INTERVAL '1 day') AS g(d)
       LEFT JOIN mv_daily_analytics mv ON mv.sale_date = g.d::date
       ORDER BY g.d DESC`,
      [from, to],
    );
    csv = toCsv(
      ["Date", "Orders", "Revenue (INR)", "Avg Order (INR)", "Cancelled"],
      rows.map((r) => [r.d, r.orders, r.revenue, r.orders ? Math.round(r.revenue / r.orders) : 0, r.cancelled]),
    );
  }

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="canteen-report-${tab}-${days}d.csv"`,
    },
  });
}
