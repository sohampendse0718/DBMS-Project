import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, homeFor, verifySession, type Role } from "@/lib/session";

// Role-based access control (Requirement doc §6). Pages also re-check the role
// against the database, so this is the first line of defence, not the only one.
const RULES: { prefix: RegExp; roles: Role[] }[] = [
  { prefix: /^\/admin(\/|$)/, roles: ["ADMIN"] },
  { prefix: /^\/staff(\/|$)/, roles: ["STAFF", "ADMIN"] },
  { prefix: /^\/(menu|search|cart|checkout|orders|profile)(\/|$)/, roles: ["STUDENT"] },
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/" || pathname === "/login" || pathname.startsWith("/register") || pathname === "/forgot-password") {
    if (session) return NextResponse.redirect(new URL(homeFor(session.role), req.url));
    return NextResponse.next();
  }

  const rule = RULES.find((r) => r.prefix.test(pathname));
  if (!rule) return NextResponse.next();
  if (!session) return NextResponse.redirect(new URL("/login", req.url));
  if (!rule.roles.includes(session.role)) return NextResponse.redirect(new URL(homeFor(session.role), req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next|icons|food|favicon.ico|logout).*)"],
};
