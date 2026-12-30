import type { Metadata } from "next";
import { NewGiftCard } from "@/components/admin/gift-cards/gift-card";
import { requireStaffPage } from "@/lib/auth/session";
import { todayIst } from "@/lib/db/rpc/helpers";
import { getEmailEnv } from "@/lib/env";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "New gift card" };

export default async function NewGiftCardPage() {
  await requireStaffPage("giftcards.write");
  const store = await getSetting("store");
  return <NewGiftCard today={todayIst()} mailReady={!!getEmailEnv()} shop={store.name} />;
}
