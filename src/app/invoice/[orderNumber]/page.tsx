import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { TaxBreakdown } from "@/lib/commerce/types";
import { formatINRFixed } from "@/lib/money";
import { paymentMethodLabel } from "@/lib/orders/labels";
import { getOrderForViewer } from "@/lib/orders/view";
import { getAllSettings } from "@/lib/settings";
import { formatDate } from "@/lib/utils";
import { BrandMark } from "@/components/layout/brand-mark";
import { PrintButton } from "@/components/orders/print-button";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Bill", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * The bill, for reading and printing. Tax details come only from what the owner
 * entered and what was recorded on the order. Nothing is estimated here.
 */
export default async function InvoicePage({ params, searchParams }: { params: Promise<{ orderNumber: string }>; searchParams: Promise<{ token?: string }> }) {
  const [{ orderNumber }, { token }] = await Promise.all([params, searchParams]);
  const order = await getOrderForViewer(decodeURIComponent(orderNumber), token ?? null, { allowStaff: true });
  if (!order || !["paid", "partially_refunded", "refunded", "cod_collected"].includes(order.payment_status)) notFound();
  const settings = await getAllSettings();
  const { store, tax } = settings;
  const breakdown = order.tax_breakdown as TaxBreakdown;
  const isTaxInvoice = tax.gst_registered && !!tax.gstin && !!breakdown?.configured;
  const bill = order.billing_address ?? order.shipping_address;
  const ship = order.shipping_address;
  const party = (a: Record<string, string>) => [[a.line1, a.line2].filter(Boolean).join(", "), `${a.city}, ${a.state} ${a.pincode}`];
  const wide = "hidden py-2 pl-3 text-right sm:table-cell print:table-cell";

  const totals: [string, string][] = [
    ["Items", formatINRFixed(order.subtotal_paise)],
    ...(order.discount_paise > 0 ? ([[order.discount_code ? `Offer (${order.discount_code})` : "Offers", `−${formatINRFixed(order.discount_paise)}`]] as [string, string][]) : []),
    ["Delivery", formatINRFixed(order.shipping_paise)],
    ...(order.cod_fee_paise > 0 ? ([["Cash on delivery charge", formatINRFixed(order.cod_fee_paise)]] as [string, string][]) : []),
    ...(isTaxInvoice && !order.prices_include_tax ? ([["GST", formatINRFixed(order.tax_paise)]] as [string, string][]) : []),
  ];

  return (
    <div className="min-h-dvh bg-wash py-6 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-3xl justify-end gap-3 px-4">
        <a href={`/invoice/${encodeURIComponent(order.order_number)}/pdf${token ? `?token=${encodeURIComponent(token)}` : ""}`} className={buttonClass({ variant: "outline", size: "sm" })}>
          Download PDF
        </a>
        <PrintButton />
      </div>
      <main className="mx-auto max-w-3xl bg-white p-6 text-[0.92rem] leading-relaxed print:max-w-none print:p-0 sm:p-12">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <BrandMark settings={settings} />
          <div className="text-right">
            <h1 className="display-md text-3xl">{isTaxInvoice ? "Tax invoice" : "Bill"}</h1>
            <p className="font-semibold text-ink">{order.order_number}</p>
            <p>{formatDate(order.paid_at ?? order.placed_at ?? order.created_at)}</p>
          </div>
        </header>
        <section className="mt-8 grid gap-6 border-y border-line py-6 sm:grid-cols-3 print:grid-cols-3">
          <div>
            <h2 className="mb-1 text-sm font-normal text-muted">Sold by</h2>
            <p className="font-semibold text-ink">{tax.legal_name || store.legal_name || store.name}</p>
            {store.address_lines.map((l) => (
              <p key={l}>{l}</p>
            ))}
            {store.city ? <p>{[store.city, store.state, store.pincode].filter(Boolean).join(" ")}</p> : null}
            {store.email ? <p>{store.email}</p> : null}
            {store.phone ? <p>+91 {store.phone}</p> : null}
            {tax.gst_registered && tax.gstin ? <p>GSTIN {tax.gstin}</p> : null}
            {store.fssai_license ? <p>FSSAI {store.fssai_license}</p> : null}
          </div>
          <div>
            <h2 className="mb-1 text-sm font-normal text-muted">Billed to</h2>
            <p className="font-semibold text-ink">{bill.full_name}</p>
            {party(bill).map((l) => (
              <p key={l}>{l}</p>
            ))}
            <p>{order.email}</p>
            <p>{order.phone}</p>
          </div>
          <div>
            <h2 className="mb-1 text-sm font-normal text-muted">Sent to</h2>
            <p className="font-semibold text-ink">{ship.full_name}</p>
            {party(ship).map((l) => (
              <p key={l}>{l}</p>
            ))}
            {isTaxInvoice ? <p>Place of supply: {ship.state}</p> : null}
          </div>
        </section>
        <table className="mt-6 w-full border-collapse">
          <thead>
            <tr className="border-b border-ink text-left text-sm text-muted">
              <th className="py-2 font-normal">Item</th>
              {isTaxInvoice ? <th className="hidden py-2 pl-3 font-normal sm:table-cell print:table-cell">HSN</th> : null}
              <th className="py-2 pl-3 text-right font-normal">Quantity</th>
              <th className={`${wide} font-normal`}>Price</th>
              {isTaxInvoice ? <th className={`${wide} font-normal`}>GST</th> : null}
              <th className="py-2 pl-3 text-right font-normal">Amount</th>
            </tr>
          </thead>
          <tbody className="align-top tabular-nums">
            {order.items.map((item) => (
              <tr key={item.id} className="border-b border-line">
                <td className="py-2.5">
                  <span className="text-ink">{item.title}</span>
                  {item.variant_title ? <span className="text-muted">, {item.variant_title}</span> : null}
                  {item.sku ? <span className="block text-sm text-muted">{item.sku}</span> : null}
                </td>
                {isTaxInvoice ? <td className="hidden py-2.5 pl-3 sm:table-cell print:table-cell">{item.hsn_code ?? ""}</td> : null}
                <td className="py-2.5 pl-3 text-right">{item.quantity}</td>
                <td className={wide}>{formatINRFixed(item.unit_price_paise)}</td>
                {isTaxInvoice ? <td className={wide}>{item.gst_rate === null ? "" : `${item.gst_rate}%`}</td> : null}
                <td className="whitespace-nowrap py-2.5 pl-3 text-right">{formatINRFixed(item.line_total_paise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="ml-auto mt-5 w-full space-y-1.5 tabular-nums sm:max-w-xs print:max-w-xs">
          {totals.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-4 border-t border-ink pt-2 text-lg font-semibold text-ink">
            <dt>Total</dt>
            <dd>{formatINRFixed(order.total_paise)}</dd>
          </div>
          {order.refunded_paise > 0 ? (
            <div className="flex justify-between gap-4 text-muted">
              <dt>Refunded</dt>
              <dd>−{formatINRFixed(order.refunded_paise)}</dd>
            </div>
          ) : null}
        </dl>
        {isTaxInvoice ? (
          <section className="mt-6 border-t border-line pt-4">
            <h2 className="font-semibold">GST {breakdown.mode === "inclusive" ? "included in these prices" : "added to these prices"}</h2>
            <p className="tabular-nums">
              Taxable value {formatINRFixed(breakdown.taxable_paise)}.{" "}
              {breakdown.intra_state ? `CGST ${formatINRFixed(breakdown.cgst_paise)}, SGST ${formatINRFixed(breakdown.sgst_paise)}.` : `IGST ${formatINRFixed(breakdown.igst_paise)}.`}
            </p>
          </section>
        ) : null}
        <footer className="mt-8 border-t border-line pt-4 text-sm text-muted">
          <p>
            {paymentMethodLabel(order.payment_method)}
            {order.gift_card_paise > 0 && order.payment_method !== "gift_card" ? `, ${formatINRFixed(order.gift_card_paise)} from a gift card` : ""}.{" "}
            {!isTaxInvoice && order.prices_include_tax ? "Prices include all taxes." : ""}
          </p>
          {tax.invoice_footer ? <p className="mt-2 whitespace-pre-line">{tax.invoice_footer}</p> : null}
          <p className="mt-2">Made by computer, no signature needed.</p>
        </footer>
      </main>
    </div>
  );
}
