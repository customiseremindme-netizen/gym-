import { z } from "zod";
import { TONE_NAMES } from "@/lib/design/tones";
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

/** Icons to choose from, with the names staff see. */
export const ICON_LABELS = {
  leaf: "Leaf",
  sprout: "Seedling",
  sun: "Sun",
  droplet: "Drop",
  wheat: "Grain",
  flask: "Lab test",
  "search-check": "Checked",
  "shield-check": "Safe",
  truck: "Delivery",
  clock: "Clock",
  package: "Parcel",
  recycle: "Recycling",
  rotate: "Returns",
  heart: "Heart",
  "map-pin": "Place",
  calendar: "Calendar",
  wallet: "Wallet",
  phone: "Phone",
  gift: "Gift",
  award: "Award",
} as const;
export type IconName = keyof typeof ICON_LABELS;
export const ICON_NAMES = Object.keys(ICON_LABELS) as [IconName, ...IconName[]];

type FieldBase = {
  name: string;
  label: string;
  help?: string;
  /** What to say when it is left empty on a section visitors see. */
  required?: string;
  /** Only used (and shown) while another field has one of these values. */
  when?: { field: string; is: readonly string[] };
};

export type FieldDef = FieldBase &
  (
    | { type: "text"; max: number; placeholder?: string }
    | { type: "textarea"; max: number; rows?: number; placeholder?: string }
    | { type: "markdown"; max: number; placeholder?: string }
    /** A picture, with the field that holds its description. */
    | { type: "image"; alt: string }
    /** A button: its text and where it leads. */
    | { type: "link" }
    /** Only where something leads. */
    | { type: "target" }
    | { type: "icon" }
    | { type: "switch" }
    | { type: "number"; min: number; max: number }
    | { type: "select"; options: readonly { value: string; label: string }[] }
    | { type: "tone" }
    | { type: "products" | "categories"; max: number }
    | { type: "collection" }
    | { type: "list"; itemLabel: string; /** The field that names an item in the list. */ itemTitle: string; max: number; fields: readonly FieldDef[] }
  );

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

export const SECTION_TYPES = {
  field_hero: {
    label: "Opening banner",
    description: "The headline, with your categories laid out like fields seen from above.",
    once: true,
    fields: [
      { name: "headline", label: "Headline", type: "text", max: 90, required: "Enter a headline" },
      { name: "text", label: "Text under the headline", type: "textarea", max: 220 },
      { name: "primary_cta", label: "Main button", type: "link" },
      { name: "secondary_cta", label: "Second button", type: "link" },
      { name: "category_ids", label: "Categories in the patchwork", type: "categories", max: 13, help: "The first seven get big fields. Choose none to show the ones from your menu." },
    ],
    schema: z.object({
      headline: text(90).default("Everything organic, in one basket"),
      text: text(220).default(""),
      primary_cta: cta,
      secondary_cta: cta,
      category_ids: ids(13),
    }),
  },
  product_rail: {
    label: "Product row",
    description: "One row of products that scrolls sideways.",
    empty: "No products to show yet",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80, required: "Enter a heading" },
      { name: "text", label: "Text", type: "text", max: 160 },
      { name: "source", label: "Show", type: "select", options: SOURCE_OPTIONS },
      { name: "collection_id", label: "Collection", type: "collection", required: "Choose a collection", when: { field: "source", is: ["collection"] } },
      { name: "product_ids", label: "Products", type: "products", max: 20, required: "Choose at least one product", when: { field: "source", is: ["picked"] } },
      { name: "limit", label: "How many", type: "number", min: 4, max: 20, when: { field: "source", is: ["featured", "best_selling", "newest", "discount", "collection"] } },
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
    empty: "These categories have no products yet",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80, required: "Enter a heading" },
      { name: "category_ids", label: "Categories", type: "categories", max: 8, help: "Choose none to show the first five from your menu." },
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
    empty: "Add a tile to fill this section",
    fields: [
      {
        name: "tiles",
        label: "Tiles",
        type: "list",
        itemLabel: "Tile",
        itemTitle: "heading",
        max: 3,
        required: "Add at least one tile",
        fields: [
          { name: "heading", label: "Heading", type: "text", max: 70, required: "Enter a heading" },
          { name: "text", label: "Text", type: "textarea", max: 160 },
          { name: "cta", label: "Link", type: "link" },
          { name: "tone", label: "Colour", type: "tone" },
          { name: "product_ids", label: "Products pictured", type: "products", max: 3, help: "Up to three." },
          { name: "image_url", label: "Or one photo", type: "image", alt: "image_alt" },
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
    empty: "Write a heading and add your steps",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 90, required: "Enter a heading" },
      { name: "text", label: "Text", type: "textarea", max: 400 },
      { name: "image_url", label: "Photo", type: "image", alt: "image_alt" },
      {
        name: "steps",
        label: "Steps",
        type: "list",
        itemLabel: "Step",
        itemTitle: "title",
        max: 5,
        fields: [
          { name: "title", label: "Title", type: "text", max: 60, required: "Enter a title" },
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
    empty: "Add a link to fill this section",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80, required: "Enter a heading" },
      {
        name: "items",
        label: "Links",
        type: "list",
        itemLabel: "Link",
        itemTitle: "label",
        max: 10,
        required: "Add at least one link",
        fields: [
          { name: "label", label: "Text", type: "text", max: 40, required: "Enter the text" },
          { name: "note", label: "Small text", type: "text", max: 60 },
          { name: "href", label: "Leads to", type: "target" },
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
    empty: "Shows up once you publish a recipe",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80, required: "Enter a heading" },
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
    empty: "Write a heading or add a photo",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 100, required: "Enter a heading" },
      { name: "body_md", label: "Text", type: "markdown", max: 2000 },
      { name: "image_url", label: "Photo", type: "image", alt: "image_alt" },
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
    empty: "Add a point to fill this section",
    fields: [
      {
        name: "items",
        label: "Points",
        type: "list",
        itemLabel: "Point",
        itemTitle: "title",
        max: 4,
        required: "Add at least one point",
        fields: [
          { name: "title", label: "Title", type: "text", max: 50, required: "Enter a title" },
          { name: "text", label: "Text", type: "text", max: 120 },
          { name: "icon", label: "Icon", type: "icon" },
        ],
      },
    ],
    schema: z.object({
      items: z.array(z.object({ icon, title: text(50), text: text(120).default("") })).max(4).catch([]).default([]),
    }),
  },
  reviews: {
    label: "Customer reviews",
    description: "Real reviews you approved. Shows once you have three good ones.",
    empty: "Shows up once you have approved three good reviews",
    once: true,
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80, required: "Enter a heading" },
      { name: "limit", label: "How many", type: "number", min: 3, max: 9 },
    ],
    schema: z.object({
      heading: text(80).default("What customers say"),
      limit: z.number().int().min(3).max(9).catch(6).default(6),
    }),
  },
  faq: {
    label: "Questions and answers",
    description: "The questions you marked for the homepage, under Content, FAQs.",
    empty: "Mark questions for the homepage under Content, FAQs",
    once: true,
    fields: [{ name: "heading", label: "Heading", type: "text", max: 80, required: "Enter a heading" }],
    schema: z.object({ heading: text(80).default("Good to know") }),
  },
  newsletter: {
    label: "Newsletter sign-up",
    description: "Collects email addresses from people who agree.",
    empty: "The sign-up form is switched off, under Customers, Subscribers",
    once: true,
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 80, required: "Enter a heading" },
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
    empty: "Write a few lines",
    fields: [
      { name: "heading", label: "Heading", type: "text", max: 100 },
      { name: "body_md", label: "Text", type: "markdown", max: 4000, required: "Write a few lines" },
    ],
    schema: z.object({ heading: text(100).default(""), body_md: text(4000).default("") }),
  },
} as const satisfies Record<string, SectionInfo>;

type SectionInfo = {
  label: string;
  description: string;
  /** Makes sense only once on a page. */
  once?: boolean;
  /** Shown in the editor's preview while the section has nothing to show. */
  empty?: string;
  fields: readonly FieldDef[];
  schema: z.ZodType;
};

export type SectionType = keyof typeof SECTION_TYPES;
export type SectionContent<T extends SectionType> = z.output<(typeof SECTION_TYPES)[T]["schema"]>;

export type HomeSection = {
  [T in SectionType]: { id: string; key: string; type: T; sortOrder: number; isVisible: boolean; content: SectionContent<T> };
}[SectionType];

/** The same registry with its general type, for code that works with any section. */
export const sectionInfo = (type: SectionType): SectionInfo => SECTION_TYPES[type];

export function isSectionType(value: string): value is SectionType {
  return Object.hasOwn(SECTION_TYPES, value);
}

/** Never throws: bad stored content falls back to safe defaults. */
export function parseSectionContent<T extends SectionType>(type: T, raw: unknown): SectionContent<T> {
  const schema = SECTION_TYPES[type].schema as unknown as z.ZodType<SectionContent<T>>;
  const parsed = schema.safeParse(raw && typeof raw === "object" ? raw : {});
  return parsed.success ? parsed.data : schema.parse({});
}
