import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";

/**
 * Supabase Auth client used on the server. It keeps no session of its own:
 * after Supabase checks the password, the app issues its own signed cookie
 * (see lib/auth.ts) carrying the user's role from public.users.
 */
export function supabaseAuth(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are not set in .env.local");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: "implicit" },
  });
}

/** Base URL of this app, for links inside Supabase emails. */
export async function appUrl() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Turn Supabase Auth errors into friendly text. */
export function authMessage(e: { message?: string; code?: string; status?: number } | null | undefined): string {
  const code = e?.code ?? "";
  const msg = e?.message ?? "";
  if (code === "invalid_credentials" || /invalid login credentials/i.test(msg)) return "Incorrect email or password.";
  if (code === "email_not_confirmed" || /email not confirmed/i.test(msg)) return "Please confirm your email first. Check your inbox (and spam) for the link.";
  if (code === "over_email_send_rate_limit" || /rate limit/i.test(msg)) return "Too many emails sent. Please wait a few minutes and try again.";
  if (code === "user_already_exists" || /already registered/i.test(msg)) return "That email is already registered. Try logging in.";
  if (code === "weak_password" || /password should/i.test(msg)) return msg || "Choose a stronger password.";
  if (code === "same_password") return "New password must be different from the old one.";
  if (/error sending/i.test(msg)) return "Could not send the email. The canteen's email (SMTP) settings need to be set up in Supabase.";
  console.error("Supabase Auth:", e);
  return msg || "Something went wrong. Please try again.";
}
