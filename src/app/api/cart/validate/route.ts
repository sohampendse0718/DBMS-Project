import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getCanteenSettings, getFrequentlyOrderedTogether, getPickupSlotsWithUsage, type MenuItem } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { item_ids?: unknown };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const ids = Array.isArray(body.item_ids)
    ? body.item_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : [];

  const [items, recommendations, slots, settings] = await Promise.all([
    ids.length
      ? sql<MenuItem>(
          `SELECT m.item_id, m.item_name, m.description, m.price, m.is_veg, m.is_available,
                  m.daily_stock, m.prep_mins, m.image_url, m.category_id, c.category_name
           FROM menu_item m JOIN category c ON c.category_id = m.category_id
           WHERE m.item_id = ANY($1::int[])`,
          [ids],
        )
      : Promise.resolve<MenuItem[]>([]),
    ids.length ? getFrequentlyOrderedTogether(ids, 3) : Promise.resolve<MenuItem[]>([]),
    getPickupSlotsWithUsage(),
    getCanteenSettings(),
  ]);

  return NextResponse.json({ items, recommendations, slots, settings });
}
