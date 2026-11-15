"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveCategory } from "@/app/actions/admin";
import { Flash } from "@/components/ui";

export default function CategoryForm({ category }: { category?: { category_id: number; category_name: string; description: string | null } }) {
  const [state, action, pending] = useActionState(saveCategory, undefined);
  return (
    <form action={action} className="card flex flex-col gap-4 p-5">
      <h2 className="text-[16px] font-bold">{category ? "Edit Category" : "Add Category"}</h2>
      <Flash error={state?.error} />
      {category && <input type="hidden" name="category_id" value={category.category_id} />}
      <div>
        <label className="label" htmlFor="category_name">Category Name</label>
        <input id="category_name" name="category_name" required maxLength={50} defaultValue={category?.category_name} placeholder="e.g. Juices" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="description">Description</label>
        <textarea id="description" name="description" rows={3} maxLength={200} defaultValue={category?.description ?? ""} placeholder="Short description shown to students" className="input" />
      </div>
      <div className="flex gap-3">
        {category && <Link href="/admin/categories" className="btn btn-ghost btn-md flex-1">Cancel</Link>}
        <button disabled={pending} className="btn btn-primary btn-md flex-1">{pending ? "Saving…" : "Save Category"}</button>
      </div>
    </form>
  );
}
