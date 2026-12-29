import type { Metadata } from "next";
import { twoStepStatus } from "@/app/actions/security";
import { getUserPhone, maskPhone, phoneSignInAvailable } from "@/lib/auth/phone";
import { requireUser } from "@/lib/auth/session";
import { Security } from "@/components/account/security";

export const metadata: Metadata = { title: "Security" };

export default async function SecurityPage() {
  const user = await requireUser("/account/security");
  const [status, available, phone] = await Promise.all([twoStepStatus(), phoneSignInAvailable(), getUserPhone(user.id)]);
  return (
    <div className="[&>section:first-of-type]:border-t-0 [&>section:first-of-type]:pt-0">
      <h1 className="sr-only">Security</h1>
      <Security email={user.email ?? ""} status={status} phone={available || phone ? { linked: phone ? maskPhone(phone) : null } : null} />
    </div>
  );
}
