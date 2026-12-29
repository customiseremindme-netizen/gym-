import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { fillStoreTokens } from "@/lib/cms/tokens";
import { getCmsPage } from "@/lib/data/content";
import { applyRedirect } from "@/lib/redirects";
import { getPublicSettings } from "@/lib/settings";
import { Markdown } from "@/components/ui/markdown";
import { PageTitle } from "@/components/content/page-title";
import { Photo } from "@/components/ui/photo";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getCmsPage("page", (await params).slug);
  return page ? { title: page.seo_title || page.title, description: page.seo_description || page.excerpt || undefined, alternates: { canonical: `/pages/${page.slug}` } } : {};
}

export default async function ContentPage({ params }: Props) {
  const { slug } = await params;
  if (slug === "about") permanentRedirect("/about");
  const [page, settings] = await Promise.all([getCmsPage("page", slug), getPublicSettings()]);
  if (!page) {
    await applyRedirect(`/pages/${slug}`);
    notFound();
  }
  return (
    <>
      <PageTitle title={page.title} text={page.excerpt ? fillStoreTokens(page.excerpt, settings) : undefined} />
      <div className="wrap-site mt-8">
        {page.cover_image_url ? <Photo src={page.cover_image_url} alt={page.cover_image_alt ?? ""} sizes="94vw" className="box mb-9 aspect-[16/7] w-full object-cover" /> : null}
        <Markdown text={fillStoreTokens(page.body_md, settings)} className="max-w-2xl text-lg" />
      </div>
    </>
  );
}
