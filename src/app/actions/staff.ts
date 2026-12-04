"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dbMessage, sql } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import type { FormState } from "./auth";

/** Only allow redirects back into our own app. */
function safeBack(form: FormData, fallback: string) {
  const b = String(form.get("back") ?? "");
  return b.startsWith("/") && !b.startsWith("//") ? b : fallback;
}

function withParam(url: string, key: string, value: string) {
  const u = new URL(url, "http://x");
  u.searchParams.delete("e");
  u.searchParams.delete("ok");
  u.searchParams.set(key, value);
  return u.pathname + u.search;
}

/** Run a write; on DB error go back with ?e=message (trigger messages are user friendly). */
async function run(form: FormData, fallback: string, fn: () => Promise<unknown>, ok?: string) {
  const back = safeBack(form, fallback);
  let target = ok ? withParam(back, "ok", ok) : back;
  try {
    await fn();
  } catch (e) {
    target = withParam(back, "e", dbMessage(e));
  }
  revalidatePath("/staff", "layout");
  revalidatePath("/admin", "layout");
  redirect(target);
}

/* ---------------- Orders (UC12–UC14 / FR12, FR13) ---------------- */

const STATUSES = ["PREPARING", "READY", "COMPLETED", "CANCELLED"];

export async function setOrderStatus(form: FormData) {
  const me = await requireUser("STAFF", "ADMIN");
  const id = Number(form.get("order_id"));
  const status = String(form.get("status"));
  if (!STATUSES.includes(status)) redirect(withParam(safeBack(form, "/staff/queue"), "e", "Unknown status."));
  // trg_order_status rejects any move that skips a step or completes an unpaid order
  await run(form, "/staff/queue", () =>
    sql("UPDATE orders SET status = $2, handled_by = $3 WHERE order_id = $1", [id, status, me.user_id]),
  );
}

// Payment is received at the counter by canteen staff only (Requirement doc §6)
export async function markPaid(form: FormData) {
  const me = await requireUser("STAFF");
  const id = Number(form.get("order_id"));
  await run(form, "/staff/queue", () =>
    sql("UPDATE orders SET payment_status = 'PAID', handled_by = $2 WHERE order_id = $1", [id, me.user_id]),
  );
}

export async function payAndComplete(form: FormData) {
  const me = await requireUser("STAFF");
  const id = Number(form.get("order_id"));
  await run(form, "/staff/queue", () =>
    sql("UPDATE orders SET payment_status = 'PAID', status = 'COMPLETED', handled_by = $2 WHERE order_id = $1", [id, me.user_id]),
  );
}

/* ---------------- Menu items (UC10, UC11 / FR10, FR11) ---------------- */

export async function toggleAvailability(form: FormData) {
  await requireUser("STAFF", "ADMIN");
  const id = Number(form.get("item_id"));
  await run(form, "/staff/menu", () => sql("UPDATE menu_item SET is_available = NOT is_available WHERE item_id = $1", [id]));
}

export async function deleteItem(form: FormData) {
  await requireUser("STAFF", "ADMIN");
  const id = Number(form.get("item_id"));
  await run(
    form,
    "/staff/menu",
    async () => {
      try {
        await sql("DELETE FROM menu_item WHERE item_id = $1", [id]);
      } catch (e) {
        if ((e as { code?: string }).code === "23503")
          throw Object.assign(new Error("This item appears in past orders, so it cannot be deleted. Mark it Out of Stock instead."), { code: "P0001" });
        throw e;
      }
    },
    "Item deleted.",
  );
}

export async function saveItem(_: FormState, form: FormData): Promise<FormState> {
  await requireUser("STAFF", "ADMIN");
  const id = Number(form.get("item_id")) || null;
  const name = String(form.get("item_name") ?? "").trim();
  const description = String(form.get("description") ?? "").trim() || null;
  const price = Number(form.get("price"));
  const category = Number(form.get("category_id"));
  const isVeg = form.get("is_veg") === "true";
  const available = form.get("is_available") === "on";
  const rawStock = String(form.get("daily_stock") ?? "").trim();
  const dailyStock = rawStock === "" ? null : Number(rawStock);
  const prepMins = Number(form.get("prep_mins") ?? 5) || 5;
  const imageUrl = String(form.get("image_url") ?? "").trim().slice(0, 255) || null;

  if (!name) return { error: "Enter the item name." };
  if (name.length > 80) return { error: "Item name must be 80 characters or fewer." };
  if (description && description.length > 200) return { error: "Description must be 200 characters or fewer." };
  if (!Number.isFinite(price) || price <= 0 || price > 99999.99) return { error: "Enter a price greater than 0." };
  if (!category) return { error: "Choose a category." };
  if (dailyStock !== null && (!Number.isInteger(dailyStock) || dailyStock < 0 || dailyStock > 10000)) {
    return { error: "Daily stock must be blank (unlimited) or a whole number 0–10000." };
  }
  if (!Number.isInteger(prepMins) || prepMins < 1 || prepMins > 120) {
    return { error: "Prep time must be between 1 and 120 minutes." };
  }

  try {
    if (id)
      await sql(
        `UPDATE menu_item
            SET item_name = $1, description = $2, price = $3, is_veg = $4,
                is_available = $5, category_id = $6, daily_stock = $7, prep_mins = $8, image_url = $9
          WHERE item_id = $10`,
        [name, description, price.toFixed(2), isVeg, available, category, dailyStock, prepMins, imageUrl, id],
      );
    else
      await sql(
        `INSERT INTO menu_item (item_name, description, price, is_veg, is_available, category_id, daily_stock, prep_mins, image_url)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [name, description, price.toFixed(2), isVeg, available, category, dailyStock, prepMins, imageUrl],
      );
  } catch (e) {
    return { error: dbMessage(e) };
  }
  revalidatePath("/staff/menu");
  redirect(`/staff/menu?ok=${encodeURIComponent(id ? "Item updated." : "Item added.")}`);
}
