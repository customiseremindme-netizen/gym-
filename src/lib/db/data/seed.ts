import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { DEMO_CATEGORIES } from "./catalogue-categories";
import { MORE_PRODUCTS } from "./catalogue-more";
import { PANTRY_PRODUCTS } from "./catalogue-pantry";
import type { DemoProduct } from "./catalogue-types";
import { FAQS, PAGES, POLICIES, POSTS, RECIPES, type SeedPage } from "./seed-content";

/**
 * What a brand-new store starts with: sample products (marked `is_demo`, removed
 * in one click), example delivery areas, draft policies, recipes and a homepage.
 *
 * Loaded once, into an empty database (see install.ts). Changing this file
 * never changes a store that already exists.
 */

/** The same id for the same thing every time, so rows can point at each other. */
export function seedId(kind: string, slug: string): string {
  const h = createHash("sha256").update(`${kind}:${slug}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export const DEMO_PRODUCTS: DemoProduct[] = [...PANTRY_PRODUCTS, ...MORE_PRODUCTS];

const FOOD = new Set(["fresh-produce", "rice-millets-flours", "dals-pulses", "spices-masalas", "oils-ghee", "honey-jaggery", "nuts-seeds", "snacks-breakfast", "tea-coffee"]);
const rupees = (n: number) => Math.round(n * 100);
const hasFile = (url: string) => existsSync(path.join(process.cwd(), "public", url));
const ifFile = (url: string) => (hasFile(url) ? url : "");

/** e.g. "Stone-Ground Atta" 5 kg → ATTA… : first letters of the category, the name and the pack. */
function sku(p: DemoProduct, pack: string): string {
  const name = p.slug
    .split("-")
    .map((w) => w.slice(0, 3))
    .join("")
    .slice(0, 9)
    .toUpperCase();
  return `${p.category.slice(0, 2).toUpperCase()}-${name}-${pack.replace(/[^a-z0-9]/gi, "").toUpperCase()}`;
}

type Row = Record<string, unknown>;

function pageRows(pages: SeedPage[], now: number): Row[] {
  return pages.flatMap((p) => {
    const at = new Date(now - (p.age ?? 0) * 86_400_000).toISOString();
    return (["draft", "published"] as const).map((state) => ({
      id: seedId(`page-${state}`, `${p.kind}/${p.slug}`),
      group_id: seedId("page", `${p.kind}/${p.slug}`),
      kind: p.kind,
      state,
      slug: p.slug,
      title: p.title,
      excerpt: p.excerpt,
      body_md: p.body,
      cover_image_url: p.cover && hasFile(p.cover.url) ? p.cover.url : null,
      cover_image_alt: p.cover?.alt ?? null,
      tags: p.tags ?? [],
      requires_owner_review: p.review ?? false,
      published_at: state === "published" ? at : null,
      data: p.recipe
        ? {
            serves: p.recipe.serves,
            prep_minutes: p.recipe.prep,
            cook_minutes: p.recipe.cook,
            ingredients: p.recipe.ingredients.map(([text, slug]) => ({ text, product_id: slug ? seedId("product", slug) : "" })),
            steps: p.recipe.steps,
            tip: p.recipe.tip ?? "",
          }
        : {},
    }));
  });
}

const cat = (slug: string) => seedId("category", slug);
const product = (slug: string) => seedId("product", slug);
const link = (label: string, href: string) => ({ label, href });

function homeSections(): { key: string; type: string; visible?: boolean; content: Row }[] {
  return [
    {
      key: "hero",
      type: "field_hero",
      content: {
        headline: "One organic shop for the whole house",
        text: "Vegetables, rice, dals, spices and oils. Soap, laundry liquid and garden seeds too. Order together and pay one delivery charge.",
        primary_cta: link("Start shopping", "/shop"),
        secondary_cta: link("What's fresh today", "/categories/fresh-produce"),
        category_ids: [],
      },
    },
    { key: "favourites", type: "product_rail", content: { heading: "Most homes start here", text: "", source: "featured", limit: 12, cta: link("See all", "/shop") } },
    { key: "shelves", type: "category_shelves", content: { heading: "Fill the week's basket", category_ids: [cat("fresh-produce"), cat("rice-millets-flours"), cat("dals-pulses"), cat("spices-masalas"), cat("oils-ghee")], limit: 8 } },
    {
      key: "tiles",
      type: "promo_tiles",
      content: {
        tiles: [
          {
            tone: "chilli",
            heading: "Spices in packs you'll finish",
            text: "Ground chilli and turmeric fade within months. Small packs don't get the chance.",
            cta: link("Open the spice shelf", "/categories/spices-masalas"),
            product_ids: [product("byadgi-chilli-powder"), product("lakadong-turmeric-powder"), product("sambar-powder")],
          },
          {
            tone: "indigo",
            heading: "Soapnut, lemon, neem",
            text: "Laundry, dishes and floors, cleaned with three plants you already know.",
            cta: link("See home care", "/categories/home-care"),
            product_ids: [product("soapnut-laundry-liquid"), product("lemon-dishwash-gel"), product("neem-floor-cleaner")],
          },
          {
            tone: "paddy",
            heading: "Rice your grandparents ate",
            text: "Seeraga samba, matta and hand-pounded aval, plus millets that cook like rice.",
            cta: link("Browse rice and millets", "/categories/rice-millets-flours"),
            product_ids: [product("seeraga-samba-rice"), product("palakkad-matta-rice"), product("foxtail-millet")],
          },
        ],
      },
    },
    {
      key: "needs",
      type: "needs",
      content: {
        heading: "Shop by need",
        items: [
          { label: "Gluten-free", note: "Rice, millets and more", href: "/collections/gluten-free", tone: "paddy" },
          { label: "Vegan", note: "No milk, ghee or honey", href: "/collections/vegan", tone: "leaf" },
          { label: "Under ₹150", note: "Small packs to try", href: "/collections/under-150", tone: "mustard" },
          { label: "For children", note: "Snacks and gentle care", href: "/collections/for-children", tone: "milk" },
          { label: "South Indian kitchen", note: "Sambar to filter coffee", href: "/collections/south-indian-kitchen", tone: "chilli" },
          { label: "Breakfast", note: "Oats, muesli, aval", href: "/collections/breakfast", tone: "papaya" },
        ],
      },
    },
    {
      key: "check",
      type: "how_we_check",
      content: {
        heading: "Know what you're buying",
        text: "Organic is a word anyone can print. So each product page shows you what stands behind it.",
        image_url: ifFile("/demo/scenes/testing-table.webp"),
        image_alt: "Glass jars of grain and seeds on a testing table",
        steps: [
          { title: "Every ingredient", text: "The full list, in the order it's printed on the pack." },
          { title: "Your batch", text: "The batch you'll receive, the day it was packed and its best-before date." },
          { title: "The certificate", text: "Name and number, shown only once we hold it." },
          { title: "The price per 100 g", text: "So a big pack and a small pack can be compared fairly." },
        ],
        cta: link("How to read an organic label", "/journal/how-to-read-an-organic-label"),
      },
    },
    { key: "recipes", type: "recipe_rail", content: { heading: "Cook with it tonight", text: "Add everything a recipe needs to your basket in one tap.", limit: 4 } },
    { key: "reviews", type: "reviews", content: { heading: "What customers say", limit: 6 } },
    {
      key: "story",
      type: "story_split",
      visible: false,
      content: {
        heading: "Your story goes here",
        body_md: "Who you are, how you began and who grows what you sell. Add a real photo and switch this section on.",
        image_url: ifFile("/demo/scenes/fields-aerial.webp"),
        image_alt: "A patchwork of fields seen from above",
        cta: link("About us", "/about"),
        image_side: "right",
      },
    },
    { key: "faq", type: "faq", content: { heading: "Good to know" } },
    { key: "newsletter", type: "newsletter", content: { heading: "What's in season, in your inbox", text: "One short email when something new comes in. No daily offers." } },
  ];
}

function starterSettings(): Record<string, Row> {
  return {
    announcement: {
      enabled: true,
      messages: [
        { text: "Cash on delivery available", href: "/policies/shipping-policy" },
        { text: "New here? Read what the organic marks mean", href: "/journal/how-to-read-an-organic-label" },
      ],
    },
    navigation: {
      header: [link("Recipes", "/recipes"), link("Journal", "/journal"), link("Track order", "/track-order")],
      footer: [
        { title: "Help", links: [link("Contact us", "/contact"), link("Track order", "/track-order"), link("Questions and answers", "/faqs"), link("Gift card balance", "/gift-cards"), link("Wholesale", "/wholesale")] },
        { title: "Read", links: [link("About us", "/about"), link("Recipes", "/recipes"), link("Journal", "/journal")] },
        {
          title: "Policies",
          links: [
            link("Shipping", "/policies/shipping-policy"),
            link("Returns and refunds", "/policies/returns-policy"),
            link("Cancellation", "/policies/cancellation-policy"),
            link("Privacy", "/policies/privacy-policy"),
            link("Terms", "/policies/terms"),
          ],
        },
      ],
    },
    product_page: {
      show_unit_price: true,
      show_batch: true,
      points: [
        { icon: "wallet", text: "Cash on delivery in most areas" },
        { icon: "rotate", text: "Tell us within {{returns_window}} if something's wrong" },
        { icon: "search-check", text: "Full ingredient list on this page" },
      ],
      delivery_returns_md: "Type your PIN code above to see the charge and the usual time. Fresh items go only where we can reach by the next day.\n\nSomething wrong with your order? Open it and choose **Return or report a problem**. See the [Returns policy](/policies/returns-policy).",
    },
  };
}

/** Every starter row, table by table, in an order that respects the links between tables. */
export function buildInitialData(now = Date.now()): Record<string, Row[]> {
  const out: Record<string, Row[]> = {
    categories: [],
    products: [],
    product_variants: [],
    product_images: [],
    collections: [],
    collection_products: [],
    shipping_zones: [],
    discounts: [],
    cms_sections: [],
    cms_pages: [],
    faqs: [],
    settings: [],
  };
  const at = new Date(now).toISOString();

  // The picture on each category's field: one of its own products.
  const face: Record<string, string> = {
    "fresh-produce": "country-tomatoes",
    "rice-millets-flours": "seeraga-samba-rice",
    "dals-pulses": "unpolished-toor-dal",
    "spices-masalas": "byadgi-chilli-powder",
    "oils-ghee": "cold-pressed-groundnut-oil",
    "honey-jaggery": "wild-forest-honey",
    "nuts-seeds": "whole-cashews",
    "snacks-breakfast": "ragi-cookies",
    "tea-coffee": "nilgiri-black-tea",
    "personal-care": "neem-tulsi-soap",
    "home-care": "soapnut-laundry-liquid",
    "baby-kids": "ragi-banana-cereal",
    "garden-seeds": "vermicompost",
  };
  const picture = (slug: string) => `/demo/products/${slug}.webp`;

  DEMO_CATEGORIES.forEach((c, i) => {
    const image = picture(face[c.slug] ?? "");
    out.categories!.push({
      id: cat(c.slug),
      slug: c.slug,
      name: c.name,
      description: c.description,
      tone: c.tone,
      pattern: c.pattern,
      image_url: hasFile(image) ? image : null,
      sort_order: i,
    });
    (c.children ?? []).forEach((child, j) =>
      out.categories!.push({ id: cat(child.slug), parent_id: cat(c.slug), slug: child.slug, name: child.name, tone: c.tone, pattern: c.pattern, sort_order: j }),
    );
  });

  const names = new Map(DEMO_CATEGORIES.flatMap((c) => [[c.slug, c.name] as const, ...(c.children ?? []).map((s) => [s.slug, s.name] as const)]));
  DEMO_PRODUCTS.forEach((p, i) => {
    out.products!.push({
      id: product(p.slug),
      slug: p.slug,
      title: p.title,
      short_description: p.blurb,
      description_md: p.body,
      status: "published",
      category_id: cat(p.sub ?? p.category),
      product_type: names.get(p.sub ?? p.category) ?? null,
      tags: p.tags ?? [],
      option_names: ["Pack size"],
      also_known_as: p.aka ?? [],
      ingredients: p.ingredients ?? null,
      allergens: p.allergens ?? null,
      dietary_mark: FOOD.has(p.category) || p.slug === "ragi-banana-cereal" ? "veg" : null,
      dietary: p.diet ?? [],
      attributes: (p.attrs ?? []).map(([label, value]) => ({ label, value })),
      storage_instructions: p.storage ?? null,
      how_to_use: p.use ?? null,
      origin_place: p.origin ?? null,
      is_featured: p.featured ?? false,
      is_perishable: p.perishable ?? false,
      is_demo: true,
      pairs_with: (p.pairs ?? []).map(product),
      sort_order: i,
      published_at: at,
    });
    p.variants.forEach((v, j) =>
      out.product_variants!.push({
        id: seedId("variant", `${p.slug}/${v.t}`),
        product_id: product(p.slug),
        title: v.t,
        option1: v.t,
        sku: sku(p, v.t),
        weight_grams: v.g,
        content_amount: v.amount ?? null,
        content_unit: v.unit ?? null,
        mrp_paise: rupees(v.mrp),
        price_paise: rupees(v.price),
        stock: v.stock,
        sort_order: j,
      }),
    );
    const images = [{ url: picture(p.slug), alt: p.title }, ...(p.extraImages ?? [])].filter((image) => hasFile(image.url));
    images.forEach((image, j) => out.product_images!.push({ id: seedId("image", `${p.slug}/${j}`), product_id: product(p.slug), url: image.url, alt: image.alt, kind: j === 0 ? "cutout" : "photo", sort_order: j }));
  });

  const smart = (slug: string, title: string, tone: string, description: string, rules: Row[], sort_by = "best_selling"): Row => ({ id: seedId("collection", slug), slug, title, tone, description_md: description, kind: "smart", rules, sort_by });
  const manual = (slug: string, title: string, tone: string, description: string, slugs: string[]): Row => {
    slugs.forEach((s, position) => out.collection_products!.push({ collection_id: seedId("collection", slug), product_id: product(s), position }));
    return { id: seedId("collection", slug), slug, title, tone, description_md: description, kind: "manual", rules: [], sort_by: "manual" };
  };
  out.collections!.push(
    smart("gluten-free", "Gluten-free", "paddy", "Products made without wheat, rye or barley. If you have coeliac disease, read the allergen note on each pack: many are packed where wheat is handled.", [{ field: "dietary", op: "is", value: "Gluten-free" }]),
    smart("vegan", "Vegan", "leaf", "Nothing from animals: no milk, ghee or honey.", [{ field: "dietary", op: "is", value: "Vegan" }]),
    smart("under-150", "Under ₹150", "mustard", "Small packs and everyday things, so you can try before you stock up.", [{ field: "price", op: "below", value: "150" }], "price_asc"),
    smart("for-children", "For children", "milk", "Snacks without additives and gentle care for small people.", [{ field: "tag", op: "is", value: "kids" }]),
    smart("breakfast", "Breakfast", "papaya", "For mornings with ten minutes and mornings with two.", [{ field: "tag", op: "is", value: "breakfast" }]),
    manual("south-indian-kitchen", "South Indian kitchen", "chilli", "What a Tamil, Kerala or Karnataka kitchen reaches for first.", [
      "seeraga-samba-rice",
      "unpolished-toor-dal",
      "white-urad-dal",
      "sambar-powder",
      "cold-pressed-sesame-oil",
      "small-onions",
      "husked-coconut",
      "red-rice-aval",
      "palm-jaggery",
      "peaberry-filter-coffee",
    ]),
  );
  out.collections!.forEach((c, i) => (c.sort_order = i));

  const zone = (row: Row): Row => ({ is_active: true, rate_type: "flat", cod_available: true, notes: "Example rate. Change it to what you really charge.", ...row });
  out.shipping_zones!.push(
    zone({
      id: seedId("zone", "chennai"),
      name: "Chennai, fresh delivery",
      sort_order: 0,
      match_type: "pincode_prefixes",
      states: [],
      pincode_prefixes: ["600"],
      flat_rate_paise: 3000,
      free_shipping_threshold_paise: 49900,
      allow_perishable: true,
      delivery_slots: true,
      delivery_estimate: "On the day you pick",
    }),
    zone({
      id: seedId("zone", "tamil-nadu"),
      name: "Tamil Nadu and Puducherry",
      sort_order: 1,
      match_type: "states",
      states: ["Tamil Nadu", "Puducherry"],
      pincode_prefixes: [],
      flat_rate_paise: 5000,
      free_shipping_threshold_paise: 69900,
      allow_perishable: false,
      delivery_slots: false,
      delivery_estimate: "2 to 4 working days",
    }),
    zone({
      id: seedId("zone", "rest-of-india"),
      name: "Rest of India",
      sort_order: 2,
      match_type: "all",
      states: [],
      pincode_prefixes: [],
      flat_rate_paise: 8000,
      free_shipping_threshold_paise: 119900,
      allow_perishable: false,
      delivery_slots: false,
      delivery_estimate: "4 to 7 working days",
    }),
  );

  // Switched off: an example to copy or switch on.
  out.discounts!.push({
    id: seedId("discount", "welcome10"),
    title: "10% off the first order",
    method: "code",
    code: "WELCOME10",
    type: "percent",
    value: 10,
    max_discount_paise: 15000,
    min_subtotal_paise: 49900,
    eligibility: "first_order",
    per_customer_limit: 1,
    is_active: false,
    show_on_site: true,
  });

  homeSections().forEach((s, i) => {
    for (const state of ["draft", "published"]) {
      out.cms_sections!.push({
        id: seedId(`section-${state}`, s.key),
        page: "home",
        key: s.key,
        type: s.type,
        state,
        sort_order: i,
        is_visible: s.visible ?? true,
        content: s.content,
        published_at: state === "published" ? at : null,
      });
    }
  });

  out.cms_pages!.push(...pageRows([...POLICIES, ...PAGES, ...RECIPES, ...POSTS], now));
  FAQS.forEach((f, i) => out.faqs!.push({ id: seedId("faq", f.q), question: f.q, answer_md: f.a, category: f.category, sort_order: i, show_on_home: f.home ?? false }));
  for (const [key, value] of Object.entries(starterSettings())) out.settings!.push({ key, value, is_public: true });
  return out;
}
