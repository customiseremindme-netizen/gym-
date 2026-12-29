/**
 * Rule-based ("smart") collections. Pure functions, used by the storefront
 * catalogue and by the live preview in the dashboard.
 */

export const RULE_FIELDS = [
  { value: "tag", label: "Product tag", ops: ["is", "is_not"], input: "text" },
  { value: "category", label: "Category", ops: ["is", "is_not"], input: "category" },
  { value: "title", label: "Product name", ops: ["contains", "not_contains"], input: "text" },
  { value: "vendor", label: "Brand or farm", ops: ["is", "is_not"], input: "text" },
  { value: "type", label: "Product type", ops: ["is", "is_not"], input: "text" },
  { value: "dietary", label: "Suitable for", ops: ["is", "is_not"], input: "text" },
  { value: "price", label: "Price (₹)", ops: ["below", "above"], input: "number" },
  { value: "discount", label: "Discount from MRP (%)", ops: ["above"], input: "number" },
  { value: "new", label: "Added in the last (days)", ops: ["within"], input: "number" },
  { value: "stock", label: "Stock", ops: ["in_stock"], input: "none" },
] as const;

export type RuleField = (typeof RULE_FIELDS)[number]["value"];
export type RuleOp = "is" | "is_not" | "contains" | "not_contains" | "below" | "above" | "within" | "in_stock";
export type CollectionRule = { field: RuleField; op: RuleOp; value: string };

export const OP_LABELS: Record<RuleOp, string> = {
  is: "is",
  is_not: "is not",
  contains: "contains",
  not_contains: "does not contain",
  below: "is below",
  above: "is above",
  within: "is",
  in_stock: "is available",
};

export const COLLECTION_SORTS = [
  { value: "manual", label: "By hand" },
  { value: "best_selling", label: "Best selling" },
  { value: "newest", label: "Newest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "title", label: "Name: A to Z" },
] as const;

export type RuleSubject = {
  title: string;
  vendor: string | null;
  type: string | null;
  tags: string[];
  dietary: string[];
  categoryIds: string[];
  /** Lowest price in paise. */
  pricePaise: number;
  discountPercent: number;
  createdAt: string;
  inStock: boolean;
};

const same = (a: string | null, b: string) => (a ?? "").trim().toLowerCase() === b.trim().toLowerCase();
const has = (list: string[], value: string) => list.some((v) => same(v, value));

export function matchesRule(p: RuleSubject, rule: CollectionRule, now = Date.now()): boolean {
  const { value } = rule;
  const flip = (hit: boolean) => (rule.op === "is_not" || rule.op === "not_contains" ? !hit : hit);
  switch (rule.field) {
    case "tag":
      return flip(has(p.tags, value));
    case "dietary":
      return flip(has(p.dietary, value));
    case "category":
      return flip(p.categoryIds.includes(value));
    case "vendor":
      return flip(same(p.vendor, value));
    case "type":
      return flip(same(p.type, value));
    case "title":
      return flip(p.title.toLowerCase().includes(value.trim().toLowerCase()));
    case "price": {
      const limit = Number(value) * 100;
      if (!Number.isFinite(limit)) return false;
      return rule.op === "below" ? p.pricePaise < limit : p.pricePaise > limit;
    }
    case "discount":
      return p.discountPercent >= Number(value || 1);
    case "new":
      return now - Date.parse(p.createdAt) <= Number(value || 30) * 86_400_000;
    case "stock":
      return p.inStock;
    default:
      return false;
  }
}

export function matchesRules(p: RuleSubject, rules: CollectionRule[], mode: "all" | "any", now = Date.now()): boolean {
  if (rules.length === 0) return false;
  return mode === "any" ? rules.some((r) => matchesRule(p, r, now)) : rules.every((r) => matchesRule(p, r, now));
}

/** Keeps only well-formed rules from stored JSON. */
export function parseRules(raw: unknown): CollectionRule[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((r): r is CollectionRule => {
    if (!r || typeof r !== "object") return false;
    const def = RULE_FIELDS.find((f) => f.value === (r as CollectionRule).field);
    return !!def && (def.ops as readonly string[]).includes((r as CollectionRule).op) && typeof (r as CollectionRule).value === "string";
  });
}
