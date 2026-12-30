import type { Metadata } from "next";
import { UsersRound } from "lucide-react";
import { tagCustomersAction } from "@/app/admin/_actions/customers";
import { Badge } from "@/components/admin/ui/badge";
import { adButton } from "@/components/admin/ui/button";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { IndexTable } from "@/components/admin/ui/index-table";
import { Card, EmptyState, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { CUSTOMER_SORTS, hasCustomers, knownCustomerTags, loadCustomers } from "@/lib/admin/customers";
import { whenInText, whenText } from "@/lib/admin/format";
import { hrefWith, type SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { formatINR } from "@/lib/money";
import { hasEmail } from "@/lib/orders/contact";
import { pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Customers" };

const PATH = "/admin/customers";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("customers.read");
  const params = await searchParams;
  const [{ rows, total, page, size }, tags, any] = await Promise.all([loadCustomers(params), knownCustomerTags(), hasCustomers()]);
  return (
    <Page
      title="Customers"
      width="full"
      actions={
        any ? (
          <a href={hrefWith("/api/admin/export/customers", params, { page: null })} download className={adButton()}>
            Export
          </a>
        ) : null
      }
    >
      {!any ? (
        <Card>
          <EmptyState icon={UsersRound} title="Your customers will show here">
            Everyone who orders or makes an account is added by itself, with what they bought and how much they spent.
          </EmptyState>
        </Card>
      ) : (
        <Card flush>
          <IndexFilters
            tabs={[
              { label: "All", value: "" },
              { label: "Came back", value: "repeat" },
              { label: "No orders yet", value: "no_orders" },
              { label: "Get your news", value: "subscribed" },
              { label: "Left at checkout", value: "abandoned" },
            ]}
            search="Search by name, email or phone"
            filters={[
              ...(tags.length ? [{ param: "tag", label: "Tag", options: tags.map((t) => ({ value: t, label: t })) }] : []),
              {
                param: "account",
                label: "Account",
                options: [
                  { value: "registered", label: "Has an account" },
                  { value: "guests", label: "Ordered as a guest" },
                ],
              },
            ]}
            sorts={CUSTOMER_SORTS}
            defaultSort="recent"
          />
          {rows.length === 0 ? (
            <EmptyState title="No customers found">Try other words, or another tab.</EmptyState>
          ) : (
            <IndexTable
              label="Customers"
              columns={[
                { key: "name", label: "Customer", sort: ["name", "name-za"] },
                { key: "news", label: "News by email" },
                { key: "place", label: "Place", className: "max-lg:hidden" },
                { key: "orders", label: "Orders", align: "right", sort: ["orders", "orders-low"] },
                { key: "spent", label: "Spent", align: "right", sort: ["spent", "spent-low"] },
                { key: "last", label: "Last order", sort: ["recent", "recent-old"] },
              ]}
              rows={rows.map((c) => {
                const mail = hasEmail(c.email) ? c.email : null;
                const name = c.full_name || mail || c.phone || "Customer";
                const contact = mail && mail !== name ? mail : c.phone !== name ? c.phone : null;
                return {
                  id: c.email,
                  label: name,
                  href: `${PATH}/${encodeURIComponent(c.email)}`,
                  cells: {
                    name: (
                      <span className="block max-w-80">
                        <span className="flex items-center gap-1.5">
                          <span className="min-w-0 truncate font-semibold">{name}</span>
                          {c.tags.slice(0, 2).map((t) => (
                            <Badge key={t}>{t}</Badge>
                          ))}
                        </span>
                        {contact ? <span className="block truncate text-ad-sub">{contact}</span> : null}
                      </span>
                    ),
                    news: c.is_subscribed ? <Badge tone="good">Subscribed</Badge> : <Badge>No</Badge>,
                    place: <span className="block max-w-56 truncate">{c.place || <span className="text-ad-sub">Not known</span>}</span>,
                    orders: c.orders_count,
                    spent: formatINR(c.total_spent_paise),
                    last: <span className="whitespace-nowrap">{c.last_order_at ? whenText(c.last_order_at) : <span className="text-ad-sub">None yet</span>}</span>,
                  },
                  small: (
                    <>
                      <span className="flex items-center justify-between gap-3">
                        <span className="min-w-0 truncate font-semibold">{name}</span>
                        <span className="shrink-0 tabular-nums">{formatINR(c.total_spent_paise)}</span>
                      </span>
                      <span className="mt-0.5 flex items-center justify-between gap-3 text-ad-sub">
                        <span className="min-w-0 truncate">{c.place || contact}</span>
                        <span className="shrink-0">{c.orders_count ? pluralize(c.orders_count, "order") : "No orders"}</span>
                      </span>
                      {c.last_order_at ? <span className="block text-ad-sub">Last order {whenInText(c.last_order_at)}</span> : null}
                    </>
                  ),
                };
              })}
              bulk={[
                { label: "Add a tag", run: tagCustomersAction.bind(null, true), input: { title: "Add a tag", label: "Tag", button: "Add tag", options: tags, hint: "For example: wholesale, friend of the shop" } },
                { label: "Remove a tag", run: tagCustomersAction.bind(null, false), input: { title: "Remove a tag", label: "Tag", button: "Remove tag", options: tags } },
              ]}
            />
          )}
          <Pager path={PATH} params={params} page={page} size={size} total={total} />
        </Card>
      )}
    </Page>
  );
}
