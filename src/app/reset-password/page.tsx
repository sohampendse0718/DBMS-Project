"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { resetPassword } from "@/app/actions/auth";
import { Flash } from "@/components/ui";
import { MobileHeader } from "@/components/shells";

// Opened from the Supabase reset email: /reset-password#access_token=…&refresh_token=…&type=recovery
export default function ResetPasswordPage() {
  const [state, action, pending] = useActionState(resetPassword, undefined);
  const [tokens, setTokens] = useState<{ access: string; refresh: string } | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const p = new URLSearchParams(window.location.hash.slice(1));
    const q = new URLSearchParams(window.location.search);
    const err = p.get("error_description") ?? q.get("error_description");
    if (err) setLinkError(err.replace(/\+/g, " "));
    else if (p.get("access_token") && p.get("refresh_token")) setTokens({ access: p.get("access_token")!, refresh: p.get("refresh_token")! });
    else setLinkError("This reset link is invalid or has expired.");
    // keep the tokens out of the address bar / history
    if (window.location.hash) history.replaceState(null, "", window.location.pathname);
    setReady(true);
  }, []);

  return (
    <main className="mx-auto min-h-screen max-w-[430px] pb-8">
      <MobileHeader title="Set New Password" back="/login" />
      <div className="px-5 pt-4">
        {!ready ? (
          <p className="text-[14px] text-muted">Checking your link…</p>
        ) : linkError ? (
          <div className="flex flex-col gap-4">
            <Flash error={linkError} />
            <Link href="/forgot-password" className="btn btn-primary w-full">Request a new link</Link>
          </div>
        ) : (
          <form action={action} className="flex flex-col gap-4">
            <Flash error={state?.error} />
            <input type="hidden" name="access_token" value={tokens!.access} />
            <input type="hidden" name="refresh_token" value={tokens!.refresh} />
            <div>
              <label className="label" htmlFor="password">New Password</label>
              <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="Min. 8 characters" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="confirm">Confirm New Password</label>
              <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" placeholder="Re-enter password" className="input" />
            </div>
            <button disabled={pending} className="btn btn-primary mt-1 w-full">{pending ? "Saving…" : "Save Password"}</button>
          </form>
        )}
      </div>
    </main>
  );
}
