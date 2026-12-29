import { z } from "zod";
import { TONE_NAMES, TONES } from "@/lib/design/tones";
import { linkSchema } from "@/lib/validation/common";

/**
 * Homepage section registry.
 *
 * Each section type declares:
 *  - `fields`: how the editor form is drawn (no code needed to edit content)
 *  - `schema`: validation + safe defaults used when rendering
 *
 * To add a new section type: add an entry here and a matching component in
 * src/components/home/sections.tsx.
 */

export const ICON_NAMES = [
  "leaf",
  "sprout",
  "sun",
  "droplet",
  "wheat",
  "flask",
  "search-check",
  "shield-check",
  "truck",
  "clock",
  "package",
  "recycle",
  "rotate",
  "heart",
  "map-pin",
  "calendar",
  "wallet",
  "phone",
  "gift",
  "award",
] as const;
export type IconName = (typeof ICON_NAMES)[number];

export type FieldDef =
  | { name: string; label: string; type: "text"; max?: number; help?: string; placeholder?: string }
  | { name: string; label: string; type: "textarea"; max?: number; help?: string; rows?: number }
  | { name: string; label: string; type: "markdown"; max?: number; help?: string }
  | { name: string; label: string; type: "image"; help?: string }
  | { name: string; label: string; type: "link"; help?: string }
  | { name: string; label: string; type: "icon"; help?: string }
  | { name: string; label: string; type: "switch"; help?: string }
  | { name: string; label: string; type: "number"; min: number; max: number; help?: string }
  | { name: string; label: string; type: "select"; options: { value: string; label: string }[]; help?: string }
  | { name: string; label: string; type: "tone"; help?: string }
  | { name: string; label: string; type: "products"; help?: string }
  | { name: string; label: string; type: "categories"; help?: string }
  | { name: string; label: string; type: "collection"; help?: string }
  | { name: string; label: string; type: "list"; itemLabel: string; max: number; fields: FieldDef[]; help?: string };

const text = (max: number) => z.string().trim().max(max).catch("");
const cta = z
  .object({ label: text(40).default(""), href: linkSchema.catch("") })
  .catch({ label: "", href: "" })
  .default({ label: "", href: "" });
const icon = z.enum(ICON_NAMES).catch("leaf");
const tone = z.enum(TONE_NAMES as [string, ...string[]]).catch("leaf");
const ids = (max: number) => z.array(z.string().max(120)).max(max).catch([]).default([]);
const imageUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || v.startsWith("/") || /^https:\/\//.test(v) || /^http:\/\/(127\.0\.0\.1|localhost)/.test(v))
  .catch("");

const SOURCE_OPTIONS = [
  { value: "featured", label: "Featured products" },
  { value: "best_selling", label: "Best sellers" },
  { value: "newest", label: "New arrivals" },
  { value: "discount", label: "Biggest savings" },
  { value: "collection", label: "A collection" },
  { value: "picked", label: "Products I pick" },
];

export const TONE_OPTIONS = TONE_NAMES.map((value) => ({ value, label: TONES[value].label }));

export const SECTION_TYPES = {
  field_hero: {
    label: "Opening banner",
    description: "The headline with your categories laid out like fields seen from above.",
    fields: [
      { name: "headline", label: "Headline", type: "text", max: 90 },
      { name: "text", label: "Text under the headline", type: "textarea", max: 220 },
      { name: "primary_cta", label: "Main button", type: "link" },
      { name: "secondary_cta", label: "Second button", type: "link" },
      { name: "category_ids", label: "Categories in the patchwork", type: "categories", help: "Leave empty to show the first ones from your menu." },
    ],
    schema: z.object({
      headline: text(90).default("Everything organic, in one basket"),
      text: text(220).default(""),
      primary_cta: cta,
      secondary_cta: cta,
      category_ids: ids(9),
    }),
  },
  product_rail: {
    label: "Product row",
    description: "One row of products that scrolls sideways.",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80 },
      { name: "text", label: "Text", type: "text", max: 160 },
      { name: "source", label: "Show", type: "select", options: SOURCE_OPTIONS },
      { name: "collection_id", label: "Collection", type: "collection", help: "Used when “A collection” is chosen above." },
      { name: "product_ids", label: "Products", type: "products", help: "Used when “Products I pick” is chosen above." },
      { name: "limit", label: "How many", type: "number", min: 4, max: 20 },
      { name: "cta", label: "Link beside the heading", type: "link" },
    ],
    schema: z.object({
      heading: text(80).default("Best sellers"),
      text: text(160).default(""),
      source: z.enum(["featured", "best_selling", "newest", "discount", "collection", "picked"]).catch("featured").default("featured"),
      collection_id: z.string().max(36).catch("").default(""),
      product_ids: ids(20),
      limit: z.number().int().min(4).max(20).catch(10).default(10),
      cta,
    }),
  },
  category_shelves: {
    label: "Shop by category, with products",
    description: "Tabs for your categories; each opens a grid of its products.",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80 },
      { name: "category_ids", label: "Categories", type: "categories", help: "Leave empty for the first five in your menu." },
      { name: "limit", label: "Products per category", type: "number", min: 4, max: 12 },
    ],
    schema: z.object({
      heading: text(80).default("Fill the week's basket"),
      category_ids: ids(8),
      limit: z.number().int().min(4).max(12).catch(8).default(8),
    }),
  },
  promo_tiles: {
    label: "Campaign tiles",
    description: "Two or three big coloured tiles for offers, seasons or new ranges.",
    fields: [
      {
        name: "tiles",
        label: "Tiles",
        type: "list",
        itemLabel: "Tile",
        max: 3,
        fields: [
          { name: "tone", label: "Colour", type: "tone" },
          { name: "heading", label: "Heading", type: "text", max: 70 },
          { name: "text", label: "Text", type: "textarea", max: 160 },
          { name: "cta", label: "Button", type: "link" },
          { name: "product_ids", label: "Products pictured (up to 3)", type: "products" },
          { name: "image_url", label: "Or one photo", type: "image" },
          { name: "image_alt", label: "Photo description", type: "text", max: 160 },
        ],
      },
    ],
    schema: z.object({
      tiles: z
        .array(z.object({ tone, heading: text(70).default(""), text: text(160).default(""), cta, product_ids: ids(3), image_url: imageUrl.default(""), image_alt: text(160).default("") }))
        .max(3)
        .catch([])
        .default([]),
    }),
  },
  how_we_check: {
    label: "How we check (steps)",
    description: "The steps between the farm and the customer. Describe only what you really do.",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 90 },
      { name: "text", label: "Text", type: "textarea", max: 400 },
      { name: "image_url", label: "Photo", type: "image" },
      { name: "image_alt", label: "Photo description", type: "text", max: 160 },
      {
        name: "steps",
        label: "Steps",
        type: "list",
        itemLabel: "Step",
        max: 5,
        fields: [
          { name: "title", label: "Title", type: "text", max: 60 },
          { name: "text", label: "Text", type: "textarea", max: 240 },
        ],
      },
      { name: "cta", label: "Link", type: "link" },
    ],
    schema: z.object({
      heading: text(90).default(""),
      text: text(400).default(""),
      image_url: imageUrl.default(""),
      image_alt: text(160).default(""),
      steps: z.array(z.object({ title: text(60), text: text(240) })).max(5).catch([]).default([]),
      cta,
    }),
  },
  needs: {
    label: "Shop by need",
    description: "Short links to collections, such as “Gluten-free” or “Under ₹99”.",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80 },
      {
        name: "items",
        label: "Links",
        type: "list",
        itemLabel: "Link",
        max: 10,
        fields: [
          { name: "label", label: "Text", type: "text", max: 40 },
          { name: "note", label: "Small text", type: "text", max: 60 },
          { name: "href", label: "Opens", type: "text", max: 200, placeholder: "/collections/gluten-free" },
          { name: "tone", label: "Colour", type: "tone" },
        ],
      },
    ],
    schema: z.object({
      heading: text(80).default("Shop by need"),
      items: z.array(z.object({ label: text(40), note: text(60).default(""), href: linkSchema.catch("/shop"), tone })).max(10).catch([]).default([]),
    }),
  },
  recipe_rail: {
    label: "Recipes",
    description: "Your latest recipes. Every ingredient you sell can be added from the recipe page.",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80 },
      { name: "text", label: "Text", type: "text", max: 160 },
      { name: "limit", label: "How many", type: "number", min: 2, max: 8 },
    ],
    schema: z.object({
      heading: text(80).default("Cook with it tonight"),
      text: text(160).default(""),
      limit: z.number().int().min(2).max(8).catch(4).default(4),
    }),
  },
  story_split: {
    label: "Story (photo and text)",
    description: "A photo beside your own words.",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 100 },
      { name: "body_md", label: "Text", type: "markdown", max: 2000 },
      { name: "image_url", label: "Photo", type: "image" },
      { name: "image_alt", label: "Photo description", type: "text", max: 160 },
      { name: "cta", label: "Button", type: "link" },
      { name: "image_side", label: "Photo on the", type: "select", options: [{ value: "left", label: "Left" }, { value: "right", label: "Right" }] },
    ],
    schema: z.object({
      heading: text(100).default(""),
      body_md: text(2000).default(""),
      image_url: imageUrl.default(""),
      image_alt: text(160).default(""),
      cta,
      image_side: z.enum(["left", "right"]).catch("right").default("right"),
    }),
  },
  service_points: {
    label: "Service points",
    description: "A plain row of facts: delivery, payment, returns.",
    fields: [
      {
        name: "items",
        label: "Points",
        type: "list",
        itemLabel: "Point",
        max: 4,
        fields: [
          { name: "icon", label: "Icon", type: "icon" },
          { name: "title", label: "Title", type: "text", max: 50 },
          { name: "text", label: "Text", type: "text", max: 120 },
        ],
      },
    ],
    schema: z.object({
      items: z.array(z.object({ icon, title: text(50), text: text(120).default("") })).max(4).catch([]).default([]),
    }),
  },
  reviews: {
    label: "Customer reviews",
    description: "Real, approved reviews. Hidden until you have some.",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80 },
      { name: "limit", label: "How many", type: "number", min: 3, max: 9 },
    ],
    schema: z.object({
      heading: text(80).default("What customers say"),
      limit: z.number().int().min(3).max(9).catch(6).default(6),
    }),
  },
  faq: {
    label: "Questions and answers",
    description: "Questions marked “show on home page”.",
    fields: [{ name: "heading", label: "Heading", type: "text", max: 80 }],
    schema: z.object({ heading: text(80).default("Good to know") }),
  },
  newsletter: {
    label: "Newsletter sign-up",
    description: "Collects email addresses with consent.",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80 },
      { name: "text", label: "Text", type: "textarea", max: 220 },
    ],
    schema: z.object({
      heading: text(80).default("What's in season, in your inbox"),
      text: text(220).default(""),
    }),
  },
  rich_text: {
    label: "Text",
    description: "A plain block of text.",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 100 },
      { name: "body_md", label: "Text", type: "markdown", max: 4000 },
    ],
    schema: z.object({ heading: text(100).default(""), body_md: text(4000).default("") }),
  },
} as const satisfies Record<string, { label: string; description: string; fields: FieldDef[]; schema: z.ZodType }>;

export type SectionType = keyof typeof SECTION_TYPES;
export type SectionContent<T extends SectionType> = z.output<(typeof SECTION_TYPES)[T]["schema"]>;

export type HomeSection = {
  [T in SectionType]: { id: string; key: string; type: T; sortOrder: number; isVisible: boolean; content: SectionContent<T> };
}[SectionType];

export function isSectionType(value: string): value is SectionType {
  return Object.hasOwn(SECTION_TYPES, value);
}

/** Never throws: bad stored content falls back to safe defaults. */
export function parseSectionContent<T extends SectionType>(type: T, raw: unknown): SectionContent<T> {
  const schema = SECTION_TYPES[type].schema as unknown as z.ZodType<SectionContent<T>>;
  const parsed = schema.safeParse(raw && typeof raw === "object" ? raw : {});
  return parsed.success ? parsed.data : schema.parse({});
}
