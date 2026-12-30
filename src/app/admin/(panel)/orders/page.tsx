import type { Metadata } from "next";
import { CircleAlert, ShoppingBag } from "lucide-react";
import { archiveOrdersAction, collectCashForAction, sendWholeOrdersAction, setStepAction, tagOrdersAction } from "@/app/admin/_actions/orders";
import { Badge, FULFILMENT_LABELS, FulfilmentBadge, PAYMENT_LABELS, PaymentBadge } from "@/components/admin/ui/badge";
import { adButton, LinkButton } from "@/components/admin/ui/button";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { IndexTable, type Bulk } from "@/components/admin/ui/index-table";
import { Card, EmptyState, Figures, Page, Stack } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { whenInText, whenText } from "@/lib/admin/format";
import { knownOrderTags, loadOrders, ORDER_SORTS, orderCounts, ordersToday } from "@/lib/admin/orders";
import { hrefWith, param, type SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { dayLabel } from "@/lib/commerce/delivery-slots";
import { formatINR } from "@/lib/money";
import { paymentMethodLabel } from "@/lib/orders/labels";
import { pluralize } from "@/lib/utils";
import { INDIAN_STATES } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Orders" };

const COLUMNS = [
  { key: "order", label: "Order" },
  { key: "date", label: "Date", sort: ["newest", "oldest"] as [string, string] },
  { key: "customer", label: "Customer", sort: ["customer-az", "customer-za"] as [string, string] },
  { key: "total", label: "Total", align: "right" as const, sort: ["total-high", "total-low"] as [string, string] },
  { key: "payment", label: "Payment" },
  { key: "sent", label: "Fulfilment" },
  { key: "packs", label: "Items" },
  { key: "how", label: "Delivery", sort: ["delivery-soon", "delivery-late"] as [string, string], className: "max-xl:hidden" },
  { key: "tags", label: "Tags", className: "max-[1400px]:hidden" },
];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage("orders.read");
  const params = await searchParams;
  const view = param(params, "view");
  const [{ rows, total, page, size }, counts, today, tags] = await Promise.all([loadOrders(params), orderCounts(), ordersToday(), knownOrderTags()]);
  const canWrite = access.permissions.has("orders.write");

  const bulk: Bulk[] = [
    ...(canWrite
      ? [
          {
            label: "Mark as sent",
            run: sendWholeOrdersAction,
            confirm: { title: "Mark {n} as sent?", text: "Everything in these orders counts as sent, without a tracking number, and the customers get an email. To add tracking numbers, open each order.", button: "Mark as sent" },
          },
        ]
      : []),
    { label: "Print packing slips", href: "/admin/print/packing", newTab: true },
    ...(canWrite
      ? [
          { label: "Mark as packed", run: setStepAction.bind(null, "packed", false) },
          { label: "Cash received", run: collectCashForAction, confirm: { title: "Cash received for {n}?", text: "Marks these cash on delivery orders as paid and emails the invoices.", button: "Cash received" } },
          { label: "Add a tag", run: tagOrdersAction, input: { title: "Add a tag", label: "Tag", button: "Add tag", options: tags } },
        ]
      : []),
    { label: "Export", href: "/api/admin/export/orders", newTab: true },
    ...(canWrite ? [view === "archived" ? { label: "Bring back", run: archiveOrdersAction.bind(null, false) } : { label: "Archive", run: archiveOrdersAction.bind(null, true) }] : []),
  ];

  const empty = counts.any === 0;
  return (
    <Page
      title="Orders"
      width="full"
      actions={
        <>
          {!empty ? (
            <a href={hrefWith("/api/admin/export/orders", params, { page: null })} download className={adButton()}>
              Export
            </a>
          ) : null}
          {canWrite ? (
            <LinkButton href="/admin/orders/new" variant="primary">
              Create order
            </LinkButton>
          ) : null}
        </>
      }
    >
      {empty ? (
        <Card>
          <EmptyState icon={ShoppingBag} title="Your orders will show here" action={canWrite ? <LinkButton href="/admin/orders/new">Create an order</LinkButton> : undefined}>
            As soon as someone buys something, you find it here: what to pack, where it goes, and whether it&apos;s paid. You can also add orders that come in by phone or WhatsApp.
          </EmptyState>
        </Card>
      ) : (
        <Stack>
          <Figures
            title="Today"
            items={[
              { label: "Orders", value: today.orders },
              { label: "Sales", value: formatINR(today.paise) },
              { label: "Packs ordered", value: today.packs },
              { label: "Orders sent", value: today.sent },
              { label: "Orders delivered", value: today.delivered },
              { label: "Returns asked for", value: today.returns },
            ]}
          />
          <Card flush>
            <IndexFilters
              tabs={[
                { label: "All", value: "" },
                { label: "To send", value: "unfulfilled", count: counts.unfulfilled },
                { label: "Unpaid", value: "unpaid", count: counts.unpaid },
                ...(counts.attention || view === "attention" ? [{ label: "Needs a look", value: "attention", count: counts.attention }] : []),
                { label: "Not completed", value: "unfinished" },
                { label: "Archived", value: "archived" },
              ]}
              search="Search by number, customer, phone, product or tracking number"
              filters={[
                { param: "payment", label: "Payment", options: ["paid", "cod_pending", "cod_collected", "unpaid", "partially_refunded", "refunded"].map((v) => ({ value: v, label: PAYMENT_LABELS[v]! })) },
                { param: "sent", label: "Fulfilment", options: Object.entries(FULFILMENT_LABELS).map(([value, label]) => ({ value, label })) },
                { param: "method", label: "Paid by", options: ["razorpay", "phonepe", "upi_manual", "cod", "gift_card", "manual"].map((v) => ({ value: v, label: paymentMethodLabel(v) })) },
                { param: "from", label: "From", type: "date" },
                { param: "to", label: "Until", type: "date" },
                { param: "day", label: "Delivery day", type: "date" },
                { param: "state", label: "State", options: INDIAN_STATES.map((s) => ({ value: s, label: s })) },
                { param: "tag", label: "Tag", options: tags.map((t) => ({ value: t, label: t })) },
                {
                  param: "source",
                  label: "Came from",
                  options: [
                    { value: "online", label: "Online shop" },
                    { value: "admin", label: "Made by staff" },
                  ],
                },
              ]}
              sorts={ORDER_SORTS}
              defaultSort="newest"
            />
            {rows.length === 0 ? (
              <EmptyState title={view === "unfulfilled" ? "Nothing to send" : view === "unpaid" ? "Everything is paid" : "No orders found"}>{view && !param(params, "q") ? "Orders show here as soon as there are any." : "Try fewer words or filters."}</EmptyState>
            ) : (
              <IndexTable
                label="Orders"
                columns={COLUMNS}
                bulk={bulk}
                rows={rows.map((o) => {
                  const when = whenText(o.placed_at ?? o.created_at);
                  const off = o.status !== "placed" && o.status !== "pending_payment";
                  const payment = <PaymentBadge status={o.payment_status} orderStatus={o.status} />;
                  const sent = o.status === "placed" ? <FulfilmentBadge status={o.fulfillment_status} /> : o.status === "cancelled" ? <Badge>Cancelled</Badge> : null;
                  const how = o.delivery_date ? `${dayLabel(o.delivery_date)}${o.delivery_slot ? `, ${o.delivery_slot}` : ""}` : (o.shipping_method ?? "");
                  return {
                    id: o.id,
                    label: `order ${o.order_number}`,
                    href: `/admin/orders/${o.id}`,
                    className: off ? "text-ad-sub" : undefined,
                    cells: {
                      order: (
                        <span className="flex items-center gap-1.5 whitespace-nowrap font-semibold">
                          {o.order_number}
                          {o.needs_attention ? <CircleAlert aria-label="Needs a look" className="size-4 text-ad-bad-ink" /> : null}
                        </span>
                      ),
                      date: <span className="whitespace-nowrap">{when}</span>,
                      customer: <span className="block max-w-52 truncate">{o.customer_name}</span>,
                      total: formatINR(o.total_paise),
                      payment,
                      sent,
                      packs: <span className="whitespace-nowrap">{pluralize(o.packs, "item")}</span>,
                      how: <span className="block max-w-44 truncate">{how}</span>,
                      tags: o.tags.length ? (
                        <span className="flex max-w-44 flex-wrap gap-1">
                          {o.tags.slice(0, 3).map((t) => (
                            <Badge key={t}>{t}</Badge>
                          ))}
                          {o.tags.length > 3 ? <span className="text-ad-sub">+{o.tags.length - 3}</span> : null}
                        </span>
                      ) : null,
                    },
                    small: (
                      <>
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="flex items-center gap-1.5 font-semibold">
                            {o.order_number}
                            {o.needs_attention ? <CircleAlert aria-label="Needs a look" className="size-4 text-ad-bad-ink" /> : null}
                          </span>
                          <span className="font-medium tabular-nums">{formatINR(o.total_paise)}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-ad-sub">
                          {o.customer_name}, {pluralize(o.packs, "item")}, {whenInText(o.placed_at ?? o.created_at)}
                        </span>
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          {payment}
                          {sent}
                        </span>
                      </>
                    ),
                  };
                })}
              />
            )}
            <Pager path="/admin/orders" params={params} page={page} size={size} total={total} />
          </Card>
        </Stack>
      )}
    </Page>
  );
}
