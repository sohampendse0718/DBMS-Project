import { requireUser } from "@/lib/auth";
import { PanelShell } from "@/components/shells";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser("ADMIN");
  return <PanelShell role="ADMIN" name={`${me.first_name} ${me.last_name}`}>{children}</PanelShell>;
}
