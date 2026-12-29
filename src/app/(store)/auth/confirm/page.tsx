import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { confirmLinkAction } from "@/app/actions/auth";
import { AuthFrame } from "@/components/auth/auth-frame";
import { SubmitButton } from "@/components/ui/submit-button";

export const metadata: Metadata = { title: "Confirm", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Where emailed links lead. It takes a press of the button, because mail scanners open links by themselves. */
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string; type?: string; next?: string }> }) {
  const { token, type, next } = await searchParams;
  if (!token || (type !== "signup" && type !== "recovery")) redirect("/login?error=link");
  const reset = type === "recovery";
  return (
    <AuthFrame title={reset ? "Choose a new password" : "Confirm your email"} text={reset ? "Press the button, then type your new password." : "Press the button and your account is ready."}>
      <form action={confirmLinkAction}>
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="next" value={next ?? ""} />
        <SubmitButton size="lg">{reset ? "Go on" : "Confirm my email"}</SubmitButton>
      </form>
    </AuthFrame>
  );
}
