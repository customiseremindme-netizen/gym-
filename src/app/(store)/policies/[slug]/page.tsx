import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fillStoreTokens } from "@/lib/cms/tokens";
import { getCmsPage, listCmsPages } from "@/lib/data/content";
import { applyRedirect } from "@/lib/redirects";
import { getPublicSettings } from "@/lib/settings";
import { cn, formatDate } from "@/lib/utils";
import { Markdown } from "@/components/ui/markdown";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getCmsPage("policy", (await params).slug);
  return page ? { title: page.seo_title || page.title, description: page.seo_description || page.excerpt || undefined, alternates: { canonical: `/policies/${page.slug}` } } : {};
}

export default async function PolicyPage({ params }: Props) {
  const { slug } = await params;
  const [page, all, settings] = await Promise.all([getCmsPage("policy", slug), listCmsPages("policy"), getPublicSettings()]);
  if (!page) {
    await applyRedirect(`/policies/${slug}`);
    notFound();
  }
  return (
    <div className="wrap-site grid gap-x-16 gap-y-8 pt-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:pt-12">
      <nav aria-label="Policies" className="min-w-0 lg:sticky lg:top-40 lg:self-start">
        <ul className="no-bar flex gap-2 overflow-x-auto lg:flex-col lg:gap-0 lg:border-t lg:border-line">
          {[...all]
            .sort((a, b) => a.title.localeCompare(b.title))
            .map((p) => (
              <li key={p.id} className="shrink-0 lg:border-b lg:border-line">
                <Link
                  href={`/policies/${p.slug}`}
                  aria-current={p.slug === page.slug ? "page" : undefined}
                  className={cn("chip narrow flex h-11 items-center px-3.5 text-lg font-semibold lg:h-12 lg:px-0", p.slug === page.slug ? "bg-ink text-on-ink lg:bg-transparent lg:text-ink" : "bg-wash text-body hover:text-ink lg:bg-transparent lg:text-muted")}
                >
                  {p.title}
                </Link>
              </li>
            ))}
        </ul>
      </nav>
      <article>
        <h1 className="display text-[2.6rem] sm:text-6xl">{page.title}</h1>
        <p className="mt-3 text-muted">Last changed {formatDate(page.updated_at)}</p>
        <Markdown text={fillStoreTokens(page.body_md, settings)} className="mt-7 max-w-2xl text-lg" />
      </article>
    </div>
  );
}
