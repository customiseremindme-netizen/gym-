import type { Metadata } from "next";
import { HomepageEditor } from "@/components/admin/store/homepage-editor";
import { pick } from "@/lib/admin/pick";
import { loadHomepage } from "@/lib/admin/storefront";
import { requireStaffPage } from "@/lib/auth/session";
import { linksIn } from "@/lib/cms/section-draft";

export const metadata: Metadata = { title: "Homepage editor" };

export default async function HomepageEditorPage() {
  await requireStaffPage("content.write");
  const home = await loadHomepage();
  const known = await pick("links", { ids: linksIn(home.draft) });
  return <HomepageEditor home={home} known={known} />;
}
