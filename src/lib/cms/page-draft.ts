import { z } from "zod";
import type { Tables } from "@/lib/db/database.types";
import { slugify, slugSchema } from "@/lib/validation/common";
import { parseRecipe } from "./recipes";

/** The form for pages, policies, recipes and journal posts. Used by the server and the browser. */

export type PageKind = "page" | "policy" | "post" | "recipe";
export type PageArea = "pages" | "recipes" | "journal";

export const PAGE_AREAS: Record<PageArea, { kinds: PageKind[]; path: string; title: string }> = {
  pages: { kinds: ["page", "policy"], path: "/admin/content/pages", title: "Pages and policies" },
  recipes: { kinds: ["recipe"], path: "/admin/content/recipes", title: "Recipes" },
  journal: { kinds: ["post"], path: "/admin/content/journal", title: "Journal" },
};
export const areaOf = (kind: PageKind): PageArea => (kind === "recipe" ? "recipes" : kind === "post" ? "journal" : "pages");
export const KIND_WORDS: Record<PageKind, string> = { page: "page", policy: "policy", post: "journal post", recipe: "recipe" };

/** Pages the shop itself links to (checkout, footer): they keep their address and can't be hidden or deleted. */
const FIXED: Partial<Record<PageKind, string[]>> = {
  page: ["about"],
  policy: ["terms", "privacy-policy", "returns-policy", "shipping-policy", "cancellation-policy"],
};
export const isFixedPage = (kind: string, slug: string) => !!FIXED[kind as PageKind]?.includes(slug);

export type Ingredient = { text: string; product_id: string };
export type PageDraft = {
  kind: PageKind;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  picture: { url: string; alt: string };
  author: string;
  tags: string[];
  /** Day shown with it (India time). Empty = the day it is first shown. A later day waits until then. */
  day: string;
  /** Shown in the shop. */
  live: boolean;
  /** Keep this version aside; the shop goes on showing the earlier one. */
  later: boolean;
  /** Policies: the owner has read it. */
  approved: boolean;
  seo_title: string;
  seo_description: string;
  serves: number | null;
  prep: number | null;
  cook: number | null;
  ingredients: Ingredient[];
  steps: { text: string }[];
  tip: string;
};

export function blankPage(kind: PageKind): PageDraft {
  return {
    kind,
    title: "",
    slug: "",
    excerpt: "",
    body: "",
    picture: { url: "", alt: "" },
    author: "",
    tags: [],
    day: "",
    live: true,
    later: false,
    approved: true,
    seo_title: "",
    seo_description: "",
    serves: kind === "recipe" ? 4 : null,
    prep: null,
    cook: null,
    ingredients: [],
    steps: [],
    tip: "",
  };
}

const INDIA = 330 * 60_000;
export const indiaDay = (iso: string | null) => (iso ? new Date(Date.parse(iso) + INDIA).toISOString().slice(0, 10) : "");

export type PageRowData = Pick<
  Tables<"cms_pages">,
  "kind" | "slug" | "title" | "excerpt" | "body_md" | "cover_image_url" | "cover_image_alt" | "author_name" | "seo_title" | "seo_description" | "tags" | "data" | "requires_owner_review" | "published_at"
>;

export function pageToDraft(row: PageRowData, state: { live: boolean; later: boolean; shownSince: string | null }): PageDraft {
  const recipe = parseRecipe(row.data);
  const isRecipe = row.kind === "recipe";
  return {
    kind: row.kind as PageKind,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt ?? "",
    body: row.body_md,
    picture: { url: row.cover_image_url ?? "", alt: row.cover_image_alt ?? "" },
    author: row.author_name ?? "",
    tags: row.tags ?? [],
    day: indiaDay(row.published_at ?? state.shownSince),
    live: state.live,
    later: state.later,
    approved: !row.requires_owner_review,
    seo_title: row.seo_title ?? "",
    seo_description: row.seo_description ?? "",
    serves: isRecipe ? recipe.serves : null,
    prep: isRecipe ? recipe.prep_minutes || null : null,
    cook: isRecipe ? recipe.cook_minutes || null : null,
    ingredients: isRecipe ? recipe.ingredients : [],
    steps: isRecipe ? recipe.steps.map((text) => ({ text })) : [],
    tip: isRecipe ? recipe.tip : "",
  };
}

const text = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer`);
const orNull = (max: number) => text(max).transform((v) => v || null);
const minutes = (max: number) =>
  z
    .number("Enter a number of minutes")
    .int("Enter a whole number")
    .min(0, "Enter 0 or more")
    .max(max, `Enter ${max} or less`)
    .nullable()
    .transform((v) => v ?? 0);
const pictureUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => !v || /^\/(?!\/)/.test(v) || /^https:\/\//.test(v), "Choose the picture again");

const pageSchema = z.object({
  kind: z.enum(["page", "policy", "post", "recipe"]),
  title: text(160).min(2, "Give it a title"),
  slug: slugSchema,
  excerpt: orNull(400),
  body: z.string().max(200_000, "This text is too long"),
  picture: z.object({ url: pictureUrl, alt: text(200) }),
  author: orNull(80),
  tags: z.array(text(40).min(1)).max(20, "Use 20 tags or fewer"),
  day: z.union([z.literal(""), z.iso.date("Choose a day")]),
  approved: z.boolean(),
  seo_title: orNull(160),
  seo_description: orNull(300),
  serves: z.number("How many people is it for?").int("Enter a whole number").min(1, "Enter a number from 1 to 50").max(50, "Enter a number from 1 to 50").nullable(),
  prep: minutes(2880),
  cook: minutes(1440),
  ingredients: z.array(z.object({ text: text(200), product_id: z.union([z.literal(""), z.uuid()]) })).max(40, "Use 40 lines or fewer"),
  steps: z.array(z.object({ text: text(1200) })).max(30, "Use 30 steps or fewer"),
  tip: text(600),
});

/**
 * Checks the form and turns it into the columns of the page. `was`: when it was first shown,
 * so that saving on the same day doesn't change its place in the list.
 */
export function readPage(draft: PageDraft, { now, was }: { now: Date; was: string | null }) {
  const recipe = draft.kind === "recipe";
  const ingredients = draft.ingredients.filter((i) => i.text.trim());
  const steps = draft.steps.map((s) => s.text.trim()).filter(Boolean);
  const parsed = pageSchema.safeParse({ ...draft, ingredients, slug: draft.slug.trim() || slugify(draft.title) || "page" });
  // Everything that needs correcting, at once.
  const issues = parsed.success ? [] : [...parsed.error.issues];
  const missing = (path: string, message: string) => issues.push({ code: "custom", path: [path], message, input: draft });
  if (recipe && draft.serves === null) missing("serves", "Enter a number from 1 to 50");
  if (recipe && draft.live && !ingredients.length) missing("ingredients", "Add the ingredients, or keep the recipe hidden");
  if (recipe && draft.live && !steps.length) missing("steps", "Add the steps, or keep the recipe hidden");
  if (!recipe && draft.live && !draft.body.trim()) missing("body", "Write something, or keep it hidden");
  if (!parsed.success || issues.length) throw new z.ZodError(issues);
  const d = parsed.data;
  const dated = d.kind === "post" || recipe;
  const published_at = !dated || !d.day ? null : d.day === indiaDay(was) ? was : d.day === indiaDay(now.toISOString()) ? now.toISOString() : new Date(Date.parse(`${d.day}T00:00:00Z`) - INDIA).toISOString();
  return {
    kind: d.kind,
    slug: d.slug,
    title: d.title,
    excerpt: d.excerpt,
    body_md: d.body.trim(),
    cover_image_url: d.picture.url || null,
    cover_image_alt: d.picture.url ? d.picture.alt || null : null,
    author_name: d.kind === "post" ? d.author : null,
    seo_title: d.seo_title,
    seo_description: d.seo_description,
    tags: dated ? [...new Set(d.tags)] : [],
    data: recipe ? { serves: d.serves!, prep_minutes: d.prep, cook_minutes: d.cook, ingredients: d.ingredients, steps, tip: d.tip } : {},
    requires_owner_review: d.kind === "policy" && !d.approved,
    published_at,
  };
}
export type PageValues = ReturnType<typeof readPage>;

/** A pasted list as separate lines, without bullets and numbers. Null when it is just one line. */
export function pastedLines(pasted: string): string[] | null {
  const rows = pasted
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•▢☐]|\d{1,2}[.)])\s+/, "").trim())
    .filter(Boolean);
  return rows.length > 1 ? rows : null;
}
