import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getSessionUser } from "@/lib/auth/session";
import { fillStoreTokens } from "@/lib/cms/tokens";
import { getDeliverTo } from "@/lib/commerce/deliver-to";
import { offersFor } from "@/lib/commerce/offers";
import { getCatalog, getPreviewProductBySlug, getProductBySlug, getRelated } from "@/lib/data/catalog";
import { listCmsPages } from "@/lib/data/content";
import { getProductReviews, reviewStats } from "@/lib/data/reviews";
import { getServiceDb } from "@/lib/db/client";
import { parseRecipe } from "@/lib/cms/recipes";
import { applyRedirect } from "@/lib/redirects";
import { JsonLd, productJsonLd } from "@/lib/seo/jsonld";
import { getPublicSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { ProductOffers } from "@/components/cart/offers";
import { RecipeCard } from "@/components/content/recipe-card";
import { toCard } from "@/components/product/card-item";
import { DietaryMark, Facts } from "@/components/product/facts";
import { PairBundle } from "@/components/product/pair-bundle";
import { ProductRail } from "@/components/product/product-rail";
import { ProductView } from "@/components/product/product-view";
import { RecentlyViewed } from "@/components/product/recently-viewed";
import { Reviews } from "@/components/product/reviews";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Icon } from "@/components/ui/icon";
import { Markdown } from "@/components/ui/markdown";
import { Rail } from "@/components/ui/rail";
import { Stars } from "@/components/ui/rating";
import { SectionHeading } from "@/components/ui/section-heading";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const load = cache(async (slug: string) => (await getPreviewProductBySlug(slug)) ?? (await getProductBySlug(slug)));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await load((await params).slug);
  if (!product) return {};
  const image = product.ogImageUrl ?? product.images[0]?.url;
  const title = product.seoTitle || product.title;
  const description = product.seoDescription || product.blurb || undefined;
  return {
    title,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: { title, description, type: "website", images: image ? [image] : undefined },
    robots: product.status === "published" ? undefined : { index: false },
  };
}

/** Who is looking, and may they write a review? */
async function reviewer(productId: string, onlyBuyers: boolean) {
  const user = await getSessionUser();
  if (!user) return null;
  const db = getServiceDb();
  if (!db) return { name: "", canReview: false, why: null };
  const { data: profile } = await db.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const name = profile?.full_name ?? "";
  const { data: mine } = await db.from("reviews").select("status").eq("product_id", productId).eq("user_id", user.id).limit(1);
  if (mine?.length) return { name, canReview: false, why: mine[0]!.status === "approved" ? "You have reviewed this. Thank you!" : "We have your review and will read it soon." };
  if (!onlyBuyers) return { name, canReview: true, why: null };
  const { data: bought } = await db
    .from("order_items")
    .select("id, orders!inner(user_id, payment_status)")
    .eq("product_id", productId)
    .eq("orders.user_id", user.id)
    .in("orders.payment_status", ["paid", "cod_collected", "partially_refunded"])
    .limit(1);
  return bought?.length ? { name, canReview: true, why: null } : { name, canReview: false, why: "You can review this once you've bought it here." };
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const product = await load(slug);
  if (!product || product.variants.length === 0) {
    await applyRedirect(`/products/${slug}`);
    notFound();
  }
  const [query, settings, reviews, related, deliverTo, user, site, recipes, catalog] = await Promise.all([
    searchParams,
    getPublicSettings(),
    getProductReviews(product.id),
    getRelated(product, 10),
    getDeliverTo(),
    getSessionUser(),
    getRequestSiteUrl(),
    listCmsPages("recipe"),
    getCatalog(),
  ]);
  const viewer = settings.reviews.enabled ? await reviewer(product.id, settings.reviews.require_verified_purchase) : null;
  const stats = settings.reviews.enabled ? reviewStats(reviews) : null;
  const wanted = String(query.pack ?? "");
  const size = String(query.size ?? "");
  const start = product.variants.find((v) => v.sku === wanted) ?? product.variants.find((v) => v.title === size) ?? product.variants.find((v) => v.available > 0) ?? product.variants[0]!;
  const crumbs = [...[...product.categories].reverse().map((c) => ({ name: c.name, href: `/categories/${c.slug}` })), { name: product.title, href: `/products/${product.slug}` }];
  const usedIn = recipes.filter((r) => parseRecipe(r.data).ingredients.some((i) => i.product_id === product.id)).slice(0, 4);
  const page = settings.product_page;
  const offers = await offersFor({ productId: product.id, categoryIds: product.categories.map((c) => c.id), collectionIds: catalog.find((p) => p.id === product.id)?.collectionIds ?? [] });

  return (
    <>
      <JsonLd data={productJsonLd({ product, variant: start, site, settings, stats, reviews })} />
      <div className="wrap-site">
        <Breadcrumbs items={crumbs} site={site} className="py-3" />
        <ProductView
          key={product.id}
          product={{ id: product.id, slug: product.slug, title: product.title, optionNames: product.optionNames, images: product.images, variants: product.variants, tone: product.tone, pattern: product.pattern, isPerishable: product.isPerishable }}
          startSku={start.sku}
          maxPerItem={settings.checkout.max_quantity_per_item}
          showUnitPrice={page.show_unit_price}
          showBatch={page.show_batch}
          taxIncluded={settings.tax.prices_include_tax || !settings.tax.gst_registered}
          pincode={deliverTo?.pincode ?? null}
          email={user?.email ?? null}
          intro={
            <>
              {product.vendor && product.vendor !== settings.store.name ? <p className="mb-1.5 font-semibold text-muted">{product.vendor}</p> : null}
              <h1 className="display text-[2.7rem] sm:text-[3.3rem] xl:text-[3.9rem]">{product.title}</h1>
              {product.aka.length ? <p className="mt-2 text-[1.05rem] text-muted">Also called {product.aka.join(", ")}</p> : null}
              {stats ? (
                <a href="#reviews" className="mt-3 inline-flex items-center gap-2 hover:underline">
                  <Stars value={stats.average} />
                  <span className="font-semibold text-ink">{stats.average}</span>
                  <span className="text-muted">({stats.count})</span>
                </a>
              ) : null}
              {product.blurb ? <p className="mt-4 max-w-prose text-lg text-body">{product.blurb}</p> : null}
              <ul className="mt-4 flex flex-wrap items-center gap-2 text-[0.95rem]">
                {product.dietaryMark ? (
                  <li>
                    <DietaryMark mark={product.dietaryMark} />
                  </li>
                ) : null}
                {[...product.dietary, ...product.claims].map((d) => (
                  <li key={d} className="chip bg-wash px-2.5 py-0.5 font-medium text-ink">
                    {d}
                  </li>
                ))}
              </ul>
            </>
          }
          offers={offers.length ? <ProductOffers offers={offers} /> : null}
          points={
            page.points.length || page.delivery_returns_md ? (
              <div>
                {page.points.length ? (
                  <ul className="space-y-2.5">
                    {page.points.map((p) => (
                      <li key={p.text} className="flex items-center gap-3">
                        <Icon name={p.icon} className="size-5 shrink-0 text-leaf" /> {fillStoreTokens(p.text, settings)}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {page.delivery_returns_md ? (
                  <details className="group mt-4">
                    <summary className="w-fit font-semibold text-leaf underline underline-offset-4 hover:no-underline">Delivery and returns</summary>
                    <Markdown text={fillStoreTokens(page.delivery_returns_md, settings)} className="mt-3 text-[0.95rem]" />
                  </details>
                ) : null}
              </div>
            ) : null
          }
        />
      </div>

      <Facts product={product} sellerName={settings.store.name} />

      {related.pairs.length ? (
        <section className="wrap-site mt-16 lg:mt-20">
          <div className="mb-5">
            <SectionHeading text="Untick what you already have at home.">Goes well with it</SectionHeading>
          </div>
          <PairBundle items={related.pairs.slice(0, 4).map(toCard)} />
        </section>
      ) : null}

      {usedIn.length ? (
        <div className="wrap-site mt-16 lg:mt-20">
          <Rail label="Recipes" heading={<SectionHeading>Cook with it</SectionHeading>}>
            {usedIn.map((r) => (
              <li key={r.id} className="w-[72vw] max-w-80 shrink-0 snap-start lg:w-[calc((100%-3rem)/4)] lg:max-w-none">
                <RecipeCard page={r} />
              </li>
            ))}
          </Rail>
        </div>
      ) : null}

      <Reviews productId={product.id} productSlug={product.slug} productTitle={product.title} reviews={reviews} settings={settings.reviews} viewer={viewer} />

      {related.similar.length ? (
        <div className="wrap-site mt-16 lg:mt-20">
          <ProductRail
            heading={product.categories.at(-1) ? `More from ${product.categories.at(-1)!.name.toLowerCase()}` : "You may also like"}
            items={related.similar}
            showUnitPrice={page.show_unit_price}
            cta={product.categories.at(-1) ? { label: "See all", href: `/categories/${product.categories.at(-1)!.slug}` } : undefined}
          />
        </div>
      ) : null}
      <RecentlyViewed slug={product.slug} showUnitPrice={page.show_unit_price} />
      {product.status !== "published" ? (
        <p className="fixed inset-x-0 bottom-20 z-50 mx-auto w-fit bg-info px-4 py-2 font-semibold text-white">
          Preview: this product is not published yet. <Link href={`/admin/products/${product.id}`}>Edit it</Link>
        </p>
      ) : null}
    </>
  );
}
