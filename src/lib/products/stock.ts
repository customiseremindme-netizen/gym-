import { z } from "zod";

/** Stock changes and batches: words and checks shared by the server and the browser. */

/** What a line in the stock history means. */
export const MOVEMENTS: Record<string, string> = {
  initial: "Starting stock",
  restock: "New delivery",
  adjustment: "Changed by hand",
  correction: "Count corrected",
  damage: "Damaged or spoiled",
  return_restock: "Came back from a customer",
  order_reserved: "Ordered",
  order_released: "Order was not paid",
  order_cancelled: "Order cancelled",
  paid_after_expiry: "Paid after the time limit",
};

export type StockWay = "add" | "take" | "set";

/** The reasons to choose from, for each way of changing the stock. */
export const REASONS: Record<StockWay, { value: string; label: string }[]> = {
  add: [
    { value: "restock", label: "New delivery" },
    { value: "return_restock", label: "Came back from a customer" },
    { value: "correction", label: "Count was wrong" },
    { value: "adjustment", label: "Other" },
  ],
  take: [
    { value: "damage", label: "Damaged or spoiled" },
    { value: "correction", label: "Count was wrong" },
    { value: "adjustment", label: "Other, like samples or own use" },
  ],
  set: [
    { value: "correction", label: "Counted the shelf" },
    { value: "adjustment", label: "Other" },
  ],
};

/**
 * The packs that can be sold after a change, or null while the number isn't usable. "set" is
 * what was counted on the shelf: packs in orders that aren't sent yet are taken off.
 */
export function stockAfter(way: StockWay, now: number, amount: number | null, inOrders = 0): number | null {
  if (amount === null || !Number.isInteger(amount) || amount < 0 || amount > 1_000_000) return null;
  return way === "set" ? amount - inOrders : way === "add" ? now + amount : now - amount;
}

export const stockChangeSchema = z
  .object({
    way: z.enum(["add", "take", "set"]),
    amount: z.number({ error: "Enter a whole number" }).int("Enter a whole number").min(0, "Enter a number from 0").max(1_000_000, "This number is too high"),
    reason: z.string(),
    note: z.string().trim().max(300, "Use 300 characters or fewer"),
  })
  .superRefine((v, ctx) => {
    if (v.way !== "set" && v.amount === 0) ctx.addIssue({ code: "custom", path: ["amount"], message: "Enter how many packs", input: v.amount });
    if (!REASONS[v.way].some((r) => r.value === v.reason)) ctx.addIssue({ code: "custom", path: ["reason"], message: "Choose a reason", input: v.reason });
  });

// -------------------------------------------------------------------- batches

export type BatchDraft = {
  batch_code: string;
  made_on: string;
  best_before: string;
  quantity: number | null;
  origin: string;
  report_url: string;
  note: string;
  add_to_stock: boolean;
};

export const blankBatch = (): BatchDraft => ({ batch_code: "", made_on: "", best_before: "", quantity: null, origin: "", report_url: "", note: "", add_to_stock: true });

const day = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))), "Enter a date")
  .transform((v) => v || null);

export const batchSchema = z
  .object({
    batch_code: z.string().trim().min(1, "Enter the batch number").max(60, "Use 60 characters or fewer"),
    made_on: day,
    best_before: day,
    quantity: z.number({ error: "Enter how many packs came in" }).int("Enter a whole number").min(1, "Enter how many packs came in").max(1_000_000, "This number is too high"),
    origin: z.string().trim().max(160, "Use 160 characters or fewer").transform((v) => v || null),
    report_url: z
      .string()
      .trim()
      .max(500, "This link is too long")
      .refine((v) => v === "" || /^\/media\/[0-9a-f-]{36}\.(webp|pdf)$/.test(v) || /^https:\/\/[^\s]+\.[^\s]+$/.test(v), "Upload the report, or paste a link that starts with https://")
      .transform((v) => v || null),
    note: z.string().trim().max(300, "Use 300 characters or fewer").transform((v) => v || null),
    add_to_stock: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.made_on && v.best_before && v.best_before <= v.made_on) ctx.addIssue({ code: "custom", path: ["best_before"], message: "This must be after the packing day", input: v.best_before });
  });

/** A batch number for small packers who don't have their own: the day, then a letter (281226-A). */
export function suggestBatchCode(today: string, taken: string[]): string {
  const base = `${today.slice(8, 10)}${today.slice(5, 7)}${today.slice(2, 4)}`;
  for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") if (!taken.includes(`${base}-${letter}`)) return `${base}-${letter}`;
  return `${base}-${taken.length + 1}`;
}

/** Days from one day to another (YYYY-MM-DD). */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** How a best-before date looks today: past, soon (30 days) or fine. */
export function freshness(bestBefore: string | null, today: string): { tone: "bad" | "warn" | "plain"; text: string } | null {
  if (!bestBefore) return null;
  const days = daysBetween(today, bestBefore);
  if (days < 0) return { tone: "bad", text: "Past its date" };
  if (days === 0) return { tone: "bad", text: "Last day today" };
  if (days <= 30) return { tone: "warn", text: days === 1 ? "1 day left" : `${days} days left` };
  return { tone: "plain", text: days < 90 ? `${days} days left` : `${Math.floor(days / 30)} months left` };
}
