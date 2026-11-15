// All DB timestamps are campus local time strings: "YYYY-MM-DD HH:MM:SS[.ffffff]"
export const TZ = "Asia/Kolkata";

export function inr(n: number | string | null | undefined) {
  const v = Number(n ?? 0);
  const frac = v % 1 !== 0;
  return "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: frac ? 2 : 0, minimumFractionDigits: frac ? 2 : 0 });
}

function parts(ts: string) {
  const [d, t = "00:00"] = ts.replace("T", " ").split(" ");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = t.split(":").map(Number);
  return { y, m, day, hh, mm, date: d };
}

export function todayISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function time12(ts: string | null | undefined) {
  if (!ts) return "—";
  const { hh, mm } = parts(ts);
  const h = hh % 12 || 12;
  return `${h}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`;
}

export function time24(ts: string) {
  const { hh, mm } = parts(ts);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONLONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAYLONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function weekday(iso: string) {
  const { y, m, day } = parts(iso);
  return new Date(Date.UTC(y, m - 1, day)).getUTCDay();
}

export function shortDate(iso: string) {
  const { m, day } = parts(iso);
  return `${day} ${MON[m - 1]}`;
}

/** "Aug 2026" */
export function monthYear(iso: string) {
  const { y, m } = parts(iso);
  return `${MON[m - 1]} ${y}`;
}

/** "Fri, 30 Oct" */
export function weekdayDate(iso: string) {
  const { m, day } = parts(iso);
  return `${DAY[weekday(iso)]}, ${day} ${MON[m - 1]}`;
}

/** "Mon 26" */
export function dayTick(iso: string) {
  return `${DAY[weekday(iso)]} ${parts(iso).day}`;
}

/** "Monday, 2 November 2026" */
export function longDate(iso: string) {
  const { y, m, day } = parts(iso);
  return `${DAYLONG[weekday(iso)]}, ${day} ${MONLONG[m - 1]} ${y}`;
}

/** "Monday, 2 Nov" */
export function mediumDate(iso: string) {
  const { m, day } = parts(iso);
  return `${DAYLONG[weekday(iso)]}, ${day} ${MON[m - 1]}`;
}

/** "Today, 10:52 AM" / "Yesterday, 1:05 PM" / "30 Oct, 11:02 AM" */
export function relDateTime(ts: string) {
  const { date } = parts(ts);
  const today = todayISO();
  const label = date === today ? "Today" : date === addDays(today, -1) ? "Yesterday" : shortDate(date);
  return `${label}, ${time12(ts)}`;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export type OrderStatus = "PENDING" | "PREPARING" | "READY" | "COMPLETED" | "CANCELLED";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: "Pending",
  PREPARING: "Preparing",
  READY: "Ready for Pickup",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
