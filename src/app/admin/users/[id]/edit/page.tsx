import { notFound } from "next/navigation";
import { sqlOne } from "@/lib/db";
import UserForm from "../../user-form";

export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await sqlOne<{ user_id: number; first_name: string; last_name: string; email: string; phone: string | null; role: string; is_active: boolean }>(
    "SELECT user_id, first_name, last_name, email, phone, role, is_active FROM users WHERE user_id = $1",
    [Number(id) || 0],
  );
  if (!user) notFound();
  return <UserForm user={user} />;
}
