"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { time12 } from "@/lib/format";
import { BrandMark } from "@/components/ui";

export type DisplayToken = {
  order_id: number;
  token_no: string;
  status: "PENDING" | "PREPARING" | "READY";
  order_time: string;
  pickup_time: string | null;
  item_count: number;
};

function playReadyChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.08, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
  } catch {}
}

export default function DisplayBoard({
  tokens,
  accepting,
  backHref,
}: {
  tokens: DisplayToken[];
  accepting: boolean;
  backHref: string;
}) {
  const router = useRouter();
  const [sound, setSound] = useState(false);
  const [connected, setConnected] = useState(false);
  const [clock, setClock] = useState("");
  const prevReadyRef = useRef<Set<number>>(new Set(tokens.filter((t) => t.status === "READY").map((t) => t.order_id)));
  const [freshIds, setFreshIds] = useState<number[]>([]);

  useEffect(() => {
    const fmt = () =>
      setClock(
        new Intl.DateTimeFormat("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        }).format(new Date()),
      );
    fmt();
    const id = setInterval(fmt, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const es = new EventSource("/api/events?tables=orders&public=1");
    let timer: ReturnType<typeof setTimeout> | null = null;
    es.addEventListener("connected", () => setConnected(true));
    es.addEventListener("db", () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 80);
    });
    es.onerror = () => setConnected(false);

    const fallback = setInterval(() => router.refresh(), 15_000);
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(fallback);
      es.close();
    };
  }, [router]);

  useEffect(() => {
    const curReady = tokens.filter((t) => t.status === "READY").map((t) => t.order_id);
    const newlyReady = curReady.filter((id) => !prevReadyRef.current.has(id));
    if (newlyReady.length > 0) {
      setFreshIds(newlyReady);
      if (sound) playReadyChime();
      const t = setTimeout(() => setFreshIds([]), 5000);
      prevReadyRef.current = new Set(curReady);
      return () => clearTimeout(t);
    }
    prevReadyRef.current = new Set(curReady);
  }, [tokens, sound]);

  const ready = tokens.filter((t) => t.status === "READY");
  const preparing = tokens.filter((t) => t.status === "PREPARING");
  const pending = tokens.filter((t) => t.status === "PENDING");

  function toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#14110f] text-[#faf7f2]">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-6 py-4">
        <div className="flex items-center gap-3">
          <BrandMark size={42} />
          <div>
            <h1 className="text-[20px] font-bold tracking-[-0.4px] sm:text-[22px]">Campus Canteen · Order Display</h1>
            <p className="text-[12px] text-[#b8afa6]">
              Live PostgreSQL LISTEN/NOTIFY Feed · {accepting ? "Accepting Pre-Orders" : "Orders Paused"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[12px] font-semibold">
            <span className={`size-2 rounded-full ${connected ? "animate-pulse bg-[#22c55e]" : "bg-[#eab308]"}`} />
            {connected ? "Live Push" : "Syncing"}
          </span>
          {clock && (
            <span className="rounded-full bg-white/10 px-3 py-1.5 font-mono text-[12px] text-[#e5ddd3]">
              {clock} IST
            </span>
          )}
          <button
            type="button"
            onClick={() => setSound((s) => !s)}
            className={`rounded-[10px] border px-3 py-1.5 text-[12px] font-semibold ${
              sound ? "border-[#22c55e] bg-[#22c55e]/20 text-[#86efac]" : "border-white/15 bg-white/5 text-[#d9d2c8]"
            }`}
          >
            {sound ? "Chime On" : "Chime Off"}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-[10px] border border-white/15 bg-white/5 px-3 py-1.5 text-[12px] font-semibold text-[#d9d2c8] hover:bg-white/10"
          >
            Fullscreen
          </button>
          <Link
            href={backHref}
            className="rounded-[10px] bg-brand px-3.5 py-1.5 text-[12px] font-semibold text-white hover:brightness-95"
          >
            ← Exit Display
          </Link>
        </div>
      </header>

      {/* Split Display Columns */}
      <main className="grid flex-1 gap-6 p-6 lg:grid-cols-[0.9fr_1.1fr]">
        {/* Left Column: Preparing & Pending */}
        <section className="flex flex-col rounded-[20px] border border-white/10 bg-[#1e1a17] p-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="size-3 rounded-full bg-[#3b82f6]" />
              <h2 className="text-[20px] font-bold tracking-[-0.3px]">Preparing in Kitchen</h2>
            </div>
            <span className="rounded-full bg-[#3b82f6]/20 px-3 py-1 text-[13px] font-bold text-[#93c5fd]">
              {preparing.length}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {preparing.length === 0 && (
              <p className="col-span-full py-10 text-center text-[14px] text-[#9c938a]">No orders currently preparing</p>
            )}
            {preparing.map((t) => (
              <div key={t.order_id} className="rounded-[16px] border border-[#3b82f6]/35 bg-[#3b82f6]/10 p-4 text-center">
                <p className="text-[34px] font-bold leading-none tracking-[-0.8px] text-[#93c5fd]">{t.token_no}</p>
                <p className="mt-2 text-[11px] text-[#b8afa6]">
                  {t.item_count} item{t.item_count === 1 ? "" : "s"} · {t.pickup_time ? time12(t.pickup_time) : "ASAP"}
                </p>
              </div>
            ))}
          </div>

          {/* Pending Queue Strip */}
          <div className="mt-auto border-t border-white/10 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-[#d9d2c8]">Queued (Pending Acceptance)</h3>
              <span className="text-[12px] font-bold text-[#fde047]">{pending.length} waiting</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {pending.length === 0 && <span className="text-[12px] text-[#9c938a]">Queue clear</span>}
              {pending.map((t) => (
                <span key={t.order_id} className="rounded-[10px] border border-[#eab308]/35 bg-[#eab308]/10 px-3 py-1.5 text-[15px] font-bold text-[#fde047]">
                  {t.token_no}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Right Column: Ready for Pickup */}
        <section className="flex flex-col rounded-[20px] border border-[#22c55e]/30 bg-[#17211a] p-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="size-3.5 animate-pulse rounded-full bg-[#22c55e]" />
              <h2 className="text-[22px] font-bold tracking-[-0.4px] text-[#86efac]">Now Serving · Ready for Pickup</h2>
            </div>
            <span className="rounded-full bg-[#22c55e]/20 px-3.5 py-1 text-[14px] font-bold text-[#86efac]">
              {ready.length}
            </span>
          </div>

          <div className="mt-5 grid flex-1 content-start gap-4 sm:grid-cols-2">
            {ready.length === 0 && (
              <div className="col-span-full flex flex-col items-center justify-center py-16 text-center text-[#9c938a]">
                <p className="text-[16px] font-semibold">No tokens ready at the counter yet</p>
                <p className="mt-1 text-[13px]">Tokens appear here automatically as soon as staff mark them Ready.</p>
              </div>
            )}
            {ready.map((t) => {
              const isFresh = freshIds.includes(t.order_id);
              return (
                <div
                  key={t.order_id}
                  className={`flex flex-col items-center justify-center rounded-[18px] border-2 px-5 py-7 text-center transition-all ${
                    isFresh
                      ? "border-[#4ade80] bg-[#22c55e]/25 shadow-[0_0_32px_rgba(34,197,94,0.35)]"
                      : "border-[#22c55e]/45 bg-[#22c55e]/15"
                  }`}
                >
                  {isFresh && (
                    <span className="mb-2 rounded-full bg-[#22c55e] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#052e16]">
                      Just Ready
                    </span>
                  )}
                  <p className="text-[52px] font-extrabold leading-none tracking-[-1.5px] text-white sm:text-[60px]">
                    {t.token_no}
                  </p>
                  <p className="mt-3 text-[12px] font-medium text-[#bbf7d0]">
                    {t.item_count} item{t.item_count === 1 ? "" : "s"} · Collect &amp; Pay at Counter
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 px-6 py-3 text-center text-[12px] text-[#b8afa6]">
        Show your Order Token at the counter · Pay via Cash or UPI · Auto-synced via PostgreSQL Triggers
      </footer>
    </div>
  );
}
