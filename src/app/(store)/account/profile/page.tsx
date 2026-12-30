import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { getUserDb } from "@/lib/db/client";
import { isOnNewsletter } from "@/lib/newsletter";
import { getPublicSettings } from "@/lib/settings";
import { ProfileForm } from "@/components/account/profile-form";
import { PasswordForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "My details" };

export default async function ProfilePage() {
  const user = await requireUser("/account/profile");
  const [db, settings, news] = await Promise.all([getUserDb(), getPublicSettings(), user.email ? isOnNewsletter(user.email) : false]);
  const { data } = (await db?.from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle()) ?? {};
  return (
    <div className="grid gap-x-20 gap-y-12 lg:grid-cols-2">
      <section className="max-w-md">
        <h1 className="display-md mb-5 text-[1.8rem]">My details</h1>
        <ProfileForm name={data?.full_name ?? ""} phone={data?.phone ?? ""} email={user.email ?? ""} news={news} newsText={settings.newsletter.enabled ? settings.newsletter.consent_text : null} />
      </section>
      <section className="max-w-md">
        <h2 className="display-md mb-5 text-[1.8rem]">Password</h2>
        <PasswordForm askCurrent />
      </section>
    </div>
  );
}
