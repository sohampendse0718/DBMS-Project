import { MobileHeader } from "@/components/shells";
import { PasswordForm } from "@/components/account-forms";

export default function ChangePasswordPage() {
  return (
    <div className="pb-10">
      <MobileHeader title="Change Password" back="/profile" />
      <div className="px-5">
        <PasswordForm />
      </div>
    </div>
  );
}
