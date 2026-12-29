import Link from "next/link";
import { ExternalLink, FileText } from "lucide-react";
import type { ReactNode } from "react";
import { dayLabel } from "@/lib/commerce/delivery-slots";
import { getCatalogItems } from "@/lib/data/catalog";
import { formatINR } from "@/lib/money";
import { paymentMethodLabel, RETURN_STATUS } from "@/lib/orders/labels";
import { orderStatusLabel, returnableItems, type OrderView } from "@/lib/orders/view";
import { upiDetailsFor } from "@/lib/orders/upi-details";
import { PHOTO_SHOWN } from "@/lib/photos/address";
import { getAllSettings } from "@/lib/settings";
import { cn, formatDate, formatDateTime, titleCase } from "@/lib/utils";
import { PurchaseReport } from "@/components/layout/visits";
import { buttonClass } from "@/components/ui/button";
import { Note } from "@/components/ui/field";
import { toneVars } from "@/components/ui/plot";
import { ProductPicture } from "@/components/ui/product-picture";
import { BuyAgain } from "./buy-again";
import { CopyButton } from "./copy-button";
import { PayAgain, UpiPanel } from "./payment-panel";
import { OrderProgress } from "./progress";
import { ReturnForm } from "./return-form";
import { StatusChip } from "./status-chip";

const PAYMENT_STATE: Record<string, string> = {
  unpaid: "Not paid yet",
  paid: "Paid",
  failed: "Payment failed",
  refunded: "Refunded",
  partially_refunded: "Partly refunded",
  cod_pending: "To pay on delivery",
  cod_collected: "Paid on delivery",
};

const SHIPMENT_STATE: Record<string, string> = {
  created: "Getting ready",
  ready: "Getting ready",
  shipped: "Sent",
  in_transit: "On its way",
  out_for_delivery: "Out for delivery today",
  delivered: "Delivered",
  returned: "Sent back to us",
  rto: "Sent back to us",
  lost: "Lost by the courier",
};

function Block({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("border-t border-line py-6", className)}>
      <h2 className="narrow mb-2 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

const Row = ({ label, value, tone }: { label: string; value: string; tone?: string }) => (
  <div className={cn("flex justify-between gap-4", tone)}>
    <dt>{label}</dt>
    <dd className="tabular-nums">{value}</dd>
  </div>
);

/** Everything about one order, for the person who placed it. */
export async function OrderDetail({ order, token, isNew, payment }: { order: OrderView; token: string | null; /** Just placed: say thank you first. */ isNew: boolean; /** What the payment page said on the way back. */ payment?: string }) {
  const [settings, catalog, upi] = await Promise.all([getAllSettings(), getCatalogItems([...new Set(order.items.flatMap((i) => i.product_id ?? []))]), upiDetailsFor(order)]);
  const products = new Map(catalog.map((p) => [p.id, p]));
  const status = orderStatusLabel(order);
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  const due = order.total_paise - order.gift_card_paise;
  const waiting = order.status === "pending_payment";
  // eslint-disable-next-line react-hooks/purity -- rendered once, on the server, for this request
  const inTime = !order.reservation_expires_at || new Date(order.reservation_expires_at).getTime() > Date.now();
  const billReady = ["paid", "partially_refunded", "refunded", "cod_collected"].includes(order.payment_status);
  const firstName = order.customer_name.trim().split(/\s+/)[0];
  const returnable = returnableItems(order, settings.returns, new Set(catalog.filter((p) => p.perishable).map((p) => p.id)));
  const ship = order.shipping_address;
  const placed = order.status === "placed";

  return (
    <div className="wrap-site pb-4 pt-8 lg:pt-12">
      {isNew && placed ? <PurchaseReport orderNumber={order.order_number} valuePaise={order.total_paise} /> : null}
      <header className="max-w-3xl">
        <h1 className="display text-[2.6rem] sm:text-6xl">{isNew && placed ? `Thank you, ${firstName}` : waiting ? "Your order is waiting for payment" : `Order ${order.order_number}`}</h1>
        <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-muted">
          <StatusChip status={status} />
          {isNew || waiting ? <strong className="font-semibold text-ink">{order.order_number}</strong> : null}
          <span>Placed {formatDateTime(order.placed_at ?? order.created_at)}</span>
        </p>
        {isNew && placed ? <p className="mt-4 text-lg">Your order is in. We&apos;ll write to {order.email} when it&apos;s on its way.</p> : null}
      </header>

      {waiting ? (
        <section className="box mt-8 max-w-3xl border border-line-strong p-5 sm:p-7">
          {order.payment_method === "upi_manual" ? (
            order.payment_reference ? (
              <Note tone="info">
                Thank you. We&apos;re checking your UPI payment with reference {order.payment_reference}, and we&apos;ll write to you as soon as we see it.
              </Note>
            ) : upi && inTime ? (
              <UpiPanel orderNumber={order.order_number} token={token} upi={upi} />
            ) : (
              <p>The time to pay for this order has run out. Already paid? Please contact us with your UPI reference.</p>
            )
          ) : inTime ? (
            <>
              <p className="mb-4 text-ink">
                {payment === "failed"
                  ? "The payment didn't go through, and you have not been charged."
                  : payment === "unavailable"
                    ? "The payment window didn't open. You have not been charged."
                    : payment === "pending"
                      ? "We're waiting for your bank to answer. If you have paid, this page changes by itself in a moment."
                      : "Your items are kept for you for a short while."}
              </p>
              <PayAgain orderNumber={order.order_number} token={token} duePaise={due} online={["razorpay", "phonepe"].includes(order.payment_method)} />
            </>
          ) : (
            <p>The time to pay for this order has run out. Your basket is still there, so you can order again.</p>
          )}
        </section>
      ) : null}

      {order.status === "cancelled" ? (
        <Note tone="bad" className="mt-8 max-w-3xl">
          This order was cancelled{order.cancelled_at ? ` on ${formatDate(order.cancelled_at)}` : ""}.{order.cancel_reason ? ` ${order.cancel_reason}.` : ""}
          {billReady && order.payment_method !== "cod" ? " Your money goes back the way you paid. Banks can take a few working days to show it." : ""}
        </Note>
      ) : null}

      {placed ? (
        <div className="mt-10 max-w-3xl">
          <OrderProgress fulfillment={order.fulfillment_status} />
          {order.delivery_date && !["delivered", "returned"].includes(order.fulfillment_status) ? (
            <p className="mt-5 text-lg">
              Arrives <strong className="font-semibold text-ink">{dayLabel(order.delivery_date)}</strong>
              {order.delivery_slot ? `, ${order.delivery_slot}` : ""}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-10 grid gap-x-16 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div>
          {order.shipments.map((s) => (
            <section key={s.id} className="box mb-4 border border-line p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="narrow text-lg font-bold">{SHIPMENT_STATE[s.status] ?? titleCase(s.status)}</h2>
                  <p className="text-[0.95rem] text-muted">{[s.carrier, s.tracking_number].filter(Boolean).join(", ") || "Sent by us"}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {s.tracking_number ? <CopyButton value={s.tracking_number} label="Copy number" size="sm" /> : null}
                  {s.tracking_url ? (
                    <a href={s.tracking_url} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: "ink", size: "sm" })}>
                      Track parcel <ExternalLink aria-hidden className="size-4" />
                    </a>
                  ) : null}
                </div>
              </div>
              {s.shipment_events.length ? (
                <ol className="mt-4 space-y-2 border-t border-line pt-4 text-[0.95rem]">
                  {s.shipment_events.slice(0, 8).map((e) => (
                    <li key={e.id} className="flex gap-4">
                      <span className="w-36 shrink-0 text-muted">{formatDateTime(e.occurred_at)}</span>
                      <span>
                        {e.description || SHIPMENT_STATE[e.status] || titleCase(e.status)}
                        {e.location ? <span className="text-muted">, {e.location}</span> : null}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
            </section>
          ))}

          <ul className="divide-y divide-line border-t border-line">
            {order.items.map((item) => {
              const product = item.product_id ? products.get(item.product_id) : undefined;
              const picture = product?.image ?? (item.image_url ? { url: item.image_url, alt: "", kind: "photo" as const } : null);
              return (
                <li key={item.id} className="flex gap-4 py-4">
                  <span className="box block size-20 shrink-0 overflow-hidden bg-(--tint)" style={toneVars(product?.tone ?? "leaf")}>
                    <ProductPicture image={picture ? { ...picture, alt: "" } : null} title={item.title} sizes={PHOTO_SHOWN.thumb} pad="p-1.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    {product ? (
                      <Link href={`/products/${product.slug}`} className="font-semibold text-ink underline-offset-4 hover:underline">
                        {item.title}
                      </Link>
                    ) : (
                      <p className="font-semibold text-ink">{item.title}</p>
                    )}
                    <p className="text-[0.95rem] text-muted">
                      {item.variant_title ? `${item.variant_title}, ` : ""}
                      {formatINR(item.unit_price_paise)} × {item.quantity}
                    </p>
                    {item.returned_quantity > 0 ? <p className="text-sm text-muted">{item.returned_quantity} returned</p> : null}
                    {product && settings.reviews.enabled && order.fulfillment_status === "delivered" ? (
                      <Link href={`/products/${product.slug}#write-review`} className="mt-1 inline-block text-[0.95rem] font-semibold text-leaf underline-offset-4 hover:underline">
                        Write a review
                      </Link>
                    ) : null}
                  </div>
                  <p className="narrow font-semibold tabular-nums text-ink">{formatINR(item.line_total_paise)}</p>
                </li>
              );
            })}
          </ul>

          {placed || order.status === "cancelled" || order.status === "expired" ? (
            <div className="border-t border-line py-6">
              <BuyAgain items={order.items.flatMap((i) => (i.variant_id ? [{ variantId: i.variant_id, quantity: i.quantity }] : []))} />
            </div>
          ) : null}

          {returnable.length || order.returns.length ? (
            <Block title="Returns">
              {order.returns.map((r) => (
                <div key={r.id} className="mb-4">
                  <p>
                    <strong className="font-semibold text-ink">{RETURN_STATUS[r.status] ?? titleCase(r.status)}</strong>
                    <span className="text-muted">
                      , asked {formatDate(r.created_at)}, {r.reason.toLowerCase()}
                    </span>
                  </p>
                  {r.reply ? <p className="mt-1">{r.reply}</p> : null}
                </div>
              ))}
              {returnable.length ? (
                <ReturnForm
                  orderNumber={order.order_number}
                  token={token}
                  reasons={settings.returns.reasons}
                  items={returnable.map((r) => ({ id: r.item.id, title: r.item.title, variant: r.item.variant_title, max: r.max, until: formatDate(r.until) }))}
                />
              ) : null}
            </Block>
          ) : null}

          {order.events.length ? (
            <Block title="What happened">
              <ol className="space-y-2.5">
                {[...order.events].reverse().map((e) => (
                  <li key={e.id} className="flex flex-col gap-x-5 sm:flex-row">
                    <span className="w-44 shrink-0 text-muted">{formatDateTime(e.created_at)}</span>
                    <span className={e.type === "cancelled" || e.type === "payment_failed" ? "font-semibold text-danger" : undefined}>{e.message}</span>
                  </li>
                ))}
              </ol>
            </Block>
          ) : null}
        </div>

        <aside>
          <Block title="What it cost">
            <dl className="space-y-1.5">
              <Row label="Items" value={formatINR(order.subtotal_paise)} />
              {order.discount_paise > 0 ? <Row label={order.discount_code ? `Offer (${order.discount_code})` : "Offers"} value={`−${formatINR(order.discount_paise)}`} tone="text-good" /> : null}
              <Row label="Delivery" value={order.shipping_paise === 0 ? "Free" : formatINR(order.shipping_paise)} />
              {order.cod_fee_paise > 0 ? <Row label="Cash on delivery charge" value={formatINR(order.cod_fee_paise)} /> : null}
              {order.tax_paise > 0 && !order.prices_include_tax ? <Row label="GST" value={formatINR(order.tax_paise)} /> : null}
              <div className="flex items-baseline justify-between border-t border-line pt-2.5 text-ink">
                <dt className="font-semibold">Total</dt>
                <dd className="narrow text-2xl font-bold tabular-nums">{formatINR(order.total_paise)}</dd>
              </div>
              {order.gift_card_paise > 0 ? <Row label="Paid with a gift card" value={formatINR(order.gift_card_paise)} /> : null}
              {order.gift_card_paise > 0 && due > 0 ? <Row label="The rest" value={formatINR(due)} /> : null}
              {order.refunded_paise > 0 ? <Row label="Refunded" value={formatINR(order.refunded_paise)} /> : null}
            </dl>
            <p className="mt-3 text-muted">
              {paymentMethodLabel(order.payment_method)}. {PAYMENT_STATE[order.payment_status] ?? titleCase(order.payment_status)}
              {order.paid_at ? `, ${formatDate(order.paid_at)}` : ""}.
            </p>
            {billReady ? (
              <a href={`/invoice/${order.order_number}${query}`} target="_blank" rel="noopener" className="mt-3 inline-flex min-h-11 items-center gap-2 font-semibold text-leaf underline-offset-4 hover:underline">
                <FileText aria-hidden className="size-4" /> See the bill
              </a>
            ) : null}
          </Block>
          <Block title="Where it goes">
            <address className="not-italic">
              <span className="block font-semibold text-ink">{ship.full_name}</span>
              {[ship.line1, ship.line2].filter(Boolean).join(", ")}
              <br />
              {ship.landmark ? (
                <>
                  Near {ship.landmark}
                  <br />
                </>
              ) : null}
              {ship.city}, {ship.state} {ship.pincode}
              <br />
              {ship.phone}
            </address>
            {order.customer_note ? <p className="mt-3 text-muted">Note: {order.customer_note}</p> : null}
          </Block>
          <Block title="Something not right?">
            <p>
              <Link href={`/contact?order=${encodeURIComponent(order.order_number)}`} className="font-semibold text-leaf underline underline-offset-4">
                Write to us
              </Link>
              {settings.store.phone ? (
                <>
                  {" "}
                  or call{" "}
                  <a href={`tel:+91${settings.store.phone}`} className="font-semibold text-leaf underline underline-offset-4">
                    {settings.store.phone}
                  </a>
                </>
              ) : null}{" "}
              and mention {order.order_number}.
            </p>
          </Block>
          {!order.user_id && placed ? (
            <Block title="Keep all your orders in one place">
              <p>
                <Link href={`/register?email=${encodeURIComponent(order.email)}`} className="font-semibold text-leaf underline underline-offset-4">
                  Make an account
                </Link>{" "}
                with {order.email} and this order will be in it.
              </p>
            </Block>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
