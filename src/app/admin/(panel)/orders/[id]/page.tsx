import type { Metadata } from "next";
import { MapPin, PackageCheck } from "lucide-react";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { setStepAction, solveAttentionAction } from "@/app/admin/_actions/orders";
import { OrderActions } from "@/components/admin/orders/order-actions";
import { PayActions } from "@/components/admin/orders/pay-actions";
import { EditContact, NoteBox, OrderNotes, WhatsAppButton } from "@/components/admin/orders/people";
import { ReturnActions } from "@/components/admin/orders/returns";
import { ParcelActions, SendActions } from "@/components/admin/orders/send";
import { Timeline } from "@/components/admin/orders/timeline";
import { ActionButton } from "@/components/admin/ui/action-button";
import { Badge, FulfilmentBadge, ParcelBadge, PaymentBadge, ReturnBadge } from "@/components/admin/ui/badge";
import { TextLink } from "@/components/admin/ui/button";
import { CopySign } from "@/components/admin/ui/copy";
import { Banner, Card, CardBand, Columns, Page, Stack } from "@/components/admin/ui/page";
import { Thumb } from "@/components/admin/ui/thumb";
import { addressLines, toPickAddress } from "@/lib/admin/address";
import { whenInText, whenText } from "@/lib/admin/format";
import { knownOrderTags, loadOrder, type OrderFull } from "@/lib/admin/orders";
import { requireStaffPage } from "@/lib/auth/session";
import { dayLabel } from "@/lib/commerce/delivery-slots";
import { availablePaymentMethods } from "@/lib/commerce/payment-methods";
import type { AppliedDiscount, TaxBreakdown } from "@/lib/commerce/types";
import { formatINR } from "@/lib/money";
import { whyNoMail } from "@/lib/notifications/reach";
import { hasEmail } from "@/lib/orders/contact";
import { paymentMethodLabel, refundProviderLabel } from "@/lib/orders/labels";
import { piecesValue, refundRoomOf } from "@/lib/orders/refund-room";
import { getAllSettings } from "@/lib/settings";
import { isShiprocketConfigured } from "@/lib/shipping/shiprocket";
import { getRequestSiteUrl } from "@/lib/site-url";
import { cn, pluralize } from "@/lib/utils";
import { orderWhatsAppTemplates } from "@/lib/whatsapp-templates";

type Props = { params: Promise<{ id: string }> };

const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireStaffPage("orders.read");
  const { id } = await params;
  const full = isId(id) ? await loadOrder(id) : null;
  return { title: full ? full.order.order_number : "Order" };
}

const PAID = ["paid", "partially_refunded", "refunded", "cod_collected"];

function Lines({ items }: { items: { id: string; title: string; variant: string | null; sku?: string | null; image: string | null; quantity: number; pricePaise?: number }[] }) {
  return (
    <ul className="border-t border-ad-line">
      {items.map((i) => (
        <li key={i.id} className="flex items-center gap-3 border-b border-ad-line px-4 py-2.5 last:border-0">
          <Thumb url={i.image} name={i.title} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{i.title}</span>
            <span className="block break-words text-ad-sub">{[i.variant, i.sku].filter(Boolean).join(", ")}</span>
          </span>
          {i.pricePaise !== undefined ? (
            <>
              <span className="shrink-0 whitespace-nowrap tabular-nums text-ad-sub">
                {formatINR(i.pricePaise)} × <span className={cn("text-ad-text", i.quantity > 1 && "font-semibold")}>{i.quantity}</span>
              </span>
              <span className="w-18 shrink-0 text-right tabular-nums max-sm:hidden">{formatINR(i.pricePaise * i.quantity)}</span>
            </>
          ) : (
            <span className="shrink-0 tabular-nums text-ad-sub">
              × <span className={cn("text-ad-text", i.quantity > 1 && "font-semibold")}>{i.quantity}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Sum({ label, note, value, strong }: { label: string; note?: ReactNode; value: string; strong?: boolean }) {
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 sm:grid-cols-[9rem_minmax(0,1fr)_auto]", strong && "font-semibold")}>
      <dt>{label}</dt>
      <dd className="min-w-0 break-words text-ad-sub max-sm:order-3 max-sm:col-span-2">{note}</dd>
      <dd className="text-right tabular-nums">{value}</dd>
    </div>
  );
}

/** The tax inside the total, in words. */
function gstNote(tax: TaxBreakdown | null): string {
  if (!tax?.configured) return "";
  return tax.intra_state ? `CGST ${formatINR(tax.cgst_paise)}, SGST ${formatINR(tax.sgst_paise)}` : `IGST ${formatINR(tax.igst_paise)}`;
}

function Address({ lines, phone }: { lines: string[]; phone?: string }) {
  return (
    <address className="not-italic">
      {lines.map((l) => (
        <span key={l} className="block break-words">
          {l}
        </span>
      ))}
      {phone ? <span className="block">{phone}</span> : null}
    </address>
  );
}

export default async function OrderPage({ params }: Props) {
  const { access } = await requireStaffPage("orders.read");
  const { id } = await params;
  const full = isId(id) ? await loadOrder(id) : null;
  if (!full) notFound();
  const { order, items, refunds, parcels, timeline, returns } = full;
  // Tries at paying online. Cash and gift cards have none.
  const attempts = full.payments.filter((p) => ["razorpay", "phonepe", "upi_manual"].includes(p.provider));
  const can = { write: access.permissions.has("orders.write"), refund: access.permissions.has("orders.refund"), cancel: access.permissions.has("orders.cancel") };
  const [settings, siteUrl, tags, methods] = await Promise.all([getAllSettings(), getRequestSiteUrl(), knownOrderTags(), availablePaymentMethods()]);

  const mail = hasEmail(order.email) ? order.email : null;
  const noMail = whyNoMail(order.email);
  const placed = order.status === "placed";
  const waiting = order.status === "pending_payment";
  const cancelled = order.status === "cancelled";
  const paid = ["paid", "partially_refunded", "cod_collected"].includes(order.payment_status);
  const room = refundRoomOf(order, refunds);
  const provider = order.payment_method === "razorpay" ? ("Razorpay" as const) : order.payment_method === "phonepe" ? ("PhonePe" as const) : null;
  const duePaise = order.total_paise - order.gift_card_paise;
  const pieces = items.reduce((sum, i) => sum + i.quantity, 0);
  const toSend = items.map((i) => ({ ...i, left: i.quantity - i.shipped_quantity })).filter((i) => i.left > 0);
  const couriers = settings.shipping.couriers.filter((c) => c.active).map((c) => ({ name: c.name, link: c.tracking_url }));
  const shipping = toPickAddress(order.shipping_address);
  const billing = toPickAddress(order.billing_address);
  const otherBilling = !!order.billing_address && JSON.stringify(billing) !== JSON.stringify(shipping);
  const discounts = (order.discounts as AppliedDiscount[] | null) ?? [];
  const latest = parcels.filter((p) => p.status !== "cancelled").at(-1);
  const drafts = orderWhatsAppTemplates({ order, shipment: latest, siteUrl, storeName: settings.store.name, upiId: settings.checkout.upi_id, returns: settings.returns });
  const mails = [
    { value: "order_placed", label: "Order confirmation", when: placed },
    { value: "payment_confirmed", label: "Payment confirmation", when: placed && paid },
    { value: "order_shipped", label: "It's on its way, with tracking", when: parcels.some((p) => ["shipped", "in_transit", "out_for_delivery", "delivered"].includes(p.status)) || order.fulfillment_status === "shipped" },
    { value: "order_delivered", label: "It was delivered", when: order.fulfillment_status === "delivered" },
    { value: "refund_issued", label: "Refund", when: refunds.length > 0 },
    { value: "order_cancelled", label: "Cancellation", when: cancelled },
    { value: "invoice", label: "Invoice", when: PAID.includes(order.payment_status) },
  ].filter((m) => m.when);

  const from = order.source === "admin" ? `made by ${full.madeBy ?? "your team"}` : "from the online shop";
  return (
    <Page
      title={order.order_number}
      back={{ href: "/admin/orders", label: "orders" }}
      badges={
        <>
          <PaymentBadge status={order.payment_status} orderStatus={order.status} />
          {placed ? <FulfilmentBadge status={order.fulfillment_status} /> : cancelled ? <Badge>Cancelled</Badge> : null}
          {order.archived_at ? <Badge>Archived</Badge> : null}
        </>
      }
      subtitle={`${whenText(order.placed_at ?? order.created_at)}, ${from}`}
      actions={
        <OrderActions
          order={{
            id: order.id,
            number: order.order_number,
            noMail,
            provider,
            archived: !!order.archived_at,
            cancelled,
            open: placed || waiting,
            invoice: PAID.includes(order.payment_status),
            paid,
            nothingSent: items.every((i) => i.shipped_quantity === 0),
            room,
            mails: mails.map(({ value, label }) => ({ value, label })),
            newer: full.newer,
            older: full.older,
            can,
          }}
        />
      }
    >
      <Stack>
        {order.needs_attention ? (
          <Banner tone="bad" title="This order needs a look" action={can.write ? <ActionButton action={solveAttentionAction.bind(null, order.id)}>Mark as solved</ActionButton> : null}>
            {order.attention_reason ?? "Please check this order."}
          </Banner>
        ) : null}
        {waiting ? (
          <Banner tone="warn" title="Not paid yet">
            {order.payment_method === "upi_manual"
              ? "The customer was asked to pay to your UPI ID. Check your UPI app, then confirm the payment below."
              : order.source === "admin"
                ? "Send the customer a link to pay, or mark the order as paid when the money has arrived."
                : "The customer started an online payment and didn't finish it yet."}
            {order.reservation_expires_at ? ` The items are kept for this order until ${whenInText(order.reservation_expires_at)}.` : ""}
          </Banner>
        ) : null}
        {order.status === "expired" || order.status === "payment_failed" ? (
          <Banner title={order.status === "expired" ? "The customer didn't pay in time" : "The payment failed"}>The items went back in stock, and nothing has to be sent.</Banner>
        ) : null}
        {cancelled ? (
          <Banner tone={room.left > 0 && paid ? "warn" : "info"} title={`Cancelled ${whenInText(order.cancelled_at)}`}>
            {order.cancel_reason}
            {room.left > 0 && paid ? ` ${formatINR(room.left)} was not refunded yet.` : ""}
          </Banner>
        ) : null}
        <Columns aside={<Aside full={full} canWrite={can.write} mail={mail} shipping={shipping} billing={otherBilling ? billing : null} drafts={drafts} tags={tags} />}>
          {toSend.length && !cancelled ? (
            <Card flush title={placed ? `To send (${toSend.reduce((s, i) => s + i.left, 0)})` : `Items (${pieces})`} hint={[order.shipping_method, order.delivery_date ? `${dayLabel(order.delivery_date)}${order.delivery_slot ? `, ${order.delivery_slot}` : ""}` : ""].filter(Boolean).join(". ")}>
              <Lines items={toSend.map((i) => ({ id: i.id, title: i.title, variant: i.variant_title, sku: i.sku, image: i.image_url, quantity: i.left, pricePaise: i.unit_price_paise }))} />
              {placed && can.write ? (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ad-line px-4 py-3">
                  <SendActions
                    orderId={order.id}
                    step={order.fulfillment_status}
                    items={toSend.map((i) => ({ id: i.id, title: i.title, variant: i.variant_title, sku: i.sku, image: i.image_url, left: i.left }))}
                    couriers={couriers}
                    shiprocket={isShiprocketConfigured()}
                    noMail={noMail}
                  />
                </div>
              ) : null}
            </Card>
          ) : cancelled ? (
            <Card flush title={`Items (${pieces})`}>
              <Lines items={items.map((i) => ({ id: i.id, title: i.title, variant: i.variant_title, sku: i.sku, image: i.image_url, quantity: i.quantity, pricePaise: i.unit_price_paise }))} />
            </Card>
          ) : null}

          {parcels.map((p, n) => (
            <Card
              key={p.id}
              flush
              title={
                <span className="flex flex-wrap items-center gap-2">
                  {parcels.length > 1 ? `Parcel ${n + 1}` : "Parcel"}
                  <ParcelBadge status={p.status} />
                </span>
              }
              hint={
                <>
                  {[p.carrier ?? (p.provider === "shiprocket" ? "Booked with Shiprocket" : "No courier"), p.shipped_at ? `sent ${whenInText(p.shipped_at)}` : ""].filter(Boolean).join(", ")}
                  {p.tracking_number ? (
                    <span className="flex items-center gap-1">
                      <span className="break-all font-medium text-ad-text">{p.tracking_number}</span>
                      <CopySign text={p.tracking_number} label="Copy the tracking number" />
                    </span>
                  ) : null}
                </>
              }
            >
              <Lines items={p.items} />
              {p.events.length ? (
                <details className="border-t border-ad-line px-4 py-2.5">
                  <summary className="cursor-pointer text-ad-sub">
                    {p.events[0]!.text}
                    {p.events[0]!.location ? `, ${p.events[0]!.location}` : ""} ({whenText(p.events[0]!.at)})
                  </summary>
                  <ol className="mt-2 grid gap-1.5">
                    {p.events.slice(1).map((e) => (
                      <li key={e.id} className="flex justify-between gap-3">
                        <span className="min-w-0">
                          {e.text}
                          {e.location ? `, ${e.location}` : ""}
                        </span>
                        <span className="shrink-0 text-ad-sub">{whenText(e.at)}</span>
                      </li>
                    ))}
                  </ol>
                </details>
              ) : null}
              {can.write && p.status !== "cancelled" ? (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ad-line px-4 py-3">
                  <ParcelActions
                    parcel={{ id: p.id, status: p.status, carrier: p.carrier, tracking_number: p.tracking_number, tracking_url: p.tracking_url, label_url: p.label_url, synced: !!p.provider_shipment_id }}
                    couriers={couriers}
                    noMail={noMail}
                  />
                </div>
              ) : null}
            </Card>
          ))}
          {placed && toSend.length === 0 && parcels.every((p) => p.status === "cancelled") ? (
            <Card flush title={`Items (${pieces})`} actions={<PackageCheck aria-hidden className="size-5 text-ad-sub" />} hint={order.delivered_at ? `Delivered ${whenInText(order.delivered_at)}` : order.shipped_at ? `Sent ${whenInText(order.shipped_at)}` : undefined}>
              <Lines items={items.map((i) => ({ id: i.id, title: i.title, variant: i.variant_title, sku: i.sku, image: i.image_url, quantity: i.quantity, pricePaise: i.unit_price_paise }))} />
              {can.write && order.fulfillment_status === "shipped" ? (
                <div className="flex justify-end border-t border-ad-line px-4 py-3">
                  <DeliveredButton id={order.id} mail={!!mail} />
                </div>
              ) : null}
            </Card>
          ) : null}

          {returns.map((r, i) => (
            <Card
              key={r.id}
              id={i === 0 ? "returns" : undefined}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  Return
                  <ReturnBadge status={r.status} />
                </span>
              }
              hint={`Asked ${whenInText(r.created_at)}. The customer would like ${r.preferred === "replacement" ? "a replacement" : "their money back"}.`}
            >
              <div className="grid gap-3">
                <ul className="grid gap-1">
                  {r.items.map((i) => (
                    <li key={i.order_item_id} className="font-medium">
                      {i.quantity} × {i.title}
                    </li>
                  ))}
                </ul>
                <p>
                  <span className="text-ad-sub">Why: </span>
                  {r.reason}
                  {r.details ? <span className="mt-1 block whitespace-pre-line">“{r.details}”</span> : null}
                </p>
                {r.reply ? (
                  <p>
                    <span className="text-ad-sub">You answered: </span>
                    {r.reply}
                  </p>
                ) : null}
                <ReturnActions
                  request={r}
                  order={{ id: order.id, provider, noMail, paid }}
                  room={room}
                  worthPaise={r.items.reduce((sum, i) => sum + piecesValue(items.find((x) => x.id === i.order_item_id) ?? { line_total_paise: 0, discount_paise: 0, quantity: 0 }, i.quantity), 0)}
                  can={can}
                />
              </div>
            </Card>
          ))}

          <Card title={waiting ? "Payment" : order.payment_status === "cod_pending" ? "To be paid on delivery" : "Payment"}>
            <dl className="grid gap-1.5">
              <Sum label="Subtotal" note={pluralize(pieces, "item")} value={formatINR(order.subtotal_paise)} />
              {order.discount_paise > 0 ? <Sum label="Discount" note={discounts.map((d) => d.code || d.title).join(", ") || order.discount_code} value={`-${formatINR(order.discount_paise)}`} /> : null}
              <Sum label="Delivery" note={[order.shipping_method, order.total_weight_grams ? `${(order.total_weight_grams / 1000).toLocaleString("en-IN", { maximumFractionDigits: 2 })} kg` : ""].filter(Boolean).join(", ")} value={order.shipping_paise ? formatINR(order.shipping_paise) : "Free"} />
              {order.cod_fee_paise > 0 ? <Sum label="Cash on delivery" value={formatINR(order.cod_fee_paise)} /> : null}
              {order.tax_paise > 0 ? <Sum label={order.prices_include_tax ? "GST, included" : "GST"} note={gstNote(order.tax_breakdown as TaxBreakdown | null)} value={formatINR(order.tax_paise)} /> : null}
              <Sum strong label="Total" value={formatINR(order.total_paise)} />
            </dl>
            <CardBand className="mt-3.5">
              <dl className="grid gap-1.5">
                {order.gift_card_paise > 0 ? <Sum label="Gift card" value={formatINR(order.gift_card_paise)} /> : null}
                <Sum
                  label={paid || order.payment_status === "refunded" ? "Paid" : "Still to pay"}
                  note={[paymentMethodLabel(order.payment_method), order.payment_reference, order.paid_at ? whenInText(order.paid_at) : ""].filter(Boolean).join(", ")}
                  value={formatINR(cancelled && !paid && order.payment_status !== "refunded" ? 0 : duePaise)}
                />
                {refunds.map((r) => (
                  <Sum
                    key={r.id}
                    label={r.status === "failed" ? "Refund failed" : r.status === "pending" ? "Refund on its way" : "Refunded"}
                    note={[refundProviderLabel(r.provider), r.reason, whenInText(r.created_at)].filter(Boolean).join(", ")}
                    value={r.status === "failed" ? formatINR(r.amount_paise) : `-${formatINR(r.amount_paise)}`}
                  />
                ))}
                {order.refunded_paise > 0 ? <Sum strong label="Kept" value={formatINR(order.total_paise - order.refunded_paise)} /> : null}
              </dl>
            </CardBand>
            {attempts.length ? (
              <CardBand className="py-2.5">
                <details>
                  <summary className="cursor-pointer text-ad-sub">{pluralize(attempts.length, "online payment attempt")}</summary>
                  <ul className="mt-2 grid gap-2">
                    {attempts.map((p) => (
                      <li key={p.id} className="flex justify-between gap-3">
                        <span className="min-w-0 break-words">
                          {paymentMethodLabel(p.provider)}: {p.status.replace(/_/g, " ")}
                          {p.method ? ` (${p.method})` : ""}
                          <span className="block break-all text-ad-sub">{[p.provider_payment_id, p.error_description].filter(Boolean).join(". ")}</span>
                        </span>
                        <span className="shrink-0 text-right text-ad-sub">
                          {formatINR(p.amount_paise)}
                          <span className="block">{whenText(p.created_at)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </CardBand>
            ) : null}
            {can.write && (waiting || (placed && order.payment_status === "cod_pending")) ? (
              <CardBand className="flex flex-wrap justify-end gap-2">
                <PayActions
                  order={{
                    id: order.id,
                    number: order.order_number,
                    name: order.customer_name,
                    phone: order.phone,
                    noMail,
                    duePaise,
                    waiting,
                    method: order.payment_method,
                    cashDue: placed && order.payment_status === "cod_pending",
                    storeName: settings.store.name,
                    canPayOnline: methods.some((m) => m !== "cod"),
                  }}
                />
              </CardBand>
            ) : null}
          </Card>

          <Card title="Timeline">
            <div className="grid gap-5">
              {can.write ? <NoteBox orderId={order.id} /> : null}
              <Timeline entries={timeline} />
            </div>
          </Card>
        </Columns>
      </Stack>
    </Page>
  );
}

function DeliveredButton({ id, mail }: { id: string; mail: boolean }) {
  return <ActionButton action={setStepAction.bind(null, "delivered", mail, [id])}>Mark as delivered</ActionButton>;
}

function Aside({
  full: { order, customer },
  canWrite,
  mail,
  shipping,
  billing,
  drafts,
  tags,
}: {
  full: OrderFull;
  canWrite: boolean;
  mail: string | null;
  shipping: ReturnType<typeof toPickAddress>;
  billing: ReturnType<typeof toPickAddress> | null;
  drafts: ReturnType<typeof orderWhatsAppTemplates>;
  tags: string[];
}) {
  const lines = addressLines(shipping);
  const sent = ["shipped", "delivered", "returned"].includes(order.fulfillment_status);
  return (
    <>
      {order.customer_note ? (
        <Card title="Note from the customer">
          <p className="whitespace-pre-line break-words">{order.customer_note}</p>
        </Card>
      ) : null}
      <Card title="Customer" actions={canWrite ? <EditContact orderId={order.id} email={mail ?? ""} phone={order.phone} shipping={shipping} billing={billing} locked={sent} /> : null}>
        <TextLink href={`/admin/customers/${encodeURIComponent(order.email)}`}>{order.customer_name}</TextLink>
        <p className="text-ad-sub">{customer.orders > 1 ? `${pluralize(customer.orders, "order")}, ${formatINR(customer.spent)} in total` : customer.orders === 1 ? "First order" : "No confirmed orders yet"}</p>
        <CardBand className="mt-3.5 grid gap-1.5">
          <h3 className="font-semibold">Contact</h3>
          {mail ? (
            <p className="flex items-center justify-between gap-2">
              <a href={`mailto:${mail}`} className="min-w-0 truncate text-ad-link hover:underline">
                {mail}
              </a>
              <CopySign text={mail} label="Copy the email address" />
            </p>
          ) : (
            <p className="text-ad-sub">No email address</p>
          )}
          <p className="flex items-center justify-between gap-2">
            <a href={`tel:+91${order.phone}`} className="text-ad-link hover:underline">
              {order.phone}
            </a>
            <CopySign text={order.phone} label="Copy the phone number" />
          </p>
          {canWrite ? <WhatsAppButton phone={order.phone} templates={drafts} name={order.customer_name} className="justify-self-start" /> : null}
        </CardBand>
        <CardBand className="grid gap-1.5">
          <h3 className="flex items-center justify-between gap-2 font-semibold">
            Delivery address
            <CopySign text={[...lines, shipping.phone].join("\n")} label="Copy the address" />
          </h3>
          <Address lines={lines} phone={shipping.phone !== order.phone ? shipping.phone : undefined} />
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([shipping.line1, shipping.line2, shipping.city, shipping.pincode].filter(Boolean).join(", "))}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 justify-self-start text-ad-link hover:underline">
            <MapPin aria-hidden className="size-3.5" />
            Show on a map
          </a>
        </CardBand>
        <CardBand className="grid gap-1.5">
          <h3 className="font-semibold">Billing address</h3>
          {billing ? <Address lines={addressLines(billing)} phone={billing.phone !== order.phone ? billing.phone : undefined} /> : <p className="text-ad-sub">Same as the delivery address</p>}
        </CardBand>
      </Card>
      <Card title="Notes and tags">
        <OrderNotes key={order.updated_at} orderId={order.id} note={order.staff_note ?? ""} tags={order.tags} knownTags={tags} readOnly={!canWrite} />
      </Card>
    </>
  );
}
