import type { MetadataRoute } from "next";
import { getCatalog, getCategories, getCollections } from "@/lib/data/catalog";
import { listCmsPages } from "@/lib/data/content";
import { getPublicSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [site, { launch, seo }, products, categories, collections, recipes, posts, pages, policies] = await Promise.all([
    getRequestSiteUrl(),
    getPublicSettings(),
    getCatalog(),
    getCategories(),
    getCollections(),
    listCmsPages("recipe"),
    listCmsPages("post"),
    listCmsPages("page"),
    listCmsPages("policy"),
  ]);
  if (!launch.live || !seo.allow_indexing) return [];
  const at = (path: string, lastModified?: string | null) => ({ url: `${site}${path}`, ...(lastModified ? { lastModified } : {}) });
  // Empty categories and collections have nothing to show yet.
  const filled = categories.filter((c) => products.some((p) => p.categoryIds.includes(c.id)));
  const shown = collections.filter((c) => products.some((p) => p.collectionIds.includes(c.id)));
  return [
    ...["/", "/shop", ...(recipes.length ? ["/recipes"] : []), ...(posts.length ? ["/journal"] : []), "/about", "/faqs", "/contact", "/wholesale"].map((p) => at(p)),
    ...filled.map((c) => at(`/categories/${c.slug}`)),
    ...shown.map((c) => at(`/collections/${c.slug}`)),
    ...products.map((p) => ({ ...at(`/products/${p.slug}`), ...(p.image ? { images: [p.image.url.startsWith("http") ? p.image.url : `${site}${p.image.url}`] } : {}) })),
    ...recipes.map((p) => at(`/recipes/${p.slug}`, p.updated_at)),
    ...posts.map((p) => at(`/journal/${p.slug}`, p.updated_at)),
    ...pages.filter((p) => p.slug !== "about").map((p) => at(`/pages/${p.slug}`, p.updated_at)),
    ...policies.map((p) => at(`/policies/${p.slug}`, p.updated_at)),
  ];
}
