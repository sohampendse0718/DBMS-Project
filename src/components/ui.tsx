import Link from "next/link";
import { foodImage } from "@/lib/food";
import { STATUS_LABEL, initials, type OrderStatus } from "@/lib/format";

export type IconName =
  | "bowl" | "search" | "home" | "bag" | "receipt" | "user" | "queue" | "utensils" | "check"
  | "dash" | "users" | "tag" | "chart" | "sliders" | "edit" | "lock" | "help" | "logout";

export function Icon({ name, size = 20, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={`icon ${className}`}
      style={{ width: size, height: size, ["--icon" as string]: `url(/icons/${name}.svg)` }}
    />
  );
}

export function BrandMark({ size = 38 }: { size?: number }) {
  return (
    <span className="inline-flex items-center justify-center rounded-[10px] bg-brand text-white" style={{ width: size, height: size }}>
      <Icon name="bowl" size={Math.round(size * 0.58)} />
    </span>
  );
}

export function FoodThumb({ name, imageUrl, size = 72, radius = 10 }: { name: string; imageUrl?: string | null; size?: number; radius?: number }) {
  const src = foodImage(name, imageUrl);
  if (src)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className="shrink-0 object-cover" style={{ width: size, height: size, borderRadius: radius }} />;
  return (
    <span className="inline-flex shrink-0 items-center justify-center bg-brand-soft text-brand" style={{ width: size, height: size, borderRadius: radius }}>
      <Icon name="bowl" size={Math.round(size * 0.45)} />
    </span>
  );
}

/** Green / red square-with-dot food type mark */
export function VegMark({ veg }: { veg: boolean }) {
  const c = veg ? "#16a34a" : "#dc2626";
  return (
    <span className="inline-flex size-[14px] shrink-0 items-center justify-center rounded-[2px] border-[1.5px] bg-white" style={{ borderColor: c }} title={veg ? "Veg" : "Non-Veg"}>
      <span className="size-[7px] rounded-full" style={{ background: c }} />
    </span>
  );
}

const STATUS_STYLE: Record<OrderStatus, string> = {
  PENDING: "bg-warn-soft text-warn",
  PREPARING: "bg-info-soft text-info",
  READY: "bg-ok-soft text-ok",
  COMPLETED: "bg-ok-soft text-ok",
  CANCELLED: "bg-bad-soft text-bad",
};

export function StatusPill({ status, short }: { status: OrderStatus; short?: boolean }) {
  const label = short && status === "READY" ? "Ready" : STATUS_LABEL[status];
  return <span className={`pill ${STATUS_STYLE[status]}`}>{label}</span>;
}

export function PayPill({ paid }: { paid: boolean }) {
  return <span className={`pill ${paid ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>{paid ? "Paid" : "Unpaid"}</span>;
}

export function TypePill({ veg }: { veg: boolean }) {
  return <span className={`pill ${veg ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>{veg ? "Veg" : "Non-Veg"}</span>;
}

export function Avatar({ name, size = 40, tone = "brand" }: { name: string; size?: number; tone?: "brand" | "blue" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${tone === "blue" ? "bg-info-soft text-info" : "bg-brand-tint text-brand"}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.35) }}
    >
      {initials(name)}
    </span>
  );
}

/** Visual on/off switch (put inside a <button>) */
export function Switch({ on }: { on: boolean }) {
  return (
    <span className={`relative inline-block h-[22px] w-[40px] rounded-[11px] transition-colors ${on ? "bg-ok" : "bg-toggle"}`}>
      <span className={`absolute top-[2px] size-[18px] rounded-full bg-white shadow-sm transition-all ${on ? "left-[20px]" : "left-[2px]"}`} />
    </span>
  );
}

export function Flash({ error, ok }: { error?: string; ok?: string }) {
  if (!error && !ok) return null;
  return (
    <div
      role={error ? "alert" : "status"}
      className={`rounded-[12px] px-4 py-3 text-[13px] font-medium ${error ? "bg-bad-soft text-bad" : "bg-ok-soft text-ok"}`}
    >
      {error ?? ok}
    </div>
  );
}

export function Pagination({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  const btn = "inline-flex size-8 items-center justify-center rounded-[8px] text-[13px] font-semibold";
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1);
  return (
    <div className="flex items-center gap-1.5">
      <Link aria-label="Previous page" href={href(Math.max(1, page - 1))} className={`${btn} border border-line bg-white`}>‹</Link>
      {nums.map((n, i) => (
        <span key={n} className="flex items-center gap-1.5">
          {i > 0 && nums[i - 1] !== n - 1 && <span className="text-muted">…</span>}
          <Link href={href(n)} className={`${btn} ${n === page ? "bg-brand text-white" : "border border-line bg-white"}`}>{n}</Link>
        </span>
      ))}
      <Link aria-label="Next page" href={href(Math.min(pages, page + 1))} className={`${btn} border border-line bg-white`}>›</Link>
    </div>
  );
}

export function StatCard({ label, value, note, tone = "ok" }: { label: string; value: string; note?: string; tone?: "ok" | "warn" | "bad" | "muted" }) {
  const c = { ok: "text-ok", warn: "text-warn", bad: "text-bad", muted: "text-muted" }[tone];
  return (
    <div className="card p-5">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="mt-2 text-[28px] font-bold tracking-[-0.5px]">{value}</p>
      {note && <p className={`mt-1 text-[12px] ${c}`}>{note}</p>}
    </div>
  );
}
