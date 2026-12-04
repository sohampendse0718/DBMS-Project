"use client";

import Link from "next/link";
import { useActionState } from "react";
import { register } from "@/app/actions/auth";
import { Flash } from "@/components/ui";
import { MobileHeader } from "@/components/shells";

// 03 Register (UC02 / FR1)
export default function RegisterPage() {
  const [state, action, pending] = useActionState(register, undefined);
  return (
    <div className="min-h-screen md:flex md:items-center md:justify-center md:bg-[#efe8de] md:px-4 md:py-8">
      <main className="mx-auto min-h-screen w-full max-w-[430px] pb-8 md:min-h-0 md:overflow-hidden md:rounded-[24px] md:border md:border-line md:bg-white md:pb-8 md:shadow-sm">
        <MobileHeader title="Create Account" back="/login" />
      <form action={action} className="flex flex-col gap-4 px-5 pt-2">
        <Flash error={state?.error} />
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="first_name">First Name</label>
            <input id="first_name" name="first_name" required maxLength={50} placeholder="Soham" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="last_name">Last Name</label>
            <input id="last_name" name="last_name" required maxLength={50} placeholder="Pendse" className="input" />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="email">College Email</label>
          <input id="email" name="email" type="email" required maxLength={100} autoComplete="email" placeholder="24bco068@college.edu" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="phone">Phone Number</label>
          <input id="phone" name="phone" type="tel" maxLength={15} autoComplete="tel" placeholder="+91 98765 43210" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="Min. 8 characters" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="confirm">Confirm Password</label>
          <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" placeholder="Re-enter password" className="input" />
        </div>
        <label className="flex items-center gap-3 text-[13px]">
          <input type="checkbox" name="terms" required className="size-[18px] accent-brand" />
          I agree to the canteen terms of use
        </label>
        <button disabled={pending} className="btn btn-primary mt-2 w-full">{pending ? "Creating account…" : "Register"}</button>
        <p className="text-center text-[13px] text-muted">
          Already have an account? <Link href="/login" className="font-semibold text-brand">Log in</Link>
        </p>
      </form>
    </main>
    </div>
  );
}
