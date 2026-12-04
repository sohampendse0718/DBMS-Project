import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ORDER_SELECT, type OrderRow } from "@/lib/data";
import { inr, relDateTime } from "@/lib/format";
import { Icon, StatusPill } from "@/components/ui";
import { BottomNav } from "@/components/shells";
import { LiveRefresh } from "@/components/client";

const ACTIVE = ["PENDING", "PREPARING", "READY"];

// 11 Order History (UC08 / FR8)
export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireUser("STUDENT");
  const { tab = "all" } = await searchParams;
  const orders = await sql<OrderRow>(`${ORDER_SELECT} WHERE s.user_id = $1 ORDER BY s.order_time DESC`, [me.user_id]);
  const list = orders.filter((o) => (tab === "active" ? ACTIVE.includes(o.status) : tab === "past" ? !ACTIVE.includes(o.status) : true));

  const tabCls = (t: string) => `flex-1 rounded-[10px] py-2 text-center text-[13px] font-semibold ${tab === t ? "bg-white text-ink shadow-sm" : "text-muted"}`;

  return (
    <div className="pb-24">
      <LiveRefresh tables={["orders"]} fallbackSeconds={20} />
      <h1 className="px-5 pt-8 text-[22px] font-bold tracking-[-0.55px]">My Orders</h1>
      <div className="mx-5 mt-4 flex rounded-[12px] bg-lane p-1">
        <Link href="/orders" className={tabCls("all")}>All</Link>
        <Link href="/orders?tab=active" className={tabCls("active")}>Active</Link>
        <Link href="/orders?tab=past" className={tabCls("past")}>Past</Link>
      </div>

      <ul className="mt-4 flex flex-col gap-3 px-5">
        {list.length === 0 && (
          <li className="flex flex-col items-center px-6 pt-16 text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-brand-soft text-brand"><Icon name="receipt" size={30} /></span>
            <p className="mt-4 text-[14px] text-muted">No orders here yet.</p>
            <Link href="/menu" className="btn btn-primary btn-md mt-5">Browse Menu</Link>
          </li>
        )}
        {list.map((o) => (
          <li key={o.order_id}>
            <Link href={ACTIVE.includes(o.status) ? `/orders/${o.order_id}` : `/orders/${o.order_id}/details`} className="card block p-4 hover:border-brand">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[15px] font-bold">Token {o.token_no}</p>
                  <p className="mt-0.5 text-[12px] text-muted">{relDateTime(o.order_time)}</p>
                </div>
                <StatusPill status={o.status} />
              </div>
              <p className="mt-3 line-clamp-2 text-[13px]">{o.items_text}</p>
              <p className="mt-2 text-[15px] font-bold">{inr(o.total_amount)}</p>
            </Link>
          </li>
        ))}
      </ul>
      <BottomNav />
    </div>
  );
}
