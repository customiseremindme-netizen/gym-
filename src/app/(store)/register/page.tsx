import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { phoneSignInAvailable } from "@/lib/auth/phone";
import { getSessionUser } from "@/lib/auth/session";
import { getGoogleEnv } from "@/lib/env";
import { getPublicSettings } from "@/lib/settings";
import { isSafeInternalPath } from "@/lib/validation/common";
import { AuthFrame } from "@/components/auth/auth-frame";
import { RegisterForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Make an account", robots: { index: false, follow: true } };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; email?: string }> }) {
  const { next: wanted, email } = await searchParams;
  const next = typeof wanted === "string" && isSafeInternalPath(wanted) ? wanted : "";
  const [user, phone, settings] = await Promise.all([getSessionUser(), phoneSignInAvailable(), getPublicSettings()]);
  if (user) redirect(next || "/account");
  return (
    <AuthFrame title="Make an account" text="Keep your orders, addresses and saved items in one place, and buy the same basket again in two taps.">
      <RegisterForm next={next} email={typeof email === "string" ? email.slice(0, 254) : ""} google={!!getGoogleEnv()} phone={phone} news={settings.newsletter.enabled ? settings.newsletter.consent_text : null} />
    </AuthFrame>
  );
}
