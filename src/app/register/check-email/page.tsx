import Link from "next/link";
import { Icon } from "@/components/ui";
import { ResendForm } from "./resend-form";

// Shown after sign-up while the student confirms their email
export default async function CheckEmailPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email = "" } = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen max-w-[430px] flex-col items-center px-5 pb-8 pt-24 text-center">
      <span className="flex size-[96px] items-center justify-center rounded-full bg-brand-soft text-brand">
        <Icon name="receipt" size={40} />
      </span>
      <h1 className="mt-6 text-[26px] font-bold tracking-[-0.6px]">Check your email</h1>
      <p className="mt-2 text-[14px] text-muted">
        We sent a confirmation link to <b className="text-ink">{email || "your email"}</b>. Open it to activate your account, then log in.
      </p>
      <p className="mt-1 text-[12px] text-faint">Can&apos;t find it? Look in Spam / Promotions.</p>

      <div className="mt-8 w-full">
        <ResendForm email={email} />
      </div>
      <Link href="/login" className="btn btn-primary mt-3 w-full">Go to Log In</Link>
    </main>
  );
}
