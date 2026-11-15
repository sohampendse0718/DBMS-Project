import Link from "next/link";
import { sql } from "@/lib/db";
import { Flash } from "@/components/ui";
import { PageTitle } from "@/components/shells";
import { SubmitButton } from "@/components/client";
import { deleteCategory } from "@/app/actions/admin";
import CategoryForm from "./category-form";

type C = { category_id: number; category_name: string; description: string | null; items: number };

// 23 Admin – Category Management (UC16)
export default async function CategoriesPage({ searchParams }: { searchParams: Promise<{ edit?: string; e?: string; ok?: string }> }) {
  const sp = await searchParams;
  const cats = await sql<C>(
    `SELECT c.category_id, c.category_name, c.description, COUNT(m.item_id) AS items
     FROM category c LEFT JOIN menu_item m ON m.category_id = c.category_id
     GROUP BY c.category_id ORDER BY c.category_id`,
  );
  const editing = cats.find((c) => c.category_id === Number(sp.edit));

  return (
    <>
      <PageTitle title="Categories" subtitle="Group menu items so students can browse easily" />
      {(sp.e || sp.ok) && <div className="mb-4"><Flash error={sp.e} ok={sp.ok} /></div>}
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_360px]">
        <div className="card overflow-x-auto">
          <table className="grid min-w-[600px]">
            <thead><tr><th>#</th><th>Category</th><th>Description</th><th>Items</th><th>Actions</th></tr></thead>
            <tbody>
              {cats.map((c, i) => (
                <tr key={c.category_id} className={editing?.category_id === c.category_id ? "bg-brand-soft" : ""}>
                  <td className="text-muted">{i + 1}</td>
                  <td className="font-semibold">{c.category_name}</td>
                  <td className="text-muted">{c.description || "—"}</td>
                  <td>{c.items}</td>
                  <td>
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-brand">
                      <Link href={`/admin/categories?edit=${c.category_id}`} className="hover:underline">Edit</Link>
                      <span>·</span>
                      <form action={deleteCategory}>
                        <input type="hidden" name="category_id" value={c.category_id} />
                        <SubmitButton
                          className="font-semibold text-brand hover:underline disabled:text-faint disabled:no-underline"
                          disabled={c.items > 0}
                          title={c.items > 0 ? "Move or delete its items first" : undefined}
                          pendingText="…"
                          confirm={`Delete category "${c.category_name}"?`}
                        >
                          Delete
                        </SubmitButton>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-4">
          <CategoryForm key={editing?.category_id ?? "new"} category={editing} />
          <div className="rounded-[14px] bg-warn-soft p-4 text-[13px]">
            <p className="font-semibold text-warn">Note</p>
            <p className="mt-1 text-ink">A category with items cannot be deleted. Move or delete its items first.</p>
          </div>
        </div>
      </div>
    </>
  );
}
