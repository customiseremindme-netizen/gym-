import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth/auth-frame";
import { ForgotForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Forgot your password", robots: { index: false, follow: true } };

export default function ForgotPasswordPage() {
  return (
    <AuthFrame title="Forgot your password?" text="Type your email and we'll send you a link to choose a new one.">
      <ForgotForm />
    </AuthFrame>
  );
}
