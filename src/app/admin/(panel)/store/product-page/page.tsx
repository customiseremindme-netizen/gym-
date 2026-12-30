import type { Metadata } from "next";
import { ProductPageSettings } from "@/components/admin/store/product-page";
import { adButton } from "@/components/admin/ui/button";
import { Page } from "@/components/admin/ui/page";
import { requireStaffPage } from "@/lib/auth/session";
import { storeTokenValues } from "@/lib/cms/tokens";
import { getCatalog } from "@/lib/data/catalog";
import { getAllSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Product page" };

export default async function ProductPageSettingsPage() {
  await requireStaffPage("content.write");
  const [settings, catalog] = await Promise.all([getAllSettings(), getCatalog()]);
  const example = catalog[0];
  return (
    <Page
      title="Product page"
      subtitle="The same for every product"
      actions={
        example ? (
          <a href={`/products/${example.slug}`} target="_blank" rel="noreferrer" className={adButton()}>
            See it on a product
          </a>
        ) : undefined
      }
    >
      <ProductPageSettings initial={settings.product_page} words={storeTokenValues(settings)} />
    </Page>
  );
}
