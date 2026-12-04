import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { sqlOne } from "@/lib/db";
import { getOrder, getOrderLines } from "@/lib/data";
import { STATUS_LABEL, inr, relDateTime, time12, type OrderStatus } from "@/lib/format";
import { Flash, PayPill, StatusPill } from "@/components/ui";
import { LiveRefresh, SubmitButton } from "@/components/client";
import { markPaid, setOrderStatus } from "@/app/actions/staff";

const FLOW: OrderStatus[] = ["PENDING", "PREPARING", "READY", "COMPLETED"];
const NEXT: Partial<Record<OrderStatus, OrderStatus[]>> = {
  PENDING: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY"],
  READY: ["COMPLETED"],
};

// 16 Staff – Order Detail
export default async function StaffOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ e?: string }> }) {
  const me = await requireUser("STAFF", "ADMIN");
  const { id } = await params;
  const { e } = await searchParams;
  const o = await getOrder(Number(id) || 0);
  if (!o) notFound();
  const [lines, student] = await Promise.all([
    getOrderLines(o.order_id),
    sqlOne<{ email: string; phone: string | null }>("SELECT email, phone FROM users WHERE user_id = $1", [o.user_id]),
  ]);
  const back = `/staff/orders/${o.order_id}`;
  const idx = FLOW.indexOf(o.status);
  const options = NEXT[o.status] ?? [];
  const isStaff = me.role === "STAFF";

  return (
    <div className="max-w-[1000px]">
      <LiveRefresh tables={["orders"]} orderId={o.order_id} fallbackSeconds={20} />
      <Link href="/staff/queue" className="text-[13px] font-semibold text-brand">← Back to Order Queue</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-[26px] font-bold tracking-[-0.65px]">Order {o.token_no}</h1>
        <StatusPill status={o.status} />
      </div>
      <p className="mt-1 text-[13px] text-muted">
        Placed {relDateTime(o.order_time)} by {o.student_name} ({student?.email}{student?.phone ? `, ${student.phone}` : ""}) · Pickup: {o.pickup_time ? time12(o.pickup_time) : "ASAP"}
        {o.handled_by_name ? ` · Handled by ${o.handled_by_name}` : ""}
      </p>
      {o.special_note && (
        <div className="mt-3 rounded-[10px] bg-warn-soft px-3.5 py-2 text-[13px] font-medium text-warn">
          Kitchen note: {o.special_note}
        </div>
      )}
      {e && <div className="mt-4"><Flash error={e} /></div>}

      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-4">
          <div className="card overflow-hidden">
            <table className="grid">
              <thead>
                <tr><th>Item</th><th>Qty</th><th>Unit Price</th><th>Amount</th></tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.item_id}>
                    <td className="font-semibold">{l.item_name}</td>
                    <td>{l.quantity}</td>
                    <td>{inr(l.unit_price)}</td>
                    <td>{inr(l.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card flex items-center justify-between px-5 py-4">
            <span className="text-[15px] font-semibold">Total Amount</span>
            <span className="text-[20px] font-bold">{inr(o.total_amount)}</span>
          </div>
          <p className="text-[12px] text-muted">Unit prices are the prices at the time of ordering, so later menu price changes do not affect this order.</p>
        </div>

        <aside className="card p-5">
          <h2 className="text-[16px] font-bold">Order Status</h2>
          {o.status === "CANCELLED" ? (
            <p className="mt-4 rounded-[10px] bg-bad-soft p-3 text-[13px] text-bad">This order was cancelled.</p>
          ) : (
            <ol className="mt-4">
              {FLOW.map((s, i) => {
                const done = i < idx || o.status === "COMPLETED";
                const cur = i === idx && o.status !== "COMPLETED";
                return (
                  <li key={s} className="relative flex items-center gap-3 pb-5 last:pb-0">
                    {i < FLOW.length - 1 && <span className={`absolute left-[9px] top-5 h-full w-[2px] ${done ? "bg-ok" : "bg-line"}`} />}
                    <span className={`relative z-10 flex size-5 items-center justify-center rounded-full text-[11px] text-white ${done ? "bg-ok" : cur ? "bg-brand ring-4 ring-brand-tint" : "border-2 border-toggle bg-white"}`}>{done ? "✓" : ""}</span>
                    <span className={`flex-1 text-[14px] ${done || cur ? "font-semibold" : "text-faint"}`}>{STATUS_LABEL[s]}</span>
                    <span className="text-[12px] text-muted">{i === 0 ? time12(o.order_time) : done ? "✓" : "—"}</span>
                  </li>
                );
              })}
            </ol>
          )}

          {options.length > 0 && (
            <form action={setOrderStatus} className="mt-5 flex flex-col gap-3">
              <input type="hidden" name="order_id" value={o.order_id} />
              <input type="hidden" name="back" value={back} />
              <label className="label !mb-0" htmlFor="status">Update Status</label>
              <select id="status" name="status" className="input" defaultValue={options[0]}>
                {options.map((s) => (
                  <option key={s} value={s} disabled={s === "COMPLETED" && o.payment_status !== "PAID"}>
                    {STATUS_LABEL[s]}{s === "COMPLETED" && o.payment_status !== "PAID" ? " (mark paid first)" : ""}
                  </option>
                ))}
              </select>
              <SubmitButton className="btn btn-primary btn-md w-full">Update Status</SubmitButton>
            </form>
          )}

          <div className="mt-5 border-t border-line pt-5">
            <h2 className="text-[16px] font-bold">Payment</h2>
            <div className="mt-3 flex items-center justify-between text-[13px]"><span className="text-muted">Status</span><PayPill paid={o.payment_status === "PAID"} /></div>
            <div className="mt-2 flex items-center justify-between text-[13px]">
              <span className="text-muted">{o.payment_status === "PAID" ? "Amount received" : "Amount due"}</span>
              <span className="text-[15px] font-bold">{inr(o.total_amount)}</span>
            </div>
            {o.payment_status === "UNPAID" && o.status !== "CANCELLED" && isStaff && (
              <form action={markPaid} className="mt-4">
                <input type="hidden" name="order_id" value={o.order_id} />
                <input type="hidden" name="back" value={back} />
                <SubmitButton className="btn btn-green btn-md w-full">Mark as Paid</SubmitButton>
              </form>
            )}
            {o.status === "PENDING" && (
              <form action={setOrderStatus} className="mt-3 text-center">
                <input type="hidden" name="order_id" value={o.order_id} />
                <input type="hidden" name="status" value="CANCELLED" />
                <input type="hidden" name="back" value={back} />
                <SubmitButton className="text-[13px] font-semibold text-bad hover:underline" confirm={`Cancel order ${o.token_no}?`}>Cancel Order</SubmitButton>
              </form>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
