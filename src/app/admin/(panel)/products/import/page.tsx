import type { Metadata } from "next";
import { ImportProducts } from "@/components/admin/products/import-products";
import { categoryChoices } from "@/lib/admin/products";
import { requireStaffPage } from "@/lib/auth/session";
import { getRequestSiteUrl } from "@/lib/site-url";

export const metadata: Metadata = { title: "Import products" };

export default async function ImportPage() {
  const { access } = await requireStaffPage("products.write");
  const [categories, site] = await Promise.all([categoryChoices(), getRequestSiteUrl()]);
  return <ImportProducts categories={categories} site={site} can={{ stock: access.permissions.has("inventory.write") }} />;
}
