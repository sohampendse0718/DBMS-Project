"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/**
 * The cart is temporary session data (Requirement doc §9) — it lives in the
 * browser until the order is placed, and is revalidated against live DB prices & stock.
 */
export type CartLine = {
  item_id: number;
  name: string;
  price: number;
  qty: number;
  is_veg: boolean;
  image_url?: string | null;
};

export type LiveCatalogItem = {
  item_id: number;
  item_name: string;
  price: number;
  is_veg: boolean;
  is_available: boolean;
  daily_stock: number | null;
  image_url?: string | null;
};

type Cart = {
  lines: CartLine[];
  count: number;
  total: number;
  qtyOf: (id: number) => number;
  add: (l: Omit<CartLine, "qty">, n?: number) => void;
  setQty: (id: number, qty: number) => void;
  syncCatalog: (liveItems: LiveCatalogItem[]) => string[];
  clear: () => void;
  ready: boolean;
};

const Ctx = createContext<Cart | null>(null);
const KEY = "canteen_cart_v1";
export const MAX_QTY = 10; // Business rule 10

export function CartProvider({ children, userId }: { children: React.ReactNode; userId: number }) {
  const storageKey = `${KEY}_${userId}`;
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) setLines(JSON.parse(raw));
    } catch {}
    setReady(true);
  }, [storageKey]);

  useEffect(() => {
    if (!ready) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(lines));
    } catch {}
  }, [lines, ready, storageKey]);

  const setQty = useCallback((id: number, qty: number) => {
    setLines((ls) => (qty <= 0 ? ls.filter((l) => l.item_id !== id) : ls.map((l) => (l.item_id === id ? { ...l, qty: Math.min(MAX_QTY, qty) } : l))));
  }, []);

  const add = useCallback((l: Omit<CartLine, "qty">, n = 1) => {
    setLines((ls) => {
      const found = ls.find((x) => x.item_id === l.item_id);
      if (found) return ls.map((x) => (x.item_id === l.item_id ? { ...x, qty: Math.min(MAX_QTY, x.qty + n) } : x));
      return [...ls, { ...l, qty: Math.min(MAX_QTY, n) }];
    });
  }, []);

  const syncCatalog = useCallback((liveItems: LiveCatalogItem[]) => {
    const map = new Map(liveItems.map((i) => [i.item_id, i]));
    const notices: string[] = [];

    setLines((prev) => {
      const next: CartLine[] = [];
      for (const l of prev) {
        const live = map.get(l.item_id);
        if (!live || !live.is_available || live.daily_stock === 0) {
          notices.push(`"${l.name}" went out of stock and was removed from your cart.`);
          continue;
        }
        let qty = l.qty;
        if (live.daily_stock !== null && qty > live.daily_stock) {
          qty = live.daily_stock;
          notices.push(`"${live.item_name}" quantity was adjusted to ${qty} (only ${live.daily_stock} left).`);
        }
        if (Number(live.price) !== Number(l.price)) {
          notices.push(`"${live.item_name}" price updated from ₹${l.price} to ₹${live.price}.`);
        }
        next.push({
          item_id: l.item_id,
          name: live.item_name,
          price: Number(live.price),
          qty,
          is_veg: live.is_veg,
          image_url: live.image_url ?? l.image_url,
        });
      }
      return next;
    });

    return notices;
  }, []);

  const value = useMemo<Cart>(
    () => ({
      lines,
      ready,
      count: lines.reduce((s, l) => s + l.qty, 0),
      total: lines.reduce((s, l) => s + l.qty * l.price, 0),
      qtyOf: (id) => lines.find((l) => l.item_id === id)?.qty ?? 0,
      add,
      setQty,
      syncCatalog,
      clear: () => setLines([]),
    }),
    [lines, ready, add, setQty, syncCatalog],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCart must be used inside CartProvider");
  return c;
}

export type MenuItemLite = {
  item_id: number;
  item_name: string;
  price: number;
  is_veg: boolean;
  is_available: boolean;
  image_url?: string | null;
};

/** "ADD" button that becomes a − 1 + stepper, as in the wireframes */
export function AddButton({ item, wide }: { item: MenuItemLite; wide?: boolean }) {
  const cart = useCart();
  const qty = cart.qtyOf(item.item_id);
  if (!item.is_available) return <span className="text-[12px] font-semibold text-bad">Out of Stock</span>;
  if (qty === 0)
    return (
      <button
        type="button"
        onClick={() => cart.add({ item_id: item.item_id, name: item.item_name, price: item.price, is_veg: item.is_veg, image_url: item.image_url })}
        className={`h-7 rounded-[8px] border border-brand bg-white text-[13px] font-bold text-brand hover:bg-brand-soft ${wide ? "w-[84px]" : "w-[70px]"}`}
      >
        ADD
      </button>
    );
  return <Stepper qty={qty} onChange={(q) => cart.setQty(item.item_id, q)} />;
}

export function Stepper({ qty, onChange, size = "sm" }: { qty: number; onChange: (q: number) => void; size?: "sm" | "lg" }) {
  const h = size === "lg" ? "h-[52px] w-[120px] rounded-[12px] text-[16px]" : "h-7 w-[84px] rounded-[8px] text-[14px]";
  return (
    <span className={`inline-flex items-center justify-between bg-brand px-1 font-semibold text-white ${h}`}>
      <button type="button" aria-label="Decrease quantity" onClick={() => onChange(qty - 1)} className="w-7 text-center">−</button>
      <span aria-live="polite">{qty}</span>
      <button type="button" aria-label="Increase quantity" disabled={qty >= MAX_QTY} onClick={() => onChange(qty + 1)} className="w-7 text-center disabled:opacity-40">+</button>
    </span>
  );
}
