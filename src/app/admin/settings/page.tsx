import { sqlOne } from "@/lib/db";
import PanelAccount from "@/components/panel-account";

export default async function SettingsPage() {
  const db = await sqlOne<{ version: string; size: string; orders: number; items: number }>(
    `SELECT split_part(version(), ' ', 2) AS version,
            pg_size_pretty(pg_database_size(current_database())) AS size,
            (SELECT COUNT(*) FROM orders) AS orders,
            (SELECT COUNT(*) FROM order_item) AS items`,
  );
  return (
    <>
      <PanelAccount title="Settings" subtitle="Your admin account and system information" />
      <section className="card mt-5 max-w-[860px] p-5">
        <h2 className="text-[16px] font-bold">System</h2>
        <dl className="mt-3 grid gap-3 text-[13px] sm:grid-cols-4">
          <div><dt className="text-muted">Database</dt><dd className="font-semibold">PostgreSQL {db?.version}</dd></div>
          <div><dt className="text-muted">Database size</dt><dd className="font-semibold">{db?.size}</dd></div>
          <div><dt className="text-muted">Orders stored</dt><dd className="font-semibold">{db?.orders}</dd></div>
          <div><dt className="text-muted">Order items stored</dt><dd className="font-semibold">{db?.items}</dd></div>
        </dl>
        <p className="mt-4 text-[12px] text-muted">Payments: Pay at Counter only. Timezone: Asia/Kolkata. Max 10 of each item per order.</p>
      </section>
    </>
  );
}
