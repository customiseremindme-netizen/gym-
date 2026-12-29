import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fillStoreTokens } from "@/lib/cms/tokens";
import { getCmsPage, listCmsPages } from "@/lib/data/content";
import { applyRedirect } from "@/lib/redirects";
import { articleJsonLd, JsonLd } from "@/lib/seo/jsonld";
import { getPublicSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { formatDate } from "@/lib/utils";
import { PostCard } from "@/components/content/post-card";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Markdown } from "@/components/ui/markdown";
import { Photo } from "@/components/ui/photo";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await getCmsPage("post", (await params).slug);
  if (!post) return {};
  return {
    title: post.seo_title || post.title,
    description: post.seo_description || post.excerpt || undefined,
    alternates: { canonical: `/journal/${post.slug}` },
    openGraph: { type: "article", ...(post.cover_image_url ? { images: [post.cover_image_url] } : {}) },
  };
}

export default async function PostPage({ params }: Props) {
  const { slug } = await params;
  const post = await getCmsPage("post", slug);
  if (!post) {
    await applyRedirect(`/journal/${slug}`);
    notFound();
  }
  const [posts, settings, site] = await Promise.all([listCmsPages("post"), getPublicSettings(), getRequestSiteUrl()]);
  const more = posts.filter((p) => p.slug !== post.slug).slice(0, 3);
  const path = `/journal/${post.slug}`;
  return (
    <article>
      <JsonLd data={articleJsonLd({ site, path, title: post.title, description: post.excerpt, image: post.cover_image_url, author: post.author_name, publishedAt: post.published_at, updatedAt: post.updated_at, shop: settings.store.name })} />
      <header className="wrap-site pt-4">
        <Breadcrumbs
          site={site}
          items={[
            { name: "Journal", href: "/journal" },
            { name: post.title, href: path },
          ]}
        />
        <h1 className="display mt-6 max-w-4xl text-[2.6rem] sm:text-6xl">{post.title}</h1>
        {post.excerpt ? <p className="mt-4 max-w-2xl text-xl leading-snug">{post.excerpt}</p> : null}
        <p className="mt-4 text-muted">{[post.author_name, post.published_at ? formatDate(post.published_at) : null].filter(Boolean).join(", ")}</p>
      </header>
      {post.cover_image_url ? (
        <div className="wrap-site mt-8">
          <Photo src={post.cover_image_url} alt={post.cover_image_alt ?? ""} sizes="(min-width: 1440px) 1312px, 94vw" priority className="box aspect-[16/8] w-full object-cover" />
        </div>
      ) : null}
      <div className="wrap-site mt-9">
        <Markdown text={fillStoreTokens(post.body_md, settings)} className="max-w-2xl text-lg" />
      </div>
      {more.length ? (
        <section className="wrap-site mt-16">
          <h2 className="display text-[2.1rem]">Read next</h2>
          <ul className="mt-6 grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {more.map((p) => (
              <li key={p.id}>
                <PostCard post={p} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
