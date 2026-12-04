"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Category, MenuItem } from "@/lib/data";
import { inr } from "@/lib/format";
import { FoodThumb, Icon, VegMark } from "@/components/ui";
import { AddButton } from "@/components/cart";
import { BottomNav, CartBar } from "@/components/shells";

export default function SearchClient({ items: initialItems, categories }: { items: MenuItem[]; categories: Category[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [veg, setVeg] = useState(false);
  const [cat, setCat] = useState<number | null>(null);
  const [cheap, setCheap] = useState(false);
  const [avail, setAvail] = useState(false);
  const [results, setResults] = useState<MenuItem[]>(initialItems);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const hasFilter = q.trim() || veg || cat || cheap || avail;
    if (!hasFilter) {
      setResults(initialItems);
      setLoading(false);
      return;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (q.trim()) qs.set("q", q.trim());
        if (veg) qs.set("veg", "1");
        if (avail) qs.set("avail", "1");
        if (cheap) qs.set("cheap", "1");
        if (cat) qs.set("cat", String(cat));

        const res = await fetch(`/api/menu/search?${qs.toString()}`, { signal: ctrl.signal });
        if (res.ok) {
          const data = (await res.json()) as { items: MenuItem[] };
          setResults(data.items);
        }
      } catch (e) {
        if ((e as { name?: string }).name !== "AbortError") console.error(e);
      } finally {
        setLoading(false);
      }
    }, q.trim() ? 160 : 0);

    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [initialItems, q, veg, cat, cheap, avail]);

  const chip = (on: boolean) =>
    `inline-flex h-[34px] shrink-0 items-center gap-1 rounded-[17px] px-4 text-[13px] font-medium ${on ? "bg-brand text-white" : "border border-line bg-white"}`;

  return (
    <div className="pb-[170px]">
      <div className="flex items-center gap-3 px-5 pt-6">
        <button type="button" aria-label="Go back" onClick={() => router.back()} className="text-[22px]">←</button>
        <div className="flex h-[46px] flex-1 items-center gap-3 rounded-[12px] border border-brand bg-white px-[13px]">
          <Icon name="search" size={18} className="text-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search samosa, chai, thali… (typo-tolerant)"
            aria-label="Search menu"
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint"
          />
          {q && <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="text-[18px] text-muted">×</button>}
        </div>
      </div>

      <div className="mt-4 no-scrollbar flex gap-2 overflow-x-auto px-5 pb-1">
        <button type="button" className={chip(veg)} onClick={() => setVeg(!veg)}>Veg only</button>
        <button type="button" className={chip(avail)} onClick={() => setAvail(!avail)}>Available</button>
        <button type="button" className={chip(cheap)} onClick={() => setCheap(!cheap)}>Under ₹30</button>
        {categories.map((c) => (
          <button key={c.category_id} type="button" className={chip(cat === c.category_id)} onClick={() => setCat(cat === c.category_id ? null : c.category_id)}>
            {c.category_name}
          </button>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between px-5 text-[13px] text-muted">
        <p>
          {loading ? "Searching PostgreSQL…" : `${results.length} result${results.length === 1 ? "" : "s"}`}
          {q.trim() && <> for “{q.trim()}”</>}
        </p>
        {q.trim() && <span className="pill bg-lane text-[10px] text-muted">pg_trgm GIN</span>}
      </div>

      <ul className="mt-3 flex flex-col gap-3 px-5">
        {results.map((i) => (
          <li key={i.item_id} className={`card flex gap-3 p-3 ${i.is_available ? "" : "opacity-60"}`}>
            <Link href={`/menu/${i.item_id}`} className="shrink-0">
              <FoodThumb name={i.item_name} imageUrl={i.image_url} />
            </Link>
            <div className="flex min-w-0 flex-1 flex-col">
              <Link href={`/menu/${i.item_id}`} className="flex items-center gap-1.5">
                <VegMark veg={i.is_veg} />
                <span className="truncate text-[15px] font-semibold">{i.item_name}</span>
              </Link>
              <p className="mt-1 line-clamp-1 text-[12px] text-muted">{i.description}</p>
              <div className="mt-auto flex items-center justify-between pt-2">
                <div className="flex items-center gap-2">
                  <span className="text-[15px] font-bold">{inr(i.price)}</span>
                  {i.daily_stock !== null && i.daily_stock > 0 && i.daily_stock <= 8 && (
                    <span className="text-[11px] font-semibold text-warn">{i.daily_stock} left</span>
                  )}
                </div>
                <AddButton item={i} />
              </div>
            </div>
          </li>
        ))}
      </ul>

      <CartBar />
      <BottomNav />
    </div>
  );
}
