import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getSessionUser, getStaffAccess } from "@/lib/auth/session";
import { getUserDb } from "@/lib/db/client";
import { AccountNav } from "@/components/account/account-nav";

// No title here: it would take the store's name off the titles of the pages inside.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) return children; // Each page sends visitors to the sign-in page, and back afterwards.
  const [db, staff] = await Promise.all([getUserDb(), getStaffAccess()]);
  const { data } = (await db?.from("profiles").select("full_name").eq("id", user.id).maybeSingle()) ?? {};
  const name = data?.full_name?.trim().split(/\s+/)[0];
  return (
    <div className="wrap-site pt-8 lg:pt-12">
      <p className="display text-[2.6rem] text-ink sm:text-6xl">{name ? `Hello, ${name}` : "My account"}</p>
      <AccountNav staff={!!staff} />
      <div className="pt-8">{children}</div>
    </div>
  );
}
