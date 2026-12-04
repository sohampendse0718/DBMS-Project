"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useCart, type LiveCatalogItem } from "./cart";

export default function ReorderButton({
  itemIds,
  quantities,
  className = "btn btn-outline btn-md w-full",
}: {
  itemIds: number[];
  quantities: Record<number, number>;
  className?: string;
}) {
  const router = useRouter();
  const cart = useCart();
  const [busy, setBusy] = useState(false);

  async function handleReorder() {
    if (!itemIds.length || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/cart/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item_ids: itemIds }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { items?: LiveCatalogItem[] };
      let added = 0;
      for (const item of data.items ?? []) {
        if (!item.is_available || item.daily_stock === 0) continue;
        const desired = quantities[item.item_id] ?? 1;
        const allowed = item.daily_stock !== null ? Math.min(desired, item.daily_stock) : desired;
        if (allowed > 0) {
          cart.add(
            {
              item_id: item.item_id,
              name: item.item_name,
              price: Number(item.price),
              is_veg: item.is_veg,
              image_url: item.image_url,
            },
            allowed,
          );
          added++;
        }
      }
      router.push(added > 0 ? "/cart" : "/menu");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" onClick={handleReorder} disabled={busy} className={className}>
      {busy ? "Adding to cart…" : "Reorder Items"}
    </button>
  );
}
