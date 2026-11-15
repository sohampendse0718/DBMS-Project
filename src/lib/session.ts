import { SignJWT, jwtVerify } from "jose";

export type Role = "ADMIN" | "STAFF" | "STUDENT";
export type Session = { uid: number; role: Role; name: string };

export const SESSION_COOKIE = "canteen_session";

function key() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET must be set (at least 16 characters).");
  return new TextEncoder().encode(s);
}

export async function signSession(s: Session) {
  return new SignJWT(s).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("7d").sign(key());
}

export async function verifySession(token?: string): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return { uid: Number(payload.uid), role: payload.role as Role, name: String(payload.name) };
  } catch {
    return null;
  }
}

export function homeFor(role: Role) {
  return role === "ADMIN" ? "/admin" : role === "STAFF" ? "/staff/queue" : "/menu";
}
