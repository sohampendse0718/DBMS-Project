import Link from "next/link";
import { BrandMark } from "@/components/ui";

// 01 Splash
export default function Splash() {
  return (
    <main className="mx-auto flex min-h-screen max-w-[430px] flex-col bg-brand px-5 pb-10 text-white">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <span className="inline-flex size-[88px] items-center justify-center rounded-[24px] bg-white">
          <span className="text-brand">
            <BrandMark size={56} />
          </span>
        </span>
        <h1 className="mt-6 text-[30px] font-bold tracking-[-0.75px]">Campus Canteen</h1>
        <p className="mt-2 text-[15px] text-brand-tint">Pre-order your food. Skip the queue.</p>
      </div>
      <Link href="/register" className="btn w-full bg-white text-brand">Get Started</Link>
      <p className="mt-5 text-center text-[13px] text-brand-tint">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-white underline-offset-2 hover:underline">Log in</Link>
      </p>
    </main>
  );
}
