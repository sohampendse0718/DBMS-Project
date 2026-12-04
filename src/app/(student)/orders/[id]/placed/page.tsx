import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getOrder, getOrderQueueEta } from "@/lib/data";
import { inr, time12 } from "@/lib/format";
import ClearCart from "./clear-cart";
import QrTokenPass from "@/components/qr-token";

function plusMinutes(ts: string, mins: number) {
  const d = new Date(ts.replace(" ", "T") + "Z");
  d.setUTCMinutes(d.getUTCMinutes() + mins);
  return d.toISOString().replace("T", " ").slice(0, 19);
}

// 09 Order Placed – Token
export default async function PlacedPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser("STUDENT");
  const { id } = await params;
  const o = await getOrder(Number(id) || 0);
  if (!o || o.user_id !== me.user_id) notFound();
  const eta = await getOrderQueueEta(o.order_id);
  const ready = o.pickup_time ?? plusMinutes(o.order_time, eta?.estimated_mins ?? 10);

  return (
    <div className="flex min-h-screen flex-col px-5 pb-8 pt-16">
      <ClearCart />
      <div className="flex flex-col items-center text-center">
        <span className="flex size-[120px] items-center justify-center rounded-full bg-ok-soft">
          <span className="flex size-[76px] items-center justify-center rounded-full bg-ok text-[36px] text-white">✓</span>
        </span>
        <h1 className="mt-6 text-[26px] font-bold tracking-[-0.6px]">Order Placed!</h1>
        <p className="mt-1 text-[14px] text-muted">Show this token at the counter to collect</p>
      </div>

      <div className="mt-7 flex flex-col items-center rounded-[18px] border-[1.5px] border-dashed border-brand bg-brand-soft px-5 py-6 text-center">
        <p className="text-[12px] font-bold tracking-wide text-brand">YOUR TOKEN</p>
        <p className="mt-1 text-[56px] font-bold leading-none tracking-[-1px] text-brand">{o.token_no}</p>
        <div className="mt-4">
          <QrTokenPass tokenNo={o.token_no} orderId={o.order_id} />
        </div>
        <p className="mt-3 text-[12px] text-muted">Order #{o.order_id} · {time12(o.order_time)}</p>
      </div>

      <dl className="mt-5 flex flex-col gap-3 rounded-[14px] bg-lane p-4 text-[13px]">
        <div className="flex justify-between"><dt className="text-muted">{o.pickup_time ? "Pickup time" : "Estimated ready"}</dt><dd className="font-bold">{time12(ready)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Amount to pay</dt><dd className="font-bold">{inr(o.total_amount)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Payment</dt><dd className="font-bold">Pay at Counter</dd></div>
      </dl>

      <div className="mt-auto flex flex-col gap-3 pt-8">
        <Link href={`/orders/${o.order_id}`} className="btn btn-primary w-full">Track Order</Link>
        <Link href="/menu" className="btn btn-outline w-full">Back to Menu</Link>
      </div>
    </div>
  );
}
