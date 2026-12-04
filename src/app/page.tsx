import Link from "next/link";
import { sql, sqlOne } from "@/lib/db";
import { getCanteenSettings, type MenuItem } from "@/lib/data";
import { inr } from "@/lib/format";
import { BrandMark, FoodThumb, VegMark } from "@/components/ui";

export const dynamic = "force-dynamic";

// 01 Responsive Landing Page (Mobile + Desktop)
export default async function LandingPage() {
  let settings = {
    is_accepting_orders: true,
    default_prep_mins: 10,
    banner_message: "Order now and pick up in ~10 min",
  };
  let highlights: MenuItem[] = [];
  let counts = { items: 13, categories: 6, active: 0 };

  try {
    const [s, items, stats] = await Promise.all([
      getCanteenSettings(),
      sql<MenuItem>(
        `SELECT m.item_id, m.item_name, m.description, m.price, m.is_veg, m.is_available,
                m.daily_stock, m.prep_mins, m.image_url, m.category_id, c.category_name
         FROM menu_item m
         JOIN category c ON c.category_id = m.category_id
         LEFT JOIN popular_items p ON p.item_id = m.item_id
         WHERE m.is_available = TRUE
         ORDER BY COALESCE(p.total_qty, 0) DESC, m.item_id
         LIMIT 4`,
      ),
      sqlOne<{ items: number; categories: number; active: number }>(
        `SELECT (SELECT COUNT(*) FROM menu_item WHERE is_available = TRUE)::int AS items,
                (SELECT COUNT(*) FROM category)::int AS categories,
                (SELECT COUNT(*) FROM orders WHERE status IN ('PENDING','PREPARING','READY'))::int AS active`,
      ),
    ]);
    settings = s;
    highlights = items;
    if (stats) counts = stats;
  } catch {
    // Graceful fallback if DB is unreachable during static checks
  }

  return (
    <div className="min-h-screen bg-bg text-ink">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark size={38} />
            <div>
              <span className="block text-[16px] font-bold leading-tight tracking-[-0.3px]">Campus Canteen</span>
              <span className="block text-[11px] text-muted">Pre-Order System</span>
            </div>
          </Link>

          <nav className="hidden items-center gap-7 text-[14px] font-medium text-muted md:flex">
            <a href="#menu-preview" className="hover:text-ink">Today&apos;s Menu</a>
            <a href="#how-it-works" className="hover:text-ink">How It Works</a>
            <a href="#roles" className="hover:text-ink">For Teams &amp; Staff</a>
            <Link href="/display" className="font-semibold text-brand hover:underline">Counter TV</Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link href="/login" className="btn btn-ghost btn-sm sm:btn-md">Log in</Link>
            <Link href="/register" className="btn btn-primary btn-sm sm:btn-md">Get Started</Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Split */}
        <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-12 pt-8 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-12 lg:py-16">
          <div>
            <div className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-semibold ${settings.is_accepting_orders ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}`}>
              <span className={`size-2 rounded-full ${settings.is_accepting_orders ? "animate-pulse bg-ok" : "bg-warn"}`} />
              {settings.is_accepting_orders
                ? `Accepting Pre-Orders · ~${settings.default_prep_mins} min avg`
                : "Pre-Orders Currently Paused"}
            </div>

            <h1 className="mt-5 text-[34px] font-bold leading-[1.08] tracking-[-1px] sm:text-[44px] lg:text-[52px] lg:tracking-[-1.4px]">
              Pre-order your break.{" "}
              <span className="text-brand">Skip the canteen queue.</span>
            </h1>

            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted sm:text-[17px]">
              Browse today&apos;s live menu from class, reserve a break pickup slot, track your token in real time, and pay at the counter when your food is ready.
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/register" className="btn btn-primary w-full sm:w-auto sm:px-7">
                Order Now — Create Account
              </Link>
              <Link href="/login" className="btn btn-outline w-full sm:w-auto sm:px-7">
                Log in (Student / Staff / Admin)
              </Link>
            </div>

            <dl className="mt-8 grid grid-cols-3 gap-3 border-t border-line pt-6 sm:max-w-md">
              <div>
                <dt className="text-[12px] text-muted">Available Now</dt>
                <dd className="mt-0.5 text-[22px] font-bold tracking-[-0.4px]">{counts.items} items</dd>
              </div>
              <div>
                <dt className="text-[12px] text-muted">Categories</dt>
                <dd className="mt-0.5 text-[22px] font-bold tracking-[-0.4px]">{counts.categories} groups</dd>
              </div>
              <div>
                <dt className="text-[12px] text-muted">Active Queue</dt>
                <dd className="mt-0.5 text-[22px] font-bold tracking-[-0.4px] text-brand">{counts.active} live</dd>
              </div>
            </dl>
          </div>

          {/* Live Menu Preview Card */}
          <div id="menu-preview" className="card overflow-hidden p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between rounded-[14px] bg-brand px-4 py-3.5 text-white">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-tint">Sample Order Token</p>
                <p className="mt-0.5 text-[28px] font-bold leading-none tracking-[-0.5px]">A-104</p>
              </div>
              <div className="text-right">
                <span className="pill bg-white text-brand">Ready for Pickup</span>
                <p className="mt-1.5 text-[11px] text-brand-tint">Pay at Counter · Cash / UPI</p>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between">
              <h2 className="text-[15px] font-bold">Popular Today</h2>
              <Link href="/login" className="text-[12px] font-semibold text-brand hover:underline">
                Full menu →
              </Link>
            </div>

            <ul className="mt-3 flex flex-col gap-2.5">
              {highlights.length === 0 && (
                <li className="rounded-[12px] bg-bg p-4 text-center text-[13px] text-muted">
                  Log in to browse today&apos;s fresh canteen menu.
                </li>
              )}
              {highlights.map((item) => (
                <li key={item.item_id} className="flex items-center gap-3 rounded-[12px] border border-line bg-bg/60 p-2.5">
                  <FoodThumb name={item.item_name} imageUrl={item.image_url} size={52} radius={10} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <VegMark veg={item.is_veg} />
                      <span className="truncate text-[14px] font-semibold">{item.item_name}</span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted">
                      {item.category_name} · ~{item.prep_mins} min
                      {item.daily_stock !== null && item.daily_stock <= 8 ? ` · ${item.daily_stock} left` : ""}
                    </p>
                  </div>
                  <span className="text-[14px] font-bold">{inr(item.price)}</span>
                </li>
              ))}
            </ul>

            <p className="mt-4 text-center text-[11px] text-muted">
              Live prices, stock quotas, and pickup slots synced directly with PostgreSQL
            </p>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="border-t border-line bg-white py-12">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-[22px] font-bold tracking-[-0.5px] sm:text-[26px]">How Pre-Ordering Works</h2>
            <p className="mt-1 text-[14px] text-muted">Zero counter crowding during short academic breaks.</p>

            <div className="mt-6 grid gap-4 md:grid-cols-3">
              {[
                {
                  step: "01",
                  title: "Browse & Lock Your Slot",
                  desc: "Pick available dishes with live daily stock checks and choose a break pickup window or ASAP.",
                },
                {
                  step: "02",
                  title: "Track Token in Real Time",
                  desc: "Receive an instant daily token (A-001…) and queue-aware ETA pushed straight from the kitchen.",
                },
                {
                  step: "03",
                  title: "Collect & Pay at Counter",
                  desc: "Walk up only when your status turns Ready for Pickup. Pay by cash or UPI at the counter.",
                },
              ].map((s) => (
                <div key={s.step} className="rounded-[14px] border border-line bg-bg p-5">
                  <span className="inline-flex rounded-[8px] bg-brand-soft px-2.5 py-1 text-[12px] font-bold text-brand">
                    Step {s.step}
                  </span>
                  <h3 className="mt-3 text-[16px] font-bold">{s.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Built for Every Role */}
        <section id="roles" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <h2 className="text-[22px] font-bold tracking-[-0.5px] sm:text-[26px]">One Database, Three Tailored Interfaces</h2>
          <p className="mt-1 text-[14px] text-muted">Role-based access backed by PostgreSQL triggers, constraints, and row-level locking.</p>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            <div className="card p-5">
              <span className="pill bg-brand-soft text-brand">Students</span>
              <h3 className="mt-3 text-[16px] font-bold">Mobile-First Ordering</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Typo-tolerant fuzzy search, live cart price verification, pickup slot reservations, and instant order status updates.
              </p>
            </div>
            <div className="card p-5">
              <span className="pill bg-info-soft text-info">Canteen Staff</span>
              <h3 className="mt-3 text-[16px] font-bold">Live Kitchen Queue</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Kanban order board sorted by arrival time with kitchen notes, 1-click stock toggles, and counter payment verification.
              </p>
            </div>
            <div className="card p-5">
              <span className="pill bg-ok-soft text-ok">Admin &amp; DBMS</span>
              <h3 className="mt-3 text-[16px] font-bold">Analytics &amp; Integrity</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Materialized sales views, SLA prep-time tracking, capacity controls, CSV exports, and strict SQL state-machine rules.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-white py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 text-[12px] text-muted sm:flex-row sm:px-6">
          <p>Campus Canteen Pre-Order System · Next.js &amp; PostgreSQL (Supabase)</p>
          <div className="flex items-center gap-4 font-semibold text-brand">
            <Link href="/display" className="hover:underline">Live Counter TV</Link>
            <Link href="/login" className="hover:underline">Log in</Link>
            <Link href="/register" className="hover:underline">Create Account</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
