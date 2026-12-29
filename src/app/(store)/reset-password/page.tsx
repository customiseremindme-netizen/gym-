import type { Metadata } from "next";
import { hasResetProof } from "@/app/actions/auth";
import { requireUser } from "@/lib/auth/session";
import { AuthFrame } from "@/components/auth/auth-frame";
import { PasswordForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false, follow: false } };

export default async function ResetPasswordPage() {
  const user = await requireUser("/reset-password");
  return (
    <AuthFrame title="Choose a new password" text={`For ${user.email}`}>
      <PasswordForm askCurrent={!(await hasResetProof())} done={{ href: "/account", label: "Go to my account" }} />
    </AuthFrame>
  );
}
