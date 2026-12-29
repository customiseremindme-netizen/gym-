/**
 * Product search: forgiving about spelling, word order, units ("500 gm") and
 * local names ("haldi", "மஞ்சள்"). Pure functions, no database needed.
 */

/** Writes weights one way, so "200 g", "200gm" and "200 grams" all find a 200 g pack. */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/(\d)\s*(?:grams?|gms?|g)\b/g, "$1g")
    .replace(/(\d)\s*(?:kilos?|kgs?)\b/g, "$1kg")
    .replace(/(\d)\s*(?:millilitres?|mls?)\b/g, "$1ml")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

const words = (text: string) => normalizeText(text).split(" ").filter(Boolean);

/** True when every word of the search appears somewhere in the texts (used by dashboard lists). */
export function matchesSearch(query: string, texts: (string | null | undefined)[]) {
  const haystack = normalizeText(texts.filter(Boolean).join(" "));
  return words(query).every((word) => haystack.includes(word));
}

/** Are the two words the same apart from one typing slip (a wrong, missing, extra or swapped letter)? */
export function oneSlipApart(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const [ra, rb] = [a.slice(i), b.slice(i)];
  return (
    ra.slice(1) === rb.slice(1) || // wrong letter
    ra.slice(1) === rb || // extra letter
    ra === rb.slice(1) || // missing letter
    (ra.length > 1 && rb.length > 1 && ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2)) // swapped letters
  );
}

/** Everyday words for things the catalogue calls something else. */
const SYNONYMS: Record<string, string[]> = {
  sugar: ["jaggery", "cane"],
  oil: ["oils"],
  shampoo: ["hair", "wash"],
  soap: ["bathing", "bar"],
  detergent: ["laundry"],
  cleaner: ["dishwash", "laundry", "floor"],
  snack: ["snacks", "makhana", "cookies"],
  veg: ["vegetables", "vegetable"],
  greens: ["spinach"],
  fertilizer: ["vermicompost", "neem", "cake"],
  fertiliser: ["vermicompost", "neem", "cake"],
  incense: ["dhoop"],
  gift: ["gift"],
};

export type Searchable = {
  title: string;
  aka: string[];
  categoryName: string | null;
  tags: string[];
  dietary: string[];
  blurb: string | null;
  vendor: string | null;
  origin: string | null;
  type: string | null;
  variants: { title: string }[];
  featured: boolean;
  sold: number;
};

function wordScore(word: string, text: string[], weight: number): number {
  let best = 0;
  for (const candidate of text) {
    if (candidate === word) best = Math.max(best, weight);
    else if (candidate.startsWith(word)) best = Math.max(best, weight * 0.8);
    else if (word.length >= 4 && candidate.includes(word)) best = Math.max(best, weight * 0.5);
    else if (word.length >= 5 && candidate.length >= 4 && oneSlipApart(word, candidate)) best = Math.max(best, weight * 0.45);
    else if (word.length >= 5 && candidate.length > word.length && oneSlipApart(word, candidate.slice(0, word.length))) best = Math.max(best, weight * 0.35);
  }
  return best;
}

/** How well a product answers a search (0 = not at all). Every word must be found somewhere. */
export function searchScore(item: Searchable, query: string): number {
  const terms = words(query);
  if (terms.length === 0) return 0;
  const fields: [string[], number][] = [
    [words(item.title), 10],
    [item.aka.flatMap(words), 8],
    [words(item.type ?? ""), 5],
    [words(item.categoryName ?? ""), 4],
    [[...item.tags, ...item.dietary].flatMap(words), 4],
    [item.variants.flatMap((v) => words(v.title)), 3],
    [words(item.vendor ?? ""), 3],
    [words(item.origin ?? ""), 2],
    [words(item.blurb ?? ""), 1.5],
  ];
  let total = 0;
  for (const term of terms) {
    let best = Math.max(...fields.map(([text, weight]) => wordScore(term, text, weight)));
    if (best === 0) {
      for (const other of SYNONYMS[term] ?? []) best = Math.max(best, ...fields.map(([text, weight]) => wordScore(other, text, weight) * 0.5));
    }
    if (best === 0) return 0;
    total += best;
  }
  if (normalizeText(item.title).startsWith(normalizeText(query))) total += 6;
  return total + (item.featured ? 0.3 : 0) + Math.min(1, item.sold / 200);
}

export function searchItems<T extends Searchable>(items: T[], query: string): T[] {
  return items
    .map((item) => ({ item, score: searchScore(item, query) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.item);
}
