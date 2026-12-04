"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { saveItem } from "@/app/actions/staff";
import type { Category, MenuItem } from "@/lib/data";
import { BUILTIN_FOOD_IMAGES } from "@/lib/food";
import { inr } from "@/lib/format";
import { Flash, FoodThumb, Switch, VegMark } from "@/components/ui";

// 18 Staff – Add Menu Item (also used for Edit)
export default function ItemForm({ item, categories }: { item?: MenuItem; categories: Category[] }) {
  const [state, action, pending] = useActionState(saveItem, undefined);
  const [name, setName] = useState(item?.item_name ?? "");
  const [desc, setDesc] = useState(item?.description ?? "");
  const [price, setPrice] = useState(item ? String(item.price) : "");
  const [veg, setVeg] = useState(item?.is_veg ?? true);
  const [avail, setAvail] = useState(item?.is_available ?? true);
  const [stock, setStock] = useState(item?.daily_stock !== null && item?.daily_stock !== undefined ? String(item.daily_stock) : "");
  const [prep, setPrep] = useState(String(item?.prep_mins ?? 5));
  const [imgUrl, setImgUrl] = useState(item?.image_url ?? "");

  const typeBtn = (on: boolean) => `flex h-[46px] flex-1 items-center justify-center gap-2 rounded-[12px] border text-[14px] font-semibold ${on ? "border-brand bg-brand-soft text-brand" : "border-line bg-white"}`;

  return (
    <div className="max-w-[1000px]">
      <Link href="/staff/menu" className="text-[13px] font-semibold text-brand">← Back to Menu Items</Link>
      <h1 className="mt-2 text-[26px] font-bold tracking-[-0.65px]">{item ? "Edit Item" : "Add New Item"}</h1>
      <p className="mt-1 text-[13px] text-muted">Fill in the details. Students see it once it is marked available.</p>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        <form action={action} className="card flex flex-col gap-4 p-6">
          <Flash error={state?.error} />
          {item && <input type="hidden" name="item_id" value={item.item_id} />}
          <input type="hidden" name="is_veg" value={String(veg)} />

          <div>
            <label className="label" htmlFor="item_name">Item Name</label>
            <input id="item_name" name="item_name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Paneer Roll" className="input" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="category_id">Category</label>
              <select id="category_id" name="category_id" required defaultValue={item?.category_id ?? categories[0]?.category_id} className="input">
                {categories.map((c) => <option key={c.category_id} value={c.category_id}>{c.category_name}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="price">Price (₹)</label>
              <input id="price" name="price" type="number" required min="0.01" max="99999.99" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="40.00" className="input" />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="daily_stock">Daily Stock Quota (blank = unlimited)</label>
              <input id="daily_stock" name="daily_stock" type="number" min="0" max="10000" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Unlimited" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="prep_mins">Est. Prep Time (mins)</label>
              <input id="prep_mins" name="prep_mins" type="number" required min="1" max="120" value={prep} onChange={(e) => setPrep(e.target.value)} className="input" />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="image_url">Item Photo</label>
            <select id="image_url" name="image_url" value={imgUrl} onChange={(e) => setImgUrl(e.target.value)} className="input">
              {BUILTIN_FOOD_IMAGES.map((img) => (
                <option key={img.label} value={img.url}>{img.label}</option>
              ))}
            </select>
          </div>

          <div>
            <span className="label">Food Type</span>
            <div className="flex gap-3">
              <button type="button" className={typeBtn(veg)} onClick={() => setVeg(true)}><VegMark veg /> Veg</button>
              <button type="button" className={typeBtn(!veg)} onClick={() => setVeg(false)}><VegMark veg={false} /> Non-Veg</button>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="description">Description</label>
            <textarea id="description" name="description" rows={3} maxLength={200} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Soft roll stuffed with spiced paneer and veggies…" className="input" />
            <p className="mt-1 text-right text-[11px] text-faint">{desc.length}/200</p>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-[12px] bg-bg px-4 py-3">
            <span>
              <span className="block text-[14px] font-semibold">Available for ordering</span>
              <span className="block text-[12px] text-muted">Turn off to show as Out of Stock</span>
            </span>
            <input type="checkbox" name="is_available" checked={avail} onChange={(e) => setAvail(e.target.checked)} className="sr-only" />
            <Switch on={avail} />
          </label>

          <div className="mt-2 flex justify-end gap-3">
            <Link href="/staff/menu" className="btn btn-ghost btn-md w-[120px]">Cancel</Link>
            <button disabled={pending} className="btn btn-primary btn-md w-[140px]">{pending ? "Saving…" : "Save Item"}</button>
          </div>
        </form>

        <aside>
          <p className="mb-3 text-[13px] font-semibold text-muted">Student preview</p>
          <div className={`card flex gap-3 p-3 ${avail ? "" : "opacity-60"}`}>
            <FoodThumb name={name || "item"} imageUrl={imgUrl} />
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="flex items-center gap-1.5 text-[15px] font-semibold"><VegMark veg={veg} /><span className="truncate">{name || "Item name"}</span></p>
              <p className="mt-1 line-clamp-1 text-[12px] text-muted">{desc || "Description"}</p>
              <div className="mt-auto flex items-center justify-between pt-2">
                <div className="flex items-center gap-2">
                  <span className="text-[15px] font-bold">{inr(Number(price) || 0)}</span>
                  <span className="text-[11px] text-muted">~{Number(prep) || 5}m</span>
                </div>
                {avail ? (
                  <span className="flex h-7 w-[70px] items-center justify-center rounded-[8px] border border-brand text-[13px] font-bold text-brand">ADD</span>
                ) : (
                  <span className="text-[12px] font-semibold text-bad">Out of Stock</span>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
