import type { Metadata } from "next";
import { Menus } from "@/components/admin/store/menus";
import { adButton } from "@/components/admin/ui/button";
import { Page } from "@/components/admin/ui/page";
import { pick } from "@/lib/admin/pick";
import { requireStaffPage } from "@/lib/auth/session";
import { linksIn } from "@/lib/cms/section-draft";
import { getCategoryTree } from "@/lib/data/catalog";
import { getAllSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Menus" };

export default async function MenusPage() {
  await requireStaffPage("content.write");
  const [{ announcement, navigation, footer }, tree] = await Promise.all([getAllSettings(), getCategoryTree()]);
  const initial = { announcement, navigation, footer };
  const known = await pick("links", { ids: linksIn([{ content: initial }]) });
  return (
    <Page
      title="Menus"
      subtitle="What stands around every page of your shop"
      actions={
        <a href="/" target="_blank" rel="noreferrer" className={adButton()}>
          View in shop
        </a>
      }
    >
      <Menus initial={initial} known={known} categories={tree.filter((c) => c.showInMenu).map((c) => c.name)} />
    </Page>
  );
}
