"use client";

import { Download, FileSpreadsheet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { checkImportAction, importPicturesAction, importProductsAction, type ImportOptions, type ImportResult, type Known } from "@/app/admin/_actions/import";
import { ask } from "@/lib/ask";
import type { CategoryChoice } from "@/lib/admin/products";
import { categoryPath, columnLabel, groupBySku, parseCsv, readSheet, SHEET_COLUMNS, type SheetProblem, type SheetProduct } from "@/lib/products/spreadsheet";
import { cn, pluralize } from "@/lib/utils";
import { readExcel } from "@/lib/xlsx";
import { Badge } from "../ui/badge";
import { adButton, Button, LinkButton } from "../ui/button";
import { CheckField, ChoiceField } from "../ui/fields";
import { Fold } from "../ui/fold";
import { Banner, Card, Page, Stack } from "../ui/page";
import { useDrop } from "../ui/pictures";

const MOST_BYTES = 10 * 1024 * 1024;
const MOST_PRODUCTS = 5000;
const AT_ONCE = 10;

type Plan = { file: string; products: SheetProduct[]; problems: SheetProblem[]; used: string[]; unknown: string[]; known: Known["products"]; newCategories: string[]; statusGiven: boolean };
type Failure = { line: number | null; title: string; message: string };
type Run = { done: number; total: number; pictures: { done: number; total: number } | null; results: ImportResult[]; failures: Failure[]; lost: string | null; finished: boolean };

/** The text of a file, whatever a spreadsheet program made of it. */
async function tableOf(file: File): Promise<string[][]> {
  const buffer = await file.arrayBuffer();
  const start = new Uint8Array(buffer.slice(0, 4));
  if (start[0] === 0x50 && start[1] === 0x4b) return readExcel(buffer);
  if (start[0] === 0xd0 && start[1] === 0xcf) throw new Error("This is an old Excel file (.xls). Please save it as .xlsx or CSV and try again.");
  let text: string;
  if (start[0] === 0xff && start[1] === 0xfe) text = new TextDecoder("utf-16le").decode(buffer);
  else {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      text = new TextDecoder("windows-1252").decode(buffer);
    }
  }
  if (text.includes("\u0000")) throw new Error("This doesn't look like a spreadsheet. Please choose an Excel or CSV file.");
  return parseCsv(text);
}

/** Import of products in three steps: choose the file, look at what will happen, let it run. */
export function ImportProducts({ categories, site, can }: { categories: CategoryChoice[]; site: string; can: { stock: boolean } }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<ImportOptions>({ status: "draft", stock: false, categories: true });
  const [run, setRun] = useState<Run | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const read = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setReading(true);
    try {
      if (file.size > MOST_BYTES) throw new Error("This file is larger than 10 MB. Please split it into smaller ones.");
      const sheet = readSheet(await tableOf(file), [site, window.location.origin]);
      if ("error" in sheet) throw new Error(sheet.error);
      if (sheet.products.length > MOST_PRODUCTS) throw new Error(`This file has more than ${MOST_PRODUCTS} products. Please split it into smaller ones.`);
      const answer = (await ask(checkImportAction(sheet.bySku ? [] : sheet.products.map((p) => p.slug), sheet.bySku ? sheet.products.map((p) => p.packs[0]!.cells.sku!) : []))) as Awaited<ReturnType<typeof checkImportAction>>;
      if (!answer.ok || !answer.data) throw new Error(answer.message ?? "The file could not be checked.");
      const grouped = sheet.bySku ? groupBySku(sheet.products, answer.data.skus) : { products: sheet.products, problems: [] };
      const known = sheet.bySku ? Object.fromEntries(grouped.products.map((p) => [p.slug, { title: p.title }])) : answer.data.products;
      const problems = [...sheet.problems, ...grouped.problems];
      const exists = (path: string[]) => {
        const is = (c: CategoryChoice, name: string) => c.name.toLowerCase() === name.toLowerCase();
        return path.length === 1 ? categories.some((c) => is(c, path[0]!)) : categories.some((c) => is(c, path[1]!) && c.parent?.toLowerCase() === path[0]!.toLowerCase());
      };
      const missing = new Map<string, string>();
      for (const p of grouped.products) {
        const path = p.cells.category ? categoryPath(p.cells.category) : undefined;
        if (path === null) problems.push({ line: p.line, column: "category", message: "Use one or two levels, like “Spices > Whole spices”" });
        else if (path && !exists(path)) missing.set(path.join(" > ").toLowerCase(), path.join(" > "));
        if (!known[p.slug] && !p.title) problems.push({ line: p.line, column: "title", message: "Enter the name of this new product" });
      }
      setPlan({
        file: file.name,
        products: grouped.products,
        problems: problems.sort((a, b) => a.line - b.line),
        used: sheet.used,
        unknown: sheet.unknown,
        known,
        newCategories: [...missing.values()],
        statusGiven: grouped.products.filter((p) => !known[p.slug]).every((p) => p.cells.status),
      });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "This file could not be read.");
    }
    setReading(false);
  };
  const { over, drop } = useDrop((files) => void read(files[0]), reading);

  // While it runs, leaving the page asks first.
  const running = !!run && !run.finished && !run.lost;
  useEffect(() => {
    if (!running) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [running]);

  const badLines = new Set(plan?.problems.map((p) => p.line));
  const isBad = (p: SheetProduct) => badLines.has(p.line) || p.packs.some((v) => badLines.has(v.line));
  const ready = plan?.products.filter((p) => !isBad(p)) ?? [];
  const fresh = ready.filter((p) => !plan!.known[p.slug]).length;
  const hasStock = !!plan?.used.includes("stock");

  const start = async (before?: Run) => {
    let state: Run = before ? { ...before, lost: null } : { done: 0, total: ready.length, pictures: null, results: [], failures: [], lost: null, finished: false };
    const show = (patch: Partial<Run>) => setRun((state = { ...state, ...patch }));
    show({});
    while (state.done < ready.length) {
      const batch = ready.slice(state.done, state.done + AT_ONCE);
      const answer = (await ask(importProductsAction(batch, options))) as Awaited<ReturnType<typeof importProductsAction>>;
      if (!answer.ok || !answer.data) return show({ lost: answer.message ?? "The import stopped." });
      show({
        done: state.done + batch.length,
        results: [...state.results, ...answer.data],
        failures: [...state.failures, ...answer.data.filter((r) => r.how === "failed").map((r) => ({ line: r.line, title: r.title, message: r.message ?? "" }))],
      });
    }
    const wanted = state.results.flatMap((r) => (r.id ? Array.from({ length: Math.ceil(r.pictures.length / 4) }, (_, i) => ({ id: r.id!, title: r.title, urls: r.pictures.slice(i * 4, i * 4 + 4) })) : []));
    const total = wanted.reduce((n, w) => n + w.urls.length, 0);
    let copied = state.pictures?.done ?? 0;
    let passed = 0;
    for (const w of wanted) {
      passed += w.urls.length;
      if (passed <= copied) continue;
      show({ pictures: { done: copied, total } });
      const answer = (await ask(importPicturesAction(w.id, w.urls))) as Awaited<ReturnType<typeof importPicturesAction>>;
      if ("lost" in answer) return show({ lost: answer.message ?? "The import stopped." });
      copied = passed;
      show({
        pictures: { done: copied, total },
        failures: [...state.failures, ...(answer.data?.problems ?? (answer.ok ? [] : w.urls.map((url) => ({ url, message: answer.message ?? "" })))).map((p) => ({ line: null, title: w.title, message: `${p.message}: ${p.url}` }))],
      });
    }
    show({ finished: true });
  };

  const again = () => {
    setPlan(null);
    setRun(null);
  };
  const back = { href: "/admin/products", label: "products" };

  // ------------------------------------------------------------ step 3
  if (run) {
    const count = (how: ImportResult["how"]) => run.results.filter((r) => r.how === how).length;
    const said = [
      count("added") ? `${pluralize(count("added"), "product")} added` : "",
      count("changed") ? `${pluralize(count("changed"), "product")} changed` : "",
      count("same") ? `${count("same")} ${count("same") === 1 ? "was" : "were"} up to date already` : "",
    ].filter(Boolean);
    const steps = run.total + (run.pictures?.total ?? 0);
    const percent = steps ? Math.round(((run.done + (run.pictures?.done ?? 0)) / steps) * 100) : 100;
    return (
      <Page title="Import products" width="narrow" back={back}>
        <Stack>
          {run.finished ? (
            <Banner
              tone={said.length ? "good" : "warn"}
              title={said.length ? `${said.join(", ")}.` : "Nothing was imported."}
              action={
                <span className="flex flex-wrap gap-2">
                  <LinkButton href={count("added") ? "/admin/products?sort=newest" : "/admin/products"}>See the products</LinkButton>
                  <Button variant="quiet" onClick={again}>
                    Import another file
                  </Button>
                </span>
              }
            >
              {count("added") && options.status === "draft" && !plan?.statusGiven ? "New products are drafts. Look at them, then tick them in the list and choose “Set as active”." : null}
            </Banner>
          ) : run.lost ? (
            <Banner tone="bad" title="The import stopped" action={<Button onClick={() => void start(run)}>Carry on</Button>}>
              {run.lost} {run.done} of {run.total} products are done, and they stay.
            </Banner>
          ) : (
            <Card title={run.pictures ? `Copying picture ${Math.min(run.pictures.done + 1, run.pictures.total)} of ${run.pictures.total}` : `${run.done} of ${pluralize(run.total, "product")}`} hint="Please leave this page open until it's done.">
              <div role="progressbar" aria-label="Import" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 overflow-hidden rounded-full bg-ad-fill">
                <div className="h-full rounded-full bg-ad-text transition-[width] duration-300" style={{ width: `${percent}%` }} />
              </div>
            </Card>
          )}
          {run.failures.length ? (
            <Card title={run.finished ? "This didn't work" : "Problems so far"} hint="Correct these lines in your file and import it again. What worked already stays as it is." flush>
              <ul className="divide-y divide-ad-line border-t border-ad-line">
                {run.failures.slice(0, 100).map((f, i) => (
                  <li key={i} className="px-4 py-2.5">
                    <p className="font-[550]">
                      {f.title}
                      {f.line ? <span className="font-normal text-ad-sub">, line {f.line}</span> : null}
                    </p>
                    <p className="text-ad-sub [overflow-wrap:anywhere]">{f.message}</p>
                  </li>
                ))}
              </ul>
              {run.failures.length > 100 ? <p className="border-t border-ad-line px-4 py-2.5 text-ad-sub">And {run.failures.length - 100} more.</p> : null}
            </Card>
          ) : null}
        </Stack>
      </Page>
    );
  }

  // ------------------------------------------------------------ step 2
  if (plan) {
    const bad = plan.products.filter(isBad).length;
    return (
      <Page
        title="Look before you import"
        width="narrow"
        back={back}
        subtitle={plan.file}
        actions={
          <>
            <Button onClick={again}>Choose another file</Button>
            <Button variant="primary" disabled={!ready.length} onClick={() => void start()}>
              {ready.length ? `Import ${pluralize(ready.length, "product")}` : "Import"}
            </Button>
          </>
        }
      >
        <Stack>
          {plan.problems.length ? (
            <Card title={bad ? `${pluralize(bad, "product")} can't be imported like this` : `${pluralize(plan.problems.length, "line")} can't be read`} hint={ready.length ? `${bad === 1 ? "It's" : "They're"} left out. Correct ${bad === 1 ? "it" : "them"} in your file and import it again, or go on with the others.` : "Correct your file and choose it again."} flush>
              <ul className="max-h-72 divide-y divide-ad-line overflow-auto border-t border-ad-line">
                {plan.problems.slice(0, 200).map((p, i) => (
                  <li key={i} className="flex gap-3 px-4 py-2">
                    <span className="w-16 shrink-0 tabular-nums text-ad-sub">Line {p.line}</span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="font-[550]">{columnLabel(p.column)}:</span> {p.message}.
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {ready.length ? (
            <Card title="What should happen">
              <div className="grid gap-4">
                {fresh && !plan.statusGiven ? (
                  <ChoiceField
                    label="New products"
                    value={options.status}
                    onChange={(status) => setOptions({ ...options, status: status as ImportOptions["status"] })}
                    options={[
                      { value: "draft", label: "Add them as drafts", hint: "You look at them first. Customers don't see them yet." },
                      { value: "published", label: "Put them on sale straight away" },
                    ]}
                  />
                ) : null}
                {plan.newCategories.length ? (
                  <CheckField
                    label={`Add ${plan.newCategories.length === 1 ? "the missing category" : `the ${plan.newCategories.length} missing categories`}`}
                    hint={`${plan.newCategories.slice(0, 6).join(", ")}${plan.newCategories.length > 6 ? " …" : ""}`}
                    value={options.categories}
                    onChange={(on) => setOptions({ ...options, categories: on })}
                  />
                ) : null}
                {hasStock && can.stock && fresh < ready.length ? (
                  <CheckField label="Also change the stock of products that are in the shop already" hint="Only if the numbers in the file are from today. Packs sold since then would be on sale again." value={options.stock} onChange={(on) => setOptions({ ...options, stock: on })} />
                ) : null}
                <p className="text-ad-sub">Empty cells change nothing, and products or packs that aren&apos;t in the file stay as they are.</p>
              </div>
            </Card>
          ) : null}

          <Card title={[fresh ? `${pluralize(fresh, "new product")}` : "", ready.length - fresh ? `${pluralize(ready.length - fresh, "product")} to change` : ""].filter(Boolean).join(", ") || "Products"} flush>
            <div className="overflow-x-auto border-t border-ad-line">
              <table className="w-full text-left">
                <thead className="bg-ad-hover text-xs text-ad-sub">
                  <tr>
                    {["Product", "Packs", "Price", ""].map((h, i) => (
                      <th key={h || "state"} scope="col" className={cn("px-4 py-2 font-[550]", i === 2 && "text-right", i === 3 && "w-28")}>
                        {h || <span className="sr-only">What happens</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-ad-line">
                  {plan.products.slice(0, 50).map((p) => {
                    const prices = p.packs.map((v) => v.cells.price).filter(Boolean);
                    return (
                      <tr key={p.line} className="align-top">
                        <td className="px-4 py-2">
                          <span className="font-[550]">{p.title || plan.known[p.slug]?.title || p.slug}</span>
                          {p.cells.category ? <span className="block text-ad-sub">{p.cells.category}</span> : null}
                        </td>
                        <td className="px-4 py-2 text-ad-sub">{p.packs.map((v) => [v.cells.option1, v.cells.option2, v.cells.option3].filter(Boolean).join(", ") || v.cells.sku).filter(Boolean).join(" · ") || pluralize(p.packs.length, "pack")}</td>
                        <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">{prices.length && !isBad(p) ? `₹${prices[0]!.replace(/^₹\s*/, "")}${prices.length > 1 ? " …" : ""}` : ""}</td>
                        <td className="px-4 py-2">{isBad(p) ? <Badge tone="bad">Left out</Badge> : plan.known[p.slug] ? <Badge tone="info">Change</Badge> : <Badge tone="good">New</Badge>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {plan.products.length > 50 ? <p className="border-t border-ad-line px-4 py-2.5 text-ad-sub">And {pluralize(plan.products.length - 50, "more product", "more products")}.</p> : null}
          </Card>

          <Card title="Columns in your file">
            <p>{plan.used.map(columnLabel).join(", ")}</p>
            {plan.unknown.length ? <p className="mt-2 text-ad-sub">Not used, because the shop has no place for them: {plan.unknown.slice(0, 40).join(", ")}</p> : null}
          </Card>
        </Stack>
      </Page>
    );
  }

  // ------------------------------------------------------------ step 1
  return (
    <Page title="Import products" width="narrow" back={back} subtitle="Add or change many products with an Excel or CSV file.">
      <Stack>
        {error ? <Banner tone="bad" title={error} /> : null}
        <Card>
          <div {...drop} className={cn("grid justify-items-center gap-3 rounded-lg border border-dashed border-ad-edge px-4 py-10 text-center", over && "border-ad-text bg-ad-hover")}>
            <FileSpreadsheet aria-hidden className="size-8 text-ad-sub" />
            <Button variant="primary" busy={reading} onClick={() => input.current?.click()}>
              Choose a file
            </Button>
            <p className="text-ad-sub">or drop it here. You see what will happen before anything is saved.</p>
            <input
              ref={input}
              type="file"
              accept=".csv,.xlsx,.txt,.tsv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                void read(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        </Card>
        <Card
          title="How the file should look"
          actions={
            <a href="/api/admin/export/products?example=1" download className={adButton()}>
              <Download aria-hidden />
              Example file
            </a>
          }
        >
          <div className="grid gap-2">
            <p>The first line holds the headings. Below it, use one line for each pack: a product sold in 500 g and 1 kg takes two lines. Only “Name” and “Price” are needed, everything else is up to you.</p>
            <p>To change prices or details later, export your products from the list, change the file and import it again. A short list with just “SKU” and “Price” works too, and so does a product export from Shopify.</p>
          </div>
        </Card>
        <Fold title="All columns" summary="What you can write in each of them">
          <dl className="divide-y divide-ad-line">
            {SHEET_COLUMNS.map((c) => (
              <div key={c.key} className="grid gap-x-4 py-2 sm:grid-cols-[12rem_1fr]">
                <dt className="font-[550]">{c.label}</dt>
                <dd className="text-ad-sub">{c.about}</dd>
              </div>
            ))}
          </dl>
        </Fold>
      </Stack>
    </Page>
  );
}
