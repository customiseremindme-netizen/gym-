import "server-only";
import type { Permission } from "@/lib/auth/permissions";
import type { TaxBreakdown } from "@/lib/commerce/types";
import type { Db } from "@/lib/db/client";
import { paymentMethodLabel, refundProviderLabel } from "@/lib/orders/labels";
import type { DateRange } from "./date-range";
import type { Visits } from "./overview";

const PAID = ["paid", "partially_refunded", "refunded", "cod_collected"];

type Info = { label: string; hint: string; group: string; /** Reads more than the figures, so it also needs this permission. */ needs?: Permission; /** Shows how things are now, whatever the dates. */ now?: true };

export const REPORTS = {
  daily: { label: "Sales by day", hint: "Orders, sales and refunds for each day", group: "Sales" },
  products: { label: "Sales by product", hint: "Units, sales and profit for every pack sold", group: "Sales" },
  categories: { label: "Sales by category", hint: "Which shelves earn the most", group: "Sales" },
  payment: { label: "Sales by payment method", hint: "Cash on delivery against online payments", group: "Sales" },
  discounts: { label: "Discounts used", hint: "What each offer cost and brought in", group: "Sales" },
  customers: { label: "New and returning customers", hint: "First orders against repeat orders", group: "Customers" },
  state: { label: "Sales by state", hint: "Where orders are delivered", group: "Customers" },
  city: { label: "Sales by city", hint: "Your strongest towns", group: "Customers" },
  sources: { label: "Visits by source", hint: "Google, Instagram, WhatsApp and the rest, with the orders they brought", group: "Visitors" },
  landing: { label: "Visits by first page", hint: "Where people enter your shop", group: "Visitors" },
  pages: { label: "Pages viewed", hint: "What people look at most", group: "Visitors" },
  searches: { label: "Searches in the shop", hint: "What people type, and what they don't find", group: "Visitors" },
  tax: { label: "GST on paid orders", hint: "Taxable value, CGST, SGST and IGST for your accountant", group: "Finance", needs: "orders.read" },
  refunds: { label: "Refunds", hint: "Every refund with its reason", group: "Finance", needs: "orders.read" },
  inventory: { label: "Stock on hand", hint: "Every pack with its count and value today", group: "Stock", needs: "inventory.read", now: true },
} as const satisfies Record<string, Info>;

export type ReportType = keyof typeof REPORTS;
export const isReportType = (v: string | null | undefined): v is ReportType => !!v && Object.hasOwn(REPORTS, v);
export const reportInfo = (type: ReportType): Info => REPORTS[type];
export const mayRead = (type: ReportType, permissions: ReadonlySet<Permission>) => permissions.has("reports.view") && (!reportInfo(type).needs || permissions.has(reportInfo(type).needs!));

type Kind = "text" | "day" | "time" | "count" | "money" | "percent";
export type ReportColumn = { label: string; kind: Kind; /** The figures of this column can be added up. */ sum?: true };
export type ReportCell = string | number | null;
/** A report as plain rows, for the page and for the spreadsheet. Money is in paise. */
export type Report = {
  columns: ReportColumn[];
  rows: ReportCell[][];
  /** Column with the figure worth drawing, against the first column. */
  chart?: number;
  /** Where a row leads. */
  hrefs?: (string | null)[];
};

const text = (label: string): ReportColumn => ({ label, kind: "text" });
const count = (label: string, sum = true): ReportColumn => ({ label, kind: "count", ...(sum ? { sum: true as const } : {}) });
const money = (label: string, sum = true): ReportColumn => ({ label, kind: "money", ...(sum ? { sum: true as const } : {}) });
const percent = (label: string): ReportColumn => ({ label, kind: "percent" });
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

/** A failed query must never look like a quiet month. */
function ok<T>(answer: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (answer.error || answer.data === null || answer.data === undefined) throw new Error(answer.error?.message ?? "The report came back empty");
  return answer.data;
}

export async function loadReport(db: Db, type: ReportType, range: DateRange): Promise<Report> {
  const args = { p_from: range.from.toISOString(), p_to: range.to.toISOString() };
  const visits = async () => ok(await db.rpc("report_visits", { p_from_day: range.fromStr, p_to_day: range.toStr })) as unknown as Visits;
  switch (type) {
    case "daily": {
      const days = ok(await db.rpc("report_daily_sales", args));
      return {
        columns: [{ label: "Day", kind: "day" }, count("Orders"), money("Sales"), money("Refunds"), money("Sales after refunds")],
        rows: days.map((d) => [d.day, d.orders, d.revenue_paise, d.refunds_paise, d.revenue_paise - d.refunds_paise]),
        chart: 4,
      };
    }
    case "products": {
      const list = ok(await db.rpc("report_product_sales", args));
      return {
        columns: [text("Product"), text("Pack"), text("SKU"), count("Units sold"), count("Returned"), money("Sales"), money("Profit")],
        rows: list.map((d) => [d.title, d.variant_title, d.sku, d.units, d.returned, d.revenue_paise, d.profit_paise]),
        hrefs: list.map((d) => (d.product_id ? `/admin/products/${d.product_id}` : null)),
        chart: 5,
      };
    }
    case "categories": {
      const list = ok(await db.rpc("report_category_sales", args));
      const total = list.reduce((sum, d) => sum + d.revenue_paise, 0);
      return { columns: [text("Category"), count("Units sold"), money("Sales"), percent("Share of sales")], rows: list.map((d) => [d.label, d.units, d.revenue_paise, share(d.revenue_paise, total)]), chart: 2 };
    }
    case "payment":
    case "state":
    case "city": {
      const list = ok(await db.rpc("report_breakdown", { ...args, p_by: type === "payment" ? "payment_method" : type }));
      const total = list.reduce((sum, d) => sum + d.revenue_paise, 0);
      return {
        // One person can appear in two rows, so the people are not added up.
        columns: [text(type === "payment" ? "Payment method" : type === "state" ? "State" : "City"), count("Orders"), count("Customers", false), money("Sales"), money("Refunded"), percent("Share of sales")],
        rows: list.map((d) => [type === "payment" ? paymentMethodLabel(d.label) : d.label, d.orders, d.customers, d.revenue_paise, d.refunded_paise, share(d.revenue_paise, total)]),
        chart: 3,
      };
    }
    case "customers": {
      const list = ok(await db.rpc("report_customer_mix", args));
      const total = list.reduce((sum, d) => sum + d.revenue_paise, 0);
      return {
        columns: [text("Customers"), count("Orders"), count("People"), money("Sales"), percent("Share of sales")],
        rows: list.map((d) => [d.kind === "New" ? "New, ordering for the first time" : "Returning, ordered before", d.orders, d.customers, d.revenue_paise, share(d.revenue_paise, total)]),
        chart: 3,
      };
    }
    case "discounts": {
      const list = ok(await db.rpc("report_discount_usage", args));
      return {
        // An order can use two offers, so its sales would count twice in a sum.
        columns: [text("Offer"), text("Code"), count("Orders", false), money("Discount given"), money("Sales with it", false)],
        rows: list.map((d) => [d.title, d.code || "Automatic", d.uses, d.discount_paise, d.revenue_paise]),
        chart: 3,
      };
    }
    case "sources":
    case "landing": {
      const v = await visits();
      const list = type === "sources" ? v.sources : v.landing;
      return { columns: [text(type === "sources" ? "Came from" : "First page"), count("Visits"), count("Ordered"), percent("Visits that ordered")], rows: list.map((d) => [d.label, d.sessions, d.ordered, share(d.ordered, d.sessions)]), chart: 1 };
    }
    case "pages": {
      const { pages } = await visits();
      return { columns: [text("Page"), count("Views")], rows: pages.map((d) => [d.label, d.views]), chart: 1 };
    }
    case "searches": {
      const { searches } = await visits();
      return { columns: [text("Searched for"), count("Searches"), count("Products found", false)], rows: searches.map((d) => [d.label, d.searches, d.results]), chart: 1 };
    }
    case "tax": {
      const list = ok(
        await db
          .from("orders")
          .select("id, order_number, paid_at, shipping_address, total_paise, tax_paise, tax_breakdown")
          .in("payment_status", PAID)
          .gte("paid_at", args.p_from)
          .lt("paid_at", args.p_to)
          .order("paid_at")
          .limit(20000),
      );
      return {
        columns: [text("Order"), { label: "Paid on", kind: "time" }, text("Customer state"), money("Invoice total"), money("Taxable value"), money("CGST"), money("SGST"), money("IGST"), money("Total GST")],
        rows: list.map((o) => {
          const b = (o.tax_breakdown ?? {}) as Partial<TaxBreakdown>;
          const state = (o.shipping_address as { state?: string } | null)?.state ?? "";
          return [o.order_number, o.paid_at, state, o.total_paise, b.configured ? (b.taxable_paise ?? 0) : null, b.cgst_paise ?? 0, b.sgst_paise ?? 0, b.igst_paise ?? 0, o.tax_paise];
        }),
        hrefs: list.map((o) => `/admin/orders/${o.id}`),
      };
    }
    case "refunds": {
      const list = ok(
        await db
          .from("refunds")
          .select("created_at, amount_paise, status, provider, reason, restocked, order_id, orders(order_number)")
          .gte("created_at", args.p_from)
          .lt("created_at", args.p_to)
          .order("created_at", { ascending: false })
          .limit(20000),
      );
      return {
        columns: [text("Order"), { label: "Refunded on", kind: "time" }, money("Amount"), text("State"), text("Sent by"), text("Reason"), text("Back in stock")],
        rows: list.map((r) => [
          r.orders?.order_number ?? "",
          r.created_at,
          r.amount_paise,
          { processed: "Sent", pending: "On its way", failed: "Failed" }[r.status] ?? r.status,
          refundProviderLabel(r.provider),
          r.reason,
          r.restocked ? "Yes" : "No",
        ]),
        hrefs: list.map((r) => (r.order_id ? `/admin/orders/${r.order_id}` : null)),
      };
    }
    case "inventory": {
      const list = ok(await db.from("product_variants").select("title, sku, stock, price_paise, cost_paise, track_stock, product_id, products(title, status)").eq("is_active", true).order("stock").limit(20000));
      return {
        columns: [text("Product"), text("Pack"), text("SKU"), count("On hand"), money("Price", false), money("Cost", false), money("Value at price"), text("Shop")],
        rows: list.map((v) => [
          v.products?.title ?? "",
          v.title,
          v.sku,
          v.track_stock ? v.stock : null,
          v.price_paise,
          v.cost_paise,
          v.track_stock ? Math.max(0, v.stock) * v.price_paise : null,
          v.products?.status === "published" ? "In the shop" : v.products?.status === "archived" ? "Archived" : "Hidden",
        ]),
        hrefs: list.map((v) => `/admin/products/${v.product_id}`),
      };
    }
  }
}

/** What the address says when the report is sorted by a column: the first click, then the second. */
export const reportSort = (column: ReportColumn, i: number): [string, string] => (column.kind === "text" ? [`${i}`, `${i}-za`] : [`${i}-desc`, `${i}`]);

export function sortReport(report: Report, sort: string | null | undefined): Report {
  const match = /^(\d{1,2})(-desc|-za)?$/.exec(sort ?? "");
  const column = match ? report.columns[Number(match[1])] : undefined;
  if (!match || !column) return report;
  const at = Number(match[1]);
  const way = match[2] ? -1 : 1;
  const order = report.rows.map((_, i) => i);
  order.sort((a, b) => {
    const [x, y] = [report.rows[a]![at] ?? null, report.rows[b]![at] ?? null];
    // Empty cells stay at the end, whichever way it is sorted.
    if (x === null || y === null) return x === y ? a - b : x === null ? 1 : -1;
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en-IN", { numeric: true })) * way || a - b;
  });
  return { ...report, rows: order.map((i) => report.rows[i]!), hrefs: report.hrefs && order.map((i) => report.hrefs![i] ?? null) };
}

/** Sums of the columns that can be added up. A column without a single figure (no cost prices, for example) stays null. */
export const reportTotals = (report: Report) =>
  report.columns.flatMap((c, i) => {
    if (!c.sum) return [];
    const figures = report.rows.map((r) => r[i]).filter((v): v is number => typeof v === "number");
    return [{ ...c, value: figures.length ? figures.reduce((sum, v) => sum + v, 0) : null }];
  });
