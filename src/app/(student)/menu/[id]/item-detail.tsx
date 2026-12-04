"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MenuItem } from "@/lib/data";
import { foodImage } from "@/lib/food";
import { inr } from "@/lib/format";
import { FoodThumb, Icon, VegMark } from "@/components/ui";
import { AddButton, Stepper, useCart } from "@/components/cart";

export default function ItemDetail({ item, pairings }: { item: MenuItem; pairings: MenuItem[] }) {
  const router = useRouter();
  const cart = useCart();
  const [qty, setQty] = useState(Math.max(1, cart.qtyOf(item.item_id)));
  const img = foodImage(item.item_name, item.image_url);
  const maxAllowed = item.daily_stock !== null ? Math.min(10, Math.max(1, item.daily_stock)) : 10;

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
            {item.is_available ? (item.daily_stock !== null && item.daily_stock <= 8 ? `Only ${item.daily_stock} left` : "Available") : "Out of Stock"}
          </span>
        </div>
        <p className="mt-1 text-[13px] text-muted">{item.category_name} · Serves 1</p>

        <h2 className="mt-6 text-[15px] font-bold">Description</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{item.description || "Freshly made at the campus canteen."}</p>

        <div className="mt-5 flex flex-wrap gap-2">
          <span className="pill h-7 bg-lane text-[12px] text-ink">~{item.prep_mins} min prep</span>
          <span className="pill h-7 bg-lane text-[12px] text-ink">{item.is_veg ? "Vegetarian" : "Non-Vegetarian"}</span>
          <span className="pill h-7 bg-lane text-[12px] text-ink">Pay at Counter</span>
        </div>

        {pairings.length > 0 && (
          <section className="mt-7">
            <h2 className="text-[15px] font-bold">Frequently Ordered Together</h2>
            <p className="mt-0.5 text-[12px] text-muted">Popular pairings from campus orders</p>
            <ul className="mt-3 flex flex-col gap-2.5">
              {pairings.map((p) => (
                <li key={p.item_id} className="card flex items-center gap-3 p-2.5">
                  <Link href={`/menu/${p.item_id}`} className="shrink-0">
                    <FoodThumb name={p.item_name} imageUrl={p.image_url} size={48} radius={8} />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link href={`/menu/${p.item_id}`} className="flex items-center gap-1.5">
                      <VegMark veg={p.is_veg} />
                      <span className="truncate text-[13px] font-semibold">{p.item_name}</span>
                    </Link>
                    <p className="mt-0.5 text-[13px] font-bold">{inr(p.price)}</p>
                  </div>
                  <AddButton item={p} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="fixed bottom-0 left-1/2 flex w-full max-w-[430px] -translate-x-1/2 items-center gap-3 border-t border-line bg-white px-5 py-4 md:bottom-5 md:rounded-b-[28px]">
        {item.is_available ? (
          <>
            <Stepper size="lg" qty={Math.min(qty, maxAllowed)} onChange={(q) => setQty(Math.min(maxAllowed, Math.max(1, q)))} />
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={() => {
                const clamped = Math.min(maxAllowed, Math.max(1, qty));
                const current = cart.qtyOf(item.item_id);
                if (current) cart.setQty(item.item_id, clamped);
                else cart.add({ item_id: item.item_id, name: item.item_name, price: item.price, is_veg: item.is_veg, image_url: item.image_url }, clamped);
                router.push("/menu");
              }}
            >
              {cart.qtyOf(item.item_id) ? "Update Cart" : "Add to Cart"} · {inr(item.price * Math.min(qty, maxAllowed))}
            </button>
          </>
        ) : (
          <button type="button" disabled className="btn btn-primary flex-1">Currently Out of Stock</button>
        )}
      </div>
    </div>
  );
}
