import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { minutesLabel, parseRecipe } from "@/lib/cms/recipes";
import { fillStoreTokens } from "@/lib/cms/tokens";
import { getCatalogItems } from "@/lib/data/catalog";
import { getCmsPage, listCmsPages } from "@/lib/data/content";
import { lookFor } from "@/lib/design/tones";
import { applyRedirect } from "@/lib/redirects";
import { JsonLd, recipeJsonLd } from "@/lib/seo/jsonld";
import { getPublicSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { pluralize } from "@/lib/utils";
import { Ingredients } from "@/components/content/ingredients";
import { RecipeCard } from "@/components/content/recipe-card";
import { toCard } from "@/components/product/card-item";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Markdown } from "@/components/ui/markdown";
import { Photo } from "@/components/ui/photo";
import { Plot } from "@/components/ui/plot";
import { Rail } from "@/components/ui/rail";
import { SectionHeading } from "@/components/ui/section-heading";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getCmsPage("recipe", (await params).slug);
  if (!page) return {};
  return {
    title: page.seo_title || page.title,
    description: page.seo_description || page.excerpt || undefined,
    alternates: { canonical: `/recipes/${page.slug}` },
    openGraph: page.cover_image_url ? { images: [page.cover_image_url] } : undefined,
  };
}

export default async function RecipePage({ params }: Props) {
  const { slug } = await params;
  const page = await getCmsPage("recipe", slug);
  if (!page) {
    await applyRedirect(`/recipes/${slug}`);
    notFound();
  }
  const recipe = parseRecipe(page.data);
  const [catalog, others, settings, site] = await Promise.all([getCatalogItems([...new Set(recipe.ingredients.map((i) => i.product_id).filter(Boolean))]), listCmsPages("recipe"), getPublicSettings(), getRequestSiteUrl()]);
  const products = new Map(catalog.map((p) => [p.id, toCard(p)]));
  const more = others.filter((r) => r.slug !== page.slug).slice(0, 6);
  const facts = [
    ["Getting ready", recipe.prep_minutes ? minutesLabel(recipe.prep_minutes) : null],
    ["On the stove", recipe.cook_minutes ? minutesLabel(recipe.cook_minutes) : null],
    ["Feeds", pluralize(recipe.serves, "person", "people")],
  ].filter((f): f is [string, string] => !!f[1]);
  return (
    <article>
      <JsonLd data={recipeJsonLd({ site, path: `/recipes/${page.slug}`, title: page.title, description: page.excerpt, image: page.cover_image_url, publishedAt: page.published_at, shop: settings.store.name, recipe })} />
      <div className="wrap-site pt-4">
        <Breadcrumbs
          site={site}
          items={[
            { name: "Recipes", href: "/recipes" },
            { name: page.title, href: `/recipes/${page.slug}` },
          ]}
        />
      </div>
      <header className="wrap-site mt-4 grid items-center gap-x-14 gap-y-7 lg:grid-cols-2">
        <div className="lg:order-2">
          <h1 className="display text-[2.8rem] sm:text-7xl">{page.title}</h1>
          {page.excerpt ? <p className="mt-4 max-w-xl text-lg">{page.excerpt}</p> : null}
          <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4">
            {facts.map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="text-[0.95rem] text-muted">{label}</dt>
                <dd className="narrow text-2xl font-bold text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="box aspect-[4/3] overflow-hidden">
          {page.cover_image_url ? (
            <Photo src={page.cover_image_url} alt={page.cover_image_alt ?? ""} sizes="(min-width: 1024px) 46vw, 92vw" priority className="size-full object-cover" />
          ) : (
            <Plot {...lookFor(page.slug)} scale={1.6} className="size-full rounded-none" />
          )}
        </div>
      </header>
      <div className="wrap-site mt-12 grid gap-x-14 gap-y-12 lg:grid-cols-[23rem_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-40 lg:self-start">
          <Ingredients items={recipe.ingredients.map((i) => ({ text: i.text, product: products.get(i.product_id) ?? null }))} serves={recipe.serves} />
        </div>
        <div>
          <h2 className="display-md text-[1.8rem]">How to make it</h2>
          <ol className="mt-4 border-t border-line">
            {recipe.steps.map((step, i) => (
              <li key={i} className="grid grid-cols-[2.6rem_minmax(0,1fr)] border-b border-line py-5 text-lg">
                <span aria-hidden className="display text-3xl text-leaf">
                  {i + 1}
                </span>
                <p className="max-w-prose">{step}</p>
              </li>
            ))}
          </ol>
          {recipe.tip ? (
            <p className="box mt-7 max-w-prose bg-wash p-5">
              <strong className="font-semibold text-ink">Good to know.</strong> {recipe.tip}
            </p>
          ) : null}
          {page.body_md.trim() ? <Markdown text={fillStoreTokens(page.body_md, settings)} className="mt-9 max-w-prose" /> : null}
        </div>
      </div>
      {more.length ? (
        <div className="wrap-site mt-16">
          <Rail label="More recipes" heading={<SectionHeading>More to cook</SectionHeading>}>
            {more.map((r) => (
              <li key={r.id} className="w-[72vw] max-w-80 shrink-0 snap-start">
                <RecipeCard page={r} />
              </li>
            ))}
          </Rail>
        </div>
      ) : null}
    </article>
  );
}
