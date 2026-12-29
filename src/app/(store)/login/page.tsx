import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { phoneSignInAvailable } from "@/lib/auth/phone";
import { getSessionUser } from "@/lib/auth/session";
import { getGoogleEnv } from "@/lib/env";
import { isSafeInternalPath } from "@/lib/validation/common";
import { AuthFrame } from "@/components/auth/auth-frame";
import { LoginForm } from "@/components/auth/forms";
import { Note } from "@/components/ui/field";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: true } };

const PROBLEMS: Record<string, string> = {
  link: "That link has been used or is too old. Sign in, or ask for a new one.",
  google: "Google didn't confirm who you are. Please try again, or use your email.",
  google_off: "Signing in with Google isn't available. Please use your email.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next: wanted, error } = await searchParams;
  const next = typeof wanted === "string" && isSafeInternalPath(wanted) ? wanted : "";
  const [user, phone] = await Promise.all([getSessionUser(), phoneSignInAvailable()]);
  if (user) redirect(next || "/account");
  return (
    <AuthFrame title="Sign in" text={next.startsWith("/admin") ? "This part of the store is for staff." : undefined}>
      {error ? (
        <Note tone="bad" className="mb-6">
          {PROBLEMS[error] ?? "Something went wrong. Please try again."}
        </Note>
      ) : null}
      <LoginForm next={next} google={!!getGoogleEnv()} phone={phone} />
    </AuthFrame>
  );
}
