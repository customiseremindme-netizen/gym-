import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getPendingTwoStepUser, getSessionUser } from "@/lib/auth/session";
import { isSafeInternalPath } from "@/lib/validation/common";
import { AuthFrame } from "@/components/auth/auth-frame";
import { TwoStepForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Two-step sign-in", robots: { index: false, follow: false } };

export default async function TwoStepPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next: wanted } = await searchParams;
  const next = typeof wanted === "string" && isSafeInternalPath(wanted) ? wanted : "/account";
  if (await getSessionUser()) redirect(next);
  if (!(await getPendingTwoStepUser())) redirect("/login");
  return (
    <AuthFrame title="One more step" text="Open your authenticator app and type the six-digit code it shows.">
      <TwoStepForm next={next} />
    </AuthFrame>
  );
}
