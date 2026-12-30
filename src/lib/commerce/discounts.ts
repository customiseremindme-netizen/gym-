import { formatINR } from "@/lib/money";
import { allocateDiscount } from "./tax";
import type { AppliedDiscount, DiscountRow, DiscountType } from "./types";

/**
 * Works out what a discount is worth for a basket. Pure functions: usage limits
 * and "first order" are checked against the database separately (and again under
 * a row lock when the order is created).
 *
 * Which discounts combine: the best money-off discount wins (a typed code
 * competes with the automatic ones), and free delivery is added on top.
 */

export type DiscountLine = {
  productId: string;
  categoryIds: string[];
  collectionIds: string[];
  quantity: number;
  unitPricePaise: number;
};

export type DiscountContext = {
  now: Date;
  customerTags: string[];
  /** null = we don't know the customer yet. */
  isFirstOrder: boolean | null;
};

export type DiscountResult =
  | { ok: true; amountPaise: number; freeShipping: boolean; lineAmounts: number[] }
  | { ok: false; reason: string };

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

/** Is this product one the discount is for? */
export function fitsLine(d: Pick<DiscountRow, "applies_to" | "target_ids">, line: Pick<DiscountLine, "productId" | "categoryIds" | "collectionIds">): boolean {
  switch (d.applies_to) {
    case "products":
      return d.target_ids.includes(line.productId);
    case "categories":
      return line.categoryIds.some((id) => d.target_ids.includes(id));
    case "collections":
      return line.collectionIds.some((id) => d.target_ids.includes(id));
    default:
      return true;
  }
}

/** How many units are given at the lower price in "buy X get Y". */
export function freeUnits(quantity: number, buy: number, get: number): number {
  const set = buy + get;
  const full = Math.floor(quantity / set);
  const rest = quantity - full * set;
  return full * get + Math.max(0, rest - buy);
}

export function evaluateDiscount(d: DiscountRow, lines: DiscountLine[], ctx: DiscountContext): DiscountResult {
  if (!d.is_active) return { ok: false, reason: "This offer is not active." };
  if (d.starts_at && new Date(d.starts_at) > ctx.now) return { ok: false, reason: "This offer has not started yet." };
  if (d.ends_at && new Date(d.ends_at) <= ctx.now) return { ok: false, reason: "This offer has ended." };
  if (d.eligibility === "first_order" && ctx.isFirstOrder === false) return { ok: false, reason: "This offer is for first orders only." };
  if (d.eligibility === "tags" && !d.customer_tags.some((t) => ctx.customerTags.includes(t))) {
    return { ok: false, reason: "This offer is for selected customers." };
  }

  const eligible = lines.map((line) => fitsLine(d, line));
  const totals = lines.map((line, i) => (eligible[i] ? line.unitPricePaise * line.quantity : 0));
  const subtotal = totals.reduce((a, b) => a + b, 0);
  const quantity = lines.reduce((sum, line, i) => sum + (eligible[i] ? line.quantity : 0), 0);
  if (quantity === 0) return { ok: false, reason: "This offer doesn't apply to the products in your basket." };
  if (subtotal < d.min_subtotal_paise) {
    return { ok: false, reason: `Add ${formatINR(d.min_subtotal_paise - subtotal)} more to use this offer.` };
  }
  if (quantity < d.min_quantity) {
    const more = d.min_quantity - quantity;
    return { ok: false, reason: `Add ${more} more ${more === 1 ? "item" : "items"} to use this offer.` };
  }

  const none = lines.map(() => 0);
  switch (d.type as DiscountType) {
    case "free_shipping":
      return { ok: true, amountPaise: 0, freeShipping: true, lineAmounts: none };
    case "percent": {
      let amount = Math.floor((subtotal * d.value) / 100);
      if (d.max_discount_paise !== null) amount = Math.min(amount, d.max_discount_paise);
      return { ok: true, amountPaise: amount, freeShipping: false, lineAmounts: allocateDiscount(totals, amount) };
    }
    case "fixed": {
      const amount = Math.min(d.value, subtotal);
      return { ok: true, amountPaise: amount, freeShipping: false, lineAmounts: allocateDiscount(totals, amount) };
    }
    case "buy_x_get_y": {
      const buy = d.buy_quantity ?? 1;
      const get = d.get_quantity ?? 1;
      let left = freeUnits(quantity, buy, get);
      if (left === 0) {
        const more = buy + 1 - quantity;
        return { ok: false, reason: `Add ${more} more ${more === 1 ? "item" : "items"} to get this offer.` };
      }
      // The cheapest units are the ones given at the lower price.
      const lineAmounts = [...none];
      const order = lines.map((_, i) => i).filter((i) => eligible[i]).sort((a, b) => lines[a]!.unitPricePaise - lines[b]!.unitPricePaise);
      for (const i of order) {
        if (left === 0) break;
        const units = Math.min(left, lines[i]!.quantity);
        lineAmounts[i] = units * Math.floor((lines[i]!.unitPricePaise * (d.get_percent ?? 100)) / 100);
        left -= units;
      }
      return { ok: true, amountPaise: lineAmounts.reduce((a, b) => a + b, 0), freeShipping: false, lineAmounts };
    }
    default:
      return { ok: false, reason: "This offer can't be used." };
  }
}

export type DiscountChoice = {
  applied: AppliedDiscount[];
  amountPaise: number;
  lineAmounts: number[];
  freeShipping: boolean;
  codeError: string | null;
};

const describe = (d: DiscountRow, amountPaise: number): AppliedDiscount => ({
  id: d.id,
  title: d.title,
  code: d.method === "code" ? d.code : null,
  type: d.type as DiscountType,
  amountPaise,
});

/** Picks the discounts for a basket: the best money-off one, plus free delivery if any offer gives it. */
export function chooseDiscounts(
  lines: DiscountLine[],
  ctx: DiscountContext,
  offers: { code: DiscountRow | null; codeBlockedReason?: string | null; automatic: DiscountRow[] },
): DiscountChoice {
  const none: DiscountChoice = { applied: [], amountPaise: 0, lineAmounts: lines.map(() => 0), freeShipping: false, codeError: null };
  if (lines.length === 0) return none;

  let best: { d: DiscountRow; amount: number; lineAmounts: number[] } | null = null;
  let shipping: DiscountRow | null = null;
  let codeError: string | null = null;

  for (const d of offers.automatic) {
    const r = evaluateDiscount(d, lines, ctx);
    if (!r.ok) continue;
    if (r.freeShipping) shipping ??= d;
    else if (r.amountPaise > (best?.amount ?? 0)) best = { d, amount: r.amountPaise, lineAmounts: r.lineAmounts };
  }

  if (offers.codeBlockedReason) {
    codeError = offers.codeBlockedReason;
  } else if (offers.code) {
    const r = evaluateDiscount(offers.code, lines, ctx);
    if (!r.ok) codeError = r.reason;
    else if (r.freeShipping) shipping = offers.code;
    // On a tie the customer's own code wins, so they see it working.
    else if (!best || r.amountPaise >= best.amount) best = { d: offers.code, amount: r.amountPaise, lineAmounts: r.lineAmounts };
    else codeError = `"${best.d.title}" saves you more, so we've kept that one.`;
  }

  const applied: AppliedDiscount[] = [];
  if (best && best.amount > 0) applied.push(describe(best.d, best.amount));
  if (shipping) applied.push(describe(shipping, 0));
  return {
    applied,
    amountPaise: best?.amount ?? 0,
    lineAmounts: best?.lineAmounts ?? none.lineAmounts,
    freeShipping: shipping !== null,
    codeError,
  };
}

/** One line that says what an offer does, e.g. "10% off, up to ₹200". */
export function describeDiscount(d: Pick<DiscountRow, "type" | "value" | "max_discount_paise" | "buy_quantity" | "get_quantity" | "get_percent" | "min_subtotal_paise" | "min_quantity">): string {
  let what: string;
  switch (d.type as DiscountType) {
    case "percent":
      what = `${d.value}% off${d.max_discount_paise ? `, up to ${formatINR(d.max_discount_paise)}` : ""}`;
      break;
    case "fixed":
      what = `${formatINR(d.value)} off`;
      break;
    case "free_shipping":
      what = "Free delivery";
      break;
    case "buy_x_get_y":
      what = `Buy ${d.buy_quantity}, get ${d.get_quantity} ${d.get_percent === 100 ? "free" : `at ${d.get_percent}% off`}`;
      break;
    default:
      what = "Offer";
  }
  if (d.min_subtotal_paise > 0) what += ` on ${formatINR(d.min_subtotal_paise)} and above`;
  else if (d.min_quantity > 1) what += ` on ${d.min_quantity} items or more`;
  return what;
}
