import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sqlOne } from "./db";
import { SESSION_COOKIE, signSession, verifySession, type Role, type Session } from "./session";

export type CurrentUser = {
  user_id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  role: Role;
  is_active: boolean;
};

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  return verifySession(jar.get(SESSION_COOKIE)?.value);
}

export async function startSession(u: { user_id: number; role: Role; first_name: string; last_name: string }) {
  const token = await signSession({ uid: u.user_id, role: u.role, name: `${u.first_name} ${u.last_name}` });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function endSession() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/**
 * Loads the signed-in user from the database on every request, so a role
 * change or deactivation by the admin takes effect immediately.
 */
export async function requireUser(...roles: Role[]): Promise<CurrentUser> {
  const s = await getSession();
  if (!s) redirect("/login");
  const u = await sqlOne<CurrentUser>(
    "SELECT user_id, first_name, last_name, email, phone, role, is_active FROM users WHERE user_id = $1",
    [s.uid],
  );
  if (!u || !u.is_active) redirect("/logout");
  if (roles.length && !roles.includes(u.role)) redirect("/");
  return u;
}
