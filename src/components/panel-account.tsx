import { requireUser } from "@/lib/auth";
import { Avatar } from "./ui";
import { PageTitle } from "./shells";
import { PasswordForm, ProfileForm } from "./account-forms";

/** Profile / settings page shared by the Staff and Admin panels */
export default async function PanelAccount({ title, subtitle }: { title: string; subtitle: string }) {
  const me = await requireUser("STAFF", "ADMIN");
  const name = `${me.first_name} ${me.last_name}`;
  return (
    <>
      <PageTitle title={title} subtitle={subtitle} />
      <div className="card mb-5 flex max-w-[860px] items-center gap-4 p-5">
        <Avatar name={name} size={56} tone="blue" />
        <div>
          <p className="text-[17px] font-bold">{name}</p>
          <p className="text-[13px] text-muted">{me.email} · {me.role === "ADMIN" ? "Administrator" : "Canteen Staff"}</p>
        </div>
      </div>
      <div className="grid max-w-[860px] items-start gap-5 md:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 text-[16px] font-bold">Profile</h2>
          <ProfileForm first={me.first_name} last={me.last_name} phone={me.phone} email={me.email} />
        </section>
        <section className="card p-5">
          <h2 className="mb-4 text-[16px] font-bold">Change Password</h2>
          <PasswordForm />
        </section>
      </div>
    </>
  );
}
