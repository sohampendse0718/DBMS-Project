import Link from "next/link";
import { sql, sqlOne } from "@/lib/db";
import { ORDER_SELECT, type OrderRow } from "@/lib/data";
import { addDays, inr, longDate, todayISO } from "@/lib/format";
import { StatCard, StatusPill } from "@/components/ui";
import { PageTitle } from "@/components/shells";

const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16];
const hourLabel = (h: number, i: number) => (i === 0 ? "8 AM" : h === 13 ? "1 PM" : String(h % 12 || 12));

function pct(now: number, before: number) {
  if (!before) return now ? "New today" : "No change";
  const p = Math.round(((now - before) / before) * 100);
  return `${p >= 0 ? "+" : ""}${p}%`;
}

// 20 Admin – Dashboard
export default async function AdminDashboard() {
  const today = todayISO();
  const lastWeek = addDays(today, -7);

  const [users, newUsers, t, lw, menu, hourly, top, recent] = await Promise.all([
    sqlOne<{ n: number }>("SELECT COUNT(*) AS n FROM users"),
    sqlOne<{ n: number }>(
      "SELECT COUNT(DISTINCT o.user_id) AS n FROM orders o WHERE o.order_time::date > $1::date - 7",
      [today],
    ),
    sqlOne<{ orders: number; revenue: number }>(
      "SELECT COUNT(*) AS orders, COALESCE(SUM(total_amount),0) AS revenue FROM order_summary WHERE order_time::date = $1 AND status <> 'CANCELLED'",
      [today],
    ),
    sqlOne<{ orders: number; revenue: number }>(
      "SELECT COUNT(*) AS orders, COALESCE(SUM(total_amount),0) AS revenue FROM order_summary WHERE order_time::date = $1 AND status <> 'CANCELLED'",
      [lastWeek],
    ),
    sqlOne<{ total: number; available: number }>("SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE is_available) AS available FROM menu_item"),
    sql<{ h: number; n: number }>(
      `SELECT EXTRACT(HOUR FROM order_time)::int AS h, COUNT(*) AS n FROM orders
       WHERE order_time::date = $1 AND status <> 'CANCELLED' GROUP BY 1`,
      [today],
    ),
    sql<{ item_name: string; total_qty: number }>("SELECT item_name, total_qty FROM popular_items WHERE total_qty > 0 ORDER BY total_qty DESC LIMIT 5"),
    sql<OrderRow>(`${ORDER_SELECT} ORDER BY s.order_time DESC LIMIT 6`),
  ]);

  const byHour = new Map(hourly.map((r) => [r.h, r.n]));
  const counts = HOURS.map((h) => byHour.get(h) ?? 0);
  const maxCount = Math.max(1, ...counts);
  const peak = counts.indexOf(Math.max(...counts));
  const maxQty = Math.max(1, ...top.map((x) => x.total_qty));

  return (
    <>
      <PageTitle title="Dashboard" subtitle={`Overview for ${longDate(today)}`} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Users" value={(users?.n ?? 0).toLocaleString("en-IN")} note={`${newUsers?.n ?? 0} ordered this week`} />
        <StatCard label="Orders Today" value={String(t?.orders ?? 0)} note={`${pct(t?.orders ?? 0, lw?.orders ?? 0)} vs last week`} tone={(t?.orders ?? 0) >= (lw?.orders ?? 0) ? "ok" : "bad"} />
        <StatCard label="Revenue Today" value={inr(t?.revenue ?? 0)} note={`${pct(t?.revenue ?? 0, lw?.revenue ?? 0)} vs last week`} tone={(t?.revenue ?? 0) >= (lw?.revenue ?? 0) ? "ok" : "bad"} />
        <StatCard
          label="Active Menu Items"
          value={`${menu?.available ?? 0} / ${menu?.total ?? 0}`}
          note={`${(menu?.total ?? 0) - (menu?.available ?? 0)} out of stock`}
          tone={(menu?.total ?? 0) - (menu?.available ?? 0) ? "warn" : "ok"}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_360px]">
        <section className="card p-5">
          <h2 className="text-[16px] font-bold">Orders per Hour</h2>
          <p className="text-[12px] text-muted">Today · peaks during short break and lunch</p>
          <div className="mt-6 flex h-[240px] items-end gap-3 border-b border-line px-2" role="img" aria-label="Bar chart of orders per hour today">
            {counts.map((n, i) => (
              <div key={HOURS[i]} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[11px] text-muted">{n || ""}</span>
                <div
                  className={`w-full max-w-[44px] rounded-t-[4px] ${i === peak && n > 0 ? "bg-brand" : "bg-[#f0a98a]"}`}
                  style={{ height: `${(n / maxCount) * 85}%`, minHeight: n ? 6 : 2 }}
                  title={`${n} orders`}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-3 px-2">
            {HOURS.map((h, i) => <span key={h} className="flex-1 text-center text-[11px] text-muted">{hourLabel(h, i)}</span>)}
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-[16px] font-bold">Top Selling Items</h2>
          <ol className="mt-4 flex flex-col gap-4">
            {top.length === 0 && <li className="text-[13px] text-muted">No orders yet.</li>}
            {top.map((x, i) => (
              <li key={x.item_name} className="flex gap-4">
                <span className="w-3 text-[13px] font-bold text-brand">{i + 1}</span>
                <div className="flex-1">
                  <div className="flex justify-between text-[13px]">
                    <span className="font-semibold">{x.item_name}</span>
                    <span className="text-[12px] text-muted">{x.total_qty} sold</span>
                  </div>
                  <div className="mt-1.5 h-[5px] rounded-full bg-lane">
                    <div className={`h-full rounded-full ${i === 0 ? "bg-brand" : "bg-[#f0a98a]"}`} style={{ width: `${(x.total_qty / maxQty) * 100}%` }} />
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <div className="mt-6 flex items-center justify-between">
        <h2 className="text-[16px] font-bold">Recent Orders</h2>
        <Link href="/staff/queue" className="text-[13px] font-semibold text-brand">Open order queue →</Link>
      </div>
      <div className="card mt-3 overflow-x-auto">
        <table className="grid min-w-[640px]">
          <thead><tr><th>Token</th><th>Student</th><th>Items</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>
            {recent.map((o) => (
              <tr key={o.order_id}>
                <td className="font-bold"><Link href={`/staff/orders/${o.order_id}`} className="hover:text-brand">{o.token_no}</Link></td>
                <td>{o.student_name}</td>
                <td className="max-w-[320px] truncate">{o.items_text}</td>
                <td>{inr(o.total_amount)}</td>
                <td><StatusPill status={o.status} short /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
