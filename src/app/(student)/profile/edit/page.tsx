import { requireUser } from "@/lib/auth";
import { MobileHeader } from "@/components/shells";
import { ProfileForm } from "@/components/account-forms";

export default async function EditProfilePage() {
  const me = await requireUser("STUDENT");
  return (
    <div className="pb-10">
      <MobileHeader title="Edit Profile" back="/profile" />
      <div className="px-5">
        <ProfileForm first={me.first_name} last={me.last_name} phone={me.phone} email={me.email} />
      </div>
    </div>
  );
}
