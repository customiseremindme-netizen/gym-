import type { PackChange, ProductChange } from "@/app/admin/_actions/products";

/** The spreadsheet-like editor for many products at once. Pure, shared by the server and the browser. */

export type BulkColumn = {
  key: string;
  label: string;
  on: "product" | "pack";
  kind: "text" | "money" | "number" | "select" | "tick" | "tags";
  /** Needs the right to change the stock. */
  stock?: boolean;
  width: string;
  hint?: string;
};

export const BULK_COLUMNS: BulkColumn[] = [
  { key: "title", label: "Name", on: "product", kind: "text", width: "15rem" },
  { key: "status", label: "Status", on: "product", kind: "select", width: "7.5rem" },
  { key: "category_id", label: "Category", on: "product", kind: "select", width: "14rem" },
  { key: "price", label: "Price", on: "pack", kind: "money", width: "7rem" },
  { key: "mrp", label: "MRP", on: "pack", kind: "money", width: "7rem" },
  { key: "cost", label: "Cost", on: "pack", kind: "money", width: "7rem" },
  { key: "stock", label: "Can be sold", on: "pack", kind: "number", width: "7rem", stock: true },
  { key: "shelf", label: "On the shelf", on: "pack", kind: "number", width: "8rem", stock: true },
  { key: "lowAt", label: "Warn me at", on: "pack", kind: "number", width: "7rem" },
  { key: "sku", label: "SKU", on: "pack", kind: "text", width: "11rem" },
  { key: "barcode", label: "Barcode", on: "pack", kind: "text", width: "10rem" },
  { key: "weight", label: "Weight in grams", on: "pack", kind: "number", width: "9rem" },
  { key: "vendor", label: "Brand", on: "product", kind: "text", width: "11rem" },
  { key: "product_type", label: "Type", on: "product", kind: "text", width: "10rem" },
  { key: "tags", label: "Tags", on: "product", kind: "tags", width: "16rem", hint: "Separate tags with commas." },
  { key: "is_featured", label: "Featured", on: "product", kind: "tick", width: "6rem" },
  { key: "hsn_code", label: "HSN code", on: "product", kind: "text", width: "8rem" },
  { key: "gst_rate", label: "GST rate", on: "product", kind: "select", width: "8rem" },
];
export const USUAL_COLUMNS = ["status", "category_id", "price", "mrp", "stock"];

export type BulkPack = { id: string; title: string; sku: string; tracked: boolean; inOrders: number; cells: Cells };
export type BulkProduct = { id: string; title: string; image: string | null; status: string; cells: Cells; packs: BulkPack[] };

/** What is typed in one row, by column. */
export type Cells = Record<string, string>;
/** All rows, by "products.<id>" and "packs.<id>", like the error paths of the save action. */
export type Sheet = Record<string, Cells>;

export const sheetOf = (products: BulkProduct[]): Sheet =>
  Object.fromEntries(products.flatMap((p) => [[`products.${p.id}`, p.cells], ...p.packs.map((v) => [`packs.${v.id}`, v.cells] as const)]));

const numberOf = (text: string) => (text.trim() === "" ? null : Number(text));
export const tagsOf = (text: string) => {
  const all = text.split(",").map((t) => t.trim()).filter(Boolean);
  return all.filter((t, i) => all.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i);
};

/** Only what differs from the saved state is sent. */
export function changesOf(saved: Sheet, now: Sheet): { products: ProductChange[]; packs: PackChange[] } {
  const products: ProductChange[] = [];
  const packs: PackChange[] = [];
  for (const [row, cells] of Object.entries(now)) {
    const was = saved[row] ?? {};
    const keys = Object.keys(cells).filter((k) => cells[k] !== was[k]);
    if (!keys.length) continue;
    const [kind, id] = row.split(".") as [string, string];
    if (kind === "products") {
      const change: Record<string, unknown> = { id };
      for (const k of keys) change[k] = k === "tags" ? tagsOf(cells[k]!) : k === "is_featured" ? cells[k] === "1" : cells[k];
      products.push(change as ProductChange);
    } else {
      const change: Record<string, unknown> = { id };
      for (const k of keys) {
        if (k === "price" || k === "mrp" || k === "cost" || k === "sku" || k === "barcode") change[k] = cells[k];
        else if (k === "stock" || k === "shelf") {
          // An emptied number means: leave it as it was.
          if (cells[k]!.trim() !== "") change[k] = Number(cells[k]);
        } else change[k] = numberOf(cells[k]!);
      }
      if ("stock" in change) change.stockWas = Number(was.stock);
      if (Object.keys(change).length > 1) packs.push(change as PackChange);
    }
  }
  return { products, packs };
}

/** A price raised or lowered by some percent, as it would be typed. */
export function byPercent(rupees: string, percent: number, whole: boolean): string {
  const n = Number(rupees.replace(/,/g, ""));
  if (!rupees.trim() || !Number.isFinite(n) || !Number.isFinite(percent)) return rupees;
  const next = Math.max(0, n * (1 + percent / 100));
  const rounded = whole ? Math.round(next) : Math.round(next * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

/** Text copied from a spreadsheet, as rows of cells. */
export const pastedCells = (text: string): string[][] =>
  text
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((line) => line.split("\t").map((c) => c.trim()));
