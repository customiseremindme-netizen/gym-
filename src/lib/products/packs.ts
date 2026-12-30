/**
 * Options and packs of a product: "Pack size: 500 g, 1 kg", "Scent: Rose, Neem".
 * Pure functions, shared by the product editor, the spreadsheet import and the tests.
 */

export type Unit = "g" | "ml" | "pc";
export type Content = { amount: number; unit: Unit };

export const MAX_OPTIONS = 3;
export const MAX_PACKS = 100;

/** One thing customers choose, with its values in order. */
export type OptionDraft = { key: string; name: string; values: { key: string; text: string }[] };

export type PackDraft = {
  /** Stays the same while editing, so pictures can point to a pack that isn't saved yet. */
  key: string;
  id: string | null;
  /** The key of the chosen value for each option, in the order of the options. */
  picks: string[];
  /** Amounts in rupees, as typed. */
  price: string;
  mrp: string;
  cost: string;
  sku: string;
  barcode: string;
  /** Weight of the parcel in grams, for delivery rates. */
  weight: number | null;
  amount: number | null;
  unit: Unit | "";
  tracked: boolean;
  backorder: boolean;
  lowAt: number | null;
  stock: number | null;
  /** The stock when the page was opened: only the difference is saved, so orders placed meanwhile still count. */
  stockWas: number;
  active: boolean;
};

const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
const WEIGHT = new RegExp(String.raw`${NUMBER}\s*(kgs?|kilos?|kilograms?|g|gms?|grams?)\b`, "i");
const VOLUME = new RegExp(String.raw`${NUMBER}\s*(ml|millilit(?:re|er)s?|l|lt|ltrs?|lit(?:re|er)s?)\b`, "i");
const PIECES = /(\d+)\s*(?:pcs?|pieces?|nos?|numbers?|units?|tablets?|capsules?|bags?|sachets?|sticks?|bars?|eggs?|fruits?|bulbs?|cakes?|sheets?|wipes?|pads?|brush(?:es)?|nuts?|pairs?|cups?|cones?)\b/i;
const PACK_OF = /\b(?:pack|set|box|bunch|bundle)\s+of\s+(\d+)\b/i;
const TIMES = /(\d+)\s*[x×]\s*(?=\d)/i;

const amountOf = (text: string) => Number(text.replace(",", "."));

/** Reads what is in a pack from its name: "1.5 litre" → 1500 ml, "2 x 500 g" → 1000 g, "Pack of 6" → 6 pieces. */
export function readContent(name: string): Content | null {
  // What is in brackets only counts when the rest says nothing: "1 bunch (about 250 g)".
  const outside = name.replace(/\([^)]*\)/g, " ");
  for (const text of [outside, name]) {
    const times = Number(TIMES.exec(text)?.[1] ?? 1);
    const weight = WEIGHT.exec(text);
    if (weight) return whole(amountOf(weight[1]!) * (/^k/i.test(weight[2]!) ? 1000 : 1) * times, "g");
    const volume = VOLUME.exec(text);
    if (volume) return whole(amountOf(volume[1]!) * (/^m/i.test(volume[2]!) ? 1 : 1000) * times, "ml");
    const pieces = PACK_OF.exec(text) ?? PIECES.exec(text);
    if (pieces) return whole(Number(pieces[1]) * times, "pc");
  }
  return null;
}

function whole(amount: number, unit: Unit): Content | null {
  const n = Math.round(amount);
  return n > 0 && n <= 1_000_000 ? { amount: n, unit } : null;
}

/** A sensible parcel weight for a content: the goods plus some packing. Unknown for things sold by the piece. */
export function guessWeight(content: Content | null): number | null {
  if (!content || content.unit === "pc") return null;
  const packed = content.unit === "ml" ? content.amount * 1.1 + 30 : content.amount * 1.06 + 15;
  return Math.round(packed / 10) * 10;
}

/** "Turmeric Powder", "100 g" → TURPOW-100G. `taken` holds codes that are used already (in capitals). */
export function makeSku(title: string, pack: string, taken: ReadonlySet<string> = new Set()): string {
  const plain = (text: string) =>
    text
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase();
  const name = plain(title)
    .split(/[^A-Z0-9]+/)
    .filter((w) => w && !["AND", "THE", "OF", "WITH", "ORGANIC"].includes(w))
    .slice(0, 3)
    .map((w) => w.slice(0, 3))
    .join("");
  const size = plain(pack.replace(/\([^)]*\)/g, ""))
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 16);
  const base = [name || "ITEM", size].filter(Boolean).join("-");
  let sku = base;
  for (let n = 2; taken.has(sku); n++) sku = `${base}-${n}`;
  return sku;
}

/** Every combination of the option values, as lists of value keys. */
export function combinations(options: OptionDraft[]): string[][] {
  return options.reduce<string[][]>((all, option) => all.flatMap((picks) => option.values.map((v) => [...picks, v.key])), [[]]).filter((picks) => picks.length > 0);
}

export function emptyPack(key: string, picks: string[]): PackDraft {
  return { key, id: null, picks, price: "", mrp: "", cost: "", sku: "", barcode: "", weight: null, amount: null, unit: "", tracked: true, backorder: false, lowAt: 5, stock: null, stockWas: 0, active: true };
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * The packs that belong to these options: packs that exist stay as they are, missing
 * combinations are added (with the prices of the nearest pack), the others go.
 */
export function syncPacks(options: OptionDraft[], packs: PackDraft[], newKey: () => string): PackDraft[] {
  return combinations(options).map((picks) => {
    const found = packs.find((p) => sameList(p.picks, picks));
    if (found) return found;
    const near = options.length > 1 ? (packs.find((p) => p.picks[0] === picks[0]) ?? packs[0]) : undefined;
    const fresh = emptyPack(newKey(), picks);
    return near ? { ...fresh, price: near.price, mrp: near.mrp, cost: near.cost, weight: near.weight, amount: near.amount, unit: near.unit, tracked: near.tracked, backorder: near.backorder, lowAt: near.lowAt } : fresh;
  });
}

/** Adds an option. The packs there are now belong to its first value. */
export function addOption(options: OptionDraft[], packs: PackDraft[], option: OptionDraft, newKey: () => string) {
  const next = [...options, option];
  const first = option.values[0]?.key ?? "";
  return { options: next, packs: syncPacks(next, packs.map((p) => ({ ...p, picks: [...p.picks, first] })), newKey) };
}

/** Takes an option away. Of packs that only differed in it, the first one stays. */
export function removeOption(options: OptionDraft[], packs: PackDraft[], index: number, newKey: () => string) {
  const next = options.filter((_, i) => i !== index);
  const kept: PackDraft[] = [];
  for (const p of packs) {
    const picks = p.picks.filter((_, i) => i !== index);
    if (!kept.some((k) => sameList(k.picks, picks))) kept.push({ ...p, picks });
  }
  return { options: next, packs: syncPacks(next, kept, newKey) };
}

/** The texts of a pack's choices, in order. */
export function pickedTexts(options: OptionDraft[], picks: string[]): string[] {
  return options.map((o, i) => o.values.find((v) => v.key === picks[i])?.text.trim() ?? "");
}

/** The name of a pack, as shown in baskets and on invoices. */
export const packTitle = (texts: string[]): string => texts.filter(Boolean).join(", ");

/** A short key for something new in the editor (only unique within the page). */
export const freshKey = (): string => `n${Math.random().toString(36).slice(2, 10)}`;

/** Fills in what a changed pack name says about content and weight, without touching values somebody typed. */
export function refill(pack: PackDraft, before: string, after: string): PackDraft {
  const was = readContent(before);
  const now = readContent(after);
  const own = pack.amount !== null && !(was && was.amount === pack.amount && was.unit === pack.unit);
  const next = { ...pack };
  if (!own) {
    next.amount = now?.amount ?? null;
    next.unit = now?.unit ?? "";
  }
  if (pack.weight === null || pack.weight === guessWeight(was)) next.weight = guessWeight(now);
  return next;
}
