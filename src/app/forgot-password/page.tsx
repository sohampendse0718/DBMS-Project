"use client";

import Link from "next/link";
import { useActionState } from "react";
import { forgotPassword } from "@/app/actions/auth";
import { Flash } from "@/components/ui";
import { MobileHeader } from "@/components/shells";

export default function ForgotPasswordPage() {
  const [state, action, pending] = useActionState(forgotPassword, undefined);
  return (
    <main className="mx-auto min-h-screen max-w-[430px] pb-8">
      <MobileHeader title="Forgot Password" back="/login" />
      <form action={action} className="flex flex-col gap-4 px-5 pt-4">
        <p className="text-[14px] text-muted">Enter the email you registered with. We&apos;ll send you a link to set a new password.</p>
        <Flash ok={state?.ok} error={state?.error} />
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required autoComplete="email" defaultValue={state?.email} placeholder="24bco068@college.edu" className="input" />
        </div>
        <button disabled={pending} className="btn btn-primary mt-1 w-full">{pending ? "Sending…" : "Send Reset Link"}</button>
        <p className="text-center text-[13px] text-muted">
          Remembered it? <Link href="/login" className="font-semibold text-brand">Log in</Link>
        </p>
      </form>
    </main>
  );
}
