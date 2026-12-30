import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { blankDiscount, discountToDraft, explainDraft, makeCode, readDiscount, type DiscountDraft, type DiscountKind } from "@/lib/commerce/discount-draft";
import { chooseDiscounts, describeDiscount, evaluateDiscount, freeUnits, type DiscountLine } from "@/lib/commerce/discounts";
import type { DiscountRow } from "@/lib/commerce/types";
import { toFieldErrors } from "@/lib/validation/common";

const TODAY = "2027-01-10";
const A = "0b9f6d1e-6d0a-4a51-9f0e-4a4f3f1c0a01";
const B = "0b9f6d1e-6d0a-4a51-9f0e-4a4f3f1c0a02";
const draft = (kind: DiscountKind, patch: Partial<DiscountDraft> = {}): DiscountDraft => ({ ...blankDiscount(kind, TODAY), code: "TEST10", ...patch });
const errorsOf = (d: DiscountDraft) => {
  try {
    readDiscount(d);
    return {};
  } catch (e) {
    if (e instanceof ZodError) return toFieldErrors(e);
    throw e;
  }
};
const row = (kind: DiscountKind, patch: Partial<DiscountDraft> = {}, id = "x"): DiscountRow => ({ ...readDiscount(draft(kind, patch)), id });
const line = (productId: string, quantity: number, rupees: number, more: Partial<DiscountLine> = {}): DiscountLine => ({ productId, categoryIds: [], collectionIds: [], quantity, unitPricePaise: rupees * 100, ...more });
const ctx = { now: new Date("2027-01-11T00:00:00Z"), customerTags: [], isFirstOrder: null };

describe("the discount form", () => {
  it("turns rupees and days in India into what is stored", () => {
    const d = readDiscount(draft("order", { code: " diwali 10 ", unit: "fixed", amount: "49.50", minimum: "amount", min_amount: "499", has_end: true, end_day: "2027-01-31", end_time: "23:59" }));
    expect(d).toMatchObject({ code: "DIWALI10", type: "fixed", value: 4950, min_subtotal_paise: 49900, applies_to: "order", starts_at: "2027-01-09T18:30:00.000Z", ends_at: "2027-01-31T18:29:00.000Z" });
    expect(d.title).toBe("₹49.50 off on ₹499 and above");
  });

  it("names every field that needs correcting at once", () => {
    expect(Object.keys(errorsOf(draft("products", { code: "a", percent: null, limit_total: true, usage_limit: 0, eligibility: "tags" }))).sort()).toEqual(["code", "customer_tags", "percent", "products", "usage_limit"]);
    expect(errorsOf(draft("order", { percent: 101 }))).toHaveProperty("percent");
    expect(errorsOf(draft("order", { percent: 10, has_end: true, end_day: TODAY, end_time: "00:00" }))).toEqual({ end_day: "The end must be after the start" });
    expect(errorsOf(draft("buy", { buy: 0, get_unit: "percent", get_percent: null }))).toEqual({ buy: "Enter a number from 1 to 50", get_percent: "Enter a number from 1 to 99" });
  });

  it("needs no code when it applies by itself, and drops values of other kinds", () => {
    const d = readDiscount(draft("shipping", { method: "automatic", code: "?", percent: 10, products: [A], minimum: "quantity", min_quantity: 3 }));
    expect(d).toMatchObject({ code: null, type: "free_shipping", value: 0, applies_to: "order", target_ids: [], min_quantity: 3, title: "Free delivery on 3 items or more" });
  });

  it("comes back from the database the way it was typed", () => {
    const typed = draft("products", { title: "Honey week", percent: 15, max_discount: "100", applies_to: "categories", categories: [A, B], eligibility: "tags", customer_tags: ["Wholesale"], limit_customer: true, per_customer_limit: 2, start_time: "09:30", has_end: true, end_day: "2027-02-01", end_time: "18:00", show_on_site: true });
    expect(discountToDraft(readDiscount(typed), TODAY)).toEqual(typed);
    const buy = draft("buy", { title: "Three for two", method: "automatic", code: "", buy: 2, get: 1 });
    expect(discountToDraft(readDiscount(buy), TODAY)).toEqual(buy);
  });

  it("explains itself while it is filled in", () => {
    expect(explainDraft(draft("products", { percent: 15, max_discount: "100", products: [A], minimum: "amount", min_amount: "300", limit_customer: true, per_customer_limit: 1 }), TODAY)).toEqual([
      "15% off, but never more than ₹100",
      "For 1 product",
      "When they add up to ₹300 or more",
      "Once per customer",
    ]);
    expect(explainDraft(blankDiscount("order", TODAY), TODAY)).toEqual([]);
  });

  it("makes codes without letters that are easily mixed up", () => {
    let n = 0;
    expect(makeCode((max) => n++ % max)).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
  });
});

describe("what a discount is worth", () => {
  it("takes a share off the products it is for, up to the most", () => {
    const d = row("products", { percent: 10, max_discount: "15", applies_to: "categories", categories: [A] });
    const lines = [line("p1", 2, 100, { categoryIds: [A] }), line("p2", 1, 500, { categoryIds: [B] })];
    expect(evaluateDiscount(d, lines, ctx)).toMatchObject({ ok: true, amountPaise: 1500, lineAmounts: [1500, 0] });
  });

  it("gives the cheapest ones free, again and again", () => {
    expect([1, 2, 3, 5, 6].map((n) => freeUnits(n, 2, 1))).toEqual([0, 0, 1, 1, 2]);
    const d = row("buy", { method: "automatic" });
    const r = evaluateDiscount(d, [line("p1", 2, 100), line("p2", 1, 40)], ctx);
    expect(r).toMatchObject({ ok: true, amountPaise: 4000, lineAmounts: [0, 4000] });
    expect(evaluateDiscount(d, [line("p1", 1, 100)], ctx)).toMatchObject({ ok: false, reason: "Add 2 more items to get this offer." });
  });

  it("says what is missing, and respects days and customers", () => {
    expect(evaluateDiscount(row("order", { percent: 10, minimum: "amount", min_amount: "500" }), [line("p1", 1, 380)], ctx)).toMatchObject({ ok: false, reason: "Add ₹120 more to use this offer." });
    expect(evaluateDiscount(row("order", { percent: 10, start_day: "2027-02-01" }), [line("p1", 1, 380)], ctx).ok).toBe(false);
    expect(evaluateDiscount(row("order", { percent: 10, eligibility: "first_order" }), [line("p1", 1, 380)], { ...ctx, isFirstOrder: false }).ok).toBe(false);
    expect(evaluateDiscount(row("order", { percent: 10, eligibility: "tags", customer_tags: ["Wholesale"] }), [line("p1", 1, 380)], { ...ctx, customerTags: ["Wholesale"] }).ok).toBe(true);
  });

  it("uses the best money discount, and adds free delivery", () => {
    const code = row("order", { percent: 10 }, "code");
    const auto = row("order", { method: "automatic", title: "₹80 off", unit: "fixed", amount: "80" }, "auto");
    const ship = row("shipping", { method: "automatic" }, "ship");
    const lines = [line("p1", 1, 500)];
    const choice = chooseDiscounts(lines, ctx, { code, automatic: [auto, ship] });
    expect(choice.applied.map((d) => d.id)).toEqual(["auto", "ship"]);
    expect(choice.amountPaise).toBe(8000);
    expect(choice.codeError).toBe('"₹80 off" saves you more, so we\'ve kept that one.');
    expect(chooseDiscounts([line("p1", 1, 800)], ctx, { code, automatic: [auto] }).applied.map((d) => d.id)).toEqual(["code"]);
  });

  it("describes itself in one line", () => {
    expect(describeDiscount(row("buy", { method: "automatic", buy: 3, get: 1, get_unit: "percent", get_percent: 50 }))).toBe("Buy 3, get 1 at 50% off");
  });
});
