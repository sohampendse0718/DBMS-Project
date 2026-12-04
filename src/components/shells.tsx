"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Avatar, BrandMark, Icon, type IconName } from "./ui";
import { useCart } from "./cart";

/* ---------------- Student (mobile) ---------------- */

const TABS: { href: string; label: string; icon: IconName; match: RegExp }[] = [
  { href: "/menu", label: "Menu", icon: "home", match: /^\/(menu|search)/ },
  { href: "/cart", label: "Cart", icon: "bag", match: /^\/(cart|checkout)/ },
  { href: "/orders", label: "Orders", icon: "receipt", match: /^\/orders/ },
  { href: "/profile", label: "Profile", icon: "user", match: /^\/profile/ },
];

export function BottomNav() {
  const path = usePathname();
  const { count } = useCart();
  return (
    <nav className="fixed bottom-0 left-1/2 z-30 grid h-[76px] w-full max-w-[430px] -translate-x-1/2 grid-cols-4 border-t border-line bg-white pb-2 md:bottom-5 md:rounded-b-[28px]">
      {TABS.map((t) => {
        const active = t.match.test(path);
        return (
          <Link key={t.href} href={t.href} className={`relative flex flex-col items-center justify-center gap-1 text-[11px] ${active ? "font-semibold text-brand" : "font-medium text-faint"}`}>
            <span className="relative">
              <Icon name={t.icon} size={24} />
              {t.href === "/cart" && count > 0 && (
                <span className="absolute -right-2 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">{count}</span>
              )}
            </span>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileHeader({ title, back }: { title: string; back?: string }) {
  const router = useRouter();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-center bg-bg px-5">
      <button
        type="button"
        aria-label="Go back"
        onClick={() => (back ? router.push(back) : router.back())}
        className="absolute left-4 flex size-9 items-center justify-center rounded-full text-[22px] hover:bg-lane"
      >
        ←
      </button>
      <h1 className="text-[17px] font-bold">{title}</h1>
    </header>
  );
}

/** Dark "2 items · ₹38 · View Cart →" bar that floats above the bottom nav */
export function CartBar() {
  const { count, total } = useCart();
  if (count === 0) return null;
  return (
    <Link
      href="/cart"
      className="fixed bottom-[86px] left-1/2 z-20 flex h-[60px] w-[calc(100%-40px)] max-w-[390px] -translate-x-1/2 items-center justify-between rounded-[14px] bg-ink px-[18px] text-white shadow-lg md:bottom-[104px]"
    >
      <span>
        <span className="block text-[12px] text-[#d9d2c8]">{count} item{count > 1 ? "s" : ""}</span>
        <span className="block text-[16px] font-bold">₹{total}</span>
      </span>
      <span className="text-[15px] font-bold">View Cart&nbsp;&nbsp;→</span>
    </Link>
  );
}

/* ---------------- Staff / Admin (desktop panel) ---------------- */

type NavItem = { href: string; label: string; icon: IconName; exact?: boolean };

const STAFF_NAV: NavItem[] = [
  { href: "/staff/queue", label: "Order Queue", icon: "queue" },
  { href: "/staff/menu", label: "Menu Items", icon: "utensils" },
  { href: "/staff/completed", label: "Completed Orders", icon: "check" },
  { href: "/display", label: "Counter TV Board", icon: "bowl" },
  { href: "/staff/profile", label: "Profile", icon: "user" },
];

const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: "dash", exact: true },
  { href: "/admin/users", label: "Users", icon: "users" },
  { href: "/admin/categories", label: "Categories", icon: "tag" },
  { href: "/admin/reports", label: "Reports", icon: "chart" },
  { href: "/admin/db-inspector", label: "DB Inspector", icon: "lock" },
  { href: "/admin/settings", label: "Settings", icon: "sliders" },
];

// Admin may also run the kitchen screens (Requirement doc §6 permissions)
const ADMIN_EXTRA: NavItem[] = [
  { href: "/staff/queue", label: "Order Queue", icon: "queue" },
  { href: "/staff/menu", label: "Menu Items", icon: "utensils" },
  { href: "/display", label: "Counter TV Board", icon: "bowl" },
];

export function PanelShell({
  role,
  name,
  children,
}: {
  role: "STAFF" | "ADMIN";
  name: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const nav = role === "ADMIN" ? ADMIN_NAV : STAFF_NAV;
  const isActive = (n: NavItem) => (n.exact ? path === n.href : path === n.href || path.startsWith(n.href + "/")) || (n.href === "/staff/queue" && path.startsWith("/staff/orders"));

  const link = (n: NavItem) => {
    const a = isActive(n);
    return (
      <Link
        key={n.href + n.label}
        href={n.href}
        className={`flex h-10 items-center gap-[11px] rounded-[10px] px-[15px] text-[14px] ${a ? "bg-brand-soft font-semibold text-brand" : "font-medium text-muted hover:bg-bg"}`}
      >
        <Icon name={n.icon} size={20} />
        {n.label}
      </Link>
    );
  };

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[240px] shrink-0 flex-col border-r border-line bg-white px-4 py-6 md:flex">
        <div className="flex items-center gap-[10px] px-2">
          <BrandMark />
          <div>
            <p className="text-[15px] font-bold leading-tight">Campus Canteen</p>
            <p className="text-[12px] text-muted">{role === "ADMIN" ? "Admin Panel" : "Staff Panel"}</p>
          </div>
        </div>
        <nav className="mt-8 flex flex-col gap-2">
          {nav.map(link)}
          {role === "ADMIN" && (
            <>
              <p className="mt-4 px-[15px] text-[11px] font-semibold uppercase tracking-wide text-faint">Kitchen</p>
              {ADMIN_EXTRA.map(link)}
            </>
          )}
        </nav>
        <div className="mt-auto border-t border-line pt-[14px]">
          <div className="flex items-center gap-[10px] px-2">
            <Avatar name={name} size={34} tone="blue" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold">{name}</p>
              <p className="text-[11px] text-muted">{role === "ADMIN" ? "Administrator" : "Canteen Staff"}</p>
            </div>
            <a href="/logout" title="Log out" aria-label="Log out" className="text-muted hover:text-brand">
              <Icon name="logout" size={18} />
            </a>
          </div>
        </div>
      </aside>

      {/* Compact top bar for small screens */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 overflow-x-auto border-b border-line bg-white px-4 py-3 md:hidden">
          <BrandMark size={30} />
          {[...nav, ...(role === "ADMIN" ? ADMIN_EXTRA : [])].map((n) => (
            <Link key={n.href + n.label} href={n.href} className={`whitespace-nowrap rounded-[8px] px-3 py-1.5 text-[13px] ${isActive(n) ? "bg-brand-soft font-semibold text-brand" : "text-muted"}`}>
              {n.label}
            </Link>
          ))}
          <a href="/logout" className="ml-auto whitespace-nowrap text-[13px] font-semibold text-brand">Log out</a>
        </div>
        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-7">{children}</main>
      </div>
    </div>
  );
}

export function PageTitle({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-bold tracking-[-0.65px]">{title}</h1>
        {subtitle && <p className="mt-1 text-[13px] text-muted">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
