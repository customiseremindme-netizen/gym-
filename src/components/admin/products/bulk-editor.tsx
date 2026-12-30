"use client";

import { ChevronDown, Columns3 } from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ClipboardEvent, type KeyboardEvent } from "react";
import { saveManyProductsAction } from "@/app/admin/_actions/products";
import type { CategoryChoice } from "@/lib/admin/products";
import { BULK_COLUMNS, byPercent, changesOf, pastedCells, sheetOf, USUAL_COLUMNS, type BulkColumn, type BulkProduct, type Cells, type Sheet } from "@/lib/products/bulk";
import { GST_RATES } from "@/lib/products/draft";
import { cn, pluralize } from "@/lib/utils";
import { Button } from "../ui/button";
import { CheckField, NumberField, SelectField, Tick } from "../ui/fields";
import { SaveBar, useAdminForm } from "../ui/form";
import { Page } from "../ui/page";
import { Popover } from "../ui/popover";
import { Thumb } from "../ui/thumb";

type Choices = { categories: CategoryChoice[]; vendors: string[]; types: string[] };
type Options = Record<string, { value: string; label: string }[]>;

const STATUS = [
  { value: "published", label: "Active" },
  { value: "draft", label: "Draft" },
  { value: "archived", label: "Archived" },
];
const TYPED = ["text", "money", "number", "tags"];
/** "₹1,299.00" from a spreadsheet as 1299.00. */
const clean = (column: BulkColumn, text: string) => (column.kind === "money" || column.kind === "number" ? text.replace(/[₹,\s]/g, "") : text);

const KEY = "admin-bulk-columns";
const watch = (tell: () => void) => {
  window.addEventListener("storage", tell);
  return () => window.removeEventListener("storage", tell);
};
const remembered = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** Many products in one table: type, move with Enter and the arrow keys, or paste from a spreadsheet. */
export function BulkEditor({ products, choices, counting, can }: { products: BulkProduct[]; choices: Choices; /** Only counting what is on the shelf. */ counting: boolean; can: { products: boolean; stock: boolean } }) {
  const initial = sheetOf(products);
  const form = useAdminForm<Sheet>({ initial, save: (values) => saveManyProductsAction(changesOf(initial, values)) });
  const { values, set, errors } = form;

  const stored = useSyncExternalStore(watch, remembered, () => null);
  const [picked, setPicked] = useState<string[] | null>(null);
  const possible = BULK_COLUMNS.filter((c) => (counting ? c.key === "shelf" || (c.key === "lowAt" && can.products) : c.key !== "shelf" && can.products && (!c.stock || can.stock)));
  const wanted = picked ?? stored?.split(",") ?? USUAL_COLUMNS;
  const columns = counting ? possible : possible.filter((c) => wanted.includes(c.key));
  const choose = (key: string, on: boolean) => {
    const next = possible.map((c) => c.key).filter((k) => (k === key ? on : columns.some((c) => c.key === k)));
    setPicked(next);
    try {
      localStorage.setItem(KEY, next.join(","));
    } catch {
      // Without storage the choice only lasts for this visit.
    }
  };

  const options: Options = {
    status: STATUS,
    category_id: [{ value: "", label: "No category" }, ...choices.categories.map((c) => ({ value: c.id, label: c.parent ? `${c.parent} › ${c.name}` : c.name }))],
    gst_rate: GST_RATES,
  };

  const latest = useRef(values);
  useEffect(() => {
    latest.current = values;
  });
  const onCell = useCallback((row: string, key: string, value: string) => set({ [row]: { ...latest.current[row], [key]: value } }), [set]);
  const table = useRef<HTMLTableElement>(null);
  const cellsOf = (key: string) => [...(table.current?.querySelectorAll<HTMLInputElement>(`[data-col="${key}"]`) ?? [])];

  const move = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    const step = e.key === "Enter" ? (e.shiftKey ? -1 : 1) : el.tagName === "SELECT" ? 0 : e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step || !el.dataset.col) return;
    e.preventDefault();
    const list = cellsOf(el.dataset.col);
    const next = list[list.indexOf(el as HTMLInputElement) + step];
    next?.focus();
    if (next?.tagName === "INPUT") next.select?.();
  };

  const paste = (e: ClipboardEvent) => {
    const el = e.target as HTMLInputElement;
    const from = columns.find((c) => c.key === el.dataset?.col);
    const lines = pastedCells(e.clipboardData.getData("text/plain"));
    if (!from || !TYPED.includes(from.kind) || (lines.length < 2 && (lines[0]?.length ?? 0) < 2)) return;
    e.preventDefault();
    const list = cellsOf(from.key);
    const start = list.indexOf(el);
    const beside = columns.filter((c) => c.on === from.on && TYPED.includes(c.kind));
    const at = beside.indexOf(from);
    const patch: Sheet = {};
    for (const [i, line] of lines.entries()) {
      const row = list[start + i]?.dataset.row;
      if (!row) break;
      for (const [n, text] of line.entries()) {
        const column = beside[at + n];
        if (column) patch[row] = { ...(patch[row] ?? values[row]), [column.key]: clean(column, text) };
      }
    }
    set(patch);
  };

  /** Writes to every row of a column that can be changed. */
  const fill = (column: BulkColumn, next: (cell: string) => string) => {
    const patch: Sheet = {};
    for (const el of cellsOf(column.key)) {
      const row = el.dataset.row!;
      patch[row] = { ...values[row]!, [column.key]: next(values[row]![column.key] ?? "") };
    }
    set(patch);
  };

  const packs = products.reduce((n, p) => n + p.packs.length, 0);
  return (
    <Page
      title={counting ? "Count the shelf" : `Edit ${pluralize(products.length, "product")}`}
      width="full"
      back={counting ? { href: "/admin/products/inventory", label: "inventory" } : { href: "/admin/products", label: "products" }}
      subtitle={counting ? "Type how many packs lie there. Packs in orders you haven't sent yet are taken off by themselves." : "Press Enter to go down. You can also paste a column from a spreadsheet."}
      actions={
        counting ? undefined : (
          <Popover
            className="w-60 p-3"
            trigger={(props) => (
              <Button {...props}>
                <Columns3 aria-hidden />
                Columns
              </Button>
            )}
          >
            {() => (
              <div className="grid gap-2.5">
                {possible.map((c) => (
                  <CheckField key={c.key} label={c.label} value={columns.includes(c)} onChange={(on) => choose(c.key, on)} />
                ))}
              </div>
            )}
          </Popover>
        )
      }
    >
      <div className="overflow-hidden rounded-xl bg-white shadow-ad-card">
        <div className="max-h-[calc(100dvh-12rem)] overflow-auto">
          <table ref={table} onKeyDown={move} onPaste={paste} className="border-separate border-spacing-0 text-left">
            <thead className="text-xs text-ad-sub">
              <tr>
                <th scope="col" className="sticky left-0 top-0 z-20 min-w-44 border-b border-r border-ad-line bg-ad-hover px-3 py-1.5 font-[550] sm:min-w-64">
                  Product
                </th>
                {columns.map((c) => (
                  <th key={c.key} scope="col" style={{ minWidth: c.width }} className="sticky top-0 z-10 border-b border-r border-ad-line bg-ad-hover p-0.5 font-[550] last:border-r-0">
                    <ColumnMenu column={c} options={options[c.key]} onFill={(next) => fill(c, next)} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {products.map((p) => {
                const own = { row: `products.${p.id}`, name: p.title };
                const line = (pack: BulkProduct["packs"][number], withProduct: boolean) => (
                  <Line
                    key={pack.id}
                    title={withProduct ? p.title : pack.title}
                    under={withProduct ? pack.title : counting ? undefined : pack.sku}
                    image={withProduct ? p.image : undefined}
                    note={counting && pack.inOrders ? `${pack.inOrders} in orders` : undefined}
                    columns={columns}
                    options={options}
                    product={withProduct ? own : null}
                    productCells={withProduct ? values[own.row] : undefined}
                    productSaved={withProduct ? p.cells : undefined}
                    pack={{ row: `packs.${pack.id}`, name: `${p.title}, ${pack.title}`, tracked: pack.tracked }}
                    packCells={values[`packs.${pack.id}`]}
                    packSaved={pack.cells}
                    errors={errors}
                    onCell={onCell}
                  />
                );
                if (p.packs.length === 1) return line(p.packs[0]!, true);
                return [
                  <Line key={p.id} title={p.title} image={p.image} columns={columns} options={options} product={own} productCells={values[own.row]} productSaved={p.cells} pack={null} errors={errors} onCell={onCell} />,
                  ...p.packs.map((v) => line(v, false)),
                ];
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-ad-line px-3 py-2 text-ad-sub">
          {pluralize(products.length, "product")}, {pluralize(packs, "pack")}
        </p>
      </div>
      <datalist id="bulk-vendor">
        {choices.vendors.map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <datalist id="bulk-product_type">
        {choices.types.map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <SaveBar form={form} />
    </Page>
  );
}

type Of = { row: string; name: string; tracked?: boolean };

/** One line of the table: a product, one of its packs, or both in one when there is a single pack. */
const Line = memo(
  function Line({
    title,
    under,
    image,
    note,
    columns,
    options,
    product,
    productCells,
    productSaved,
    pack,
    packCells,
    packSaved,
    errors,
    onCell,
  }: {
    title: string;
    under?: string;
    image?: string | null;
    note?: string;
    columns: BulkColumn[];
    options: Options;
    product: Of | null;
    productCells?: Cells;
    productSaved?: Cells;
    pack: Of | null;
    packCells?: Cells;
    packSaved?: Cells;
    errors: Record<string, string>;
    onCell: (row: string, key: string, value: string) => void;
  }) {
    return (
      <tr className="group">
        <th scope="row" className={cn("sticky left-0 z-10 border-b border-r border-ad-line bg-white px-3 py-1 font-normal group-hover:bg-ad-hover", !product && "pl-8 sm:pl-14")}>
          <span className="flex items-center gap-2.5">
            {image !== undefined ? <Thumb url={image} name={title} size="sm" className="max-sm:hidden" /> : null}
            <span className="min-w-0">
              <span className={cn("block max-w-40 truncate sm:max-w-56", product && "font-semibold")} title={title}>
                {title}
              </span>
              {under || note ? <span className="block truncate text-xs text-ad-sub">{[under, note].filter(Boolean).join(", ")}</span> : null}
            </span>
          </span>
        </th>
        {columns.map((c) => {
          const of = c.on === "product" ? product : pack;
          const cells = c.on === "product" ? productCells : packCells;
          const saved = c.on === "product" ? productSaved : packSaved;
          if (!of || !cells) return <td key={c.key} className="border-b border-r border-ad-line bg-[#fafafa] last:border-r-0" />;
          if (c.stock && !of.tracked) {
            return (
              <td key={c.key} className="border-b border-r border-ad-line px-2.5 text-ad-sub last:border-r-0">
                Not counted
              </td>
            );
          }
          const value = cells[c.key] ?? "";
          const error = errors[`${of.row}.${c.key}`];
          const bind = { "data-row": of.row, "data-col": c.key, "aria-label": `${c.label}: ${of.name}`, "aria-invalid": error ? (true as const) : undefined, title: error };
          return (
            <td key={c.key} className={cn("border-b border-r border-ad-line p-0 align-top last:border-r-0", value !== (saved?.[c.key] ?? "") && "bg-[#fff6d6]", error && "bg-[#fff0ee]")}>
              {c.kind === "select" ? (
                <select {...bind} value={value} onChange={(e) => onCell(of.row, c.key, e.target.value)} className="ad-cell w-full cursor-pointer truncate px-2">
                  {options[c.key]!.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : c.kind === "tick" ? (
                <span className="grid h-9 place-items-center">
                  <Tick checked={value === "1"} onChange={(on) => onCell(of.row, c.key, on ? "1" : "")} label={`${c.label}: ${of.name}`} />
                </span>
              ) : (
                <input
                  {...bind}
                  value={value}
                  autoComplete="off"
                  spellCheck={false}
                  inputMode={c.kind === "money" ? "decimal" : c.kind === "number" ? "numeric" : undefined}
                  list={c.key === "vendor" || c.key === "product_type" ? `bulk-${c.key}` : undefined}
                  onChange={(e) => onCell(of.row, c.key, clean(c, e.target.value))}
                  className={cn("ad-cell w-full px-2.5", (c.kind === "money" || c.kind === "number") && "text-right tabular-nums")}
                />
              )}
              {error ? <p className="max-w-60 px-2.5 pb-1.5 text-xs text-ad-bad-ink">{error}</p> : null}
            </td>
          );
        })}
      </tr>
    );
  },
  (a, b) => a.productCells === b.productCells && a.packCells === b.packCells && a.columns.length === b.columns.length && a.columns.every((c, i) => c === b.columns[i]) && a.errors === b.errors && a.title === b.title && a.under === b.under && a.note === b.note && a.packSaved === b.packSaved && a.productSaved === b.productSaved,
);

/** The heading of a column. Behind it: one value for all rows, or prices up and down by percent. */
function ColumnMenu({ column, options, onFill }: { column: BulkColumn; options?: { value: string; label: string }[]; onFill: (next: (cell: string) => string) => void }) {
  const [text, setText] = useState("");
  const [percent, setPercent] = useState<number | null>(null);
  const [whole, setWhole] = useState(true);
  return (
    <Popover
      align="start"
      className="w-64 p-3 text-sm"
      onOpen={() => {
        setText(options?.[0]?.value ?? "");
        setPercent(null);
      }}
      trigger={(props) => (
        <button type="button" {...props} title={`Change ${column.label} for all`} className="flex h-8 w-full items-center gap-1 rounded-md px-2 text-left hover:bg-black/5 hover:text-ad-text">
          <span className="flex-1 whitespace-nowrap">{column.label}</span>
          <ChevronDown aria-hidden className="size-3.5" />
        </button>
      )}
    >
      {(close) => (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            onFill(() => clean(column, text.trim()));
            close();
          }}
        >
          {column.kind === "tick" ? (
            <div className="grid gap-2">
              {[
                { label: "Tick all", value: "1" },
                { label: "Untick all", value: "" },
              ].map((o) => (
                <Button
                  key={o.label}
                  onClick={() => {
                    onFill(() => o.value);
                    close();
                  }}
                >
                  {o.label}
                </Button>
              ))}
            </div>
          ) : (
            <>
              {options ? (
                <SelectField label={`${column.label} for all`} value={text} onChange={setText} options={options} />
              ) : (
                <label className="grid gap-1">
                  {column.label} for all
                  <input value={text} onChange={(e) => setText(e.target.value)} inputMode={column.kind === "money" ? "decimal" : column.kind === "number" ? "numeric" : undefined} className="ad-control h-10 w-full rounded-lg border border-ad-edge px-3 md:h-8" />
                  {column.hint ? <span className="text-ad-sub">{column.hint}</span> : null}
                </label>
              )}
              <Button type="submit" variant="primary">
                Fill all rows
              </Button>
            </>
          )}
          {column.kind === "money" ? (
            <div className="grid gap-2.5 border-t border-ad-line pt-3">
              <NumberField label="Raise or lower by percent" hint="For example 5, or -10." value={percent} onChange={setPercent} suffix="%" />
              <CheckField label="Round to whole rupees" value={whole} onChange={setWhole} />
              <Button
                disabled={percent === null || Number.isNaN(percent) || percent <= -100}
                onClick={() => {
                  onFill((cell) => byPercent(cell, percent!, whole));
                  close();
                }}
              >
                Change all
              </Button>
            </div>
          ) : null}
        </form>
      )}
    </Popover>
  );
}
