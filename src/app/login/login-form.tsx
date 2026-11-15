"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, resendConfirmation } from "@/app/actions/auth";
import { Flash } from "@/components/ui";

export function LoginForm({ notice }: { notice?: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  const [resent, resend, resending] = useActionState(resendConfirmation, undefined);
  return (
    <>
      <form action={action} className="mt-8 flex flex-col gap-4">
        <Flash ok={!state?.error ? notice : undefined} error={state?.error} />
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required autoComplete="email" defaultValue={state?.email} placeholder="24bco068@college.edu" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" name="password" type="password" required autoComplete="current-password" placeholder="••••••••••" className="input" />
        </div>
        <Link href="/forgot-password" className="-mt-1 self-end text-[13px] font-semibold text-brand">
          Forgot password?
        </Link>
        <button disabled={pending} className="btn btn-primary mt-1 w-full">{pending ? "Logging in…" : "Log In"}</button>
      </form>

      {state?.unconfirmed && (
        <form action={resend} className="mt-3 flex flex-col gap-2">
          <input type="hidden" name="email" value={state.email ?? ""} />
          <Flash ok={resent?.ok} error={resent?.error} />
          <button disabled={resending} className="btn btn-outline w-full">{resending ? "Sending…" : "Resend confirmation email"}</button>
        </form>
      )}
    </>
  );
}
