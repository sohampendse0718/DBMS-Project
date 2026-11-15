"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { placeOrder } from "@/app/actions/student";
import { inr } from "@/lib/format";
import { Flash } from "@/components/ui";
import { useCart } from "@/components/cart";
import { MobileHeader } from "@/components/shells";

// Break slots offered as pickup times (campus local time)
const SLOTS = [
  { t: "10:45", label: "10:45 AM" },
  { t: "11:00", label: "11:00 AM" },
  { t: "11:15", label: "11:15 AM" },
  { t: "13:00", label: "1:00 PM (Lunch)" },
  { t: "13:15", label: "1:15 PM (Lunch)" },
  { t: "13:30", label: "1:30 PM (Lunch)" },
  { t: "16:00", label: "4:00 PM" },
];

function nowHHMM() {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
}

// 08 Checkout (UC06 / FR6)
export default function CheckoutPage() {
  const cart = useCart();
  const [state, action, pending] = useActionState(placeOrder, undefined);
  const [pickup, setPickup] = useState("");
  const [now, setNow] = useState("00:00");
  useEffect(() => setNow(nowHHMM()), []);
  const slots = useMemo(() => SLOTS.filter((s) => s.t > now).slice(0, 4), [now]);

  if (cart.ready && cart.lines.length === 0)
    return (
      <div>
        <MobileHeader title="Checkout" back="/cart" />
        <div className="px-5 pt-16 text-center">
          <p className="text-[14px] text-muted">Your cart is empty.</p>
          <Link href="/menu" className="btn btn-primary mt-6 w-full">Browse Menu</Link>
        </div>
      </div>
    );

  const items = JSON.stringify(cart.lines.map((l) => ({ item_id: l.item_id, quantity: l.qty })));
  const opt = (on: boolean) =>
    `flex h-[46px] items-center justify-center rounded-[12px] border text-[13px] font-semibold ${on ? "border-brand bg-brand-soft text-brand" : "border-line bg-white"}`;

  return (
    <form action={action} className="pb-[120px]">
      <MobileHeader title="Checkout" back="/cart" />
      <input type="hidden" name="items" value={items} />
      <input type="hidden" name="pickup" value={pickup} />

      <div className="flex flex-col gap-5 px-5">
        <Flash error={state?.error} />

        <section>
          <h2 className="text-[15px] font-bold">Pickup Time</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" className={opt(pickup === "")} onClick={() => setPickup("")}>ASAP (~10 min)</button>
            {slots.map((s) => (
              <button key={s.t} type="button" className={opt(pickup === s.t)} onClick={() => setPickup(s.t)}>{s.label}</button>
            ))}
          </div>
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

      <div className="fixed bottom-0 left-1/2 w-full max-w-[430px] -translate-x-1/2 border-t border-line bg-white px-5 py-4">
        <button disabled={pending || !cart.ready} className="btn btn-primary w-full">
          {pending ? "Placing order…" : `Place Order · ${inr(cart.total)}`}
        </button>
      </div>
    </form>
  );
}
