import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ORDER_SELECT, type OrderRow } from "@/lib/data";
import { inr, mediumDate, time24, todayISO } from "@/lib/format";
import { Flash, PayPill } from "@/components/ui";
import { PageTitle } from "@/components/shells";
import { AutoRefresh, SubmitButton } from "@/components/client";
import { payAndComplete, setOrderStatus } from "@/app/actions/staff";

const LANES = [
  { status: "PENDING", title: "Pending", dot: "bg-warn", count: "bg-warn-soft text-warn" },
  { status: "PREPARING", title: "Preparing", dot: "bg-info", count: "bg-info-soft text-info" },
  { status: "READY", title: "Ready for Pickup", dot: "bg-ok", count: "bg-ok-soft text-ok" },
] as const;

// 15 Staff – Order Queue (UC12, UC13 / FR12, FR13) — sorted by order time, refreshes every 10 s
export default async function QueuePage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const me = await requireUser("STAFF", "ADMIN");
  const { e } = await searchParams;
  const orders = await sql<OrderRow>(`${ORDER_SELECT} WHERE s.status IN ('PENDING','PREPARING','READY') ORDER BY s.order_time`);
  // One query for the items of every active order (no N+1)
  const rows = await sql<{ order_id: number; item_id: number; item_name: string; quantity: number }>(
    `SELECT oi.order_id, oi.item_id, m.item_name, oi.quantity
     FROM order_item oi JOIN menu_item m ON m.item_id = oi.item_id
     WHERE oi.order_id = ANY($1::int[]) ORDER BY m.item_name`,
    [orders.map((o) => o.order_id)],
  );
  const lines = new Map<number, typeof rows>();
  for (const r of rows) lines.set(r.order_id, [...(lines.get(r.order_id) ?? []), r]);
  const isStaff = me.role === "STAFF";

  return (
    <>
      <AutoRefresh seconds={10} />
      <PageTitle title="Order Queue" subtitle={`${mediumDate(todayISO())}  ·  ${orders.length} active order${orders.length === 1 ? "" : "s"}`}>
        <span className="inline-flex h-[38px] items-center gap-2 rounded-[10px] bg-ok px-4 text-[13px] font-semibold text-white">
          <span className="size-2 animate-pulse rounded-full bg-white" /> Live
        </span>
      </PageTitle>
      {e && <div className="mb-4"><Flash error={e} /></div>}

      <div className="grid gap-4 lg:grid-cols-3">
        {LANES.map((lane) => {
          const list = orders.filter((o) => o.status === lane.status);
          return (
            <section key={lane.status} className="min-h-[300px] rounded-[14px] bg-lane p-[10px]">
              <header className="flex items-center gap-2 px-[6px] pb-3 pt-[6px]">
                <span className={`size-[10px] rounded-full ${lane.dot}`} />
                <h2 className="flex-1 text-[15px] font-bold">{lane.title}</h2>
                <span className={`pill min-w-[27px] px-2 ${lane.count}`}>{list.length}</span>
              </header>
              <div className="flex flex-col gap-[10px]">
                {list.length === 0 && <p className="px-2 py-8 text-center text-[13px] text-muted">No orders</p>}
                {list.map((o) => (
                  <article key={o.order_id} className="rounded-[12px] border border-line bg-white p-4">
                    <div className="flex items-baseline justify-between">
                      <Link href={`/staff/orders/${o.order_id}`} className="text-[18px] font-bold text-brand hover:underline">{o.token_no}</Link>
                      <span className="text-[12px] text-muted">{time24(o.order_time)}</span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted">{o.student_name}{o.pickup_time ? ` · pickup ${time24(o.pickup_time)}` : ""}</p>
                    <ul className="mt-3 flex flex-col gap-1 text-[13px] font-medium">
                      {lines.get(o.order_id)?.map((l) => <li key={l.item_id}>{l.item_name} × {l.quantity}</li>)}
                    </ul>
                    <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                      <span className="text-[15px] font-bold">{inr(o.total_amount)}</span>
                      <PayPill paid={o.payment_status === "PAID"} />
                    </div>
                    <form action={o.status === "READY" ? payAndComplete : setOrderStatus} className="mt-3">
                      <input type="hidden" name="order_id" value={o.order_id} />
                      <input type="hidden" name="back" value="/staff/queue" />
                      {o.status === "PENDING" && (
                        <>
                          <input type="hidden" name="status" value="PREPARING" />
                          <SubmitButton className="btn btn-primary btn-sm w-full">Start Preparing</SubmitButton>
                        </>
                      )}
                      {o.status === "PREPARING" && (
                        <>
                          <input type="hidden" name="status" value="READY" />
                          <SubmitButton className="btn btn-blue btn-sm w-full">Mark Ready</SubmitButton>
                        </>
                      )}
                      {o.status === "READY" &&
                        (isStaff ? (
                          <SubmitButton className="btn btn-green btn-sm w-full">Mark Paid &amp; Complete</SubmitButton>
                        ) : (
                          <p className="text-center text-[12px] text-muted">Awaiting payment at the counter</p>
                        ))}
                    </form>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
