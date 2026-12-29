import "server-only";
import { type Db } from "@/lib/db/client";
import type { DateRange } from "./date-range";
import type { TaxBreakdown } from "@/lib/commerce/types";
import { paymentMethodLabel, refundProviderLabel } from "@/lib/orders/labels";

const PAID = ["paid", "partially_refunded", "refunded", "cod_collected"];

export const REPORTS = {
  daily: { label: "Sales by day", hint: "Paid orders, revenue and refunds for each day", group: "Sales" },
  products: { label: "Sales by product", hint: "Units, revenue and profit for every pack sold", group: "Sales" },
  categories: { label: "Sales by category", hint: "Which shelves earn the most", group: "Sales" },
  payment: { label: "Sales by payment method", hint: "Cash on delivery against online payments", group: "Sales" },
  discounts: { label: "Discounts used", hint: "What each offer cost and brought in", group: "Sales" },
  state: { label: "Sales by state", hint: "Where orders are delivered", group: "Customers" },
  city: { label: "Sales by city", hint: "Your strongest towns", group: "Customers" },
  customers: { label: "New and returning customers", hint: "First orders against repeat orders", group: "Customers" },
  tax: { label: "GST on orders", hint: "Taxable value, CGST, SGST and IGST for your accountant", group: "Finance" },
  refunds: { label: "Refunds", hint: "Every refund with its reason", group: "Finance" },
  inventory: { label: "Stock on hand", hint: "Every pack with its count and value", group: "Stock" },
} as const;

export type ReportType = keyof typeof REPORTS;
export const isReportType = (v: string): v is ReportType => v in REPORTS;

export type Report = { headers: string[]; rows: (string | number | null)[][]; /** columns that hold paise */ money: number[] };

/** Builds a report as plain rows (used by both the page and the CSV export). */
export async function loadReport(db: Db, type: ReportType, range: DateRange): Promise<Report> {
  const args = { p_from: range.from.toISOString(), p_to: range.to.toISOString() };
  switch (type) {
    case "daily": {
      const { data } = await db.rpc("report_daily_sales", args);
      return {
        headers: ["Day", "Paid orders", "Revenue", "Refunds", "Net"],
        rows: (data ?? []).map((d) => [d.day, Number(d.orders), Number(d.revenue_paise), Number(d.refunds_paise), Number(d.revenue_paise) - Number(d.refunds_paise)]),
        money: [2, 3, 4],
      };
    }
    case "products": {
      const { data } = await db.rpc("report_product_sales", args);
      return {
        headers: ["Product", "Pack", "SKU", "Units sold", "Returned", "Revenue", "Profit"],
        rows: (data ?? []).map((d) => [d.title, d.variant_title, d.sku, Number(d.units), Number(d.returned), Number(d.revenue_paise), d.profit_paise === null ? null : Number(d.profit_paise)]),
        money: [5, 6],
      };
    }
    case "categories": {
      const { data } = await db.rpc("report_category_sales", args);
      return { headers: ["Category", "Units sold", "Revenue"], rows: (data ?? []).map((d) => [d.label, Number(d.units), Number(d.revenue_paise)]), money: [2] };
    }
    case "payment":
    case "state":
    case "city": {
      const { data } = await db.rpc("report_breakdown", { ...args, p_by: type === "payment" ? "payment_method" : type });
      const list = data ?? [];
      const total = list.reduce((sum, d) => sum + Number(d.revenue_paise), 0) || 1;
      return {
        headers: [type === "payment" ? "Payment method" : type === "state" ? "State" : "City", "Paid orders", "Customers", "Revenue", "Refunded", "Share of revenue"],
        rows: list.map((d) => [
          type === "payment" ? paymentMethodLabel(d.label) : d.label,
          Number(d.orders),
          Number(d.customers),
          Number(d.revenue_paise),
          Number(d.refunded_paise),
          `${Math.round((Number(d.revenue_paise) / total) * 1000) / 10}%`,
        ]),
        money: [3, 4],
      };
    }
    case "customers": {
      const { data } = await db.rpc("report_customer_mix", args);
      return {
        headers: ["Customers", "Paid orders", "People", "Revenue"],
        rows: (data ?? []).map((d) => [d.kind === "New" ? "New (first paid order)" : "Returning (ordered before)", Number(d.orders), Number(d.customers), Number(d.revenue_paise)]),
        money: [3],
      };
    }
    case "discounts": {
      const { data } = await db.rpc("report_discount_usage", args);
      return {
        headers: ["Offer", "Code", "Paid orders", "Discount given", "Order revenue"],
        rows: (data ?? []).map((d) => [d.title, d.code || "Automatic", Number(d.uses), Number(d.discount_paise), Number(d.revenue_paise)]),
        money: [3, 4],
      };
    }
    case "tax": {
      const { data } = await db
        .from("orders")
        .select("order_number, paid_at, shipping_address, total_paise, tax_paise, tax_breakdown")
        .in("payment_status", PAID)
        .gte("paid_at", args.p_from)
        .lt("paid_at", args.p_to)
        .order("paid_at")
        .limit(20000);
      return {
        headers: ["Order", "Paid at", "Customer state", "Invoice total", "Taxable value", "CGST", "SGST", "IGST", "Total GST"],
        rows: (data ?? []).map((o) => {
          const b = (o.tax_breakdown ?? {}) as Partial<TaxBreakdown>;
          const state = (o.shipping_address as { state?: string } | null)?.state ?? "";
          return [o.order_number, o.paid_at, state, o.total_paise, b.configured ? (b.taxable_paise ?? 0) : null, b.cgst_paise ?? 0, b.sgst_paise ?? 0, b.igst_paise ?? 0, o.tax_paise];
        }),
        money: [3, 4, 5, 6, 7, 8],
      };
    }
    case "refunds": {
      const { data } = await db
        .from("refunds")
        .select("created_at, amount_paise, status, provider, reason, restocked, orders(order_number)")
        .gte("created_at", args.p_from)
        .lt("created_at", args.p_to)
        .order("created_at")
        .limit(20000);
      return {
        headers: ["Date", "Order", "Amount", "Status", "Sent by", "Reason", "Put back in stock"],
        rows: (data ?? []).map((r) => [r.created_at, r.orders?.order_number ?? "", r.amount_paise, r.status, refundProviderLabel(r.provider), r.reason, r.restocked ? "yes" : "no"]),
        money: [2],
      };
    }
    case "inventory": {
      const { data } = await db.from("product_variants").select("title, sku, stock, price_paise, cost_paise, track_stock, products(title, status)").eq("is_active", true).order("stock").limit(20000);
      return {
        headers: ["Product", "Pack", "SKU", "On hand", "Price", "Cost", "Value at price", "Status"],
        rows: (data ?? []).map((v) => [v.products?.title ?? "", v.title, v.sku, v.track_stock ? v.stock : null, v.price_paise, v.cost_paise, v.track_stock ? Math.max(0, v.stock) * v.price_paise : null, v.products?.status ?? ""]),
        money: [4, 5, 6],
      };
    }
  }
}
