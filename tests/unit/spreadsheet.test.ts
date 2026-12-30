import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import { blankProduct } from "@/lib/products/draft";
import { EXAMPLE_PRODUCTS } from "@/lib/products/example";
import { productSchema } from "@/lib/products/schema";
import { applySheet, fromHtml, groupBySku, parseCsv, readCell, readSheet, SHEET_COLUMNS, sheetLines, type ApplyOptions, type Sheet } from "@/lib/products/spreadsheet";
import { readExcel } from "@/lib/xlsx";

const options: ApplyOptions = { status: "draft", stock: true, opening: true };
const site = "https://shop.example";
const read = (csv: string) => {
  const sheet = readSheet(parseCsv(csv), [site]);
  if ("error" in sheet) throw new Error(sheet.error);
  return sheet as Sheet;
};

describe("reading CSV", () => {
  it("knows quotes, line breaks inside cells and the usual separators", () => {
    expect(parseCsv('\uFEFFName,Text\r\n"Dal, split","He said ""good""\nand left"\r\n')).toEqual([
      ["Name", "Text"],
      ["Dal, split", 'He said "good"\nand left'],
    ]);
    expect(parseCsv("Name;Price\nDal;149,50")).toEqual([
      ["Name", "Price"],
      ["Dal", "149,50"],
    ]);
    expect(parseCsv("Name\tPrice\nDal\t149")[1]).toEqual(["Dal", "149"]);
  });

  it("sorts lines into products and packs", () => {
    const sheet = read("Name,Pack,Price\nToor Dal,500 g,99\n,1 kg,189\nMoong Dal,500 g,110\nToor Dal,2 kg,360\n");
    expect(sheet.products.map((p) => [p.slug, p.packs.length])).toEqual([
      ["toor-dal", 3],
      ["moong-dal", 1],
    ]);
    expect(sheet.problems).toEqual([]);
  });

  it("names the line of every problem", () => {
    const sheet = read("Name,Pack,Price,GST rate,Status,HSN code\nToor Dal,500 g,ninety,7,maybe,12\n,1 kg,189,,,\n");
    expect(sheet.problems.map((p) => `${p.line} ${p.column}`)).toEqual(["2 price", "2 gst_rate", "2 status", "2 hsn_code"]);
    expect(read("Name,Price\n,20\n").problems[0]).toMatchObject({ line: 2, column: "title" });
  });

  it("says what is wrong with a file it can't use", () => {
    expect(readSheet([])).toEqual({ error: "This file is empty." });
    expect(readSheet(parseCsv("hello,world\n1,2"))).toHaveProperty("error");
    expect(readSheet(parseCsv("Name,Price\n"))).toEqual({ error: "There are no products below the headings." });
  });
});

describe("single cells", () => {
  it.each([
    ["price", "₹1,299.00", "1299.00"],
    ["price", "Rs. 45/-", "45"],
    ["price", "156.45000000000002", "156.45"],
    ["gst_rate", "5%", "5"],
    ["gst_rate", "0.05", "5"],
    ["gst_rate", "0", "0"],
    ["hsn_code", "910", "0910"],
    ["hsn_code", "0910", "0910"],
    ["weight", "0.5 kg", 500],
    ["weight", "1,200", 1200],
    ["content", "1 litre", { amount: 1000, unit: "ml" }],
    ["backorder", "continue", true],
    ["backorder", "deny", false],
    ["dietary_mark", "Non-Veg", "non_veg"],
    ["status", "TRUE", "published"],
    ["tags", "a, b;c,", ["a", "b", "c"]],
  ])("%s: %s", (key, text, value) => expect(readCell(key, text)).toEqual({ value }));

  it.each([
    ["price", "149.5x"],
    ["price", "-5"],
    ["stock", "2.5"],
    ["barcode", "8.90123E+12"],
    ["pictures", "http://example.com/a.jpg"],
    ["pictures", "photo.jpg"],
    ["low", "-1"],
  ])("refuses %s: %s", (key, text) => expect(readCell(key, text)).toHaveProperty("problem"));
});

describe("writing over a product", () => {
  it("adds a new one that passes the checks", () => {
    const [item] = read("Name,Pack,Price,MRP,Stock,Tags\nToor Dal,500 g,99,120,10,dal\n,1 kg,189,,-3,\n").products;
    const { draft, problems } = applySheet({ ...blankProduct(), title: item!.title }, true, item!, options);
    expect(problems).toEqual([]);
    expect(draft).toMatchObject({ slug: "toor-dal", title: "Toor Dal", status: "draft", tags: ["dal"] });
    expect(draft.packs.map((p) => [p.price, p.mrp, p.stock, p.amount, p.unit, p.weight])).toEqual([
      ["99", "120", 10, 500, "g", 550],
      ["189", "", 0, 1000, "g", 1080],
    ]);
    expect(productSchema.safeParse(draft).success).toBe(true);
  });

  const saved = () => {
    const p = { ...blankProduct(), title: "Toor Dal", slug: "toor-dal", short_description: "Split and polished by hand", options: [{ key: "o0", name: "Pack size", values: [{ key: "a", text: "500 g" }, { key: "b", text: "1 kg" }] }] };
    const pack = { ...blankProduct().packs[0]!, price: "99", mrp: "120", stock: 5, stockWas: 5 };
    return { ...p, packs: [{ ...pack, key: "p1", id: "11111111-1111-4111-8111-111111111111", picks: ["a"], sku: "TOOR-500" }, { ...pack, key: "p2", id: "22222222-2222-4222-8222-222222222222", picks: ["b"], sku: "TOOR-1000" }] };
  };

  it("changes only what is in the file and keeps packs that aren't", () => {
    const [item] = read("Web address,SKU,Price,Stock\ntoor-dal,toor-500,105,50\n").products;
    const { draft, problems } = applySheet(saved(), false, item!, { ...options, stock: false });
    expect(problems).toEqual([]);
    expect(draft.short_description).toBe("Split and polished by hand");
    expect(draft.packs.map((p) => [p.price, p.stock])).toEqual([
      ["105", 5],
      ["99", 5],
    ]);
    expect(applySheet(saved(), false, item!, options).draft.packs[0]!.stock).toBe(50);
  });

  it("finds packs by their name, renames them by SKU and adds new ones", () => {
    const [item] = read("Name,Pack,SKU,Price\nToor Dal,500 G,,101\n,1 kg bag,TOOR-1000,190\n,5 kg,TOOR-5000,900\n").products;
    const { draft, problems } = applySheet(saved(), false, item!, options);
    expect(problems).toEqual([]);
    expect(draft.packs.map((p) => p.price)).toEqual(["101", "190", "900"]);
    expect(draft.options[0]!.values.map((v) => v.text)).toEqual(["500 g", "1 kg bag", "5 kg"]);
  });

  it("asks which pack is meant", () => {
    const [item] = read("Name,Price\nToor Dal,101\n").products;
    expect(applySheet(saved(), false, item!, options).problems).toHaveLength(1);
    const [twice] = read("Name,Pack,Price\nToor Dal,500 g,101\n,500 g,102\n").products;
    expect(applySheet(saved(), false, twice!, options).problems[0]).toMatchObject({ line: 3 });
  });

  it("reads a price list with only SKU and price", () => {
    const sheet = read("SKU,Price\nTOOR-500,101\nNOPE,5\nTOOR-1000,195\n");
    expect(sheet.bySku).toBe(true);
    const { products, problems } = groupBySku(sheet.products, { "TOOR-500": { slug: "toor-dal", title: "Toor Dal" }, "TOOR-1000": { slug: "toor-dal", title: "Toor Dal" } });
    expect(products).toHaveLength(1);
    expect(problems).toMatchObject([{ line: 3 }]);
    expect(applySheet(saved(), false, products[0]!, options).draft.packs.map((p) => p.price)).toEqual(["101", "195"]);
  });

  it("copies pictures only for products without any", () => {
    const [item] = read("Name,Pictures\nToor Dal,https://other.example/a.jpg https://shop.example/media/x.webp\n").products;
    expect(applySheet({ ...saved(), pictures: [] }, false, item!, options)).toMatchObject({ fetch: ["https://other.example/a.jpg"], draft: { pictures: [{ url: "/media/x.webp" }] } });
    const [far] = read("Name,Pictures\nToor Dal,https://other.example/a.jpg\n").products;
    const own = { key: "i", id: "33333333-3333-4333-8333-333333333333", url: "/media/x.webp", alt: "", kind: "photo" as const, width: 10, height: 10, pack: "" };
    expect(applySheet({ ...saved(), pictures: [own] }, false, far!, options)).toMatchObject({ fetch: [], draft: { pictures: [own] } });
  });
});

describe("files of other programs", () => {
  it("reads a Shopify export", () => {
    const sheet = read(
      [
        "Handle,Title,Body (HTML),Vendor,Type,Tags,Published,Option1 Name,Option1 Value,Variant SKU,Variant Grams,Variant Inventory Tracker,Variant Inventory Qty,Variant Inventory Policy,Variant Price,Variant Compare At Price,Image Src,SEO Title,Cost per item,Status",
        'neem-oil,Neem Oil,"<p>Cold <strong>pressed</strong>.</p><ul><li>Pure</li></ul>",Farm,Oil,"skin, hair",TRUE,Size,100 ml,NEEM-100,130,shopify,12,deny,199.00,249.00,https://cdn.example/1.jpg,Neem oil,90,active',
        "neem-oil,,,,,,,,200 ml,NEEM-200,240,shopify,4,continue,349.00,0,https://cdn.example/2.jpg,,150,",
        "neem-oil,,,,,,,,,,,,,,,,https://cdn.example/3.jpg,,,",
        "gift-box,Gift Box,,Farm,,,FALSE,Title,Default Title,,0,,,deny,999.00,,,,,draft",
      ].join("\n"),
    );
    expect(sheet.problems).toEqual([]);
    const oil = applySheet({ ...blankProduct(), title: "Neem Oil" }, true, sheet.products[0]!, options);
    expect(oil.problems).toEqual([]);
    expect(oil.fetch).toHaveLength(3);
    expect(oil.draft).toMatchObject({ status: "published", description_md: "Cold **pressed**.\n\n- Pure", options: [{ name: "Size" }] });
    expect(oil.draft.packs.map((p) => [p.price, p.mrp, p.cost, p.backorder, p.stock, p.weight])).toEqual([
      ["199.00", "249.00", "90", false, 12, 130],
      ["349.00", "", "150", true, 4, 240],
    ]);
    const box = applySheet({ ...blankProduct(), title: "Gift Box" }, true, sheet.products[1]!, options);
    expect(box.draft).toMatchObject({ status: "draft", options: [{ name: "Pack size", values: [{ text: "1 pack" }] }] });
  });

  it("turns HTML into our own spelling", () => {
    expect(fromHtml("<h2>Uses</h2><p>Boil &amp; drain.<br>Serve&nbsp;hot.</p>")).toBe("## Uses\n\nBoil & drain.\nServe hot.");
    expect(fromHtml("5 < 6 kg")).toBe("5 < 6 kg");
  });

  it("reads Excel files", async () => {
    const file = readFileSync("tests/fixtures/price-list.xlsx");
    const table = await readExcel(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
    expect(table[1]!.slice(0, 8)).toEqual(["Kodo Millet Rice", "500 g", "156.45", "175", "0.05", "910", "8901234567890", "30"]);
    const sheet = readSheet(table) as Sheet;
    expect(sheet.unknown).toEqual([]);
    expect(sheet.products.map((p) => [p.line, p.title, p.packs.length])).toEqual([
      [2, "Kodo Millet Rice", 2],
      [5, "Udupi Coconut Laddu", 1],
    ]);
    // "yes" is no number of packs.
    expect(sheet.problems).toMatchObject([{ line: 5, column: "stock" }]);
  });
});

it("reads its own export without changing anything", () => {
  const csv = toCsv(SHEET_COLUMNS.map((c) => c.label), EXAMPLE_PRODUCTS.flatMap(({ category, ...p }) => sheetLines({ ...p, description_md: "- first\n- second" }, category, site)));
  const sheet = read(csv);
  expect(sheet.problems).toEqual([]);
  expect(sheet.unknown).toEqual([]);
  expect(sheet.used).toEqual(SHEET_COLUMNS.map((c) => c.key));
  for (const [i, item] of sheet.products.entries()) {
    const { category: _, ...was } = EXAMPLE_PRODUCTS[i]!;
    const before = { ...was, description_md: "- first\n- second" };
    expect(applySheet(before, false, item, options)).toEqual({ draft: before, problems: [], fetch: [] });
  }
});
