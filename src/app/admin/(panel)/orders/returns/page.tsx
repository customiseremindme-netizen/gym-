import type { Metadata } from "next";
import { Undo2 } from "lucide-react";
import { ReturnBadge } from "@/components/admin/ui/badge";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { IndexTable } from "@/components/admin/ui/index-table";
import { Card, EmptyState, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { whenInText, whenText } from "@/lib/admin/format";
import { loadReturns } from "@/lib/admin/orders";
import type { SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Returns" };

const NEXT: Record<string, string> = { requested: "Answer the customer", approved: "Wait for the items", received: "Refund or replace" };

export default async function ReturnsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("orders.read");
  const params = await searchParams;
  const { rows, total, counts, page, size } = await loadReturns(params);
  return (
    <Page title="Returns" width="full">
      {counts.any === 0 ? (
        <Card>
          <EmptyState icon={Undo2} title="No returns yet">
            When a customer asks to send something back from their order page, the request shows here for you to answer.
          </EmptyState>
        </Card>
      ) : (
        <Card flush>
          <IndexFilters
            tabs={[
              { label: "Open", value: "" },
              { label: "To answer", value: "answer", count: counts.answer },
              { label: "On the way back", value: "waiting", count: counts.waiting },
              { label: "To settle", value: "settle", count: counts.settle },
              { label: "Closed", value: "closed" },
            ]}
            search="Search by order, customer or reason"
          />
          {rows.length === 0 ? (
            <EmptyState title="Nothing here">Open returns show up as soon as a customer asks for one.</EmptyState>
          ) : (
            <IndexTable
              label="Returns"
              columns={[
                { key: "order", label: "Order" },
                { key: "asked", label: "Asked" },
                { key: "customer", label: "Customer" },
                { key: "items", label: "Items" },
                { key: "reason", label: "Reason" },
                { key: "wish", label: "Would like" },
                { key: "status", label: "Status" },
                { key: "next", label: "Next step" },
              ]}
              rows={rows.map((r) => {
                const items = r.items.map((i) => `${i.quantity} × ${i.title}`).join(", ");
                const wish = r.preferred === "replacement" ? "Replacement" : "Refund";
                return {
                  id: r.id,
                  label: `return for ${r.number}`,
                  href: `/admin/orders/${r.order_id}#returns`,
                  cells: {
                    order: <span className="font-semibold">{r.number}</span>,
                    asked: <span className="whitespace-nowrap">{whenText(r.created_at)}</span>,
                    customer: r.name,
                    items: <span className="block max-w-72 truncate">{items}</span>,
                    reason: <span className="block max-w-52 truncate">{r.reason}</span>,
                    wish,
                    status: <ReturnBadge status={r.status} />,
                    next: <span className="text-ad-sub">{NEXT[r.status] ?? ""}</span>,
                  },
                  small: (
                    <>
                      <span className="flex items-center justify-between gap-3">
                        <span className="font-semibold">{r.number}</span>
                        <ReturnBadge status={r.status} />
                      </span>
                      <span className="mt-0.5 block truncate text-ad-sub">
                        {r.name}, {whenInText(r.created_at)}
                      </span>
                      <span className="block truncate">{items}</span>
                      <span className="block truncate text-ad-sub">
                        {r.reason}. {wish}.
                      </span>
                    </>
                  ),
                };
              })}
            />
          )}
          <Pager path="/admin/orders/returns" params={params} page={page} size={size} total={total} />
        </Card>
      )}
    </Page>
  );
}
