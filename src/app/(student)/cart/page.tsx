"use client";

import Link from "next/link";
import { inr } from "@/lib/format";
import { FoodThumb, Icon, VegMark } from "@/components/ui";
import { Stepper, useCart } from "@/components/cart";
import { BottomNav, MobileHeader } from "@/components/shells";

// 07 Cart (UC05 / FR5)
export default function CartPage() {
  const cart = useCart();

  if (cart.ready && cart.lines.length === 0)
    return (
      <div className="pb-24">
        <MobileHeader title="My Cart" back="/menu" />
        <div className="flex flex-col items-center px-8 pt-24 text-center">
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
      <ul className="flex flex-col gap-3 px-5">
        {cart.lines.map((l) => (
          <li key={l.item_id} className="card flex items-center gap-3 p-3">
            <FoodThumb name={l.name} size={60} />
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
      <p className="mt-2 px-5 text-[12px] text-muted">Max 10 of each item per order.</p>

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

      <div className="fixed bottom-0 left-1/2 w-full max-w-[430px] -translate-x-1/2 border-t border-line bg-white px-5 py-4">
        <Link href="/checkout" className="btn btn-primary w-full">Proceed to Checkout&nbsp;&nbsp;→</Link>
      </div>
    </div>
  );
}
