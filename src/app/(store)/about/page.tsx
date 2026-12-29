import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fillStoreTokens } from "@/lib/cms/tokens";
import { getCategoryTree } from "@/lib/data/catalog";
import { getCmsPage } from "@/lib/data/content";
import { JsonLd, webPageJsonLd } from "@/lib/seo/jsonld";
import { getPublicSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { LinkButton } from "@/components/ui/button";
import { Markdown } from "@/components/ui/markdown";
import { Photo } from "@/components/ui/photo";
import { Plot } from "@/components/ui/plot";

export async function generateMetadata(): Promise<Metadata> {
  const page = await getCmsPage("page", "about");
  return { title: page?.seo_title || page?.title || "About us", description: page?.seo_description || page?.excerpt || undefined, alternates: { canonical: "/about" } };
}

export default async function AboutPage() {
  const [page, settings, categories, site] = await Promise.all([getCmsPage("page", "about"), getPublicSettings(), getCategoryTree(), getRequestSiteUrl()]);
  if (!page) notFound();
  const fields = categories.slice(0, 6);
  return (
    <>
      <JsonLd data={webPageJsonLd({ site, path: "/about", type: "AboutPage", name: page.title, description: page.excerpt })} />
      <div className="wrap-site grid gap-x-16 gap-y-10 pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:pt-14">
        <div>
          <h1 className="display text-[2.8rem] sm:text-7xl">{page.title}</h1>
          {page.excerpt ? <p className="mt-5 text-xl leading-snug">{fillStoreTokens(page.excerpt, settings)}</p> : null}
          <Markdown text={fillStoreTokens(page.body_md, settings)} className="mt-7 text-lg" />
          <LinkButton href="/shop" size="lg" className="mt-9">
            See what we sell
          </LinkButton>
        </div>
        <div className="lg:sticky lg:top-40 lg:self-start">
          {page.cover_image_url ? (
            <Photo src={page.cover_image_url} alt={page.cover_image_alt ?? ""} sizes="(min-width: 1024px) 46vw, 92vw" priority className="box aspect-[4/5] w-full object-cover" />
          ) : (
            <div aria-hidden className="grid h-96 grid-cols-3 grid-rows-4 gap-2 lg:h-[36rem]">
              {fields.map((c, i) => (
                <Plot key={c.id} tone={c.tone} pattern={c.pattern} scale={1.5} className={["col-span-2 row-span-2", "row-span-1", "row-span-2", "row-span-2", "row-span-2", "row-span-1"][i]} />
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
