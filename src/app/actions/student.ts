"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dbMessage, sql, sqlOne } from "@/lib/db";
import { requireUser, startSession } from "@/lib/auth";
import type { FormState } from "./auth";
import { authMessage, supabaseAuth } from "@/lib/supabase";

// UC06 Place Order — the whole cart becomes one order inside place_order()
export async function placeOrder(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser("STUDENT");
  let items: { item_id: number; quantity: number }[];
  try {
    items = JSON.parse(String(form.get("items") ?? "[]"));
  } catch {
    return { error: "Your cart could not be read. Please try again." };
  }
  items = items
    .map((i) => ({ item_id: Number(i.item_id), quantity: Number(i.quantity) }))
    .filter((i) => Number.isInteger(i.item_id) && Number.isInteger(i.quantity));
  if (items.length === 0) return { error: "Your cart is empty." };

  const pickup = String(form.get("pickup") ?? "");
  const pickupTime = /^\d{2}:\d{2}$/.test(pickup) ? pickup : null; // null = ASAP

  let order;
  try {
    order = await sqlOne<{ order_id: number; token_no: string }>(
      "SELECT * FROM place_order($1, $2::time, $3::jsonb)",
      [me.user_id, pickupTime, JSON.stringify(items)],
    );
  } catch (e) {
    return { error: dbMessage(e) };
  }
  revalidatePath("/orders");
  redirect(`/orders/${order!.order_id}/placed`);
}

// UC09 Cancel Order — only while Pending (also enforced by trg_order_status)
export async function cancelOrder(form: FormData) {
  const me = await requireUser("STUDENT");
  const id = Number(form.get("order_id"));
  let rows: unknown[] = [];
  let error: string | undefined;
  try {
    rows = await sql(
      "UPDATE orders SET status = 'CANCELLED' WHERE order_id = $1 AND user_id = $2 AND status = 'PENDING' RETURNING order_id",
      [id, me.user_id],
    );
    if (rows.length === 0) error = "This order can no longer be cancelled — the canteen has already accepted it.";
  } catch (e) {
    error = dbMessage(e);
  }
  revalidatePath("/orders");
  redirect(error ? `/orders/${id}/details?e=${encodeURIComponent(error)}` : `/orders/${id}/details?ok=cancelled`);
}

// Profile (all roles)
export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const first = String(form.get("first_name") ?? "").trim();
  const last = String(form.get("last_name") ?? "").trim();
  const phone = String(form.get("phone") ?? "").trim() || null;
  if (!first || !last) return { error: "Enter your first and last name." };
  if (phone && !/^[0-9+\-\s]{7,15}$/.test(phone)) return { error: "Enter a valid phone number (max 15 characters)." };
  try {
    await sql("UPDATE users SET first_name = $1, last_name = $2, phone = $3 WHERE user_id = $4", [first, last, phone, me.user_id]);
  } catch (e) {
    return { error: dbMessage(e) };
  }
  await startSession({ user_id: me.user_id, role: me.role, first_name: first, last_name: last });
  revalidatePath("/", "layout");
  return { ok: "Profile updated." };
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const current = String(form.get("current") ?? "");
  const next = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (next.length < 8) return { error: "New password must be at least 8 characters." };
  if (next !== confirm) return { error: "New passwords do not match." };
  // Check the current password with Supabase Auth, then change it there
  const sb = supabaseAuth();
  const { data, error } = await sb.auth.signInWithPassword({ email: me.email, password: current });
  if (error || !data.session) return { error: error?.code === "invalid_credentials" ? "Current password is incorrect." : authMessage(error) };
  const { error: upErr } = await sb.auth.updateUser({ password: next });
  await sb.auth.signOut().catch(() => {});
  if (upErr) return { error: authMessage(upErr) };
  return { ok: "Password changed." };
}
