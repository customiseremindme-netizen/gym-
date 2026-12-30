import { blankProduct, type ProductDraft } from "./draft";
import { emptyPack, guessWeight, readContent } from "./packs";

/** The products in the example file of the import. They show one pack, several packs and two options. */

type Example = ProductDraft & { category: string };

function example(p: Partial<Example> & { title: string; slug: string; category: string }, options: [string, string[]][], packs: { price: string; mrp?: string; cost?: string; stock: number; sku: string }[]): Example {
  const drafts = options.map(([name, values], i) => ({ key: `o${i}`, name, values: values.map((text, n) => ({ key: `o${i}v${n}`, text })) }));
  const picks = drafts.reduce<string[][]>((all, o) => all.flatMap((before) => o.values.map((v) => [...before, v.key])), [[]]);
  return {
    ...blankProduct(),
    status: "draft",
    ...p,
    options: drafts,
    packs: packs.map((v, i) => {
      const content = readContent(drafts[0]!.values.find((x) => x.key === picks[i]![0])!.text);
      return { ...emptyPack(`p${i}`, picks[i]!), price: v.price, mrp: v.mrp ?? "", cost: v.cost ?? "", stock: v.stock, sku: v.sku, amount: content?.amount ?? null, unit: content?.unit ?? "", weight: guessWeight(content) };
    }),
  };
}

export const EXAMPLE_PRODUCTS: Example[] = [
  example(
    { title: "Example: Black Pepper", slug: "example-black-pepper", category: "Spices & Masalas", vendor: "Your brand", tags: ["whole spice", "everyday"], short_description: "Whole black pepper, sun-dried.", dietary_mark: "veg", origin_place: "Wayanad, Kerala" },
    [["Pack size", ["100 g", "250 g"]]],
    [
      { price: "129", mrp: "150", cost: "70", stock: 40, sku: "PEPPER-100" },
      { price: "299", mrp: "350", cost: "165", stock: 25, sku: "PEPPER-250" },
    ],
  ),
  example(
    { title: "Example: Neem Soap", slug: "example-neem-soap", category: "Personal Care", product_type: "Soap", vendor: "Your brand", short_description: "Handmade soap with neem oil." },
    [["Pack size", ["1 piece"]]],
    [{ price: "95", cost: "40", stock: 60, sku: "NEEM-SOAP" }],
  ),
  example(
    { title: "Example: Filter Coffee", slug: "example-filter-coffee", category: "Tea, Coffee & Drinks", vendor: "Your brand", short_description: "Medium roast from shade-grown beans.", dietary_mark: "veg" },
    [
      ["Pack size", ["250 g", "500 g"]],
      ["Grind", ["Whole beans", "Filter grind"]],
    ],
    [
      { price: "320", stock: 20, sku: "COFFEE-250-B" },
      { price: "320", stock: 20, sku: "COFFEE-250-F" },
      { price: "610", stock: 10, sku: "COFFEE-500-B" },
      { price: "610", stock: 10, sku: "COFFEE-500-F" },
    ],
  ),
];
