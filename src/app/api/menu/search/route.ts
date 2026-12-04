import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { searchMenuFuzzy } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") ?? "";
  const veg = searchParams.get("veg") === "1";
  const avail = searchParams.get("avail") === "1";
  const cheap = searchParams.get("cheap") === "1";
  const rawCat = Number(searchParams.get("cat"));
  const cat = Number.isInteger(rawCat) && rawCat > 0 ? rawCat : null;

  const items = await searchMenuFuzzy({ q, veg, avail, cheap, cat });
  return NextResponse.json({ items, engine: "pg_trgm" });
}
