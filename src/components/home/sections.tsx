import Link from "next/link";
import { sectionInfo, type HomeSection, type SectionContent } from "@/lib/cms/sections";
import { bestVariant, getCatalog, getCatalogItems, getCategoryTree, getCollectionItems, getCollections, pickCategories, sortItems, type CatalogItem } from "@/lib/data/catalog";
import { getFaqs, listCmsPages } from "@/lib/data/content";
import { getApprovedReviews } from "@/lib/data/reviews";
import { isTone, type ToneName } from "@/lib/design/tones";
import { fillStoreTokens } from "@/lib/cms/tokens";
import { getPublicSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { FaqList } from "@/components/content/faq-list";
import { NewsletterForm } from "@/components/content/newsletter-form";
import { RecipeCard } from "@/components/content/recipe-card";
import { toCard } from "@/components/product/card-item";
import { ProductRail } from "@/components/product/product-rail";
import { LinkButton } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Markdown } from "@/components/ui/markdown";
import { Photo } from "@/components/ui/photo";
import { Plot } from "@/components/ui/plot";
import { Rail } from "@/components/ui/rail";
import { Stars } from "@/components/ui/rating";
import { MoreLink, SectionHeading } from "@/components/ui/section-heading";
import { FieldHero } from "./hero";
import { Shelves, type Shelf } from "./shelves";

const tone = (value: string): ToneName => (isTone(value) ? value : "leaf");

async function railItems(c: SectionContent<"product_rail">): Promise<CatalogItem[]> {
  const inStockFirst = (items: CatalogItem[]) => [...items].sort((a, b) => Number(bestVariant(b).available > 0) - Number(bestVariant(a).available > 0));
  if (c.source === "picked") return getCatalogItems(c.product_ids);
  if (c.source === "collection") {
    const collection = (await getCollections()).find((x) => x.id === c.collection_id);
    return collection ? (await getCollectionItems(collection)).slice(0, c.limit) : [];
  }
  const catalog = await getCatalog();
  if (c.source === "featured") {
    const featured = catalog.filter((p) => p.featured);
    return inStockFirst(featured.length ? featured : catalog).slice(0, c.limit);
  }
  return inStockFirst(sortItems(catalog, c.source)).slice(0, c.limit);
}

async function ProductRow({ content }: { content: SectionContent<"product_rail"> }) {
  const [items, { product_page }] = await Promise.all([railItems(content), getPublicSettings()]);
  return <ProductRail heading={content.heading} text={content.text} items={items} cta={content.cta} showUnitPrice={product_page.show_unit_price} />;
}

async function CategoryShelves({ content }: { content: SectionContent<"category_shelves"> }) {
  const [tree, catalog, { product_page }] = await Promise.all([getCategoryTree(), getCatalog(), getPublicSettings()]);
  const picked = content.category_ids.length ? pickCategories(tree, content.category_ids) : tree.filter((c) => c.showInMenu).slice(0, 5);
  const shelves: Shelf[] = picked
    .map((c) => ({ id: c.id, name: c.name, slug: c.slug, tone: c.tone, items: catalog.filter((p) => p.categoryIds.includes(c.id)).slice(0, content.limit).map(toCard) }))
    .filter((s) => s.items.length > 0);
  if (shelves.length === 0) return null;
  return (
    <>
      <div className="mb-5">
        <SectionHeading>{content.heading}</SectionHeading>
      </div>
      <Shelves shelves={shelves} showUnitPrice={product_page.show_unit_price} />
    </>
  );
}

async function PromoTiles({ content }: { content: SectionContent<"promo_tiles"> }) {
  if (content.tiles.length === 0) return null;
  const products = await getCatalogItems([...new Set(content.tiles.flatMap((t) => t.product_ids))]);
  return (
    <ul className={cn("grid gap-2 sm:gap-3", content.tiles.length === 2 ? "md:grid-cols-2" : content.tiles.length === 3 && "md:grid-cols-3")}>
      {content.tiles.map((t, i) => {
        const pictures = t.product_ids.map((id) => products.find((p) => p.id === id)?.image).filter((x) => !!x);
        return (
          <Plot as="li" key={i} tone={tone(t.tone)} pattern={(["furrow", "dots", "paddy"] as const)[i % 3]!} className="flex min-h-96 flex-col">
            <div className="bg-(--bg) p-6 pb-5 lg:p-8 lg:pb-6">
              <h2 className="display text-[2.1rem] text-(--on) xl:text-[2.6rem]">{t.heading}</h2>
              {t.text ? <p className="mt-3 max-w-sm opacity-95">{t.text}</p> : null}
              {t.cta.label && t.cta.href ? (
                <Link href={t.cta.href} className="mt-3 inline-flex min-h-11 items-center font-semibold underline decoration-2 underline-offset-[6px] hover:no-underline">
                  {t.cta.label}
                </Link>
              ) : null}
            </div>
            <div className="relative mt-auto h-52 lg:h-60">
              {t.image_url ? (
                <Photo src={t.image_url} alt={t.image_alt} sizes="(min-width: 768px) 33vw, 92vw" className="absolute inset-0 size-full object-cover" />
              ) : (
                <div className="absolute inset-x-2 bottom-1 top-0 flex items-end justify-center">
                  {pictures.map((image) => (
                    <Photo
                      key={image.url}
                      src={image.url}
                      alt=""
                      sizes="(min-width: 768px) 14vw, 40vw"
                      className={cn("h-full min-w-0 object-contain object-bottom", pictures.length === 3 ? "-mx-[4.5%] w-[42%] first:ml-0 last:mr-0" : pictures.length === 2 ? "w-1/2" : "w-4/5")}
                    />
                  ))}
                </div>
              )}
            </div>
          </Plot>
        );
      })}
    </ul>
  );
}

function HowWeCheck({ content }: { content: SectionContent<"how_we_check"> }) {
  if (!content.heading && !content.text && !content.steps.length) return null;
  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-14">
      <div className={cn("box overflow-hidden", content.image_url ? "min-h-72 bg-wash" : "hidden")}>
        {content.image_url ? <Photo src={content.image_url} alt={content.image_alt} sizes="(min-width: 1024px) 45vw, 92vw" className="size-full object-cover" /> : null}
      </div>
      <div className={cn("self-center", !content.image_url && "lg:col-span-2")}>
        <SectionHeading>{content.heading}</SectionHeading>
        {content.text ? <p className="mt-3 max-w-prose text-lg">{content.text}</p> : null}
        <dl className="mt-7 border-t border-line">
          {content.steps.map((s) => (
            <div key={s.title} className="grid gap-x-6 border-b border-line py-4 sm:grid-cols-[11rem_1fr]">
              <dt className="narrow text-lg font-bold text-ink">{s.title}</dt>
              <dd>{s.text}</dd>
            </div>
          ))}
        </dl>
        {content.cta.label && content.cta.href ? (
          <div className="mt-5">
            <MoreLink href={content.cta.href}>{content.cta.label}</MoreLink>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Needs({ content }: { content: SectionContent<"needs"> }) {
  if (content.items.length === 0) return null;
  return (
    <>
      <div className="mb-5">
        <SectionHeading>{content.heading}</SectionHeading>
      </div>
      <ul className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-6">
        {content.items.map((n) => (
          <Plot as="li" key={n.href + n.label} tone={tone(n.tone)} pattern="rows" className="min-h-30">
            <Link href={n.href} className="group/need flex h-full flex-col justify-end">
              <span className="block bg-(--bg) px-4 py-3">
                <span className="display-md block text-[1.35rem] underline-offset-4 group-hover/need:underline">{n.label}</span>
                {n.note ? <span className="mt-0.5 block text-sm opacity-95">{n.note}</span> : null}
              </span>
            </Link>
          </Plot>
        ))}
      </ul>
    </>
  );
}

async function RecipeRail({ content }: { content: SectionContent<"recipe_rail"> }) {
  const recipes = (await listCmsPages("recipe")).slice(0, content.limit);
  if (recipes.length === 0) return null;
  return (
    <Rail label={content.heading} heading={<SectionHeading text={content.text}>{content.heading}</SectionHeading>} aside={<MoreLink href="/recipes">All recipes</MoreLink>}>
      {recipes.map((r) => (
        <li key={r.id} className="w-[72vw] max-w-80 shrink-0 snap-start lg:w-[calc((100%-3rem)/4)] lg:max-w-none">
          <RecipeCard page={r} />
        </li>
      ))}
    </Rail>
  );
}

function StorySplit({ content }: { content: SectionContent<"story_split"> }) {
  if (!content.heading && !content.body_md && !content.image_url) return null;
  return (
    <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
      {content.image_url ? (
        <Photo src={content.image_url} alt={content.image_alt} sizes="(min-width: 1024px) 45vw, 92vw" className={cn("box aspect-[4/3] w-full object-cover", content.image_side === "right" && "lg:order-2")} />
      ) : null}
      <div>
        <SectionHeading>{content.heading}</SectionHeading>
        <Markdown text={content.body_md} className="mt-4 max-w-prose text-lg" />
        {content.cta.label && content.cta.href ? (
          <LinkButton href={content.cta.href} variant="ink" className="mt-6">
            {content.cta.label}
          </LinkButton>
        ) : null}
      </div>
    </div>
  );
}

function ServicePoints({ content }: { content: SectionContent<"service_points"> }) {
  if (content.items.length === 0) return null;
  return (
    <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
      {content.items.map((p) => (
        <li key={p.title} className="flex gap-3.5">
          <Icon name={p.icon} className="mt-0.5 size-6 shrink-0 text-leaf" />
          <div>
            <h3 className="font-semibold text-ink">{p.title}</h3>
            {p.text ? <p className="text-[0.95rem] text-muted">{p.text}</p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

async function Reviews({ content }: { content: SectionContent<"reviews"> }) {
  const [reviews, catalog, settings] = await Promise.all([getApprovedReviews(), getCatalog(), getPublicSettings()]);
  const shown = settings.reviews.enabled ? reviews.filter((r) => r.rating >= 4 && r.body.length >= 30).slice(0, content.limit) : [];
  if (shown.length < 3) return null; // A lone review looks like none.
  return (
    <>
      <div className="mb-5">
        <SectionHeading>{content.heading}</SectionHeading>
      </div>
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {shown.map((r) => {
          const product = catalog.find((p) => p.id === r.product_id);
          return (
            <li key={r.id} className="box flex flex-col bg-wash p-6">
              <Stars value={r.rating} className="text-lg" />
              <blockquote className="mt-3 line-clamp-6 text-lg text-ink">{r.body}</blockquote>
              <p className="mt-auto pt-4 text-[0.95rem] text-muted">
                <span className="font-semibold text-ink">{r.author_name}</span>
                {product ? (
                  <>
                    {" on "}
                    <Link href={`/products/${product.slug}`} className="text-leaf underline-offset-4 hover:underline">
                      {product.title}
                    </Link>
                  </>
                ) : null}
              </p>
            </li>
          );
        })}
      </ul>
    </>
  );
}

async function Faq({ content }: { content: SectionContent<"faq"> }) {
  const [faqs, settings] = await Promise.all([getFaqs(), getPublicSettings()]);
  const shown = faqs.filter((f) => f.show_on_home);
  if (shown.length === 0) return null;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.7fr] lg:gap-14">
      <div>
        <SectionHeading>{content.heading}</SectionHeading>
        <div className="mt-3">
          <MoreLink href="/faqs">All questions and answers</MoreLink>
        </div>
      </div>
      <FaqList items={shown.map((f) => ({ id: f.id, question: f.question, answer: fillStoreTokens(f.answer_md, settings) }))} />
    </div>
  );
}

async function Newsletter({ content }: { content: SectionContent<"newsletter"> }) {
  const { newsletter } = await getPublicSettings();
  if (!newsletter.enabled) return null;
  return (
    <Plot tone="mustard" pattern="paddy" className="p-3 sm:p-6 lg:p-10">
      <div className="box grid gap-6 bg-white p-6 text-body sm:p-8 lg:grid-cols-2 lg:gap-12 lg:p-10">
        <div>
          <SectionHeading>{content.heading}</SectionHeading>
          {content.text ? <p className="mt-3 text-lg">{content.text}</p> : null}
        </div>
        <NewsletterForm consentText={newsletter.consent_text} source="home" />
      </div>
    </Plot>
  );
}

function RichText({ content }: { content: SectionContent<"rich_text"> }) {
  if (!content.heading && !content.body_md) return null;
  return (
    <div className="max-w-prose">
      {content.heading ? <SectionHeading>{content.heading}</SectionHeading> : null}
      <Markdown text={content.body_md} className="mt-4 text-lg" />
    </div>
  );
}

async function Inside({ section }: { section: HomeSection }) {
  switch (section.type) {
    case "product_rail":
      return <ProductRow content={section.content} />;
    case "category_shelves":
      return <CategoryShelves content={section.content} />;
    case "promo_tiles":
      return <PromoTiles content={section.content} />;
    case "how_we_check":
      return <HowWeCheck content={section.content} />;
    case "needs":
      return <Needs content={section.content} />;
    case "recipe_rail":
      return <RecipeRail content={section.content} />;
    case "story_split":
      return <StorySplit content={section.content} />;
    case "service_points":
      return <ServicePoints content={section.content} />;
    case "reviews":
      return <Reviews content={section.content} />;
    case "faq":
      return <Faq content={section.content} />;
    case "newsletter":
      return <Newsletter content={section.content} />;
    case "rich_text":
      return <RichText content={section.content} />;
    case "field_hero":
      return <FieldHero content={section.content} categories={await getCategoryTree()} />;
  }
}

/** One block of the home page. A block with nothing to show leaves no gap. */
function Section({ section, preview }: { section: HomeSection; preview?: boolean }) {
  const { label, empty } = sectionInfo(section.type);
  return (
    <div data-section={section.key} {...(preview && { "data-name": label, "data-note": empty })} className={cn(section.type !== "field_hero" && "wrap-site mt-16 empty:hidden lg:mt-22")}>
      <Inside section={section} />
    </div>
  );
}

export function HomeSections({ sections, storeName, preview }: { sections: HomeSection[]; storeName: string; /** Names every section for the homepage editor. */ preview?: boolean }) {
  return (
    <>
      {sections.some((s) => s.type === "field_hero") ? null : <h1 className="sr-only">{storeName}</h1>}
      {sections.map((s) => (
        <Section key={s.key} section={s} preview={preview} />
      ))}
    </>
  );
}
