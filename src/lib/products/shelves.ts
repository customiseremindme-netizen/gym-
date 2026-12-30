import { z } from "zod";
import { COLLECTION_SORTS, RULE_FIELDS, type CollectionRule, type RuleField, type RuleOp } from "@/lib/commerce/collections";
import { isTone, PATTERN_NAMES, TONE_NAMES, type PatternName, type ToneName } from "@/lib/design/tones";
import { linkSchema, slugSchema } from "@/lib/validation/common";

/** What the editors of collections and categories hold while someone types, and what is stored. */

export type CollectionDraft = {
  title: string;
  slug: string;
  description_md: string;
  kind: "manual" | "smart";
  match_mode: "all" | "any";
  rules: CollectionRule[];
  sort_by: string;
  products: string[];
  is_active: boolean;
  picture: { url: string; alt: string };
  tone: ToneName;
  seo_title: string;
  seo_description: string;
};

export type CategoryDraft = {
  name: string;
  local_name: string;
  slug: string;
  description: string;
  parent_id: string;
  picture: { url: string; alt: string };
  tone: ToneName;
  pattern: PatternName;
  is_active: boolean;
  show_in_menu: boolean;
  seo_title: string;
  seo_description: string;
};

export const blankCollection = (): CollectionDraft => ({
  title: "",
  slug: "",
  description_md: "",
  kind: "manual",
  match_mode: "all",
  rules: [],
  sort_by: "manual",
  products: [],
  is_active: true,
  picture: { url: "", alt: "" },
  tone: "leaf",
  seo_title: "",
  seo_description: "",
});

export const blankCategory = (parent = ""): CategoryDraft => ({
  name: "",
  local_name: "",
  slug: "",
  description: "",
  parent_id: parent,
  picture: { url: "", alt: "" },
  tone: "leaf",
  pattern: "rows",
  is_active: true,
  show_in_menu: true,
  seo_title: "",
  seo_description: "",
});

/** A new rule of one kind, ready to be filled in. */
export function blankRule(field: RuleField = "tag"): CollectionRule {
  const def = RULE_FIELDS.find((f) => f.value === field)!;
  return { field, op: def.ops[0] as RuleOp, value: "" };
}

/** What is wrong with a rule, or null. */
export function ruleProblem(rule: CollectionRule): string | null {
  const def = RULE_FIELDS.find((f) => f.value === rule.field);
  if (!def || !(def.ops as readonly string[]).includes(rule.op)) return "Choose what to look at";
  const value = rule.value.trim();
  if (def.input === "none") return null;
  if (def.input === "category") return value ? null : "Choose a category";
  if (def.input === "number") return /^\d+(\.\d{1,2})?$/.test(value) && Number(value) > 0 ? null : "Enter a number above 0";
  return value ? null : "Enter a word";
}

const text = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer`);
const optional = (max: number) => text(max).transform((v) => v || null);
const picture = z.object({ url: z.union([z.literal(""), linkSchema]), alt: text(200) });
const tone = z.string().refine(isTone, "Choose a colour").transform((v) => v as (typeof TONE_NAMES)[number]);

export const collectionSchema = z
  .object({
    title: text(120).min(2, "Enter a name"),
    slug: slugSchema,
    description_md: text(5000),
    kind: z.enum(["manual", "smart"]),
    match_mode: z.enum(["all", "any"]),
    rules: z.array(z.object({ field: z.string(), op: z.string(), value: text(120) })).max(30),
    sort_by: z.enum(COLLECTION_SORTS.map((s) => s.value) as [string, ...string[]]),
    products: z.array(z.uuid()).max(500, "A collection can hold 500 hand-picked products at most"),
    is_active: z.boolean(),
    picture,
    tone,
    seo_title: optional(160),
    seo_description: optional(300),
  })
  .superRefine((v, ctx) => {
    if (v.kind !== "smart") return;
    if (!v.rules.length) ctx.addIssue({ code: "custom", path: ["rules"], message: "Add at least one rule" });
    for (const [i, rule] of v.rules.entries()) {
      const problem = ruleProblem(rule as CollectionRule);
      if (problem) ctx.addIssue({ code: "custom", path: ["rules", i, "value"], message: problem });
    }
  })
  .transform(({ picture, products, rules, ...v }) => ({
    row: { ...v, rules: v.kind === "smart" ? rules : [], description_md: v.description_md, image_url: picture.url || null, image_alt: picture.url ? picture.alt || v.title : null },
    products: v.kind === "manual" ? products : [],
  }));

export const categorySchema = z
  .object({
    name: text(80).min(2, "Enter a name"),
    local_name: optional(80),
    slug: slugSchema,
    description: optional(1000),
    parent_id: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
    picture,
    tone,
    pattern: z.enum(PATTERN_NAMES as [PatternName, ...PatternName[]]),
    is_active: z.boolean(),
    show_in_menu: z.boolean(),
    seo_title: optional(160),
    seo_description: optional(300),
  })
  .transform(({ picture, ...v }) => ({ ...v, image_url: picture.url || null, image_alt: picture.url ? picture.alt || v.name : null }));
