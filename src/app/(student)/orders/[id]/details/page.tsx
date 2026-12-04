import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getOrder, getOrderLines } from "@/lib/data";
import { inr, relDateTime, time12 } from "@/lib/format";
import { Flash, FoodThumb, StatusPill } from "@/components/ui";
import { MobileHeader } from "@/components/shells";
import { SubmitButton } from "@/components/client";
import QrTokenPass from "@/components/qr-token";
import ReorderButton from "@/components/reorder-button";
import { cancelOrder } from "@/app/actions/student";

// 12 Order Details + 13 Cancel Order – Confirm (UC09 / FR9)
export default async function OrderDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ confirm?: string; e?: string; ok?: string }>;
}) {
  const me = await requireUser("STUDENT");
  const { id } = await params;
  const sp = await searchParams;
  const o = await getOrder(Number(id) || 0);
  if (!o || o.user_id !== me.user_id) notFound();
  const lines = await getOrderLines(o.order_id);
  const canCancel = o.status === "PENDING";

  return (
    <div className="pb-10">
      <MobileHeader title="Order Details" back={`/orders/${o.order_id}`} />
      <div className="flex flex-col gap-4 px-5">
        <Flash error={sp.e} ok={sp.ok === "cancelled" ? "Your order was cancelled." : undefined} />

        <div className="card flex items-center justify-between gap-3 p-4">
          <div>
            <p className="text-[12px] text-muted">Token</p>
            <p className="text-[28px] font-bold text-brand">{o.token_no}</p>
            <div className="mt-2"><StatusPill status={o.status} /></div>
            <p className="mt-2 text-[12px] text-muted">{relDateTime(o.order_time)}</p>
          </div>
          <QrTokenPass tokenNo={o.token_no} orderId={o.order_id} />
        </div>

        <section className="card p-4">
          <h2 className="text-[15px] font-bold">Items</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {lines.map((l) => (
              <li key={l.item_id} className="flex items-center gap-3">
                <FoodThumb name={l.item_name} size={44} radius={8} />
                <span className="flex-1 text-[14px] font-medium">{l.item_name}</span>
                <span className="text-[13px] text-muted">× {l.quantity}</span>
                <span className="w-14 text-right text-[14px] font-semibold">{inr(l.amount)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 flex flex-col gap-2 border-t border-line pt-3 text-[13px]">
            <div className="flex justify-between"><dt className="text-muted">Pickup time</dt><dd>{o.pickup_time ? time12(o.pickup_time) : "ASAP"}</dd></div>
            {o.special_note && <div className="flex justify-between gap-4"><dt className="text-muted">Kitchen note</dt><dd className="text-right font-medium">{o.special_note}</dd></div>}
            <div className="flex justify-between">
              <dt className="text-muted">Payment</dt>
              <dd>{o.payment_status === "PAID" ? "Paid at Counter" : "Unpaid · Pay at Counter"}</dd>
            </div>
            <div className="flex justify-between pt-1 text-[15px] font-bold"><dt>Total</dt><dd>{inr(o.total_amount)}</dd></div>
          </dl>
        </section>

        {canCancel ? (
          <>
            <p className="text-center text-[12px] text-muted">You can cancel this order because it has not been accepted yet.</p>
            <Link href={`/orders/${o.order_id}/details?confirm=1`} className="btn w-full border border-bad bg-white text-bad">Cancel Order</Link>
          </>
        ) : (
          o.status !== "CANCELLED" && <p className="text-center text-[12px] text-muted">Orders can only be cancelled while Pending.</p>
        )}
        {!canCancel && (
          <ReorderButton
            itemIds={lines.map((l) => l.item_id)}
            quantities={Object.fromEntries(lines.map((l) => [l.item_id, l.quantity]))}
          />
        )}
        <p className="text-center text-[12px] text-muted">Need help? Contact the canteen counter</p>
      </div>

      {canCancel && sp.confirm && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
          <div className="w-full max-w-[430px] rounded-t-[24px] bg-white p-6 text-center sm:rounded-[24px]">
            <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-bad-soft text-[26px] font-bold text-bad">!</span>
            <h2 id="cancel-title" className="mt-4 text-[19px] font-bold">Cancel this order?</h2>
            <p className="mt-2 text-[13px] text-muted">
              Token {o.token_no} ({inr(o.total_amount)}) will be cancelled. This action cannot be undone.
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Link href={`/orders/${o.order_id}/details`} className="btn btn-ghost">Keep Order</Link>
              <form action={cancelOrder}>
                <input type="hidden" name="order_id" value={o.order_id} />
                <SubmitButton className="btn w-full bg-bad text-white" pendingText="Cancelling…">Yes, Cancel</SubmitButton>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
