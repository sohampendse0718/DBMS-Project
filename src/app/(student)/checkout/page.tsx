"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { placeOrder } from "@/app/actions/student";
import type { CanteenSettings, PickupSlot } from "@/lib/data";
import { inr } from "@/lib/format";
import { Flash } from "@/components/ui";
import { useCart, type LiveCatalogItem } from "@/components/cart";
import { MobileHeader } from "@/components/shells";

function nowHHMM() {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
}

function addMinutesHHMM(mins: number) {
  const d = new Date(Date.now() + mins * 60_000);
  const hhmm = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  const [h, m] = hhmm.split(":").map(Number);
  const h12 = h % 12 || 12;
  return { t: hhmm, label: `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"} (+${mins}m)` };
}

// 08 Checkout (UC06 / FR6) — DB-backed pickup slots, live stock sync & kitchen note
export default function CheckoutPage() {
  const cart = useCart();
  const [state, action, pending] = useActionState(placeOrder, undefined);
  const [slotId, setSlotId] = useState<string>("");
  const [pickup, setPickup] = useState("");
  const [note, setNote] = useState("");
  const [now, setNow] = useState("00:00");
  const [slots, setSlots] = useState<PickupSlot[]>([]);
  const [settings, setSettings] = useState<CanteenSettings | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const validatedRef = useRef("");

  useEffect(() => {
    setNow(nowHHMM());
  }, []);

  useEffect(() => {
    if (!cart.ready) return;
    const key = cart.lines.map((l) => l.item_id).sort((a, b) => a - b).join(",");
    if (validatedRef.current === key) return;
    validatedRef.current = key;

    fetch("/api/cart/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_ids: cart.lines.map((l) => l.item_id) }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { items?: LiveCatalogItem[]; slots?: PickupSlot[]; settings?: CanteenSettings } | null) => {
        if (!data) return;
        if (data.items && cart.lines.length > 0) {
          const msgs = cart.syncCatalog(data.items);
          if (msgs.length) setNotices(msgs);
        }
        if (data.slots) setSlots(data.slots);
        if (data.settings) setSettings(data.settings);
      })
      .catch(() => {});
  }, [cart]);

  const upcomingSlots = useMemo(
    () => slots.filter((s) => s.is_active && s.slot_time > now).slice(0, 4),
    [slots, now],
  );

  // Relative fallback slots if all fixed campus break slots have passed for today
  const fallbackTimes = useMemo(() => {
    if (upcomingSlots.length > 0) return [];
    const list = [addMinutesHHMM(20), addMinutesHHMM(35), addMinutesHHMM(50)];
    return list.filter((x) => x.t > now);
  }, [upcomingSlots, now]);

  if (cart.ready && cart.lines.length === 0)
    return (
      <div>
        <MobileHeader title="Checkout" back="/cart" />
        <div className="px-5 pt-16 text-center">
          {notices.length > 0 && <div className="mb-4 text-left"><Flash error={notices.join(" ")} /></div>}
          <p className="text-[14px] text-muted">Your cart is empty.</p>
          <Link href="/menu" className="btn btn-primary mt-6 w-full">Browse Menu</Link>
        </div>
      </div>
    );

  const items = JSON.stringify(cart.lines.map((l) => ({ item_id: l.item_id, quantity: l.qty })));
  const opt = (on: boolean) =>
    `flex min-h-[48px] flex-col items-center justify-center rounded-[12px] border px-2 py-1.5 text-[13px] font-semibold ${on ? "border-brand bg-brand-soft text-brand" : "border-line bg-white"}`;
  const closed = settings && !settings.is_accepting_orders;

  return (
    <form action={action} className="pb-[120px]">
      <MobileHeader title="Checkout" back="/cart" />
      <input type="hidden" name="items" value={items} />
      <input type="hidden" name="pickup" value={pickup} />
      <input type="hidden" name="slot_id" value={slotId} />

      <div className="flex flex-col gap-5 px-5">
        {closed && <Flash error="The canteen is currently paused and not accepting new pre-orders." />}
        {notices.length > 0 && <Flash error={notices.join(" ")} />}
        <Flash error={state?.error} />

        <section>
          <h2 className="text-[15px] font-bold">Pickup Time</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              className={opt(slotId === "" && pickup === "")}
              onClick={() => { setSlotId(""); setPickup(""); }}
            >
              <span>ASAP (~{settings?.default_prep_mins ?? 10} min)</span>
              <span className="text-[11px] font-normal text-muted">Next available</span>
            </button>

            {upcomingSlots.map((s) => {
              const full = s.remaining <= 0;
              return (
                <button
                  key={s.slot_id}
                  type="button"
                  disabled={full}
                  className={`${opt(slotId === String(s.slot_id))} disabled:opacity-45`}
                  onClick={() => { setSlotId(String(s.slot_id)); setPickup(""); }}
                >
                  <span>{s.label}</span>
                  <span className={`text-[11px] font-normal ${full ? "text-bad" : "text-muted"}`}>
                    {full ? "Slot full" : `${s.remaining} of ${s.max_orders} left`}
                  </span>
                </button>
              );
            })}

            {fallbackTimes.map((f) => (
              <button
                key={f.t}
                type="button"
                className={opt(slotId === "" && pickup === f.t)}
                onClick={() => { setSlotId(""); setPickup(f.t); }}
              >
                <span>{f.label}</span>
                <span className="text-[11px] font-normal text-muted">Scheduled</span>
              </button>
            ))}
          </div>
        </section>

        <section>
          <label htmlFor="special_note" className="text-[15px] font-bold block">Kitchen Note (Optional)</label>
          <input
            id="special_note"
            name="special_note"
            maxLength={140}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Less spicy, extra chutney, no onion…"
            className="input mt-2"
          />
        </section>

        <section>
          <h2 className="text-[15px] font-bold">Payment Method</h2>
          <div className="mt-3 flex flex-col gap-2">
            <div className="card flex items-center gap-3 border-brand p-4">
              <span className="flex size-5 items-center justify-center rounded-full border-2 border-brand"><span className="size-2.5 rounded-full bg-brand" /></span>
              <div>
                <p className="text-[14px] font-semibold">Pay at Counter</p>
                <p className="text-[12px] text-muted">Pay by cash / UPI when you collect</p>
              </div>
            </div>
            <div className="card flex items-center gap-3 p-4 opacity-60">
              <span className="size-5 rounded-full border-2 border-line" />
              <div className="flex-1">
                <p className="text-[14px] font-semibold">Online Payment</p>
                <p className="text-[12px] text-muted">Not available yet</p>
              </div>
              <span className="pill bg-lane text-muted">Coming soon</span>
            </div>
          </div>
        </section>

        <section className="card p-4">
          <h2 className="text-[15px] font-bold">Order Summary</h2>
          <ul className="mt-3 flex flex-col gap-2 text-[13px]">
            {cart.lines.map((l) => (
              <li key={l.item_id} className="flex justify-between"><span>{l.name} × {l.qty}</span><span>{inr(l.price * l.qty)}</span></li>
            ))}
          </ul>
          <div className="mt-3 flex justify-between border-t border-line pt-3 text-[15px] font-bold"><span>Total</span><span>{inr(cart.total)}</span></div>
        </section>

        <p className="text-center text-[12px] text-muted">By placing the order you agree to collect it within 30 minutes of pickup time.</p>
      </div>

      <div className="fixed bottom-0 left-1/2 w-full max-w-[430px] -translate-x-1/2 border-t border-line bg-white px-5 py-4 md:bottom-5 md:rounded-b-[28px]">
        <button disabled={pending || !cart.ready || Boolean(closed)} className="btn btn-primary w-full">
          {closed ? "Canteen Paused" : pending ? "Placing order…" : `Place Order · ${inr(cart.total)}`}
        </button>
      </div>
    </form>
  );
}
