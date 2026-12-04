"use client";

import { useState } from "react";

type SimResult = {
  rule: string;
  title: string;
  blocked: boolean;
  sql: string;
  code?: string;
  constraint?: string | null;
  message: string;
  durationMs?: number;
  race?: { worker: string; status: "COMMITTED" | "ROLLED BACK"; detail: string }[];
};

type ExplainResult = {
  title: string;
  note: string;
  sql: string;
  plan: string[];
  durationMs: number;
};

const SIM_TESTS = [
  { key: "unpaid_complete", label: "Complete Unpaid Order", tag: "Trigger + CHECK" },
  { key: "skip_status", label: "Skip PENDING → COMPLETED", tag: "FSM Trigger" },
  { key: "out_of_stock", label: "Order Out-of-Stock Item", tag: "Stock Trigger" },
  { key: "qty_bounds", label: "Insert Quantity = 25", tag: "CHECK (1..10)" },
  { key: "concurrency_race", label: "2-Tab Race for Last Item", tag: "SELECT FOR UPDATE" },
] as const;

const EXPLAIN_PRESETS = [
  { key: "active_queue", label: "Active Kitchen Queue (Partial Index)" },
  { key: "trgm_search", label: "Typo Search 'smosa' (GIN pg_trgm)" },
  { key: "market_basket", label: "Often Ordered Together (Self-Join)" },
  { key: "materialized_view", label: "Daily Analytics (Materialized View)" },
] as const;

export default function DbInspectorClient() {
  const [simBusy, setSimBusy] = useState<string | null>(null);
  const [simRes, setSimRes] = useState<SimResult | null>(null);

  const [expBusy, setExpBusy] = useState<string | null>(null);
  const [expRes, setExpRes] = useState<ExplainResult | null>(null);

  async function runSim(rule: string) {
    setSimBusy(rule);
    try {
      const r = await fetch("/api/admin/db-inspector", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "simulate", rule }),
      });
      if (r.ok) setSimRes(await r.json());
    } finally {
      setSimBusy(null);
    }
  }

  async function runExplain(preset: string) {
    setExpBusy(preset);
    try {
      const r = await fetch("/api/admin/db-inspector", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "explain", preset }),
      });
      if (r.ok) setExpRes(await r.json());
    } finally {
      setExpBusy(null);
    }
  }

  return (
    <div className="mt-6 grid gap-5 xl:grid-cols-2">
      {/* Break the Rules Simulator */}
      <section className="card p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold">Interactive &ldquo;Break the Rules&rdquo; Simulator</h2>
            <p className="mt-0.5 text-[12px] text-muted">
              Executes real illegal SQL &amp; concurrent races against PostgreSQL (rolled back cleanly).
            </p>
          </div>
          <span className="pill bg-brand-soft text-brand">Live DB Proofs</span>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {SIM_TESTS.map((t) => (
            <button
              key={t.key}
              type="button"
              disabled={simBusy !== null}
              onClick={() => runSim(t.key)}
              className="flex items-center justify-between rounded-[11px] border border-line bg-bg px-3.5 py-2.5 text-left text-[13px] font-semibold hover:border-brand disabled:opacity-50"
            >
              <span>{simBusy === t.key ? "Running…" : t.label}</span>
              <span className="pill bg-white text-[10px] text-muted">{t.tag}</span>
            </button>
          ))}
        </div>

        {simRes ? (
          <div className="mt-4 rounded-[14px] bg-[#1e1b18] p-4 text-[#faf7f2]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-bold text-[#fde047]">{simRes.title}</p>
              <div className="flex items-center gap-2 text-[11px]">
                {simRes.code && <span className="rounded bg-[#dc2626] px-2 py-0.5 font-mono font-bold">SQLSTATE {simRes.code}</span>}
                {simRes.durationMs !== undefined && <span className="text-[#b8afa6]">{simRes.durationMs} ms</span>}
              </div>
            </div>
            <pre className="mt-2.5 overflow-x-auto rounded-[8px] bg-black/35 p-2.5 font-mono text-[11.5px] text-[#e5ddd3]">
              {simRes.sql}
            </pre>
            <p className="mt-2.5 text-[12.5px] font-semibold text-[#fca5a5]">
              PostgreSQL Response: {simRes.message}
              {simRes.constraint ? ` (constraint: ${simRes.constraint})` : ""}
            </p>
            {simRes.race && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {simRes.race.map((w) => (
                  <div
                    key={w.worker}
                    className={`rounded-[10px] border p-2.5 text-[12px] ${
                      w.status === "COMMITTED"
                        ? "border-[#22c55e]/50 bg-[#22c55e]/15 text-[#bbf7d0]"
                        : "border-[#ef4444]/50 bg-[#ef4444]/15 text-[#fecaca]"
                    }`}
                  >
                    <p className="font-bold">{w.worker}: {w.status}</p>
                    <p className="mt-1 text-[11px] opacity-90">{w.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 rounded-[12px] border border-dashed border-line bg-bg p-4 text-center text-[12.5px] text-muted">
            Click any rule above to run a live constraint or concurrency attack on Supabase.
          </div>
        )}
      </section>

      {/* EXPLAIN ANALYZE Viewer */}
      <section className="card p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold">Live <code>EXPLAIN (ANALYZE, BUFFERS)</code> Viewer</h2>
            <p className="mt-0.5 text-[12px] text-muted">
              Inspect real PostgreSQL execution plans, scan types, and buffer cache hits.
            </p>
          </div>
          <span className="pill bg-info-soft text-info">Query Planner</span>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {EXPLAIN_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              disabled={expBusy !== null}
              onClick={() => runExplain(p.key)}
              className="rounded-[11px] border border-line bg-bg px-3.5 py-2.5 text-left text-[13px] font-semibold hover:border-brand disabled:opacity-50"
            >
              {expBusy === p.key ? "Profiling…" : p.label}
            </button>
          ))}
        </div>

        {expRes ? (
          <div className="mt-4 rounded-[14px] bg-[#1e1b18] p-4 text-[#faf7f2]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-bold text-[#93c5fd]">{expRes.title}</p>
              <span className="text-[11px] text-[#b8afa6]">{expRes.durationMs} ms</span>
            </div>
            <p className="mt-1 text-[11.5px] text-[#d9d2c8]">{expRes.note}</p>
            <pre className="mt-2.5 overflow-x-auto rounded-[8px] bg-black/35 p-2.5 font-mono text-[11px] text-[#a7f3d0]">
              {expRes.plan.join("\n")}
            </pre>
          </div>
        ) : (
          <div className="mt-4 rounded-[12px] border border-dashed border-line bg-bg p-4 text-center text-[12.5px] text-muted">
            Select a preset query above to inspect its live PostgreSQL query plan.
          </div>
        )}
      </section>
    </div>
  );
}
