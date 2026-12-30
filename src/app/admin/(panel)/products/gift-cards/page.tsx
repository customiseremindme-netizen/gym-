import type { Metadata } from "next";
import { Gift } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { LinkButton } from "@/components/admin/ui/button";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { IndexTable } from "@/components/admin/ui/index-table";
import { Card, EmptyState, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { dayText, whenText } from "@/lib/admin/format";
import { GIFT_CARD_SORTS, loadGiftCards, type GiftCardState } from "@/lib/admin/gift-cards";
import type { SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { formatINR } from "@/lib/money";
import { pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Gift cards" };

const PATH = "/admin/products/gift-cards";

export default async function GiftCardsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("giftcards.write");
  const params = await searchParams;
  const { rows, total, page, size, any, active, openPaise } = await loadGiftCards(params);
  return (
    <Page
      title="Gift cards"
      width="full"
      subtitle={active ? `${formatINR(openPaise)} left to spend on ${pluralize(active, "card")}` : undefined}
      actions={
        <LinkButton href={`${PATH}/new`} variant="primary">
          New gift card
        </LinkButton>
      }
    >
      {any === 0 ? (
        <Card>
          <EmptyState
            icon={Gift}
            title="Make a gift card"
            action={
              <LinkButton href={`${PATH}/new`} variant="primary">
                New gift card
              </LinkButton>
            }
          >
            For presents, prizes or a customer who had trouble. The customer types the code at checkout. Refunds as store credit show here too.
          </EmptyState>
        </Card>
      ) : (
        <Card flush>
          <IndexFilters
            tabs={[
              { label: "All", value: "" },
              { label: "Can be used", value: "active" },
              { label: "Used up", value: "used" },
              { label: "Expired", value: "expired" },
              { label: "Switched off", value: "disabled" },
            ]}
            search="Search by customer, note or the end of the code"
            sorts={GIFT_CARD_SORTS}
            defaultSort="new"
          />
          {rows.length === 0 ? (
            <EmptyState title="No gift cards found">Try other words, or another tab.</EmptyState>
          ) : (
            <IndexTable
              label="Gift cards"
              columns={[
                { key: "card", label: "Code ends in" },
                { key: "customer", label: "Customer" },
                { key: "made", label: "Made", sort: ["new", "old"] },
                { key: "expires", label: "Works until", className: "max-lg:hidden" },
                { key: "state", label: "Status" },
                { key: "left", label: "Money left", align: "right", sort: ["balance-high", "balance-low"] },
              ]}
              rows={rows.map((g) => ({
                id: g.id,
                label: `gift card ending in ${g.last4}`,
                href: `${PATH}/${g.id}`,
                cells: {
                  card: <span className="font-mono font-semibold">{g.last4}</span>,
                  customer: (
                    <span className="block max-w-64 truncate">
                      {g.recipient_name || g.recipient_email || <span className="text-ad-sub">Nobody yet</span>}
                      {g.note ? <span className="block truncate text-ad-sub">{g.note}</span> : null}
                    </span>
                  ),
                  made: <span className="whitespace-nowrap">{whenText(g.created_at)}</span>,
                  expires: g.expires_on ? dayText(g.expires_on) : <span className="text-ad-sub">No end</span>,
                  state: <CardBadge state={g.state} />,
                  left: (
                    <span className="whitespace-nowrap">
                      {formatINR(g.balance_paise)} <span className="text-ad-sub">of {formatINR(g.initial_paise)}</span>
                    </span>
                  ),
                },
                small: (
                  <>
                    <span className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate font-semibold">{g.recipient_name || g.recipient_email || `Card ${g.last4}`}</span>
                      <span className="shrink-0 tabular-nums">{formatINR(g.balance_paise)}</span>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-3 text-ad-sub">
                      <span>
                        Ends in <span className="font-mono">{g.last4}</span>
                      </span>
                      {g.state === "active" ? null : <CardBadge state={g.state} />}
                    </span>
                  </>
                ),
              }))}
            />
          )}
          <Pager path={PATH} params={params} page={page} size={size} total={total} />
        </Card>
      )}
    </Page>
  );
}

const STATES: Record<GiftCardState, { label: string; tone: "good" | "plain" | "bad" }> = {
  active: { label: "Can be used", tone: "good" },
  used: { label: "Used up", tone: "plain" },
  expired: { label: "Expired", tone: "plain" },
  disabled: { label: "Switched off", tone: "bad" },
};

const CardBadge = ({ state }: { state: GiftCardState }) => <Badge tone={STATES[state].tone}>{STATES[state].label}</Badge>;
