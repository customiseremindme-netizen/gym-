import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { getPublicSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { SECOND_TRY } from "@/lib/second-try";
import { anek, anekDevanagari, anekTamil } from "@/lib/fonts";
import { themeCss } from "@/lib/design/theme";
import "./globals.css";

/** Pages read the live database, so they are rendered when visitors open them (not while building). */
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { seo, store, brand, launch, tracking } = await getPublicSettings();
  const open = launch.live && seo.allow_indexing;
  return {
    metadataBase: new URL(await getRequestSiteUrl()),
    title: {
      default: seo.site_title || (store.tagline ? `${store.name}: ${store.tagline}` : store.name),
      template: seo.title_template.includes("%s") ? seo.title_template : `%s | ${store.name}`,
    },
    description: seo.description,
    applicationName: store.name,
    openGraph: { type: "website", siteName: store.name, locale: "en_IN", ...(seo.og_image_url ? { images: [seo.og_image_url] } : {}) },
    twitter: { card: "summary_large_image" },
    robots: open ? { index: true, follow: true } : { index: false, follow: false },
    icons: brand.favicon_url ? { icon: brand.favicon_url, apple: brand.favicon_url } : { icon: "/icon.svg" },
    formatDetection: { telephone: false },
    ...(tracking.google_site_verification ? { verification: { google: tracking.google_site_verification } } : {}),
  };
}

export async function generateViewport(): Promise<Viewport> {
  const { theme } = await getPublicSettings();
  return { themeColor: theme.ink, width: "device-width", initialScale: 1 };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [nonce, { theme }] = await Promise.all([headers().then((h) => h.get("x-nonce") ?? undefined), getPublicSettings()]);
  return (
    <html lang="en-IN" data-scroll-behavior="smooth" className={`${anek.variable} ${anekTamil.variable} ${anekDevanagari.variable}`}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: themeCss(theme) }} />
        {/* An "async" module runs at once and holds nothing up; a plain script here would wait for the styles. */}
        <script type="module" async nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SECOND_TRY }} />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
