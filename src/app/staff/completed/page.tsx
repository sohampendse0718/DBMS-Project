import Link from "next/link";
import { sql, sqlOne } from "@/lib/db";
import { ORDER_SELECT, type OrderRow } from "@/lib/data";
import { addDays, inr, mediumDate, time12, todayISO } from "@/lib/format";
import { PayPill, StatCard, StatusPill } from "@/components/ui";
import { PageTitle } from "@/components/shells";

// 19 Staff – Completed Orders (served / closed orders for one day)
export default async function CompletedPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const sp = await searchParams;
  const today = todayISO();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;
  const prev = addDays(date, -1);

  const [orders, stats, prevStats, unpaid] = await Promise.all([
    sql<OrderRow>(`${ORDER_SELECT} WHERE s.order_time::date = $1 AND s.status IN ('COMPLETED','CANCELLED') ORDER BY s.order_time DESC`, [date]),
    sqlOne<{ n: number; collected: number }>(
      `SELECT COUNT(*) AS n, COALESCE(SUM(total_amount), 0) AS collected
       FROM order_summary WHERE order_time::date = $1 AND status = 'COMPLETED'`,
      [date],
    ),
    sqlOne<{ n: number }>("SELECT COUNT(*) AS n FROM orders WHERE order_time::date = $1 AND status = 'COMPLETED'", [prev]),
    sqlOne<{ n: number }>(
      "SELECT COUNT(*) AS n FROM orders WHERE order_time::date = $1 AND payment_status = 'UNPAID' AND status IN ('PENDING','PREPARING','READY')",
      [date],
    ),
  ]);
  const diff = (stats?.n ?? 0) - (prevStats?.n ?? 0);

  return (
    <>
      <PageTitle title="Completed Orders" subtitle={`Orders served${date === today ? " today" : ""} · ${mediumDate(date)}`}>
        <form action="/staff/completed" className="flex items-center gap-2">
          <input type="date" name="date" defaultValue={date} max={today} aria-label="Date" className="input !h-[42px] !w-[170px] !rounded-[10px]" />
          <button className="btn btn-ghost btn-md">Show</button>
          {date !== today && <Link href="/staff/completed" className="text-[13px] font-semibold text-brand">Today</Link>}
        </form>
      </PageTitle>

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Orders Completed" value={String(stats?.n ?? 0)} note={`${diff >= 0 ? "+" : ""}${diff} vs previous day`} tone={diff >= 0 ? "ok" : "bad"} />
        <StatCard label="Collected at Counter" value={inr(stats?.collected ?? 0)} note="Cash / UPI at counter" tone="muted" />
        <StatCard label="Unpaid Active Orders" value={String(unpaid?.n ?? 0)} note={unpaid?.n ? "Needs follow-up" : "All clear"} tone={unpaid?.n ? "warn" : "ok"} />
      </div>

      <div className="card mt-5 overflow-x-auto">
        <table className="grid min-w-[760px]">
          <thead>
            <tr><th>Token</th><th>Student</th><th>Items</th><th>Amount</th><th>Time</th><th>Status</th><th>Payment</th></tr>
          </thead>
          <tbody>
            {orders.length === 0 && <tr><td colSpan={7} className="py-10 text-center text-muted">No completed orders on this day.</td></tr>}
            {orders.map((o) => (
              <tr key={o.order_id}>
                <td><Link href={`/staff/orders/${o.order_id}`} className="font-bold hover:text-brand">{o.token_no}</Link></td>
                <td>{o.student_name}</td>
                <td className="max-w-[280px] truncate">{o.items_text}</td>
                <td>{inr(o.total_amount)}</td>
                <td>{time12(o.order_time)}</td>
                <td><StatusPill status={o.status} /></td>
                <td><PayPill paid={o.payment_status === "PAID"} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
