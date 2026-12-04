import { notFound } from "next/navigation";
import { sqlOne } from "@/lib/db";
import { getFrequentlyOrderedTogether, type MenuItem } from "@/lib/data";
import ItemDetail from "./item-detail";

// 06 Item Detail
export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await sqlOne<MenuItem>(
    `SELECT m.item_id, m.item_name, m.description, m.price, m.is_veg, m.is_available,
            m.daily_stock, m.prep_mins, m.image_url, m.category_id, c.category_name
     FROM menu_item m JOIN category c ON c.category_id = m.category_id WHERE m.item_id = $1`,
    [Number(id) || 0],
  );
  if (!item) notFound();
  const pairings = await getFrequentlyOrderedTogether([item.item_id], 3);
  return <ItemDetail item={item} pairings={pairings} />;
}
