import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { sql, sqlOne } from "@/lib/db";
import { Flash, Icon, Pagination } from "@/components/ui";
import { PageTitle } from "@/components/shells";
import { SubmitButton } from "@/components/client";
import { deleteUser, toggleUserActive } from "@/app/actions/admin";

const PER_PAGE = 10;
const ROLE_PILL: Record<string, string> = { STUDENT: "bg-lane text-ink", STAFF: "bg-info-soft text-info", ADMIN: "bg-brand-soft text-brand" };
const ROLE_LABEL: Record<string, string> = { STUDENT: "Student", STAFF: "Staff", ADMIN: "Admin" };

type U = { user_id: number; first_name: string; last_name: string; email: string; phone: string | null; role: string; is_active: boolean; orders: number };

// 21 Admin – User Management (UC15 / FR14) + user report
export default async function UsersPage({ searchParams }: { searchParams: Promise<{ role?: string; q?: string; page?: string; e?: string; ok?: string }> }) {
  const me = await requireUser("ADMIN");
  const sp = await searchParams;
  const role = ["STUDENT", "STAFF", "ADMIN"].includes(sp.role ?? "") ? sp.role! : "";
  const q = (sp.q ?? "").trim();
  const page = Math.max(1, Number(sp.page) || 1);

  const where: string[] = [];
  const params: unknown[] = [];
  if (role) { params.push(role); where.push(`u.role = $${params.length}`); }
  if (q) { params.push(`%${q}%`); where.push(`(u.first_name || ' ' || u.last_name ILIKE $${params.length} OR u.email ILIKE $${params.length})`); }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const [counts, total, users] = await Promise.all([
    sqlOne<{ all: number; student: number; staff: number; admin: number }>(
      `SELECT COUNT(*) AS "all", COUNT(*) FILTER (WHERE role='STUDENT') AS student,
              COUNT(*) FILTER (WHERE role='STAFF') AS staff, COUNT(*) FILTER (WHERE role='ADMIN') AS admin FROM users`,
    ),
    sqlOne<{ n: number }>(`SELECT COUNT(*) AS n FROM users u ${w}`, params),
    sql<U>(
      `SELECT u.user_id, u.first_name, u.last_name, u.email, u.phone, u.role, u.is_active,
              (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.user_id) AS orders
       FROM users u ${w}
       ORDER BY CASE u.role WHEN 'ADMIN' THEN 0 WHEN 'STAFF' THEN 1 ELSE 2 END, u.first_name, u.last_name
       LIMIT ${PER_PAGE} OFFSET ${(page - 1) * PER_PAGE}`,
      params,
    ),
  ]);
  const n = total?.n ?? 0;
  const pages = Math.max(1, Math.ceil(n / PER_PAGE));
  const qs = (over: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ role: role || undefined, q: q || undefined, page: page > 1 ? page : undefined, ...over }))
      if (v !== undefined && v !== "" && !(k === "page" && v === 1)) u.set(k, String(v));
    const s = u.toString();
    return `/admin/users${s ? "?" + s : ""}`;
  };
  const here = qs({});
  const tab = (r: string, label: string, c?: number) => (
    <Link href={qs({ role: r || undefined, page: undefined })} className={`rounded-[10px] px-4 py-2 text-[13px] font-semibold ${role === r ? "bg-ink text-white" : "border border-line bg-white text-muted"}`}>
      {label} ({(c ?? 0).toLocaleString("en-IN")})
    </Link>
  );

  return (
    <>
      <PageTitle title="Users" subtitle="Manage accounts and assign roles">
        <Link href="/admin/users/new" className="btn btn-primary btn-md w-[140px]">+&nbsp; Add User</Link>
      </PageTitle>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {tab("", "All", counts?.all)}
        {tab("STUDENT", "Students", counts?.student)}
        {tab("STAFF", "Staff", counts?.staff)}
        {tab("ADMIN", "Admins", counts?.admin)}
        <form action="/admin/users" className="ml-auto">
          {role && <input type="hidden" name="role" value={role} />}
          <label className="flex h-[40px] w-[300px] max-w-full items-center gap-2 rounded-[10px] border border-line bg-white px-3">
            <Icon name="search" size={18} className="text-muted" />
            <input name="q" defaultValue={q} placeholder="Search by name or email…" aria-label="Search users" className="h-full flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint" />
          </label>
        </form>
      </div>

      {(sp.e || sp.ok) && <div className="mb-4"><Flash error={sp.e} ok={sp.ok} /></div>}

      <div className="card overflow-x-auto">
        <table className="grid min-w-[860px]">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Phone</th><th>Orders</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {users.length === 0 && <tr><td colSpan={7} className="py-10 text-center text-muted">No users found.</td></tr>}
            {users.map((u) => (
              <tr key={u.user_id} className={u.is_active ? "" : "text-muted"}>
                <td className="font-semibold">{u.first_name} {u.last_name}{u.user_id === me.user_id && <span className="ml-1 text-[11px] text-muted">(you)</span>}</td>
                <td>{u.email}</td>
                <td><span className={`pill ${ROLE_PILL[u.role]}`}>{ROLE_LABEL[u.role]}</span></td>
                <td>{u.phone || "—"}</td>
                <td>{u.role === "STUDENT" ? u.orders : "—"}</td>
                <td>
                  <form action={toggleUserActive}>
                    <input type="hidden" name="user_id" value={u.user_id} />
                    <input type="hidden" name="back" value={here} />
                    <button
                      disabled={u.user_id === me.user_id}
                      title={u.is_active ? "Click to deactivate" : "Click to activate"}
                      className={`pill ${u.is_active ? "bg-ok-soft text-ok" : "bg-lane text-muted"} disabled:cursor-default`}
                    >
                      {u.is_active ? "Active" : "Inactive"}
                    </button>
                  </form>
                </td>
                <td>
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-brand">
                    <Link href={`/admin/users/${u.user_id}/edit`} className="hover:underline">Edit</Link>
                    {u.user_id !== me.user_id && (
                      <>
                        <span>·</span>
                        <form action={deleteUser}>
                          <input type="hidden" name="user_id" value={u.user_id} />
                          <input type="hidden" name="back" value={here} />
                          <SubmitButton className="font-semibold text-brand hover:underline" pendingText="…" confirm={`Delete ${u.first_name} ${u.last_name}? This cannot be undone.`}>
                            Delete
                          </SubmitButton>
                        </form>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">
          Showing {n ? (page - 1) * PER_PAGE + 1 : 0}–{(page - 1) * PER_PAGE + users.length} of {n.toLocaleString("en-IN")} users
        </p>
        <Pagination page={page} pages={pages} href={(p) => qs({ page: p })} />
      </div>
    </>
  );
}
