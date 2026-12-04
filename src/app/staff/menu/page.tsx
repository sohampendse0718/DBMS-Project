import Link from "next/link";
import { sql } from "@/lib/db";
import { getCategories, type MenuItem } from "@/lib/data";
import { inr } from "@/lib/format";
import { Flash, FoodThumb, Icon, Pagination, Switch, TypePill } from "@/components/ui";
import { PageTitle } from "@/components/shells";
import { SubmitButton } from "@/components/client";
import { deleteItem, toggleAvailability } from "@/app/actions/staff";

const PER_PAGE = 10;

// 17 Staff – Menu Management (UC10, UC11 / FR10, FR11)
export default async function MenuManagement({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; cat?: string; avail?: string; page?: string; e?: string; ok?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const cat = Number(sp.cat) || 0;
  const avail = sp.avail === "1";
  const page = Math.max(1, Number(sp.page) || 1);

  const where: string[] = [];
  const params: unknown[] = [];
  if (q) { params.push(`%${q}%`); where.push(`m.item_name ILIKE $${params.length}`); }
  if (cat) { params.push(cat); where.push(`m.category_id = $${params.length}`); }
  if (avail) where.push("m.is_available");
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const [categories, countRow, items] = await Promise.all([
    getCategories(),
    sql<{ n: number }>(`SELECT COUNT(*) AS n FROM menu_item m ${w}`, params),
    sql<MenuItem>(
      `SELECT m.*, c.category_name FROM menu_item m JOIN category c ON c.category_id = m.category_id ${w}
       ORDER BY c.category_id, m.item_name LIMIT ${PER_PAGE} OFFSET ${(page - 1) * PER_PAGE}`,
      params,
    ),
  ]);
  const total = countRow[0]?.n ?? 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));

  const qs = (over: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    const merged = { q: q || undefined, cat: cat || undefined, avail: avail ? 1 : undefined, page, ...over };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "" && !(k === "page" && v === 1)) u.set(k, String(v));
    const s = u.toString();
    return `/staff/menu${s ? "?" + s : ""}`;
  };
  const here = qs({});

  return (
    <>
      <PageTitle title="Menu Items" subtitle="Manage today's menu, prices and availability">
        <Link href="/staff/menu/new" className="btn btn-primary btn-md w-[140px]">+&nbsp; Add Item</Link>
      </PageTitle>

      <form className="mb-4 flex flex-wrap items-center gap-3" action="/staff/menu">
        <label className="flex h-[42px] w-full max-w-[320px] items-center gap-2 rounded-[10px] border border-line bg-white px-3">
          <Icon name="search" size={18} className="text-muted" />
          <input name="q" defaultValue={q} placeholder="Search items…" aria-label="Search items" className="h-full flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint" />
        </label>
        <select name="cat" defaultValue={cat || ""} aria-label="Category" className="input !h-[42px] !w-[190px] !rounded-[10px]">
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c.category_id} value={c.category_id}>{c.category_name}</option>)}
        </select>
        <label className="flex items-center gap-2 text-[13px] font-medium">
          <input type="checkbox" name="avail" value="1" defaultChecked={avail} className="size-4 accent-brand" />
          Available only
        </label>
        <button className="btn btn-ghost btn-md">Apply</button>
        {(q || cat || avail) && <Link href="/staff/menu" className="text-[13px] font-semibold text-brand">Clear</Link>}
      </form>

      {(sp.e || sp.ok) && <div className="mb-4"><Flash error={sp.e} ok={sp.ok} /></div>}

      <div className="card overflow-x-auto">
        <table className="grid min-w-[760px]">
          <thead>
            <tr><th className="w-[60px]"></th><th>Item</th><th>Category</th><th>Price</th><th>Stock / Prep</th><th>Type</th><th>Available</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr><td colSpan={8} className="py-10 text-center text-muted">No items match these filters.</td></tr>
            )}
            {items.map((i) => (
              <tr key={i.item_id}>
                <td className="!py-2"><FoodThumb name={i.item_name} imageUrl={i.image_url} size={36} radius={8} /></td>
                <td className="font-medium">{i.item_name}</td>
                <td>{i.category_name}</td>
                <td>{inr(i.price)}</td>
                <td className="text-[12px] text-muted">
                  {i.daily_stock !== null ? (
                    <span className={i.daily_stock <= 5 ? "font-semibold text-warn" : ""}>{i.daily_stock} left</span>
                  ) : "∞"} · ~{i.prep_mins}m
                </td>
                <td><TypePill veg={i.is_veg} /></td>
                <td>
                  <form action={toggleAvailability}>
                    <input type="hidden" name="item_id" value={i.item_id} />
                    <input type="hidden" name="back" value={here} />
                    <button aria-label={`${i.is_available ? "Mark out of stock" : "Mark available"}: ${i.item_name}`} title={i.is_available ? "Available — click to mark Out of Stock" : "Out of Stock — click to mark Available"}>
                      <Switch on={i.is_available} />
                    </button>
                  </form>
                </td>
                <td>
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-brand">
                    <Link href={`/staff/menu/${i.item_id}/edit`} className="hover:underline">Edit</Link>
                    <span>·</span>
                    <form action={deleteItem}>
                      <input type="hidden" name="item_id" value={i.item_id} />
                      <input type="hidden" name="back" value={here} />
                      <SubmitButton className="font-semibold text-brand hover:underline" pendingText="…" confirm={`Delete "${i.item_name}"?`}>Delete</SubmitButton>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">Showing {items.length} of {total} items</p>
        <Pagination page={page} pages={pages} href={(p) => qs({ page: p })} />
      </div>
    </>
  );
}
