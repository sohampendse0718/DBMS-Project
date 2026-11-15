"use client";

import { useActionState } from "react";
import { resendConfirmation } from "@/app/actions/auth";
import { Flash } from "@/components/ui";

export function ResendForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(resendConfirmation, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="email" value={email} />
      <Flash ok={state?.ok} error={state?.error} />
      <button disabled={pending || !email} className="btn btn-outline w-full">{pending ? "Sending…" : "Resend email"}</button>
    </form>
  );
}
