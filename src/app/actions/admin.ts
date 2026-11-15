"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dbMessage, sql } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import type { FormState } from "./auth";

const ROLES = ["ADMIN", "STAFF", "STUDENT"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function back(form: FormData, fallback: string) {
  const b = String(form.get("back") ?? "");
  return b.startsWith("/") && !b.startsWith("//") ? b : fallback;
}
function withMsg(url: string, key: "e" | "ok", msg: string) {
  const u = new URL(url, "http://x");
  u.searchParams.delete("e");
  u.searchParams.delete("ok");
  u.searchParams.set(key, msg);
  return u.pathname + u.search;
}

/* ---------------- Users & roles (UC15 / FR14) ---------------- */

export async function saveUser(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser("ADMIN");
  const id = Number(form.get("user_id")) || null;
  const first = String(form.get("first_name") ?? "").trim();
  const last = String(form.get("last_name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const phone = String(form.get("phone") ?? "").trim() || null;
  const role = String(form.get("role") ?? "");
  const active = form.get("is_active") === "on";
  const password = String(form.get("password") ?? "");

  if (!first || !last) return { error: "Enter the first and last name." };
  if (!EMAIL.test(email)) return { error: "Enter a valid email address." };
  if (phone && !/^[0-9+\-\s]{7,15}$/.test(phone)) return { error: "Enter a valid phone number (max 15 characters)." };
  if (!ROLES.includes(role)) return { error: "Choose a role." };
  if (!id && password.length < 8) return { error: "Set a temporary password of at least 8 characters." };
  if (id && password && password.length < 8) return { error: "New password must be at least 8 characters." };
  if (id === me.user_id && (role !== "ADMIN" || !active)) return { error: "You cannot remove your own admin access or deactivate yourself." };

  try {
    if (id) {
      await sql(
        `UPDATE users SET first_name = $1, last_name = $2, email = $3, phone = $4, role = $5, is_active = $6 WHERE user_id = $7`,
        [first, last, email, phone, role, active, id],
      );
      if (password) await sql("UPDATE users SET password_hash = $1 WHERE user_id = $2", [await bcrypt.hash(password, 10), id]);
    } else {
      await sql(
        `INSERT INTO users (first_name, last_name, email, phone, password_hash, role, is_active) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [first, last, email, phone, await bcrypt.hash(password, 10), role, active],
      );
    }
  } catch (e) {
    return { error: dbMessage(e) };
  }
  revalidatePath("/admin/users");
  redirect(`/admin/users?ok=${encodeURIComponent(id ? "User updated." : "User created.")}`);
}

export async function toggleUserActive(form: FormData) {
  const me = await requireUser("ADMIN");
  const id = Number(form.get("user_id"));
  const target = back(form, "/admin/users");
  if (id === me.user_id) redirect(withMsg(target, "e", "You cannot deactivate your own account."));
  await sql("UPDATE users SET is_active = NOT is_active WHERE user_id = $1", [id]);
  revalidatePath("/admin/users");
  redirect(target);
}

export async function deleteUser(form: FormData) {
  const me = await requireUser("ADMIN");
  const id = Number(form.get("user_id"));
  const target = back(form, "/admin/users");
  if (id === me.user_id) redirect(withMsg(target, "e", "You cannot delete your own account."));
  let msg: string;
  let key: "e" | "ok" = "ok";
  try {
    // orders.user_id is ON DELETE RESTRICT: a student with orders cannot be deleted
    await sql("DELETE FROM users WHERE user_id = $1", [id]);
    msg = "User deleted.";
  } catch (e) {
    key = "e";
    msg = (e as { code?: string }).code === "23503"
      ? "This user has placed orders, so the account cannot be deleted. Deactivate it instead."
      : dbMessage(e);
  }
  revalidatePath("/admin/users");
  redirect(withMsg(target, key, msg));
}

/* ---------------- Categories (UC16 / FR15) ---------------- */

export async function saveCategory(_: FormState, form: FormData): Promise<FormState> {
  await requireUser("ADMIN");
  const id = Number(form.get("category_id")) || null;
  const name = String(form.get("category_name") ?? "").trim();
  const description = String(form.get("description") ?? "").trim() || null;
  if (!name) return { error: "Enter a category name." };
  if (name.length > 50) return { error: "Category name must be 50 characters or fewer." };
  if (description && description.length > 200) return { error: "Description must be 200 characters or fewer." };
  try {
    if (id) await sql("UPDATE category SET category_name = $1, description = $2 WHERE category_id = $3", [name, description, id]);
    else await sql("INSERT INTO category (category_name, description) VALUES ($1, $2)", [name, description]);
  } catch (e) {
    return { error: dbMessage(e) };
  }
  revalidatePath("/admin/categories");
  redirect(`/admin/categories?ok=${encodeURIComponent(id ? "Category updated." : "Category added.")}`);
}

export async function deleteCategory(form: FormData) {
  await requireUser("ADMIN");
  const id = Number(form.get("category_id"));
  let url = "/admin/categories?ok=" + encodeURIComponent("Category deleted.");
  try {
    // menu_item.category_id is ON DELETE RESTRICT
    await sql("DELETE FROM category WHERE category_id = $1", [id]);
  } catch (e) {
    url = "/admin/categories?e=" + encodeURIComponent(
      (e as { code?: string }).code === "23503" ? "A category with items cannot be deleted. Move or delete its items first." : dbMessage(e),
    );
  }
  revalidatePath("/admin/categories");
  redirect(url);
}
