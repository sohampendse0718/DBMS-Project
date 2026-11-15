"use server";

import { redirect } from "next/navigation";
import { sqlOne } from "@/lib/db";
import { startSession } from "@/lib/auth";
import { homeFor, type Role } from "@/lib/session";
import { appUrl, authMessage, supabaseAuth } from "@/lib/supabase";

export type FormState = { error?: string; ok?: string; email?: string; unconfirmed?: boolean } | undefined;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// UC01 Login — password checked by Supabase Auth, role read from public.users
export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const { data, error } = await supabaseAuth().auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    const unconfirmed = error?.code === "email_not_confirmed" || /not confirmed/i.test(error?.message ?? "");
    return { error: authMessage(error), email, unconfirmed };
  }

  const u = await sqlOne<{ user_id: number; first_name: string; last_name: string; role: Role; is_active: boolean }>(
    "SELECT user_id, first_name, last_name, role, is_active FROM users WHERE auth_id = $1",
    [data.user.id],
  );
  if (!u) return { error: "No canteen profile is linked to this account. Contact the canteen admin." };
  if (!u.is_active) return { error: "This account has been deactivated. Contact the canteen admin." };

  await startSession(u);
  redirect(homeFor(u.role));
}

// UC02 Register (students only — staff/admin accounts are created by the admin).
// Supabase sends a confirmation email; the DB trigger creates the STUDENT row.
export async function register(_: FormState, form: FormData): Promise<FormState> {
  const first = String(form.get("first_name") ?? "").trim();
  const last = String(form.get("last_name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const phone = String(form.get("phone") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");

  if (!first || !last) return { error: "Enter your first and last name." };
  if (first.length > 50 || last.length > 50) return { error: "Names can be at most 50 characters." };
  if (!EMAIL.test(email) || email.length > 100) return { error: "Enter a valid email address." };
  if (phone && !/^[0-9+\-\s]{7,15}$/.test(phone)) return { error: "Enter a valid phone number (max 15 characters)." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (password !== confirm) return { error: "Passwords do not match." };
  if (!form.get("terms")) return { error: "Please accept the canteen terms of use." };

  const taken = await sqlOne("SELECT 1 FROM users WHERE LOWER(email) = $1", [email]);
  if (taken) return { error: "That email is already registered. Try logging in." };

  const { data, error } = await supabaseAuth().auth.signUp({
    email,
    password,
    options: {
      data: { first_name: first, last_name: last, phone },
      emailRedirectTo: `${await appUrl()}/login?verified=1`,
    },
  });
  if (error) return { error: authMessage(error) };
  // Supabase hides duplicate sign-ups by returning a user with no identities
  if (data.user && data.user.identities?.length === 0) return { error: "That email is already registered. Try logging in." };

  // Email confirmation switched off in Supabase -> a session comes back straight away
  if (data.session && data.user) {
    const u = await sqlOne<{ user_id: number; first_name: string; last_name: string; role: Role }>(
      "SELECT user_id, first_name, last_name, role FROM users WHERE auth_id = $1",
      [data.user.id],
    );
    if (u) {
      await startSession(u);
      redirect("/menu");
    }
  }
  redirect(`/register/check-email?email=${encodeURIComponent(email)}`);
}

export async function resendConfirmation(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { error: "Enter a valid email address." };
  const { error } = await supabaseAuth().auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: `${await appUrl()}/login?verified=1` },
  });
  if (error) return { error: authMessage(error), email };
  return { ok: `Confirmation email sent to ${email}.`, email };
}

// Forgot password — Supabase emails a reset link that opens /reset-password
export async function forgotPassword(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { error: "Enter a valid email address." };
  const { error } = await supabaseAuth().auth.resetPasswordForEmail(email, { redirectTo: `${await appUrl()}/reset-password` });
  if (error) return { error: authMessage(error), email };
  // Same answer whether or not the email exists, so accounts cannot be discovered
  return { ok: `If ${email} has an account, a reset link is on its way. Check your inbox (and spam).`, email };
}

// Reset password — the tokens come from the email link (URL fragment, read in the browser)
export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const access_token = String(form.get("access_token") ?? "");
  const refresh_token = String(form.get("refresh_token") ?? "");
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (!access_token || !refresh_token) return { error: "This reset link is invalid or has expired. Request a new one." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (password !== confirm) return { error: "Passwords do not match." };

  const sb = supabaseAuth();
  const { error: sErr } = await sb.auth.setSession({ access_token, refresh_token });
  if (sErr) return { error: "This reset link is invalid or has expired. Request a new one." };
  const { error } = await sb.auth.updateUser({ password });
  if (error) return { error: authMessage(error) };
  await sb.auth.signOut().catch(() => {});
  redirect("/login?reset=1");
}
