import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getOrder, getOrderQueueEta } from "@/lib/data";
import { inr, time12 } from "@/lib/format";
import { StatusPill } from "@/components/ui";
import { BottomNav, MobileHeader } from "@/components/shells";
import { LiveRefresh } from "@/components/client";

const ORDER = ["PENDING", "PREPARING", "READY", "COMPLETED"];

// 10 Order Status (UC07 / FR7) — real-time push via PostgreSQL LISTEN/NOTIFY
export default async function OrderStatusPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser("STUDENT");
  const { id } = await params;
  const o = await getOrder(Number(id) || 0);
  if (!o || o.user_id !== me.user_id) notFound();
  const idx = ORDER.indexOf(o.status); // -1 when cancelled
  const eta = idx >= 0 && idx < 2 ? await getOrderQueueEta(o.order_id) : null;
  const steps = [
    { title: "Order Placed", sub: time12(o.order_time), done: true },
    { title: "Accepted by Canteen", sub: idx >= 1 ? "The kitchen has your order" : "Waiting for the canteen to accept", done: idx >= 1, current: idx === 0 },
    { title: "Preparing", sub: idx === 1 ? "Your food is being prepared" : idx > 1 ? "Done" : "", done: idx >= 2, current: idx === 1 },
    { title: "Ready for Pickup", sub: idx === 2 ? "Show your token at the counter" : idx > 2 ? "Collected" : "We will notify you", done: idx >= 3, current: idx === 2 },
    { title: "Collected & Paid", sub: idx === 3 ? "Enjoy your meal!" : `Pay ${inr(o.total_amount)} at the counter`, done: idx === 3, current: false },
  ];

  return (
    <div className="pb-28">
      {idx >= 0 && idx < 3 && <LiveRefresh tables={["orders"]} orderId={o.order_id} fallbackSeconds={15} />}
      <MobileHeader title="Order Status" back="/orders" />

      <div className="card mx-5 flex items-center justify-between p-4">
        <div>
          <p className="text-[12px] text-muted">Token</p>
          <p className="text-[28px] font-bold tracking-[-0.5px] text-brand">{o.token_no}</p>
        </div>
        <div className="text-right">
          <StatusPill status={o.status} />
          {eta && (
            <p className="mt-1.5 text-[11px] font-semibold text-muted">
              ~{eta.estimated_mins} min · {eta.orders_ahead === 0 ? "Next up" : `${eta.orders_ahead} ahead`}
            </p>
          )}
        </div>
      </div>

      {o.status === "CANCELLED" ? (
        <div className="mx-5 mt-5 rounded-[14px] bg-bad-soft p-4 text-[14px] text-bad">This order was cancelled.</div>
      ) : (
        <ol className="mx-5 mt-6">
          {steps.map((s, i) => {
            const last = i === steps.length - 1;
            return (
              <li key={s.title} className="relative flex gap-4 pb-7">
                {!last && <span className={`absolute left-[11px] top-6 h-full w-[2px] ${s.done ? "bg-ok" : "bg-line"}`} />}
                <span
                  className={`relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white ${
                    s.done ? "bg-ok" : s.current ? "bg-brand ring-4 ring-brand-tint" : "border-2 border-toggle bg-bg"
                  }`}
                >
                  {s.done ? "✓" : ""}
                </span>
                <div>
                  <p className={`text-[15px] font-semibold ${s.done || s.current ? "" : "text-faint"}`}>{s.title}</p>
                  {s.sub && <p className={`text-[12px] ${s.current ? "text-brand" : "text-muted"}`}>{s.sub}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <Link href={`/orders/${o.order_id}/details`} className="card mx-5 block p-4 hover:border-brand">
        <p className="text-[14px] font-semibold">Items</p>
        <p className="mt-1 text-[13px] text-muted">{o.items_text}</p>
        <p className="mt-3 text-[14px] font-bold">Total {inr(o.total_amount)} · Pay at Counter</p>
        <p className="mt-2 text-[12px] font-semibold text-brand">View details →</p>
      </Link>
      <p className="mt-4 text-center text-[12px] text-muted">Orders can only be cancelled while Pending</p>
      <BottomNav />
    </div>
  );
}
