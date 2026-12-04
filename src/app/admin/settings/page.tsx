import { sqlOne } from "@/lib/db";
import { getCanteenSettings, getPickupSlotsWithUsage } from "@/lib/data";
import { togglePickupSlot, updateSlotCapacity } from "@/app/actions/admin";
import PanelAccount from "@/components/panel-account";
import { Flash, Switch } from "@/components/ui";
import { SubmitButton } from "@/components/client";
import CanteenSettingsForm from "./settings-form";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const sp = await searchParams;
  const [db, settings, slots] = await Promise.all([
    sqlOne<{ version: string; size: string; orders: number; items: number }>(
      `SELECT split_part(version(), ' ', 2) AS version,
              pg_size_pretty(pg_database_size(current_database())) AS size,
              (SELECT COUNT(*) FROM orders) AS orders,
              (SELECT COUNT(*) FROM order_item) AS items`,
    ),
    getCanteenSettings(),
    getPickupSlotsWithUsage(),
  ]);

  return (
    <>
      <PanelAccount title="Settings" subtitle="Your admin account, live canteen rules, and pickup slot capacity" />

      {(sp.e || sp.ok) && (
        <div className="mt-5 max-w-[860px]">
          <Flash error={sp.e} ok={sp.ok} />
        </div>
      )}

      <section className="card mt-5 max-w-[860px] p-5">
        <h2 className="mb-1 text-[16px] font-bold">Canteen Order Controls</h2>
        <p className="mb-4 text-[12px] text-muted">
          Stored in singleton table <code>canteen_settings</code> and enforced atomically inside PostgreSQL.
        </p>
        <CanteenSettingsForm settings={settings} />
      </section>

      <section className="card mt-5 max-w-[860px] overflow-x-auto p-5">
        <h2 className="mb-1 text-[16px] font-bold">Break Pickup Slots (Today&apos;s Capacity)</h2>
        <p className="mb-4 text-[12px] text-muted">
          Stored in <code>pickup_slot</code>. Orders lock the slot row via <code>SELECT ... FOR UPDATE</code> to prevent overbooking.
        </p>
        <table className="grid min-w-[600px]">
          <thead>
            <tr><th>Slot</th><th>Time</th><th>Booked Today</th><th>Max Capacity</th><th>Active</th></tr>
          </thead>
          <tbody>
            {slots.map((s) => (
              <tr key={s.slot_id}>
                <td className="font-semibold">{s.label}</td>
                <td className="text-muted">{s.slot_time}</td>
                <td>{s.used_today} / {s.max_orders}</td>
                <td>
                  <form action={updateSlotCapacity} className="flex items-center gap-2">
                    <input type="hidden" name="slot_id" value={s.slot_id} />
                    <input
                      type="number"
                      name="max_orders"
                      min={1}
                      max={500}
                      defaultValue={s.max_orders}
                      aria-label={`Max orders for ${s.label}`}
                      className="input !h-8 !w-20 !rounded-[8px] !px-2 text-[13px]"
                    />
                    <SubmitButton className="btn btn-ghost btn-sm" pendingText="…">Set</SubmitButton>
                  </form>
                </td>
                <td>
                  <form action={togglePickupSlot}>
                    <input type="hidden" name="slot_id" value={s.slot_id} />
                    <button aria-label={`Toggle ${s.label}`}>
                      <Switch on={s.is_active} />
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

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
