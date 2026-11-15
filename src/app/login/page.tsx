"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login } from "@/app/actions/auth";
import { BrandMark, Flash } from "@/components/ui";

// 02 Login — one login for every role; users land on their own panel
export default function LoginPage() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <main className="mx-auto flex min-h-screen max-w-[430px] flex-col px-5 pb-8 pt-16">
      <BrandMark size={52} />
      <h1 className="mt-6 text-[28px] font-bold tracking-[-0.7px]">Welcome back</h1>
      <p className="mt-1 text-[14px] text-muted">Log in to pre-order from the canteen</p>

      <form action={action} className="mt-8 flex flex-col gap-4">
        <Flash error={state?.error} />
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required autoComplete="email" placeholder="24bco068@college.edu" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" name="password" type="password" required autoComplete="current-password" placeholder="••••••••••" className="input" />
        </div>
        <p className="-mt-1 text-right text-[13px] font-semibold text-brand" title="Ask the canteen admin to reset your password">
          Forgot password? Ask the admin
        </p>
        <button disabled={pending} className="btn btn-primary mt-1 w-full">{pending ? "Logging in…" : "Log In"}</button>
      </form>

      <div className="my-6 flex items-center gap-4 text-[13px] text-faint">
        <span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" />
      </div>
      <Link href="/register" className="btn btn-outline w-full">Create an Account</Link>

      <p className="mt-auto pt-10 text-center text-[12px] text-muted">
        Staff and Admin use the same login. You are taken to your panel based on your role.
      </p>
    </main>
  );
}
