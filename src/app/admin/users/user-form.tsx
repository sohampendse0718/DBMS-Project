"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { saveUser } from "@/app/actions/admin";
import { Flash, Switch } from "@/components/ui";

type U = { user_id: number; first_name: string; last_name: string; email: string; phone: string | null; role: string; is_active: boolean };

const ROLES = [
  { v: "STUDENT", t: "Student", d: "Can order food" },
  { v: "STAFF", t: "Staff", d: "Manages menu & orders" },
  { v: "ADMIN", t: "Admin", d: "Full system access" },
];

// 22 Admin – Add User & Assign Role (also used for Edit)
export default function UserForm({ user }: { user?: U }) {
  const [state, action, pending] = useActionState(saveUser, undefined);
  const [role, setRole] = useState(user?.role ?? "STAFF");
  const [active, setActive] = useState(user?.is_active ?? true);

  return (
    <div className="flex justify-center py-4">
      <form action={action} className="card w-full max-w-[560px] p-7 shadow-xl">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-[20px] font-bold">{user ? "Edit User" : "Add New User"}</h1>
            <p className="mt-1 text-[13px] text-muted">
              {user ? "Update details, role or access." : "Give the user this temporary password; they can change it from their profile."}
            </p>
          </div>
          <Link href="/admin/users" aria-label="Close" className="text-[22px] leading-none text-muted hover:text-ink">×</Link>
        </div>

        <div className="mt-5 flex flex-col gap-4">
          <Flash error={state?.error} />
          {user && <input type="hidden" name="user_id" value={user.user_id} />}
          <input type="hidden" name="role" value={role} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="first_name">First Name</label>
              <input id="first_name" name="first_name" required maxLength={50} defaultValue={user?.first_name} placeholder="Sunita" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="last_name">Last Name</label>
              <input id="last_name" name="last_name" required maxLength={50} defaultValue={user?.last_name} placeholder="Naik" className="input" />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" name="email" type="email" required maxLength={100} defaultValue={user?.email} placeholder="sunita.n@canteen.edu" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="phone">Phone</label>
              <input id="phone" name="phone" maxLength={15} defaultValue={user?.phone ?? ""} placeholder="97654 88990" className="input" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="password">{user ? "Reset Password (leave blank to keep)" : "Temporary Password"}</label>
            <input id="password" name="password" type="text" minLength={8} required={!user} autoComplete="new-password" placeholder="Min. 8 characters" className="input" />
          </div>

          <div>
            <span className="label">Assign Role</span>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
              {ROLES.map((r) => (
                <button
                  key={r.v}
                  type="button"
                  role="radio"
                  aria-checked={role === r.v}
                  onClick={() => setRole(r.v)}
                  className={`rounded-[12px] border p-3 text-left ${role === r.v ? "border-brand bg-brand-soft" : "border-line bg-white"}`}
                >
                  <span className={`block text-[14px] font-semibold ${role === r.v ? "text-brand" : ""}`}>{r.t}</span>
                  <span className="block text-[12px] text-muted">{r.d}</span>
                </button>
              ))}
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-[12px] bg-bg px-4 py-3">
            <span className="text-[14px] font-semibold">Account active</span>
            <input type="checkbox" name="is_active" checked={active} onChange={(e) => setActive(e.target.checked)} className="sr-only" />
            <Switch on={active} />
          </label>

          <div className="mt-2 flex justify-end gap-3">
            <Link href="/admin/users" className="btn btn-ghost btn-md w-[120px]">Cancel</Link>
            <button disabled={pending} className="btn btn-primary btn-md w-[140px]">{pending ? "Saving…" : user ? "Save Changes" : "Create User"}</button>
          </div>
        </div>
      </form>
    </div>
  );
}
