import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GiftCardButtons, GiftCardDetails } from "@/components/admin/gift-cards/gift-card";
import { Badge } from "@/components/admin/ui/badge";
import { TextLink } from "@/components/admin/ui/button";
import { Card, Columns, Page } from "@/components/admin/ui/page";
import { whenInText, whenText } from "@/lib/admin/format";
import { loadGiftCard } from "@/lib/admin/gift-cards";
import { requireStaffPage } from "@/lib/auth/session";
import { todayIst } from "@/lib/db/rpc/helpers";
import { formatINR } from "@/lib/money";
import { GIFT_CARD_LINES } from "@/lib/products/gift-card";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Gift card" };

export default async function GiftCardPage({ params }: { params: Promise<{ id: string }> }) {
  const { access } = await requireStaffPage("giftcards.write");
  const { id } = await params;
  const card = /^[0-9a-f-]{36}$/.test(id) ? await loadGiftCard(id) : null;
  if (!card) notFound();
  const canSeeOrders = access.permissions.has("orders.read");
  const share = Math.round((card.balance_paise / card.initial_paise) * 100);

  return (
    <Page
      title={`Gift card ending in ${card.last4}`}
      back={{ href: "/admin/products/gift-cards", label: "gift cards" }}
      badges={card.state === "disabled" ? <Badge tone="bad">Switched off</Badge> : card.state === "expired" ? <Badge>Expired</Badge> : card.state === "used" ? <Badge>Used up</Badge> : undefined}
      subtitle={`Made ${whenInText(card.created_at)}${card.madeBy ? ` by ${card.madeBy}` : ""}`}
      actions={<GiftCardButtons id={card.id} state={card.state} balance={card.balance_paise} initial={card.initial_paise} />}
    >
      <Columns
        asideFirst
        aside={
          <Card>
            <p className="text-2xl/8 font-bold tabular-nums">{formatINR(card.balance_paise)}</p>
            <p className="text-ad-sub">left of {formatINR(card.initial_paise)}</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-ad-fill" aria-hidden>
              <div className="h-full rounded-full bg-ad-text" style={{ width: `${share}%` }} />
            </div>
            {card.message ? <p className="mt-3 border-t border-ad-line pt-3 text-ad-sub">Message: {card.message}</p> : null}
          </Card>
        }
      >
        <GiftCardDetails
          key={card.id}
          id={card.id}
          today={todayIst()}
          start={{ recipient_name: card.recipient_name ?? "", recipient_email: card.recipient_email ?? "", message: card.message ?? "", note: card.note ?? "", expires_on: card.expires_on ?? "" }}
        />
        <Card title="History" flush>
          <ul className="border-t border-ad-line">
            {card.lines.map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-4 border-b border-ad-line px-4 py-2.5 last:border-0">
                <span className="min-w-0">
                  {GIFT_CARD_LINES[l.reason] ?? l.reason}
                  {l.order ? <> in {canSeeOrders ? <TextLink href={`/admin/orders/${l.order.id}`}>{l.order.number}</TextLink> : l.order.number}</> : null}
                  <span className="block text-ad-sub">
                    {whenText(l.at)}
                    {l.by ? ` by ${l.by}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className={cn("block font-semibold", l.paise > 0 && "text-ad-good-ink")}>
                    {l.paise > 0 ? "+" : "−"}
                    {formatINR(Math.abs(l.paise))}
                  </span>
                  <span className="block text-ad-sub">{formatINR(l.after)} left</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </Columns>
    </Page>
  );
}
