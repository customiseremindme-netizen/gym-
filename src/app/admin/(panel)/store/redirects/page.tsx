import type { Metadata } from "next";
import { CornerDownRight } from "lucide-react";
import { deleteRedirectsAction } from "@/app/admin/_actions/store";
import { AddRedirects, EditRedirect } from "@/components/admin/store/redirects";
import { Badge } from "@/components/admin/ui/badge";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { IndexTable } from "@/components/admin/ui/index-table";
import { Card, EmptyState, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { hrefWith, type SearchParams } from "@/lib/admin/params";
import { loadRedirects, REDIRECT_SORTS, type RedirectRow } from "@/lib/admin/storefront";
import { requireStaffPage } from "@/lib/auth/session";
import { formatDate, pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Redirects" };

const PATH = "/admin/store/redirects";
const WAITING = "A page still opens here, so nobody is sent on yet.";

const Target = ({ row }: { row: RedirectRow }) =>
  row.target ? (
    <>
      {row.target.title} <span className="text-ad-sub">{row.to}</span>
      {row.target.badge ? (
        <Badge tone="warn" className="ml-2">
          {row.target.badge}
        </Badge>
      ) : null}
    </>
  ) : (
    row.to
  );

export default async function RedirectsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("content.write");
  const params = await searchParams;
  const { rows, editing, total, any, page, size } = await loadRedirects(params);
  return (
    <Page title="Redirects" subtitle="Old links that lead to the right page" width="full" actions={any ? <AddRedirects /> : undefined}>
      <Card flush>
        {any === 0 ? (
          <EmptyState icon={CornerDownRight} title="Keep old links working" action={<AddRedirects single />}>
            Moving from another website? Send the old addresses to your new pages, so links from Google and WhatsApp still work. When you change the address of a product or page here, its redirect is made by itself.
          </EmptyState>
        ) : (
          <>
            <IndexFilters search="Search by address" sorts={REDIRECT_SORTS} defaultSort="new" />
            {rows.length === 0 ? (
              <EmptyState title="No redirects found">Try a part of the old or the new address.</EmptyState>
            ) : (
              <IndexTable
                label="Redirects"
                columns={[
                  { key: "from", label: "Old address", sort: ["from", "from-za"] },
                  { key: "to", label: "Leads to" },
                  { key: "hits", label: "Used", align: "right", sort: ["used", "used-low"] },
                  { key: "added", label: "Added", sort: ["new", "old"] },
                ]}
                bulk={[{ label: "Delete", run: deleteRedirectsAction, tone: "critical", confirm: { title: "Delete {n}?", text: "Visitors who open these old addresses will see “page not found”.", button: "Delete", tone: "critical" } }]}
                rows={rows.map((r) => ({
                  id: r.id,
                  label: r.from,
                  href: hrefWith(PATH, params, { edit: r.id }),
                  cells: {
                    from: (
                      <span className="block min-w-56">
                        <span className="block break-all font-semibold">{r.from}</span>
                        {r.waiting ? <span className="block text-ad-sub">{WAITING}</span> : null}
                      </span>
                    ),
                    to: (
                      <span className="block min-w-48 break-words">
                        <Target row={r} />
                      </span>
                    ),
                    hits: r.hits,
                    added: <span className="whitespace-nowrap">{formatDate(r.addedAt)}</span>,
                  },
                  small: (
                    <span className="block">
                      <span className="block break-all font-semibold">{r.from}</span>
                      <span className="block break-words">
                        <Target row={r} />
                      </span>
                      <span className="block text-ad-sub">{r.waiting ? WAITING : r.hits ? `Used ${pluralize(r.hits, "time")}` : "Not used yet"}</span>
                    </span>
                  ),
                }))}
              />
            )}
            <Pager path={PATH} params={params} page={page} size={size} total={total} />
          </>
        )}
      </Card>
      {editing ? <EditRedirect row={editing} /> : null}
    </Page>
  );
}
