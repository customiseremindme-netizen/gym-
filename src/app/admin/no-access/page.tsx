import type { Metadata } from "next";
import { LockKeyhole } from "lucide-react";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { adButton, LinkButton } from "@/components/admin/ui/button";
import { getSessionUser, getStaffAccess } from "@/lib/auth/session";

export const metadata: Metadata = { title: "No access" };

export default async function NoAccessPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/admin");
  const staff = await getStaffAccess();
  return (
    <main className="grid min-h-dvh place-items-center bg-ad-page p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-ad-card">
        <span className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-ad-fill text-ad-sub">
          <LockKeyhole aria-hidden className="size-6" strokeWidth={1.6} />
        </span>
        <h1 className="text-lg font-bold">{staff ? "This page isn't part of your role" : "This account can't open the admin"}</h1>
        <p className="mt-2 text-ad-sub">
          {staff
            ? "The store owner decides what each person can see and change. Ask them if you need this page."
            : `You are signed in as ${user.email ?? "a customer"}. Ask the store owner to add you as staff, or sign in with a staff account.`}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {staff ? (
            <LinkButton href="/admin" variant="primary" size="lg">
              Back to the admin
            </LinkButton>
          ) : (
            <form action={signOutAction}>
              <button type="submit" className={adButton({ variant: "primary", size: "lg" })}>
                Sign in with another account
              </button>
            </form>
          )}
          <LinkButton href="/" size="lg">
            Open the shop
          </LinkButton>
        </div>
      </div>
    </main>
  );
}
