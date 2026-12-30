import type { MetadataRoute } from "next";
import { getPublicSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const [site, { seo, launch }] = await Promise.all([getRequestSiteUrl(), getPublicSettings()]);
  // Until the store is open there is nothing for search engines to find.
  if (!launch.live || !seo.allow_indexing) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/checkout", "/cart", "/api/", "/orders/", "/invoice/", "/pay/", "/track/", "/auth/", "/login", "/register", "/reset-password", "/forgot-password", "/setup", "/newsletter/", "/wishlist", "/discount/", "/search", "/review-media/", "/preview/"] }],
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}
