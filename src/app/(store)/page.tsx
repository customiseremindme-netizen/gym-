import type { Metadata } from "next";
import { getHomeSections } from "@/lib/data/content";
import { getPublicSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { JsonLd, organizationJsonLd, websiteJsonLd } from "@/lib/seo/jsonld";
import { Section } from "@/components/home/sections";
import { Empty } from "@/components/ui/empty";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
  const [sections, settings, site] = await Promise.all([getHomeSections(), getPublicSettings(), getRequestSiteUrl()]);
  return (
    <>
      <JsonLd data={organizationJsonLd(settings, site)} />
      <JsonLd data={websiteJsonLd(settings, site)} />
      {sections.length ? (
        sections.map((s) => <Section key={s.id} section={s} />)
      ) : (
        <Empty title={settings.store.name} text="The shop is getting its shelves ready.">
          <LinkButton href="/shop">See all products</LinkButton>
        </Empty>
      )}
    </>
  );
}
