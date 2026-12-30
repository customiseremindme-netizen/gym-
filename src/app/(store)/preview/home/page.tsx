import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HomeSections } from "@/components/home/sections";
import { PreviewBridge } from "@/components/home/preview-bridge";
import { getStaffAccess } from "@/lib/auth/session";
import { getDraftSections, getPublishedSections } from "@/lib/data/content";
import { getPublicSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Preview", robots: { index: false, follow: false } };

/**
 * The homepage inside the dashboard: the draft for the homepage editor, or with
 * ?show=live what visitors see now. Only for staff who may edit content.
 */
export default async function HomePreviewPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const access = await getStaffAccess();
  if (!access?.permissions.has("content.write")) notFound();
  const live = (await searchParams).show === "live";
  const [sections, settings] = await Promise.all([live ? getPublishedSections() : getDraftSections(), getPublicSettings()]);
  return (
    <>
      <HomeSections sections={sections} storeName={settings.store.name} preview={!live} />
      {live ? null : <PreviewBridge />}
    </>
  );
}
