"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MenuItem } from "@/lib/data";
import { foodImage } from "@/lib/food";
import { inr } from "@/lib/format";
import { Icon, VegMark } from "@/components/ui";
import { Stepper, useCart } from "@/components/cart";

export default function ItemDetail({ item }: { item: MenuItem }) {
  const router = useRouter();
  const cart = useCart();
  const [qty, setQty] = useState(Math.max(1, cart.qtyOf(item.item_id)));
  const img = foodImage(item.item_name);

  return (
    <div className="pb-28">
      <div className="relative h-[300px] w-full bg-brand-soft">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={item.item_name} className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center text-brand"><Icon name="bowl" size={96} /></div>
        )}
        <button type="button" aria-label="Go back" onClick={() => router.back()} className="absolute left-4 top-5 flex size-10 items-center justify-center rounded-full bg-white text-[20px] shadow">
          ←
        </button>
      </div>

      <div className="-mt-5 rounded-t-[24px] bg-bg px-5 pt-6">
        <div className="flex items-center gap-2">
          <VegMark veg={item.is_veg} />
          <h1 className="text-[22px] font-bold tracking-[-0.5px]">{item.item_name}</h1>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <p className="text-[22px] font-bold">{inr(item.price)}</p>
          <span className={`pill ${item.is_available ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
            {item.is_available ? "Available" : "Out of Stock"}
          </span>
        </div>
        <p className="mt-1 text-[13px] text-muted">{item.category_name} · Serves 1</p>

        <h2 className="mt-6 text-[15px] font-bold">Description</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{item.description || "Freshly made at the campus canteen."}</p>

        <div className="mt-5 flex flex-wrap gap-2">
          <span className="pill h-7 bg-lane text-[12px] text-ink">~10 min prep</span>
          <span className="pill h-7 bg-lane text-[12px] text-ink">{item.is_veg ? "Vegetarian" : "Non-Vegetarian"}</span>
          <span className="pill h-7 bg-lane text-[12px] text-ink">Pay at Counter</span>
        </div>
      </div>

      <div className="fixed bottom-0 left-1/2 flex w-full max-w-[430px] -translate-x-1/2 items-center gap-3 border-t border-line bg-white px-5 py-4">
        {item.is_available ? (
          <>
            <Stepper size="lg" qty={qty} onChange={(q) => setQty(Math.max(1, q))} />
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={() => {
                const current = cart.qtyOf(item.item_id);
                if (current) cart.setQty(item.item_id, qty);
                else cart.add({ item_id: item.item_id, name: item.item_name, price: item.price, is_veg: item.is_veg }, qty);
                router.push("/menu");
              }}
            >
              {cart.qtyOf(item.item_id) ? "Update Cart" : "Add to Cart"} · {inr(item.price * qty)}
            </button>
          </>
        ) : (
          <button type="button" disabled className="btn btn-primary flex-1">Currently Out of Stock</button>
        )}
      </div>
    </div>
  );
}
