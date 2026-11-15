import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { sqlOne } from "@/lib/db";
import { monthYear } from "@/lib/format";
import { Avatar, Icon, type IconName } from "@/components/ui";
import { BottomNav } from "@/components/shells";

// 14 Profile
export default async function ProfilePage() {
  const me = await requireUser("STUDENT");
  const first = await sqlOne<{ first_order: string | null; orders: number }>(
    "SELECT MIN(order_time)::date::text AS first_order, COUNT(*) AS orders FROM orders WHERE user_id = $1",
    [me.user_id],
  );
  const name = `${me.first_name} ${me.last_name}`;
  const rows: { href: string; label: string; icon: IconName }[] = [
    { href: "/profile/edit", label: "Edit Profile", icon: "edit" },
    { href: "/profile/password", label: "Change Password", icon: "lock" },
    { href: "/orders", label: "My Orders", icon: "receipt" },
    { href: "/profile/help", label: "Help & Support", icon: "help" },
  ];

  return (
    <div className="pb-28">
      <h1 className="px-5 pt-8 text-[22px] font-bold tracking-[-0.55px]">Profile</h1>
      <div className="mt-5 flex flex-col items-center">
        <Avatar name={name} size={80} />
        <p className="mt-3 text-[18px] font-bold">{name}</p>
        <p className="text-[13px] text-muted">Student · {first?.orders ?? 0} orders</p>
      </div>

      <dl className="card mx-5 mt-6 divide-y divide-line text-[13px]">
        {[
          ["Email", me.email],
          ["Phone", me.phone || "—"],
          ["Role", "Student"],
          ["First order", first?.first_order ? monthYear(first.first_order) : "—"],
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 px-4 py-3">
            <dt className="text-muted">{k}</dt>
            <dd className="truncate font-medium">{v}</dd>
          </div>
        ))}
      </dl>

      <nav className="card mx-5 mt-4 divide-y divide-line">
        {rows.map((r) => (
          <Link key={r.href} href={r.href} className="flex items-center gap-3 px-4 py-4 text-[14px] font-medium hover:bg-bg">
            <Icon name={r.icon} size={20} className="text-muted" />
            <span className="flex-1">{r.label}</span>
            <span className="text-[18px] text-faint">›</span>
          </Link>
        ))}
      </nav>

      <a href="/logout" className="btn mx-5 mt-5 flex border border-bad bg-white text-bad">Log Out</a>
      <BottomNav />
    </div>
  );
}
