import Link from "next/link";
import { BrandMark } from "@/components/ui";
import { LoginForm } from "./login-form";

// 02 Login — one login for every role; users land on their own panel
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ verified?: string; reset?: string }> }) {
  const sp = await searchParams;
  const notice = sp.verified
    ? "Email confirmed. You can log in now."
    : sp.reset
      ? "Password changed. Log in with your new password."
      : undefined;
  return (
    <div className="min-h-screen md:flex md:items-center md:justify-center md:bg-[#efe8de] md:px-4">
      <main className="mx-auto flex min-h-screen w-full max-w-[430px] flex-col px-5 pb-8 pt-12 md:min-h-0 md:rounded-[24px] md:border md:border-line md:bg-white md:p-8 md:shadow-sm">
        <div className="flex items-center justify-between">
          <BrandMark size={52} />
          <Link href="/" className="text-[13px] font-semibold text-brand hover:underline">← Home</Link>
        </div>
        <h1 className="mt-6 text-[28px] font-bold tracking-[-0.7px]">Welcome back</h1>
        <p className="mt-1 text-[14px] text-muted">Log in to pre-order from the canteen</p>

        <LoginForm notice={notice} />

        <div className="my-6 flex items-center gap-4 text-[13px] text-faint">
          <span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" />
        </div>
        <Link href="/register" className="btn btn-outline w-full">Create an Account</Link>

        <p className="mt-auto pt-8 text-center text-[12px] text-muted">
          Staff and Admin use the same login. You are taken to your panel based on your role.
        </p>
      </main>
    </div>
  );
}
