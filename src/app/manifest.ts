import type { MetadataRoute } from "next";
import { getPublicSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Lets phones put the store on their home screen. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { store, seo, theme, brand } = await getPublicSettings();
  return {
    name: seo.site_title || store.name,
    short_name: store.name,
    description: seo.description,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: theme.ink,
    icons: brand.favicon_url ? [{ src: brand.favicon_url, sizes: "any" }] : [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
