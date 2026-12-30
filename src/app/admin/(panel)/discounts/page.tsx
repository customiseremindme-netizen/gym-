import type { Metadata } from "next";
import { BadgePercent } from "lucide-react";
import { deleteDiscountsAction, switchDiscountsAction } from "@/app/admin/_actions/discounts";
import { NewDiscount } from "@/components/admin/discounts/new-discount";
import { DiscountBadge } from "@/components/admin/discounts/state-badge";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { IndexTable } from "@/components/admin/ui/index-table";
import { Card, EmptyState, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { DISCOUNT_SORTS, loadDiscounts, type DiscountListRow } from "@/lib/admin/discounts";
import { whenInText } from "@/lib/admin/format";
import type { SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { formatINR } from "@/lib/money";

export const metadata: Metadata = { title: "Discounts" };

const usedText = (d: DiscountListRow) => (d.limit === null ? String(d.used) : `${d.used} of ${d.limit}`);

function whenRuns(d: DiscountListRow): string {
  if (d.state === "planned" && d.startsAt) return `From ${whenInText(d.startsAt)}`;
  if (d.endsAt) return `${d.state === "ended" ? "Ended" : "Until"} ${whenInText(d.endsAt)}`;
  return "No end";
}

export default async function DiscountsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("marketing.write");
  const params = await searchParams;
  const { rows, total, any, page, size } = await loadDiscounts(params);
  return (
    <Page title="Discounts" subtitle="Codes customers type in, and offers that apply by themselves" width="full" actions={any ? <NewDiscount /> : undefined}>
      <Card flush>
        {any === 0 ? (
          <EmptyState icon={BadgePercent} title="Give customers a reason to order today" action={<NewDiscount />}>
            Make a code for your next post or message, or an offer that applies by itself, like free delivery from ₹499.
          </EmptyState>
        ) : (
          <>
            <IndexFilters
              tabs={[
                { label: "All", value: "" },
                { label: "Active", value: "on" },
                { label: "Planned", value: "planned" },
                { label: "Past and off", value: "past" },
              ]}
              search="Search by code or name"
              filters={[
                {
                  param: "method",
                  label: "How it works",
                  options: [
                    { value: "code", label: "With a code" },
                    { value: "automatic", label: "By itself" },
                  ],
                },
                {
                  param: "type",
                  label: "Kind",
                  options: [
                    { value: "money", label: "Money off" },
                    { value: "buy", label: "Buy some, get some" },
                    { value: "shipping", label: "Free delivery" },
                  ],
                },
              ]}
              sorts={DISCOUNT_SORTS}
              defaultSort="new"
            />
            {rows.length === 0 ? (
              <EmptyState title="No discounts found">Try other words, or choose another tab.</EmptyState>
            ) : (
              <IndexTable
                label="Discounts"
                columns={[
                  { key: "name", label: "Discount", sort: ["name", "name-za"] },
                  { key: "state", label: "Status" },
                  { key: "method", label: "How it works" },
                  { key: "runs", label: "Runs", sort: ["ends", "new"] },
                  { key: "used", label: "Used", align: "right", sort: ["used", "used-low"] },
                  { key: "given", label: "Given away", align: "right" },
                ]}
                bulk={[
                  { label: "Switch on", run: switchDiscountsAction.bind(null, true) },
                  { label: "Switch off", run: switchDiscountsAction.bind(null, false) },
                  { label: "Delete", run: deleteDiscountsAction, tone: "critical", confirm: { title: "Delete {n}?", text: "Discounts used in orders stay in your records and are only switched off.", button: "Delete", tone: "critical" } },
                ]}
                rows={rows.map((d) => ({
                  id: d.id,
                  label: d.code ?? d.title,
                  href: `/admin/discounts/${d.id}`,
                  cells: {
                    name: (
                      <span className="block min-w-60">
                        <span className="block font-semibold">{d.code ?? d.title}</span>
                        <span className="block text-ad-sub">{d.what}</span>
                      </span>
                    ),
                    state: <DiscountBadge state={d.state} />,
                    method: d.code ? "Code" : "By itself",
                    runs: whenRuns(d),
                    used: usedText(d),
                    given: d.givenPaise ? formatINR(d.givenPaise) : "",
                  },
                  small: (
                    <span className="flex items-start gap-3">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{d.code ?? d.title}</span>
                        <span className="block text-ad-sub">{d.what}</span>
                        <span className="block text-ad-sub">Used {usedText(d)}. {whenRuns(d)}</span>
                      </span>
                      <DiscountBadge state={d.state} />
                    </span>
                  ),
                }))}
              />
            )}
            <Pager path="/admin/discounts" params={params} page={page} size={size} total={total} />
          </>
        )}
      </Card>
    </Page>
  );
}
