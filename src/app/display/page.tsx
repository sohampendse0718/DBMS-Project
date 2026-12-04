import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { homeFor } from "@/lib/session";
import { getCanteenSettings } from "@/lib/data";
import DisplayBoard, { type DisplayToken } from "./display-board";

export const dynamic = "force-dynamic";

export default async function DisplayPage() {
  const [tokens, settings, session] = await Promise.all([
    sql<DisplayToken>(
      `SELECT order_id, token_no, status, order_time, pickup_time, item_count
       FROM order_summary
       WHERE status IN ('PENDING', 'PREPARING', 'READY')
       ORDER BY order_time ASC`,
    ),
    getCanteenSettings(),
    getSession(),
  ]);

  const backHref = session ? homeFor(session.role) : "/";
  return <DisplayBoard tokens={tokens} accepting={settings.is_accepting_orders} backHref={backHref} />;
}
