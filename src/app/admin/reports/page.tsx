import Link from "next/link";
import { sql, sqlOne } from "@/lib/db";
import { getKitchenSlaStats } from "@/lib/data";
import { refreshAnalyticsView } from "@/app/actions/admin";
import { addDays, dayTick, inr, shortDate, todayISO, weekdayDate } from "@/lib/format";
import { Flash, StatCard } from "@/components/ui";
import { PageTitle } from "@/components/shells";
import { SubmitButton } from "@/components/client";
import PrintButton from "./print-button";

const TABS = [
  { k: "daily", t: "Daily Sales" },
  { k: "items", t: "Item-wise" },
  { k: "categories", t: "Category-wise" },
  { k: "hours", t: "Peak Hours" },
  { k: "staff", t: "Staff Workload" },
  { k: "cancelled", t: "Cancelled Orders" },
];
const RANGES = [7, 14, 30];

type Totals = { orders: number; revenue: number; cancelled: number };

function change(now: number, before: number) {
  if (!before) return now ? "No data for previous period" : "—";
  const p = Math.round(((now - before) / before) * 100);
  return `${p >= 0 ? "+" : ""}${p}% vs previous period`;
}

function fmtHour(h: number) {
  const h12 = h % 12 || 12;
  return `${h12}:00 ${h < 12 ? "AM" : "PM"}`;
}

// 24 Admin – Reports (UC17 / FR15): materialized analytics, SLA window functions, staff workload & peak hours
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; tab?: string; ok?: string; e?: string }>;
}) {
  const sp = await searchParams;
  const days = RANGES.includes(Number(sp.days)) ? Number(sp.days) : 7;
  const tab = TABS.some((t) => t.k === sp.tab) ? sp.tab! : "daily";
  const to = todayISO();
  const from = addDays(to, -(days - 1));
  const prevFrom = addDays(from, -days);
  const prevTo = addDays(from, -1);

  const totalsSql = `
    SELECT COALESCE(SUM(total_orders), 0)::int     AS orders,
           COALESCE(SUM(revenue), 0)::numeric      AS revenue,
           COALESCE(SUM(cancelled_orders), 0)::int AS cancelled
    FROM mv_daily_analytics WHERE sale_date BETWEEN $1 AND $2`;

  const [cur, prev, daily, sla] = await Promise.all([
    sqlOne<Totals>(totalsSql, [from, to]),
    sqlOne<Totals>(totalsSql, [prevFrom, prevTo]),
    sql<{ d: string; orders: number; revenue: number; cancelled: number }>(
      `SELECT g.d::date::text AS d,
              COALESCE(mv.total_orders, 0)     AS orders,
              COALESCE(mv.revenue, 0)          AS revenue,
              COALESCE(mv.cancelled_orders, 0) AS cancelled
       FROM generate_series($1::date, $2::date, INTERVAL '1 day') AS g(d)
       LEFT JOIN mv_daily_analytics mv ON mv.sale_date = g.d::date
       ORDER BY g.d`,
      [from, to],
    ),
    getKitchenSlaStats(days),
  ]);

  const c = cur ?? { orders: 0, revenue: 0, cancelled: 0 };
  const p = prev ?? { orders: 0, revenue: 0, cancelled: 0 };
  const aov = c.orders ? c.revenue / c.orders : 0;
  const paov = p.orders ? p.revenue / p.orders : 0;
  const maxRev = Math.max(1, ...daily.map((d) => d.revenue));
  const bestDay = daily.reduce((b, d) => (d.revenue > b.revenue ? d : b), daily[0]);

  let table: React.ReactNode;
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
    table = (
      <table className="grid min-w-[640px]">
        <thead><tr><th>#</th><th>Item</th><th>Category</th><th>Qty Sold</th><th>Orders</th><th>Revenue</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.item_name}><td className="text-muted">{i + 1}</td><td className="font-semibold">{r.item_name}</td><td>{r.category_name}</td><td>{r.qty}</td><td>{r.orders}</td><td>{inr(r.revenue)}</td></tr>
          ))}
        </tbody>
      </table>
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
    const tot = rows.reduce((s, r) => s + r.revenue, 0) || 1;
    table = (
      <table className="grid min-w-[640px]">
        <thead><tr><th>Category</th><th>Qty Sold</th><th>Revenue</th><th>Share</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.category_name}>
              <td className="font-semibold">{r.category_name}</td><td>{r.qty}</td><td>{inr(r.revenue)}</td>
              <td>
                <div className="flex items-center gap-2">
                  <div className="h-[6px] w-28 rounded-full bg-lane"><div className="h-full rounded-full bg-brand" style={{ width: `${(r.revenue / tot) * 100}%` }} /></div>
                  <span className="text-[12px] text-muted">{Math.round((r.revenue / tot) * 100)}%</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
       GROUP BY g.hr
       ORDER BY g.hr`,
      [from, to],
    );
    const maxOrders = Math.max(1, ...rows.map((r) => r.orders));
    table = (
      <table className="grid min-w-[640px]">
        <thead><tr><th>Hour Window</th><th>Orders</th><th>Revenue</th><th>Demand Intensity</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.hr}>
              <td className="font-semibold">{fmtHour(r.hr)}</td>
              <td>{r.orders}</td>
              <td>{inr(r.revenue)}</td>
              <td>
                <div className="flex items-center gap-2">
                  <div className="h-[7px] w-36 rounded-full bg-lane">
                    <div
                      className={`h-full rounded-full ${r.orders === maxOrders && r.orders > 0 ? "bg-brand" : "bg-[#f0a98a]"}`}
                      style={{ width: `${(r.orders / maxOrders) * 100}%` }}
                    />
                  </div>
                  <span className="text-[12px] text-muted">{r.orders === maxOrders && r.orders > 0 ? "Peak" : ""}</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (tab === "staff") {
    const rows = await sql<{
      staff_name: string;
      role: string;
      handled: number;
      completed: number;
      revenue: number;
      avg_prep: number | null;
    }>(
      `WITH prep AS (
         SELECT h.order_id,
                EXTRACT(EPOCH FROM (
                  MAX(h.changed_at) FILTER (WHERE h.new_status = 'READY') -
                  MIN(h.changed_at) FILTER (WHERE h.new_status = 'PREPARING')
                )) / 60.0 AS prep_mins
         FROM order_status_history h
         GROUP BY h.order_id
       )
       SELECT u.first_name || ' ' || u.last_name AS staff_name,
              u.role,
              COUNT(s.order_id)::int AS handled,
              COUNT(s.order_id) FILTER (WHERE s.status = 'COMPLETED')::int AS completed,
              COALESCE(SUM(s.total_amount) FILTER (WHERE s.status <> 'CANCELLED'), 0)::numeric AS revenue,
              ROUND(AVG(p.prep_mins) FILTER (WHERE p.prep_mins >= 0)::numeric, 1) AS avg_prep
       FROM users u
       LEFT JOIN order_summary s
         ON s.handled_by = u.user_id
        AND s.order_time::date BETWEEN $1 AND $2
       LEFT JOIN prep p ON p.order_id = s.order_id
       WHERE u.role IN ('STAFF', 'ADMIN')
       GROUP BY u.user_id, u.first_name, u.last_name, u.role
       ORDER BY handled DESC, staff_name`,
      [from, to],
    );
    table = (
      <table className="grid min-w-[640px]">
        <thead><tr><th>Staff / Admin</th><th>Role</th><th>Handled</th><th>Completed</th><th>Revenue</th><th>Avg Prep Time</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.staff_name}>
              <td className="font-semibold">{r.staff_name}</td>
              <td className="text-muted">{r.role}</td>
              <td>{r.handled}</td>
              <td>{r.completed}</td>
              <td>{inr(r.revenue)}</td>
              <td>{r.avg_prep !== null ? `${r.avg_prep} min` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (tab === "cancelled") {
    const rows = await sql<{ order_id: number; token_no: string; student_name: string; order_time: string; total_amount: number }>(
      `SELECT order_id, token_no, student_name, order_time, total_amount FROM order_summary
       WHERE status = 'CANCELLED' AND order_time::date BETWEEN $1 AND $2 ORDER BY order_time DESC`,
      [from, to],
    );
    table = (
      <table className="grid min-w-[640px]">
        <thead><tr><th>Token</th><th>Student</th><th>Date</th><th>Amount</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-muted">No cancelled orders in this period.</td></tr>}
          {rows.map((r) => (
            <tr key={r.order_id}>
              <td className="font-bold"><Link href={`/staff/orders/${r.order_id}`} className="hover:text-brand">{r.token_no}</Link></td>
              <td>{r.student_name}</td><td>{weekdayDate(r.order_time)}</td><td>{inr(r.total_amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else {
    table = (
      <table className="grid min-w-[640px]">
        <thead><tr><th>Date</th><th>Orders</th><th>Revenue</th><th>Avg. Order</th><th>Cancelled</th></tr></thead>
        <tbody>
          {[...daily].sort((a, b) => b.revenue - a.revenue).map((d) => (
            <tr key={d.d}>
              <td className="font-semibold">{weekdayDate(d.d)}</td><td>{d.orders}</td><td>{inr(d.revenue)}</td>
              <td>{inr(d.orders ? Math.round(d.revenue / d.orders) : 0)}</td><td>{d.cancelled}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  const link = (over: { days?: number; tab?: string }) => `/admin/reports?days=${over.days ?? days}&tab=${over.tab ?? tab}`;

  return (
    <>
      <PageTitle title="Reports" subtitle={`Materialized sales & SLA insights · ${shortDate(from)} – ${shortDate(to)} ${to.slice(0, 4)}`}>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {RANGES.map((r) => (
            <Link key={r} href={link({ days: r })} className={`rounded-[10px] px-3 py-2 text-[13px] font-semibold ${r === days ? "bg-ink text-white" : "border border-line bg-white text-muted"}`}>
              Last {r} days
            </Link>
          ))}
          <form action={refreshAnalyticsView}>
            <SubmitButton className="btn btn-ghost btn-md" pendingText="Refreshing…">Refresh MV</SubmitButton>
          </form>
          <a href={`/api/admin/reports/csv?days=${days}&tab=${tab}`} className="btn btn-ghost btn-md">Export CSV</a>
          <PrintButton />
        </div>
      </PageTitle>

      {(sp.ok || sp.e) && <div className="mb-4"><Flash ok={sp.ok} error={sp.e} /></div>}

      <nav className="mb-5 flex flex-wrap gap-6 border-b border-line print:hidden">
        {TABS.map((t) => (
          <Link key={t.k} href={link({ tab: t.k })} className={`-mb-px border-b-2 pb-3 text-[14px] font-semibold ${tab === t.k ? "border-brand text-brand" : "border-transparent text-muted"}`}>
            {t.t}
          </Link>
        ))}
      </nav>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Total Revenue" value={inr(c.revenue)} note={change(c.revenue, p.revenue)} tone={c.revenue >= p.revenue ? "ok" : "bad"} />
        <StatCard label="Total Orders" value={c.orders.toLocaleString("en-IN")} note={change(c.orders, p.orders)} tone={c.orders >= p.orders ? "ok" : "bad"} />
        <StatCard label="Avg. Order Value" value={inr(Math.round(aov))} note={change(aov, paov)} tone={aov >= paov ? "ok" : "bad"} />
        <StatCard
          label="Kitchen Prep SLA"
          value={sla.avg_prep_mins !== null ? `${sla.avg_prep_mins}m` : "—"}
          note={sla.avg_wait_mins !== null ? `Wait ${sla.avg_wait_mins}m · Median ${sla.p50_prep_mins ?? "—"}m` : "Window fn on history"}
          tone="muted"
        />
        <StatCard label="Cancelled" value={String(c.cancelled)} note={`${c.orders + c.cancelled ? ((c.cancelled / (c.orders + c.cancelled)) * 100).toFixed(1) : "0"}% of orders`} tone="muted" />
      </div>

      <section className="card mt-5 p-5">
        <h2 className="text-[16px] font-bold">Daily Revenue (₹)</h2>
        <div className="mt-6 flex h-[200px] items-end gap-2 border-b border-line" role="img" aria-label="Bar chart of daily revenue">
          {daily.map((d) => (
            <div key={d.d} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              {days <= 14 && <span className="text-[10px] text-muted">{d.revenue ? inr(d.revenue) : ""}</span>}
              <div
                className={`w-full max-w-[56px] rounded-t-[4px] ${d === bestDay && d.revenue > 0 ? "bg-brand" : "bg-[#f0a98a]"}`}
                style={{ height: `${(d.revenue / maxRev) * 85}%`, minHeight: d.revenue ? 4 : 2 }}
                title={`${weekdayDate(d.d)}: ${inr(d.revenue)}`}
              />
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          {daily.map((d, i) => (
            <span key={d.d} className="flex-1 text-center text-[11px] text-muted">{days <= 14 || i % 5 === 0 ? dayTick(d.d) : ""}</span>
          ))}
        </div>
      </section>

      <div className="card mt-5 overflow-x-auto">{table}</div>
    </>
  );
}
