import type { Metadata } from "next";
import { CollectionEditor } from "@/components/admin/products/collection-editor";
import { productChoices } from "@/lib/admin/products";
import { requireStaffPage } from "@/lib/auth/session";
import { blankCollection } from "@/lib/products/shelves";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";

export const metadata: Metadata = { title: "Add collection" };

export default async function NewCollectionPage() {
  await requireStaffPage("products.write");
  const [choices, settings, url] = await Promise.all([productChoices(), getAllSettings(), getRequestSiteUrl()]);
  return <CollectionEditor id={null} start={blankCollection()} choices={choices} site={{ name: settings.store.name, url }} picked={[]} />;
}
