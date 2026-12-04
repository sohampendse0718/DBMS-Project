"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { MenuItem } from "@/lib/data";
import { inr } from "@/lib/format";
import { Flash, FoodThumb, Icon, VegMark } from "@/components/ui";
import { AddButton, Stepper, useCart, type LiveCatalogItem } from "@/components/cart";
import { BottomNav, MobileHeader } from "@/components/shells";

// 07 Cart (UC05 / FR5) — live-validated against DB prices & stock
export default function CartPage() {
  const cart = useCart();
  const [notices, setNotices] = useState<string[]>([]);
  const [recs, setRecs] = useState<MenuItem[]>([]);
  const validatedRef = useRef("");

  useEffect(() => {
    if (!cart.ready || cart.lines.length === 0) return;
    const key = cart.lines.map((l) => l.item_id).sort((a, b) => a - b).join(",");
    if (validatedRef.current === key) return;
    validatedRef.current = key;

    fetch("/api/cart/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_ids: cart.lines.map((l) => l.item_id) }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { items?: LiveCatalogItem[]; recommendations?: MenuItem[] } | null) => {
        if (!data) return;
        if (data.items) {
          const msgs = cart.syncCatalog(data.items);
          if (msgs.length) setNotices(msgs);
        }
        if (data.recommendations) setRecs(data.recommendations);
      })
      .catch(() => {});
  }, [cart]);

  if (cart.ready && cart.lines.length === 0)
    return (
      <div className="pb-24">
        <MobileHeader title="My Cart" back="/menu" />
        <div className="flex flex-col items-center px-8 pt-20 text-center">
          {notices.length > 0 && (
            <div className="mb-6 w-full text-left">
              <Flash error={notices.join(" ")} />
            </div>
          )}
          <span className="flex size-20 items-center justify-center rounded-full bg-brand-soft text-brand"><Icon name="bag" size={36} /></span>
          <h2 className="mt-5 text-[18px] font-bold">Your cart is empty</h2>
          <p className="mt-2 text-[13px] text-muted">Add a samosa or a chai and skip the queue.</p>
          <Link href="/menu" className="btn btn-primary mt-6 w-full">Browse Menu</Link>
        </div>
        <BottomNav />
      </div>
    );

  return (
    <div className="pb-[120px]">
      <MobileHeader title="My Cart" back="/menu" />
      {notices.length > 0 && (
        <div className="mb-3 px-5">
          <Flash error={notices.join(" ")} />
        </div>
      )}
      <ul className="flex flex-col gap-3 px-5">
        {cart.lines.map((l) => (
          <li key={l.item_id} className="card flex items-center gap-3 p-3">
            <FoodThumb name={l.name} imageUrl={l.image_url} size={60} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[15px] font-semibold">
                <VegMark veg={l.is_veg} />
                <span className="truncate">{l.name}</span>
              </p>
              <p className="mt-1 text-[12px] text-muted">{inr(l.price)} each</p>
              <p className="mt-1 text-[14px] font-bold">{inr(l.price * l.qty)}</p>
            </div>
            <Stepper qty={l.qty} onChange={(q) => cart.setQty(l.item_id, q)} />
          </li>
        ))}
      </ul>
      <p className="mt-2 px-5 text-[12px] text-muted">Max 10 of each item per order · Prices synced with live menu.</p>

      {recs.length > 0 && (
        <section className="mt-5 px-5">
          <h2 className="text-[14px] font-bold">Often Ordered Together</h2>
          <div className="mt-2 flex flex-col gap-2">
            {recs.map((r) => (
              <div key={r.item_id} className="card flex items-center gap-3 p-2.5">
                <FoodThumb name={r.item_name} imageUrl={r.image_url} size={42} radius={8} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <VegMark veg={r.is_veg} />
                    <span className="truncate">{r.item_name}</span>
                  </p>
                  <p className="text-[12px] font-bold text-muted">{inr(r.price)}</p>
                </div>
                <AddButton item={r} />
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card mx-5 mt-5 p-4">
        <h2 className="text-[15px] font-bold">Bill Summary</h2>
        <dl className="mt-3 flex flex-col gap-2 text-[13px]">
          <div className="flex justify-between"><dt className="text-muted">Item total ({cart.count} items)</dt><dd>{inr(cart.total)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Packaging</dt><dd>₹0</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd>– ₹0</dd></div>
          <div className="mt-1 flex justify-between border-t border-line pt-3 text-[15px] font-bold"><dt>To Pay</dt><dd>{inr(cart.total)}</dd></div>
        </dl>
      </section>

      <div className="mx-5 mt-3 flex items-center gap-3 rounded-[14px] bg-brand-soft p-4">
        <span className="flex size-9 items-center justify-center rounded-full bg-white text-brand"><Icon name="receipt" size={18} /></span>
        <div>
          <p className="text-[14px] font-semibold">Pay at Counter</p>
          <p className="text-[12px] text-muted">No online payment needed</p>
        </div>
      </div>

      <div className="fixed bottom-0 left-1/2 w-full max-w-[430px] -translate-x-1/2 border-t border-line bg-white px-5 py-4 md:bottom-5 md:rounded-b-[28px]">
        <Link href="/checkout" className="btn btn-primary w-full">Proceed to Checkout&nbsp;&nbsp;→</Link>
      </div>
    </div>
  );
}
