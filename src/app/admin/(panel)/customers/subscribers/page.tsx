import type { Metadata } from "next";
import { MailPlus } from "lucide-react";
import { deleteSubscribersAction, unsubscribeManyAction } from "@/app/admin/_actions/customers";
import { AddSubscriber, SignUpForm } from "@/components/admin/customers/subscribers";
import { Badge } from "@/components/admin/ui/badge";
import { adButton } from "@/components/admin/ui/button";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { IndexTable } from "@/components/admin/ui/index-table";
import { Card, EmptyState, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { loadSubscribers, sourceLabel } from "@/lib/admin/customers";
import { whenInText, whenText } from "@/lib/admin/format";
import { hrefWith, type SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { getSetting } from "@/lib/settings";
import { pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Subscribers" };

const PATH = "/admin/customers/subscribers";

export default async function SubscribersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage("marketing.write");
  const params = await searchParams;
  const [{ rows, total, page, size, any, active, recent, sources }, newsletter] = await Promise.all([loadSubscribers(params), getSetting("newsletter")]);
  const seesCustomers = access.permissions.has("customers.read");
  return (
    <Page
      title="Subscribers"
      width="full"
      subtitle={any ? `${pluralize(active, "person gets", "people get")} your news by email${recent ? `, ${recent} new in the last 30 days` : ""}.` : undefined}
      actions={
        <>
          {any ? (
            <a href={hrefWith("/api/admin/export/subscribers", params, { page: null })} download className={adButton()}>
              Export
            </a>
          ) : null}
          <SignUpForm newsletter={newsletter} />
          <AddSubscriber />
        </>
      }
    >
      {any === 0 ? (
        <Card>
          <EmptyState icon={MailPlus} title="Your mailing list starts here">
            {newsletter.enabled ? "People join on the homepage, at checkout or in their account. Export the list to write to them with your email service." : "The sign-up form is switched off, so nobody can join at the moment."}
          </EmptyState>
        </Card>
      ) : (
        <Card flush>
          <IndexFilters
            tabs={[
              { label: "Subscribed", value: "" },
              { label: "Unsubscribed", value: "unsubscribed" },
              { label: "All", value: "all" },
            ]}
            search="Search by email"
            filters={sources.length > 1 ? [{ param: "source", label: "Signed up at", options: sources.map((s) => ({ value: s, label: sourceLabel(s) })) }] : []}
            sorts={[
              { value: "new", label: "Newest first" },
              { value: "old", label: "Oldest first" },
              { value: "email", label: "Email, A to Z" },
            ]}
            defaultSort="new"
          />
          {rows.length === 0 ? (
            <EmptyState title="Nobody here">Try other words, or another tab.</EmptyState>
          ) : (
            <IndexTable
              label="Subscribers"
              columns={[
                { key: "email", label: "Email", sort: ["email", "email-za"] },
                { key: "status", label: "Status" },
                { key: "source", label: "Signed up at" },
                { key: "since", label: "Since", sort: ["new", "old"] },
                { key: "text", label: "Agreed to", className: "max-lg:hidden" },
              ]}
              rows={rows.map((s) => {
                const on = s.status === "subscribed";
                const badge = on ? <Badge tone="good">Subscribed</Badge> : <Badge>Unsubscribed</Badge>;
                return {
                  id: s.id,
                  label: s.email,
                  href: seesCustomers ? `/admin/customers/${encodeURIComponent(s.email)}` : undefined,
                  cells: {
                    email: <span className="block max-w-72 truncate font-semibold">{s.email}</span>,
                    status: badge,
                    source: sourceLabel(s.source),
                    since: <span className="whitespace-nowrap">{on ? whenText(s.consent_at) : `Left ${whenInText(s.unsubscribed_at)}`}</span>,
                    text: <span className="block max-w-80 truncate text-ad-sub">{s.consent_text}</span>,
                  },
                  small: (
                    <>
                      <span className="block truncate font-semibold">{s.email}</span>
                      <span className="mt-0.5 flex items-center justify-between gap-3 text-ad-sub">
                        <span className="min-w-0 truncate">
                          {sourceLabel(s.source)}, {whenInText(on ? s.consent_at : s.unsubscribed_at)}
                        </span>
                        {on ? null : badge}
                      </span>
                    </>
                  ),
                };
              })}
              bulk={[
                { label: "Unsubscribe", run: unsubscribeManyAction, confirm: { title: "Take {n} off the list?", text: "They stay in the list as unsubscribed, so you don't write to them by mistake.", button: "Unsubscribe" } },
                { label: "Delete", tone: "critical", run: deleteSubscribersAction, confirm: { title: "Delete {n} from the list?", text: "Their address and the date they agreed are gone for good.", button: "Delete", tone: "critical" } },
              ]}
            />
          )}
          <Pager path={PATH} params={params} page={page} size={size} total={total} />
        </Card>
      )}
    </Page>
  );
}
