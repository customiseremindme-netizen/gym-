import type { Metadata } from "next";
import { ProductEditor } from "@/components/admin/products/editor";
import { productChoices } from "@/lib/admin/products";
import { requireStaffPage } from "@/lib/auth/session";
import { blankProduct } from "@/lib/products/draft";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";

export const metadata: Metadata = { title: "Add product" };

export default async function NewProductPage() {
  const { access } = await requireStaffPage("products.write");
  const [choices, settings, url] = await Promise.all([productChoices(), getAllSettings(), getRequestSiteUrl()]);
  return <ProductEditor product={null} start={blankProduct()} choices={choices} site={{ name: settings.store.name, url }} canStock={access.permissions.has("inventory.write")} pairs={[]} />;
}
