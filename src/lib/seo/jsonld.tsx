import type { PublicSettings } from "@/lib/settings";
import type { Product, ProductVariant } from "@/lib/data/catalog";
import type { ReviewStats, PublicReview } from "@/lib/data/reviews";
import type { RecipeData } from "@/lib/cms/recipes";

/** Renders structured data safely (prevents breaking out of the script tag). */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

function absolute(site: string, url: string | null | undefined) {
  if (!url) return undefined;
  return url.startsWith("http") ? url : `${site}${url}`;
}

/** The returns rule from Settings → Returns. Nothing is claimed when returns are switched off. */
function returnPolicy(settings: PublicSettings, days = settings.returns.window_days) {
  if (!settings.returns.enabled) return {};
  return {
    hasMerchantReturnPolicy: {
      "@type": "MerchantReturnPolicy",
      applicableCountry: "IN",
      ...(days > 0
        ? { returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow", merchantReturnDays: days, returnMethod: "https://schema.org/ReturnByMail" }
        : { returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted" }),
    },
  };
}

export function organizationJsonLd(settings: PublicSettings, site: string) {
  const { store, social } = settings;
  const sameAs = [social.instagram_url, social.facebook_url, social.youtube_url].filter(Boolean);
  const contact = { ...(store.email ? { email: store.email } : {}), ...(store.phone ? { telephone: `+91${store.phone}` } : {}) };
  return {
    "@context": "https://schema.org",
    "@type": "OnlineStore",
    "@id": `${site}/#organization`,
    name: store.name,
    ...(store.legal_name ? { legalName: store.legal_name } : {}),
    description: settings.seo.description || undefined,
    url: site,
    areaServed: { "@type": "Country", name: "India" },
    currenciesAccepted: "INR",
    logo: absolute(site, settings.brand.logo_url),
    slogan: store.tagline || undefined,
    ...contact,
    ...(store.address_lines.length
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: store.address_lines.slice(0, 2).join(", "),
            addressLocality: store.city || undefined,
            addressRegion: store.state || undefined,
            postalCode: store.pincode || undefined,
            addressCountry: "IN",
          },
        }
      : {}),
    ...(store.email || store.phone ? { contactPoint: { "@type": "ContactPoint", contactType: "customer service", areaServed: "IN", ...contact } } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    ...returnPolicy(settings),
  };
}

/** About / Contact pages: say what the page is and who it belongs to. */
export function webPageJsonLd(input: { site: string; path: string; type: "AboutPage" | "ContactPage" | "WebPage"; name: string; description?: string | null }) {
  return {
    "@context": "https://schema.org",
    "@type": input.type,
    name: input.name,
    url: `${input.site}${input.path}`,
    ...(input.description ? { description: input.description } : {}),
    inLanguage: "en-IN",
    about: { "@id": `${input.site}/#organization` },
    isPartOf: { "@type": "WebSite", url: input.site },
  };
}

export function websiteJsonLd(settings: PublicSettings, site: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: settings.store.name,
    url: site,
    inLanguage: "en-IN",
    publisher: { "@id": `${site}/#organization` },
    potentialAction: { "@type": "SearchAction", target: `${site}/search?q={search_term_string}`, "query-input": "required name=search_term_string" },
  };
}

export function breadcrumbJsonLd(site: string, items: { name: string; href: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, item: `${site}${item.href}` })),
  };
}

/** The products on a category or collection page, in the order shown. */
export function itemListJsonLd(site: string, name: string, items: { slug: string; title: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.slice(0, 40).map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.title, url: `${site}/products/${p.slug}` })),
  };
}

export function faqJsonLd(items: { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
  };
}

export function articleJsonLd(input: { site: string; path: string; title: string; description: string | null; image: string | null; author: string | null; publishedAt: string | null; updatedAt: string; shop: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.title,
    ...(input.description ? { description: input.description } : {}),
    ...(input.image ? { image: absolute(input.site, input.image) } : {}),
    author: { "@type": input.author ? "Person" : "Organization", name: input.author ?? input.shop },
    publisher: { "@id": `${input.site}/#organization` },
    ...(input.publishedAt ? { datePublished: input.publishedAt } : {}),
    dateModified: input.updatedAt,
    mainEntityOfPage: `${input.site}${input.path}`,
  };
}

export function recipeJsonLd(input: { site: string; path: string; title: string; description: string | null; image: string | null; publishedAt: string | null; shop: string; recipe: RecipeData }) {
  const { recipe } = input;
  return {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: input.title,
    ...(input.description ? { description: input.description } : {}),
    ...(input.image ? { image: [absolute(input.site, input.image)] } : {}),
    author: { "@type": "Organization", name: input.shop },
    ...(input.publishedAt ? { datePublished: input.publishedAt } : {}),
    ...(recipe.prep_minutes ? { prepTime: `PT${recipe.prep_minutes}M` } : {}),
    ...(recipe.cook_minutes ? { cookTime: `PT${recipe.cook_minutes}M` } : {}),
    ...(recipe.prep_minutes || recipe.cook_minutes ? { totalTime: `PT${recipe.prep_minutes + recipe.cook_minutes}M` } : {}),
    ...(recipe.serves ? { recipeYield: `${recipe.serves} servings` } : {}),
    recipeIngredient: recipe.ingredients.map((i) => i.text),
    recipeInstructions: recipe.steps.map((text) => ({ "@type": "HowToStep", text })),
    url: `${input.site}${input.path}`,
  };
}

/**
 * Product structured data. Availability and ratings come from REAL data only:
 * no aggregateRating is emitted unless approved reviews exist.
 */
export function productJsonLd(input: {
  product: Product;
  /** The pack being shown (defaults to the first). */
  variant?: ProductVariant | null;
  site: string;
  settings: PublicSettings;
  stats: ReviewStats | null;
  reviews: PublicReview[];
}) {
  const { product, site, settings } = input;
  const variant = input.variant ?? product.variants[0];
  const seller = settings.store.name;
  const offerFor = (v: ProductVariant) => ({
    "@type": "Offer",
    url: `${site}/products/${product.slug}${product.variants.length > 1 ? `?pack=${encodeURIComponent(v.sku)}` : ""}`,
    sku: v.sku,
    name: v.title,
    priceCurrency: "INR",
    price: (v.pricePaise / 100).toFixed(2),
    availability: v.backorder ? "https://schema.org/BackOrder" : v.available > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    itemCondition: "https://schema.org/NewCondition",
    seller: { "@type": "Organization", name: seller },
    eligibleRegion: { "@type": "Country", name: "IN" },
    ...returnPolicy(settings, product.isPerishable ? settings.returns.fresh_window_days : undefined),
  });
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.seoDescription || product.blurb || undefined,
    sku: variant?.sku,
    ...(variant?.barcode && /^\d{8,14}$/.test(variant.barcode) ? { gtin: variant.barcode } : {}),
    brand: { "@type": "Brand", name: product.vendor || seller },
    ...(product.categories.length
      ? {
          category: [...product.categories]
            .reverse()
            .map((c) => c.name)
            .join(" > "),
        }
      : {}),
    image: product.images.map((i) => absolute(site, i.url)),
    url: `${site}/products/${product.slug}`,
    ...(variant?.title ? { size: variant.title } : {}),
    countryOfOrigin: { "@type": "Country", name: product.countryOfOrigin },
    // Facts as entered by the shop, so search engines and AI assistants can quote them exactly.
    additionalProperty: [
      product.ingredients ? { "@type": "PropertyValue", name: "Ingredients", value: product.ingredients } : null,
      product.allergens ? { "@type": "PropertyValue", name: "Allergen advice", value: product.allergens } : null,
      ...product.attributes.map((a) => ({ "@type": "PropertyValue", name: a.label, value: a.value })),
      ...product.nutrition.filter((n) => n.nutrient && n.per_100g).map((n) => ({ "@type": "PropertyValue", name: `${n.nutrient} (per 100 g)`, value: n.per_100g })),
    ].filter(Boolean),
    ...(product.variants.length > 1
      ? {
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "INR",
            lowPrice: (Math.min(...product.variants.map((v) => v.pricePaise)) / 100).toFixed(2),
            highPrice: (Math.max(...product.variants.map((v) => v.pricePaise)) / 100).toFixed(2),
            offerCount: product.variants.length,
            offers: product.variants.map(offerFor),
          },
        }
      : variant
        ? { offers: offerFor(variant) }
        : {}),
    ...(input.stats
      ? {
          aggregateRating: { "@type": "AggregateRating", ratingValue: input.stats.average, reviewCount: input.stats.count },
          review: input.reviews.slice(0, 5).map((r) => ({
            "@type": "Review",
            reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5 },
            author: { "@type": "Person", name: r.author_name },
            datePublished: r.created_at.slice(0, 10),
            reviewBody: r.body,
          })),
        }
      : {}),
  };
}
