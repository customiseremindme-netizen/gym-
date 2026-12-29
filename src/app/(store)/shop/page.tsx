import type { Metadata } from "next";
import { getCatalog, getCategoryTree } from "@/lib/data/catalog";
import { getPublicSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { Listing, type SearchParams } from "@/components/shop/listing";
import { ListingHeader } from "@/components/shop/listing-header";
import { Empty } from "@/components/ui/empty";

export async function generateMetadata(): Promise<Metadata> {
  const { store } = await getPublicSettings();
  return { title: "All products", description: `Everything at ${store.name}: groceries, personal care, home care and garden supplies.`, alternates: { canonical: "/shop" } };
}

export default async function ShopPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [params, items, tree, site] = await Promise.all([searchParams, getCatalog(), getCategoryTree(), getRequestSiteUrl()]);
  return (
    <>
      <ListingHeader
        title="All products"
        text="Everything in the shop. Pick a department, or narrow it down with the filters."
        tone="leaf"
        pattern="furrow"
        crumbs={[{ name: "All products", href: "/shop" }]}
        site={site}
        links={tree.filter((c) => c.showInMenu).map((c) => ({ label: c.name, href: `/categories/${c.slug}` }))}
      />
      <Listing items={items} params={params} path="/shop" scope={{ parentId: null, title: "Department" }} empty={<Empty title="The shelves are empty" text="Products appear here as soon as they are added." />} />
    </>
  );
}
