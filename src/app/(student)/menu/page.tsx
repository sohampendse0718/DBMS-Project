import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getCategories, getMenu } from "@/lib/data";
import { sql } from "@/lib/db";
import { inr } from "@/lib/format";
import { Avatar, FoodThumb, Icon, VegMark } from "@/components/ui";
import { AddButton } from "@/components/cart";
import { BottomNav, CartBar } from "@/components/shells";

// 04 Home – Menu (UC03 / FR3)
export default async function MenuPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const me = await requireUser("STUDENT");
  const { cat } = await searchParams;
  const [items, categories, popular] = await Promise.all([
    getMenu(),
    getCategories(),
    sql<{ item_id: number }>(
      `SELECT item_id FROM popular_items ORDER BY total_qty DESC LIMIT 5`,
    ),
  ]);

  const catId = cat ? Number(cat) : null;
  const rank = new Map(popular.map((p, i) => [p.item_id, i]));
  const list = catId
    ? items.filter((i) => i.category_id === catId)
    : [...items].sort((a, b) => (rank.get(a.item_id) ?? 99) - (rank.get(b.item_id) ?? 99));
  const heading = catId ? categories.find((c) => c.category_id === catId)?.category_name ?? "Menu" : "Popular today";

  const chip = (active: boolean) =>
    `inline-flex h-[34px] shrink-0 items-center rounded-[17px] px-4 text-[13px] font-medium ${active ? "bg-brand text-white" : "border border-line bg-white"}`;

  return (
    <div className="pb-[170px]">
      <header className="flex items-start justify-between px-5 pt-8">
        <div>
          <h1 className="text-[22px] font-bold tracking-[-0.55px]">Hi, {me.first_name}</h1>
          <p className="mt-1 text-[13px] text-muted">What would you like today?</p>
        </div>
        <Link href="/profile" aria-label="Profile">
          <Avatar name={`${me.first_name} ${me.last_name}`} />
        </Link>
      </header>

      <Link href="/search" className="mx-5 mt-5 flex h-[46px] items-center gap-3 rounded-[12px] border border-line bg-white px-[13px] text-[14px] text-faint">
        <Icon name="search" size={18} className="text-muted" />
        Search samosa, chai, thali…
      </Link>

      <div className="relative mx-5 mt-[14px] flex h-[92px] overflow-hidden rounded-[16px] bg-brand">
        <div className="flex flex-1 flex-col justify-center pl-[18px]">
          <p className="text-[17px] font-bold text-white">Short break soon?</p>
          <p className="mt-1 text-[13px] text-brand-tint">Order now and pick up in ~10 min</p>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/food/samosa.png" alt="" className="h-full w-[120px] object-cover" />
      </div>

      <nav className="mt-4 no-scrollbar flex gap-2 overflow-x-auto px-5 pb-1" aria-label="Categories">
        <Link href="/menu" className={chip(!catId)}>All</Link>
        {categories.map((c) => (
          <Link key={c.category_id} href={`/menu?cat=${c.category_id}`} className={chip(catId === c.category_id)}>
            {c.category_name}
          </Link>
        ))}
      </nav>

      <div className="mt-4 flex items-center justify-between px-5">
        <h2 className="text-[17px] font-bold">{heading}</h2>
        <Link href="/search" className="text-[13px] font-semibold text-brand">See all</Link>
      </div>

      <ul className="mt-3 flex flex-col gap-3 px-5">
        {list.length === 0 && <li className="card p-6 text-center text-[13px] text-muted">No items in this category yet.</li>}
        {list.map((i) => (
          <li key={i.item_id} className={`card flex gap-3 p-3 ${i.is_available ? "" : "opacity-60"}`}>
            <Link href={`/menu/${i.item_id}`} className="shrink-0">
              <FoodThumb name={i.item_name} />
            </Link>
            <div className="flex min-w-0 flex-1 flex-col">
              <Link href={`/menu/${i.item_id}`} className="flex items-center gap-1.5">
                <VegMark veg={i.is_veg} />
                <span className="truncate text-[15px] font-semibold">{i.item_name}</span>
              </Link>
              <p className="mt-1 line-clamp-1 text-[12px] text-muted">{i.description}</p>
              <div className="mt-auto flex items-center justify-between pt-2">
                <span className="text-[15px] font-bold">{inr(i.price)}</span>
                <AddButton item={i} wide />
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
