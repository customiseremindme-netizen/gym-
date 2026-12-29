import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCollectionItems, getCollections } from "@/lib/data/catalog";
import { applyRedirect } from "@/lib/redirects";
import { itemListJsonLd, JsonLd } from "@/lib/seo/jsonld";
import { getRequestSiteUrl } from "@/lib/site-url";
import { plainText } from "@/lib/utils";
import { Listing, type SearchParams } from "@/components/shop/listing";
import { ListingHeader } from "@/components/shop/listing-header";
import { Empty } from "@/components/ui/empty";
import { LinkButton } from "@/components/ui/button";
import { Markdown } from "@/components/ui/markdown";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> };

const find = async (slug: string) => (await getCollections()).find((c) => c.slug === slug);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const collection = await find((await params).slug);
  if (!collection) return {};
  return {
    title: collection.seoTitle || collection.title,
    description: collection.seoDescription || plainText(collection.descriptionMd, 160) || undefined,
    alternates: { canonical: `/collections/${collection.slug}` },
    openGraph: collection.imageUrl ? { images: [collection.imageUrl] } : undefined,
  };
}

export default async function CollectionPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const [query, collection, site] = await Promise.all([searchParams, find(slug), getRequestSiteUrl()]);
  if (!collection) {
    await applyRedirect(`/collections/${slug}`);
    notFound();
  }
  const items = await getCollectionItems(collection);
  return (
    <>
      <ListingHeader
        title={collection.title}
        text={collection.descriptionMd ? <Markdown text={collection.descriptionMd} className="!text-inherit [&_a]:!text-inherit" /> : null}
        tone={collection.tone}
        pattern="dots"
        imageUrl={collection.imageUrl}
        crumbs={[{ name: collection.title, href: `/collections/${collection.slug}` }]}
        site={site}
      />
      <JsonLd data={itemListJsonLd(site, collection.title, items)} />
      <Listing
        items={items}
        params={query}
        path={`/collections/${collection.slug}`}
        scope={{ parentId: null, title: "Department" }}
        ownOrder="Recommended"
        empty={
          <Empty title="Nothing here yet" text="Products appear here as soon as they fit this collection.">
            <LinkButton href="/shop">See all products</LinkButton>
          </Empty>
        }
      />
    </>
  );
}
