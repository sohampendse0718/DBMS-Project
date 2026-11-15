"use client";

import { useActionState } from "react";
import { changePassword, updateProfile } from "@/app/actions/student";
import { Flash } from "./ui";

export function ProfileForm({ first, last, phone, email }: { first: string; last: string; phone: string | null; email: string }) {
  const [state, action, pending] = useActionState(updateProfile, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Flash error={state?.error} ok={state?.ok} />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="first_name">First Name</label>
          <input id="first_name" name="first_name" defaultValue={first} required maxLength={50} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="last_name">Last Name</label>
          <input id="last_name" name="last_name" defaultValue={last} required maxLength={50} className="input" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" value={email} disabled className="input bg-lane text-muted" />
      </div>
      <div>
        <label className="label" htmlFor="phone">Phone Number</label>
        <input id="phone" name="phone" defaultValue={phone ?? ""} maxLength={15} className="input" />
      </div>
      <button disabled={pending} className="btn btn-primary w-full">{pending ? "Saving…" : "Save Changes"}</button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Flash error={state?.error} ok={state?.ok} />
      <div>
        <label className="label" htmlFor="current">Current Password</label>
        <input id="current" name="current" type="password" required autoComplete="current-password" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="password">New Password</label>
        <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="Min. 8 characters" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="confirm">Confirm New Password</label>
        <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
      </div>
      <button disabled={pending} className="btn btn-primary w-full">{pending ? "Saving…" : "Change Password"}</button>
    </form>
  );
}
