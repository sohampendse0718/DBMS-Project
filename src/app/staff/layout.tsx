import { requireUser } from "@/lib/auth";
import { PanelShell } from "@/components/shells";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser("STAFF", "ADMIN");
  return (
    <PanelShell role={me.role === "ADMIN" ? "ADMIN" : "STAFF"} name={`${me.first_name} ${me.last_name}`}>
      {children}
    </PanelShell>
  );
}
