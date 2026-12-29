import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCatalog, getCategories } from "@/lib/data/catalog";
import { applyRedirect } from "@/lib/redirects";
import { itemListJsonLd, JsonLd } from "@/lib/seo/jsonld";
import { getRequestSiteUrl } from "@/lib/site-url";
import { Listing, type SearchParams } from "@/components/shop/listing";
import { ListingHeader } from "@/components/shop/listing-header";
import { Empty } from "@/components/ui/empty";
import { LinkButton } from "@/components/ui/button";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const category = (await getCategories()).find((c) => c.slug === slug);
  if (!category) return {};
  return {
    title: category.seoTitle || category.name,
    description: category.seoDescription || category.description || undefined,
    alternates: { canonical: `/categories/${category.slug}` },
    openGraph: category.imageUrl ? { images: [category.imageUrl] } : undefined,
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const [query, categories, catalog, site] = await Promise.all([searchParams, getCategories(), getCatalog(), getRequestSiteUrl()]);
  const category = categories.find((c) => c.slug === slug);
  if (!category) {
    await applyRedirect(`/categories/${slug}`);
    notFound();
  }
  const parent = categories.find((c) => c.id === category.parentId);
  const top = parent ?? category;
  const siblings = categories.filter((c) => c.parentId === top.id);
  const items = catalog.filter((p) => p.categoryIds.includes(category.id));
  const crumbs = [...(parent ? [{ name: parent.name, href: `/categories/${parent.slug}` }] : []), { name: category.name, href: `/categories/${category.slug}` }];
  return (
    <>
      <ListingHeader
        title={category.name}
        localName={category.localName}
        text={category.description}
        tone={top.tone}
        pattern={top.pattern}
        imageUrl={category.imageUrl ?? top.imageUrl}
        crumbs={crumbs}
        site={site}
        links={siblings.length ? [{ label: "Everything", href: `/categories/${top.slug}`, current: category.id === top.id }, ...siblings.map((c) => ({ label: c.name, href: `/categories/${c.slug}`, current: c.id === category.id }))] : []}
      />
      <JsonLd data={itemListJsonLd(site, category.name, items)} />
      <Listing
        items={items}
        params={query}
        path={`/categories/${category.slug}`}
        scope={{ parentId: category.id, title: "Type" }}
        empty={
          <Empty title="Nothing here yet" text={`We're still filling the ${category.name.toLowerCase()} shelf.`}>
            <LinkButton href="/shop">See all products</LinkButton>
          </Empty>
        }
      />
    </>
  );
}
