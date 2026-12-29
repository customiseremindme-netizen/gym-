import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { getUserDb } from "@/lib/db/client";
import { Addresses } from "@/components/account/addresses";

export const metadata: Metadata = { title: "My addresses" };

export default async function AddressesPage() {
  const user = await requireUser("/account/addresses");
  const db = await getUserDb();
  const [addresses, profile] = await Promise.all([
    db?.from("addresses").select("id, label, full_name, phone, line1, line2, landmark, city, state, pincode, is_default").eq("user_id", user.id).order("is_default", { ascending: false }).order("created_at", { ascending: false }),
    db?.from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle(),
  ]);
  return (
    <>
      <h1 className="sr-only">My addresses</h1>
      <Addresses items={addresses?.data ?? []} name={profile?.data?.full_name ?? ""} phone={profile?.data?.phone ?? ""} />
    </>
  );
}
