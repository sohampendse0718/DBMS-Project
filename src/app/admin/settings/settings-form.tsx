"use client";

import { useActionState, useState } from "react";
import { saveCanteenSettings } from "@/app/actions/admin";
import type { CanteenSettings } from "@/lib/data";
import { Flash, Switch } from "@/components/ui";

export default function CanteenSettingsForm({ settings }: { settings: CanteenSettings }) {
  const [state, action, pending] = useActionState(saveCanteenSettings, undefined);
  const [accepting, setAccepting] = useState(settings.is_accepting_orders);

  return (
    <form action={action} className="flex flex-col gap-4">
      <Flash error={state?.error} ok={state?.ok} />

      <label className="flex cursor-pointer items-center justify-between rounded-[12px] bg-bg px-4 py-3">
        <span>
          <span className="block text-[14px] font-semibold">Accepting Pre-Orders</span>
          <span className="block text-[12px] text-muted">
            Enforced inside PostgreSQL <code>place_order()</code>
          </span>
        </span>
        <input
          type="checkbox"
          name="is_accepting_orders"
          checked={accepting}
          onChange={(e) => setAccepting(e.target.checked)}
          className="sr-only"
        />
        <Switch on={accepting} />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="max_active_orders_per_student">Max Active Orders / Student</label>
          <input
            id="max_active_orders_per_student"
            name="max_active_orders_per_student"
            type="number"
            min={1}
            max={20}
            required
            defaultValue={settings.max_active_orders_per_student}
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor="default_prep_mins">Default Prep Estimate (mins)</label>
          <input
            id="default_prep_mins"
            name="default_prep_mins"
            type="number"
            min={1}
            max={120}
            required
            defaultValue={settings.default_prep_mins}
            className="input"
          />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="banner_message">Student Menu Banner</label>
        <input
          id="banner_message"
          name="banner_message"
          maxLength={160}
          required
          defaultValue={settings.banner_message}
          className="input"
        />
      </div>

      <div className="flex justify-end">
        <button disabled={pending} className="btn btn-primary btn-md w-[180px]">
          {pending ? "Saving…" : "Save Canteen Rules"}
        </button>
      </div>
    </form>
  );
}
