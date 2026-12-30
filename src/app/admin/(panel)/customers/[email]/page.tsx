import type { Metadata } from "next";
import { Mail, ShoppingBasket, Star } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { unsubscribeCustomerAction } from "@/app/admin/_actions/customers";
import { CustomerNotes } from "@/components/admin/customers/customer-notes";
import { AddSubscriber } from "@/components/admin/customers/subscribers";
import { WhatsAppButton } from "@/components/admin/orders/people";
import { ActionButton } from "@/components/admin/ui/action-button";
import { Badge, FulfilmentBadge, PaymentBadge } from "@/components/admin/ui/badge";
import { adButton, LinkButton, TextLink } from "@/components/admin/ui/button";
import { CopySign } from "@/components/admin/ui/copy";
import { Card, CardBand, Columns, Figures, Page, Stack } from "@/components/admin/ui/page";
import { Thumb } from "@/components/admin/ui/thumb";
import { knownCustomerTags, loadCustomer, type CustomerFull } from "@/lib/admin/customers";
import { whenInText, whenText } from "@/lib/admin/format";
import { requireStaffPage } from "@/lib/auth/session";
import { B2B_STATUSES, labelOf } from "@/lib/b2b/options";
import { formatINR } from "@/lib/money";
import { getSetting } from "@/lib/settings";
import { formatDate, pluralize } from "@/lib/utils";
import { contactWhatsAppTemplates } from "@/lib/whatsapp-templates";

type Props = { params: Promise<{ email: string }> };

/** The address in the link may be cut or damaged: then there is simply no such customer. */
const readKey = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { access } = await requireStaffPage("customers.read");
  const customer = await loadCustomer(readKey((await params).email), access.permissions);
  return { title: customer?.name || customer?.mail || "Customer" };
}

export default async function CustomerPage({ params }: Props) {
  const { access } = await requireStaffPage("customers.read");
  const can = access.permissions;
  const customer = await loadCustomer(readKey((await params).email), can);
  if (!customer) notFound();
  const [store, tags] = await Promise.all([getSetting("store"), knownCustomerTags()]);
  const { stats } = customer;
  const name = customer.name || customer.mail || customer.phone || "Customer";
  const place = customer.addresses[0]?.lines.slice(-2).join(", ");
  return (
    <Page
      title={name}
      back={{ href: "/admin/customers", label: "customers" }}
      badges={customer.account?.staff ? <Badge tone="info">Works here</Badge> : null}
      subtitle={[customer.since ? `Customer since ${formatDate(customer.since)}` : null, place].filter(Boolean).join(". ")}
      actions={
        <>
          {customer.phone ? <WhatsAppButton phone={customer.phone} name={name} templates={contactWhatsAppTemplates({ name, storeName: store.name, kind: "customer" })} /> : null}
          {customer.mail ? (
            <a href={`mailto:${customer.mail}`} className={adButton()}>
              <Mail aria-hidden />
              Email
            </a>
          ) : null}
          {can.has("orders.write") ? (
            <LinkButton href={`/admin/orders/new?customer=${encodeURIComponent(customer.email)}`} variant="primary">
              Create order
            </LinkButton>
          ) : null}
        </>
      }
    >
      <Stack>
        <Figures
          title="Sales"
          items={[
            { label: "Spent", value: formatINR(stats.spent), hint: "All placed orders, less refunds" },
            { label: "Orders", value: stats.count },
            { label: "Average order", value: stats.count ? formatINR(stats.average) : "–" },
            { label: "Last order", value: stats.last ? whenText(stats.last) : "–" },
          ]}
        />
        <Columns aside={<Aside customer={customer} tags={tags} canNews={can.has("marketing.write")} />}>
          <Orders customer={customer} open={can.has("orders.read")} />
          {customer.usual.length && stats.count > 1 ? (
            <Card flush title="Buys most">
              <ul className="border-t border-ad-line">
                {customer.usual.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 border-b border-ad-line px-4 py-2.5 last:border-0">
                    <Thumb url={p.image} name={p.title} />
                    <span className="min-w-0 flex-1 font-medium">{p.title}</span>
                    <span className="shrink-0 text-ad-sub">
                      {pluralize(p.pieces, "pack")} in {pluralize(p.times, "order")}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {customer.basket ? (
            <Card title={customer.basket.checkout ? "Left at checkout" : "In the basket now"} hint={`Last changed ${whenInText(customer.basket.at)}`} actions={<ShoppingBasket aria-hidden className="size-5 text-ad-sub" />}>
              <ul className="grid gap-1">
                {customer.basket.items.map((i, n) => (
                  <li key={n}>
                    {i.quantity} × {i.title} <span className="text-ad-sub">{i.pack}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <Contacts customer={customer} />
        </Columns>
      </Stack>
    </Page>
  );
}

function Orders({ customer, open }: { customer: CustomerFull; open: boolean }) {
  if (customer.orders.length === 0)
    return (
      <Card title="Orders">
        <p className="text-ad-sub">No orders yet.</p>
      </Card>
    );
  return (
    <Card flush title="Orders" actions={open && customer.ordersInAll > customer.orders.length ? <TextLink href={`/admin/orders?q=${encodeURIComponent(customer.email)}`}>See all {customer.ordersInAll}</TextLink> : null}>
      <ul className="border-t border-ad-line">
        {customer.orders.map((o) => {
          const row = (
            <>
              <span className="flex items-center justify-between gap-3">
                <span className="font-semibold">{o.order_number}</span>
                <span className="tabular-nums">{formatINR(o.total_paise)}</span>
              </span>
              <span className="mt-1 flex flex-wrap items-center gap-1.5">
                <PaymentBadge status={o.payment_status} orderStatus={o.status} />
                {o.status === "placed" ? <FulfilmentBadge status={o.fulfillment_status} /> : o.status === "cancelled" ? <Badge>Cancelled</Badge> : null}
                <span className="ml-auto text-ad-sub">
                  {pluralize(o.pieces, "item")}, {whenInText(o.placed_at ?? o.created_at)}
                </span>
              </span>
            </>
          );
          return (
            <li key={o.id} className="border-b border-ad-line last:border-0">
              {open ? (
                <Link href={`/admin/orders/${o.id}`} className="block px-4 py-2.5 hover:bg-ad-hover">
                  {row}
                </Link>
              ) : (
                <div className="px-4 py-2.5">{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const REVIEW_STATE: Record<string, string> = { pending: "to check", approved: "in the shop", rejected: "not shown", spam: "spam" };

/** Everything they wrote: messages, wholesale enquiries and reviews. */
function Contacts({ customer }: { customer: CustomerFull }) {
  const rows = [
    ...customer.messages.map((m) => ({ key: m.id, at: m.at, href: `/admin/customers/messages?id=${m.id}`, title: m.text, kind: m.isNew ? "New message" : "Message", stars: 0 })),
    ...customer.enquiries.map((e) => ({ key: e.id, at: e.at, href: `/admin/customers/wholesale?id=${e.id}`, title: e.business, kind: `Wholesale enquiry, ${labelOf(B2B_STATUSES, e.status).toLowerCase()}`, stars: 0 })),
    ...customer.reviews.map((r) => ({ key: r.id, at: r.at, href: `/admin/customers/reviews?view=${r.status === "pending" ? "" : r.status}&q=${encodeURIComponent(r.product)}`, title: r.product, kind: `Review, ${REVIEW_STATE[r.status] ?? r.status}`, stars: r.rating })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  if (rows.length === 0) return null;
  return (
    <Card flush title="Messages and reviews">
      <ul className="border-t border-ad-line">
        {rows.map((r) => (
          <li key={r.key} className="border-b border-ad-line last:border-0">
            <Link href={r.href} className="flex items-start justify-between gap-3 px-4 py-2.5 hover:bg-ad-hover">
              <span className="min-w-0">
                <span className="block truncate font-medium">{r.title}</span>
                <span className="flex items-center gap-1 text-ad-sub">
                  {r.kind}
                  {r.stars ? (
                    <span className="inline-flex items-center gap-0.5">
                      , {r.stars}
                      <Star aria-label="stars" className="size-3 fill-current" />
                    </span>
                  ) : null}
                </span>
              </span>
              <span className="shrink-0 text-ad-sub">{whenText(r.at)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Aside({ customer, tags, canNews }: { customer: CustomerFull; tags: string[]; canNews: boolean }) {
  const { account, subscriber } = customer;
  const subscribed = subscriber?.status === "subscribed";
  return (
    <>
      <Card title="Contact">
        <div className="grid gap-1.5">
          {customer.mail ? (
            <span className="flex min-w-0 items-center justify-between gap-1">
              <a href={`mailto:${customer.mail}`} className="min-w-0 break-all text-ad-link hover:underline">
                {customer.mail}
              </a>
              <CopySign text={customer.mail} label="Copy the email address" />
            </span>
          ) : (
            <span className="text-ad-sub">No email address</span>
          )}
          {customer.phone ? (
            <span className="flex items-center justify-between gap-1">
              <a href={`tel:+91${customer.phone}`} className="hover:underline">
                {customer.phone}
              </a>
              <CopySign text={customer.phone} label="Copy the phone number" />
            </span>
          ) : null}
        </div>
        <CardBand className="mt-3.5">
          <h3 className="font-semibold">Account</h3>
          <p className="mt-0.5 text-ad-sub">
            {!account ? "Orders as a guest, without an account." : `Made ${whenInText(account.created)}. ${account.lastSignIn ? `Last signed in ${whenInText(account.lastSignIn)}.` : account.confirmed ? "Not signed in yet." : "The email address isn't confirmed yet."}`}
          </p>
        </CardBand>
        <CardBand>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">News by email</h3>
            {subscribed ? <Badge tone="good">Subscribed</Badge> : <Badge>{subscriber ? "Unsubscribed" : "No"}</Badge>}
          </div>
          {subscribed ? (
            <p className="mt-0.5 text-ad-sub">
              Agreed {whenInText(subscriber.consent_at)}: “{subscriber.consent_text}”
            </p>
          ) : null}
          {canNews && customer.mail ? (
            <div className="mt-2">
              {subscribed ? (
                <ActionButton
                  variant="link"
                  action={unsubscribeCustomerAction.bind(null, customer.email)}
                  confirm={{ title: "Stop sending news to this customer?", text: "Order emails still arrive. They can sign up again at any time.", button: "Unsubscribe" }}
                >
                  Unsubscribe
                </ActionButton>
              ) : (
                <AddSubscriber email={customer.mail} />
              )}
            </div>
          ) : null}
        </CardBand>
      </Card>
      {customer.addresses.length ? (
        <Card title={customer.addresses.length > 1 ? "Addresses" : "Address"}>
          <div className="grid gap-4">
            {customer.addresses.map((a) => (
              <div key={a.lines.join()} className="flex items-start justify-between gap-1">
                <address className="min-w-0 not-italic">
                  <span className="mb-0.5 block text-xs text-ad-sub">{a.note}</span>
                  {a.lines.map((l) => (
                    <span key={l} className="block break-words">
                      {l}
                    </span>
                  ))}
                  {a.phone ? <span className="block">{a.phone}</span> : null}
                </address>
                <CopySign text={[...a.lines, a.phone].filter(Boolean).join("\n")} label="Copy this address" />
              </div>
            ))}
          </div>
        </Card>
      ) : null}
      <Card title="Notes and tags">
        <CustomerNotes key={customer.email} email={customer.email} note={customer.note} tags={customer.tags} knownTags={tags} />
      </Card>
      {customer.gifts.length ? (
        <Card title="Gift cards">
          <ul className="grid gap-1.5">
            {customer.gifts.map((g) => (
              <li key={g.id} className="flex justify-between gap-3">
                <TextLink href={`/admin/products/gift-cards/${g.id}`}>Ends in {g.last4}</TextLink>
                <span className="text-ad-sub">{g.active ? `${formatINR(g.balance)} left` : "Switched off"}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}

