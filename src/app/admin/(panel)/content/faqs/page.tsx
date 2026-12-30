import type { Metadata } from "next";
import { Faqs } from "@/components/admin/content/faqs";
import { loadFaqs } from "@/lib/admin/content";
import { requireStaffPage } from "@/lib/auth/session";
import { storeTokenValues } from "@/lib/cms/tokens";
import { getAllSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "FAQs" };

export default async function FaqsAdminPage() {
  await requireStaffPage("content.write");
  const [faqs, settings] = await Promise.all([loadFaqs(), getAllSettings()]);
  return <Faqs faqs={faqs} words={storeTokenValues(settings)} />;
}
