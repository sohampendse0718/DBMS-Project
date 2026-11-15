"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { dbMessage, sqlOne } from "@/lib/db";
import { startSession } from "@/lib/auth";
import { homeFor, type Role } from "@/lib/session";

export type FormState = { error?: string; ok?: string } | undefined;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// UC01 Login
export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const u = await sqlOne<{ user_id: number; first_name: string; last_name: string; password_hash: string; role: Role; is_active: boolean }>(
    "SELECT user_id, first_name, last_name, password_hash, role, is_active FROM users WHERE LOWER(email) = $1",
    [email],
  );
  if (!u || !(await bcrypt.compare(password, u.password_hash))) return { error: "Incorrect email or password." };
  if (!u.is_active) return { error: "This account has been deactivated. Contact the canteen admin." };

  await startSession(u);
  redirect(homeFor(u.role));
}

// UC02 Register (students only — staff/admin accounts are created by the admin)
export async function register(_: FormState, form: FormData): Promise<FormState> {
  const first = String(form.get("first_name") ?? "").trim();
  const last = String(form.get("last_name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const phone = String(form.get("phone") ?? "").trim() || null;
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");

  if (!first || !last) return { error: "Enter your first and last name." };
  if (!EMAIL.test(email)) return { error: "Enter a valid email address." };
  if (phone && !/^[0-9+\-\s]{7,15}$/.test(phone)) return { error: "Enter a valid phone number (max 15 characters)." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (password !== confirm) return { error: "Passwords do not match." };
  if (!form.get("terms")) return { error: "Please accept the canteen terms of use." };

  let u;
  try {
    u = await sqlOne<{ user_id: number; first_name: string; last_name: string; role: Role }>(
      `INSERT INTO users (first_name, last_name, email, phone, password_hash, role)
       VALUES ($1, $2, $3, $4, $5, 'STUDENT')
       RETURNING user_id, first_name, last_name, role`,
      [first, last, email, phone, await bcrypt.hash(password, 10)],
    );
  } catch (e) {
    return { error: dbMessage(e) };
  }
  await startSession(u!);
  redirect("/menu");
}
