import { notFound } from "next/navigation";
import { sqlOne } from "@/lib/db";
import { getCategories, type MenuItem } from "@/lib/data";
import ItemForm from "../../item-form";

export default async function EditItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [item, categories] = await Promise.all([
    sqlOne<MenuItem>(
      "SELECT m.*, c.category_name FROM menu_item m JOIN category c ON c.category_id = m.category_id WHERE m.item_id = $1",
      [Number(id) || 0],
    ),
    getCategories(),
  ]);
  if (!item) notFound();
  return <ItemForm item={item} categories={categories} />;
}
