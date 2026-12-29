import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { phoneSignInAvailable } from "@/lib/auth/phone";
import { getSessionUser } from "@/lib/auth/session";
import { isSafeInternalPath } from "@/lib/validation/common";
import { AuthFrame } from "@/components/auth/auth-frame";
import { PhoneLogin } from "@/components/auth/phone-login";

export const metadata: Metadata = { title: "Sign in with your mobile number", robots: { index: false, follow: false } };

export default async function PhoneLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next: wanted } = await searchParams;
  const next = typeof wanted === "string" && isSafeInternalPath(wanted) ? wanted : "";
  if (await getSessionUser()) redirect(next || "/account");
  if (!(await phoneSignInAvailable())) redirect("/login");
  return (
    <AuthFrame title="Your mobile number">
      <PhoneLogin next={next} />
      <p className="mt-7">
        <Link href="/login" className="font-semibold text-leaf underline underline-offset-4">
          Sign in with email instead
        </Link>
      </p>
    </AuthFrame>
  );
}
