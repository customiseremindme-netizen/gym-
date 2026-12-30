import { z } from "zod";
import { formatINR, paiseToRupeesInput, rupeesToPaise } from "@/lib/money";
import type { Tables } from "@/lib/db/database.types";
import { pluralize } from "@/lib/utils";
import { describeDiscount, normalizeCode } from "./discounts";

/** What staff fill in to make a discount, and how it becomes a row in the database. Used in the browser and on the server. */

export const DISCOUNT_KINDS = {
  products: { label: "Money off products", hint: "10% off all honey, or ₹20 off one product" },
  order: { label: "Money off the whole basket", hint: "₹100 off, or 10% off everything in it" },
  buy: { label: "Buy some, get some", hint: "Buy 2 soaps, get 1 free" },
  shipping: { label: "Free delivery", hint: "No delivery charge, for example from ₹499" },
} as const;
export type DiscountKind = keyof typeof DISCOUNT_KINDS;
export const isDiscountKind = (v: string): v is DiscountKind => Object.hasOwn(DISCOUNT_KINDS, v);

export type DiscountState = "on" | "planned" | "ended" | "full" | "off";

export type DiscountDraft = {
  kind: DiscountKind;
  title: string;
  method: "code" | "automatic";
  code: string;
  unit: "percent" | "fixed";
  percent: number | null;
  amount: string;
  max_discount: string;
  applies_to: "order" | "products" | "categories" | "collections";
  products: string[];
  categories: string[];
  collections: string[];
  buy: number | null;
  get: number | null;
  get_unit: "free" | "percent";
  get_percent: number | null;
  minimum: "none" | "amount" | "quantity";
  min_amount: string;
  min_quantity: number | null;
  eligibility: "all" | "first_order" | "tags";
  customer_tags: string[];
  limit_total: boolean;
  usage_limit: number | null;
  limit_customer: boolean;
  per_customer_limit: number | null;
  start_day: string;
  start_time: string;
  has_end: boolean;
  end_day: string;
  end_time: string;
  is_active: boolean;
  show_on_site: boolean;
};

export function blankDiscount(kind: DiscountKind, today: string): DiscountDraft {
  return {
    kind,
    title: "",
    method: "code",
    code: "",
    unit: "percent",
    percent: null,
    amount: "",
    max_discount: "",
    applies_to: kind === "products" ? "products" : "order",
    products: [],
    categories: [],
    collections: [],
    buy: 2,
    get: 1,
    get_unit: "free",
    get_percent: null,
    minimum: "none",
    min_amount: "",
    min_quantity: null,
    eligibility: "all",
    customer_tags: [],
    limit_total: false,
    usage_limit: null,
    limit_customer: false,
    per_customer_limit: null,
    start_day: today,
    start_time: "00:00",
    has_end: false,
    end_day: "",
    end_time: "23:59",
    is_active: true,
    show_on_site: false,
  };
}

/** Day and time in India for a moment, and back. */
function inIndia(iso: string | null): { day: string; time: string } {
  if (!iso) return { day: "", time: "" };
  const local = new Date(new Date(iso).getTime() + 330 * 60_000).toISOString();
  return { day: local.slice(0, 10), time: local.slice(11, 16) };
}
const moment = (day: string, time: string) => new Date(`${day}T${time || "00:00"}:00+05:30`);

export type DiscountValues = Omit<Tables<"discounts">, "id" | "created_at" | "updated_at">;

export function discountToDraft(d: DiscountValues, today: string): DiscountDraft {
  const kind: DiscountKind = d.type === "buy_x_get_y" ? "buy" : d.type === "free_shipping" ? "shipping" : d.applies_to === "order" ? "order" : "products";
  const start = inIndia(d.starts_at);
  const end = inIndia(d.ends_at);
  return {
    ...blankDiscount(kind, today),
    title: d.title,
    method: d.method as DiscountDraft["method"],
    code: d.code ?? "",
    unit: d.type === "fixed" ? "fixed" : "percent",
    percent: d.type === "percent" ? d.value : null,
    amount: d.type === "fixed" ? paiseToRupeesInput(d.value) : "",
    max_discount: d.max_discount_paise ? paiseToRupeesInput(d.max_discount_paise) : "",
    applies_to: d.applies_to as DiscountDraft["applies_to"],
    products: d.applies_to === "products" ? d.target_ids : [],
    categories: d.applies_to === "categories" ? d.target_ids : [],
    collections: d.applies_to === "collections" ? d.target_ids : [],
    buy: d.buy_quantity ?? 2,
    get: d.get_quantity ?? 1,
    get_unit: d.type === "buy_x_get_y" && d.get_percent !== 100 ? "percent" : "free",
    get_percent: d.type === "buy_x_get_y" && d.get_percent !== 100 ? d.get_percent : null,
    minimum: d.min_subtotal_paise > 0 ? "amount" : d.min_quantity > 1 ? "quantity" : "none",
    min_amount: d.min_subtotal_paise > 0 ? paiseToRupeesInput(d.min_subtotal_paise) : "",
    min_quantity: d.min_quantity > 1 ? d.min_quantity : null,
    eligibility: d.eligibility as DiscountDraft["eligibility"],
    customer_tags: d.customer_tags,
    limit_total: d.usage_limit !== null,
    usage_limit: d.usage_limit,
    limit_customer: d.per_customer_limit !== null,
    per_customer_limit: d.per_customer_limit,
    start_day: start.day || today,
    start_time: start.time || "00:00",
    has_end: !!d.ends_at,
    end_day: end.day,
    end_time: end.time || "23:59",
    is_active: d.is_active,
    show_on_site: d.show_on_site,
  };
}

const whole = (min: number, max: number, message: string) => z.number(message).int(message).min(min, message).max(max, message);
const problem = (path: string, message: string) => new z.ZodError([{ code: "custom", path: [path], message, input: "" }]);
const day = /^\d{4}-\d{2}-\d{2}$/;
const time = /^([01]\d|2[0-3]):[0-5]\d$/;

const base = z.object({
  kind: z.enum(["products", "order", "buy", "shipping"]),
  title: z.string().trim().max(120, "Use 120 characters or fewer"),
  method: z.enum(["code", "automatic"]),
  is_active: z.boolean(),
  show_on_site: z.boolean(),
});

/** Checks what was typed and turns it into the row to save. Throws a ZodError with the fields that need correcting. */
export function readDiscount(draft: DiscountDraft): DiscountValues {
  const v = base.parse(draft);
  const errors: { path: string; message: string }[] = [];
  /** Checks one field; a problem is noted and null comes back. */
  const read = <T>(path: string, schema: z.ZodType<T>, value: unknown): T | null => {
    const r = schema.safeParse(value);
    if (r.success) return r.data;
    errors.push({ path, message: r.error.issues[0]!.message });
    return null;
  };
  const money = (path: keyof DiscountDraft, message: string) => {
    const paise = rupeesToPaise(String(draft[path]));
    if (paise !== null && paise > 0 && paise <= 100_000_000) return paise;
    errors.push({ path, message });
    return 0;
  };

  const code = v.method === "code" ? read("code", z.string().regex(/^[A-Z0-9_-]{3,32}$/, "Use 3 to 32 letters and numbers, like DIWALI10"), normalizeCode(draft.code)) : null;

  const row: DiscountValues = {
    title: v.title,
    method: v.method,
    code,
    type: v.kind === "buy" ? "buy_x_get_y" : v.kind === "shipping" ? "free_shipping" : draft.unit === "fixed" ? "fixed" : "percent",
    value: 0,
    max_discount_paise: null,
    applies_to: v.kind === "products" || v.kind === "buy" ? z.enum(["order", "products", "categories", "collections"]).parse(draft.applies_to) : "order",
    target_ids: [],
    min_subtotal_paise: 0,
    min_quantity: 0,
    buy_quantity: null,
    get_quantity: null,
    get_percent: null,
    eligibility: z.enum(["all", "first_order", "tags"]).parse(draft.eligibility),
    customer_tags: [],
    usage_limit: null,
    per_customer_limit: null,
    starts_at: null,
    ends_at: null,
    is_active: v.is_active,
    show_on_site: v.show_on_site,
  };

  if (row.type === "percent") {
    row.value = read("percent", whole(1, 100, "Enter a number from 1 to 100"), draft.percent) ?? 0;
    if (draft.max_discount.trim()) row.max_discount_paise = money("max_discount", "Enter an amount in rupees, or leave it empty");
  }
  if (row.type === "fixed") row.value = money("amount", "Enter an amount in rupees");
  if (row.type === "buy_x_get_y") {
    row.buy_quantity = read("buy", whole(1, 50, "Enter a number from 1 to 50"), draft.buy);
    row.get_quantity = read("get", whole(1, 50, "Enter a number from 1 to 50"), draft.get);
    row.get_percent = draft.get_unit === "free" ? 100 : read("get_percent", whole(1, 99, "Enter a number from 1 to 99"), draft.get_percent);
  } else if (draft.minimum === "amount") row.min_subtotal_paise = money("min_amount", "Enter an amount in rupees");
  else if (draft.minimum === "quantity") row.min_quantity = read("min_quantity", whole(2, 999, "Enter a number from 2 upwards"), draft.min_quantity) ?? 0;

  if (row.applies_to !== "order") {
    const key = row.applies_to as "products" | "categories" | "collections";
    const ids = read(key, z.array(z.uuid()).max(250, "Choose 250 or fewer"), draft[key]) ?? [];
    if (!ids.length && !errors.some((e) => e.path === key)) errors.push({ path: key, message: `Choose at least one ${{ products: "product", categories: "category", collections: "collection" }[key]}` });
    row.target_ids = ids;
  }
  if (v.kind === "products" && row.applies_to === "order") errors.push({ path: "applies_to", message: "Choose what the discount is for" });
  if (row.eligibility === "tags") {
    row.customer_tags = [...new Set(draft.customer_tags.map((t) => t.trim()).filter(Boolean))].slice(0, 20);
    if (!row.customer_tags.length) errors.push({ path: "customer_tags", message: "Add at least one tag" });
  }
  if (draft.limit_total) row.usage_limit = read("usage_limit", whole(1, 1_000_000, "Enter a number from 1 upwards"), draft.usage_limit);
  if (draft.limit_customer) row.per_customer_limit = read("per_customer_limit", whole(1, 1000, "Enter a number from 1 upwards"), draft.per_customer_limit);

  if (!day.test(draft.start_day) || !time.test(draft.start_time || "00:00")) errors.push({ path: "start_day", message: "Choose a day" });
  else row.starts_at = moment(draft.start_day, draft.start_time).toISOString();
  if (draft.has_end) {
    if (!day.test(draft.end_day) || !time.test(draft.end_time || "23:59")) errors.push({ path: "end_day", message: "Choose a day" });
    else {
      row.ends_at = moment(draft.end_day, draft.end_time || "23:59").toISOString();
      if (row.starts_at && row.ends_at <= row.starts_at) errors.push({ path: "end_day", message: "The end must be after the start" });
    }
  }

  if (errors.length) throw new z.ZodError(errors.flatMap((e) => problem(e.path, e.message).issues));
  row.title ||= describeDiscount(row).slice(0, 120);
  return row;
}

const when = (d: string, t: string) => moment(d, t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** What a discount does, line by line, while it is being filled in. */
export function explainDraft(d: DiscountDraft, today: string): string[] {
  const out: string[] = [];
  const amount = rupeesToPaise(d.amount);
  const most = rupeesToPaise(d.max_discount);
  if (d.kind === "shipping") out.push("No delivery charge");
  else if (d.kind === "buy") {
    if (d.buy && d.get) out.push(`Buy ${d.buy}, get ${d.get} ${d.get_unit === "free" ? "free" : d.get_percent ? `at ${d.get_percent}% off` : "cheaper"}: always the cheapest`);
  } else if (d.unit === "percent" && d.percent) out.push(`${d.percent}% off${most ? `, but never more than ${formatINR(most)}` : ""}`);
  else if (d.unit === "fixed" && amount) out.push(`${formatINR(amount)} off${d.kind === "products" ? ", once per order" : ""}`);

  if (d.kind === "products" || d.kind === "buy") {
    const n = d.applies_to === "order" ? 0 : d[d.applies_to].length;
    if (d.applies_to === "order") out.push("For all products");
    else if (n) out.push(`For ${pluralize(n, { products: "product", categories: "category", collections: "collection" }[d.applies_to], d.applies_to)}`);
  }
  if (d.kind !== "buy") {
    const min = rupeesToPaise(d.min_amount);
    const some = d.kind === "products";
    if (d.minimum === "amount" && min) out.push(`When ${some ? "they add up" : "the basket comes"} to ${formatINR(min)} or more`);
    if (d.minimum === "quantity" && d.min_quantity) out.push(`With ${d.min_quantity} or more ${some ? "of them" : "items"} in the basket`);
  }
  if (d.eligibility === "first_order") out.push("Only on someone's first order");
  if (d.eligibility === "tags" && d.customer_tags.length) out.push(`Only for customers tagged ${d.customer_tags.join(" or ")}`);
  if (d.limit_customer && d.per_customer_limit) out.push(d.per_customer_limit === 1 ? "Once per customer" : `${d.per_customer_limit} times per customer`);
  if (d.limit_total && d.usage_limit) out.push(`${pluralize(d.usage_limit, "time")} in total`);
  if (day.test(d.start_day) && d.start_day > today) out.push(`From ${when(d.start_day, d.start_time)}`);
  if (d.has_end && day.test(d.end_day)) out.push(`Until ${when(d.end_day, d.end_time || "23:59")}`);
  return out;
}

/** A code that is easy to read out: no 0/O, 1/I and the like. */
export function makeCode(random: (max: number) => number): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 8 }, () => letters[random(letters.length)]).join("");
}
