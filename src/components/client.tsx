"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";

export function SubmitButton({
  children,
  className = "btn btn-primary w-full",
  pendingText,
  confirm,
  disabled,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingText?: string; confirm?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      {...rest}
      type="submit"
      disabled={pending || disabled}
      className={className}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? pendingText ?? "Please wait…" : children}
    </button>
  );
}

/**
 * Real-time DB Push via PostgreSQL LISTEN/NOTIFY (SSE) with a gentle fallback timer.
 * Replaces polling-only refresh so updates land in <100ms when Postgres fires NOTIFY.
 */
export function LiveRefresh({
  tables = ["orders"],
  orderId,
  fallbackSeconds = 25,
}: {
  tables?: ("orders" | "menu_item" | "canteen_settings")[];
  orderId?: number;
  fallbackSeconds?: number;
}) {
  const router = useRouter();
  const tablesKey = tables.join(",");

  useEffect(() => {
    const qs = new URLSearchParams({ tables: tablesKey });
    if (orderId) qs.set("orderId", String(orderId));

    const es = new EventSource(`/api/events?${qs.toString()}`);
    let timer: ReturnType<typeof setTimeout> | null = null;

    const trigger = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 80);
    };

    es.addEventListener("db", trigger);

    const fallback = setInterval(() => router.refresh(), fallbackSeconds * 1000);
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(fallback);
      es.close();
    };
  }, [router, tablesKey, orderId, fallbackSeconds]);

  return null;
}

/** Kept for backward compatibility; uses LiveRefresh under the hood. */
export function AutoRefresh({ seconds = 20 }: { seconds?: number }) {
  return <LiveRefresh fallbackSeconds={seconds} />;
}

/** Submits its form as soon as the <select> changes. */
export function AutoSubmitSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}

export function PasswordField({ name, placeholder, autoComplete }: { name: string; placeholder?: string; autoComplete?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input name={name} type={show ? "text" : "password"} required minLength={8} placeholder={placeholder} autoComplete={autoComplete} className="input pr-16" />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-brand">
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}
