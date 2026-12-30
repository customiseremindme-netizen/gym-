import type { Metadata } from "next";
import { ShoppingBasket } from "lucide-react";
import { remindCartAction } from "@/app/admin/_actions/orders";
import { ActionButton } from "@/components/admin/ui/action-button";
import { Badge } from "@/components/admin/ui/badge";
import { adButton, TextLink } from "@/components/admin/ui/button";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { Banner, Card, EmptyState, Figures, Page, Stack } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { Thumb } from "@/components/admin/ui/thumb";
import { whenInText, whenText } from "@/lib/admin/format";
import { basketFigures, loadOpenBaskets } from "@/lib/admin/orders";
import type { SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { getEmailEnv } from "@/lib/env";
import { formatINR } from "@/lib/money";
import { getAllSettings } from "@/lib/settings";
import { firstName, whatsAppHref } from "@/lib/whatsapp-templates";

export const metadata: Metadata = { title: "Abandoned checkouts" };

const percent = (part: number, of: number) => (of > 0 ? `${Math.round((part / of) * 100)}%` : "–");

export default async function AbandonedPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage("orders.read");
  const params = await searchParams;
  const [{ rows, total, page, size }, figures, settings] = await Promise.all([loadOpenBaskets(params), basketFigures(), getAllSettings()]);
  const canRemind = access.permissions.has("orders.write") || access.permissions.has("marketing.write");
  const automatic = settings.abandoned.enabled;
  const mailReady = !!getEmailEnv();
  return (
    <Page title="Abandoned checkouts" subtitle="Customers who filled in the checkout but didn't order. The last 30 days.">
      <Stack>
        {canRemind && !mailReady ? (
          <Banner tone="warn" title="Email isn't connected yet" action={access.permissions.has("settings.write") ? <TextLink href="/admin/settings/integrations">Connect email</TextLink> : null}>
            Until then you can write to these customers on WhatsApp, but reminder emails can&apos;t go out.
          </Banner>
        ) : canRemind && !automatic ? (
          <Banner action={access.permissions.has("settings.write") ? <TextLink href="/admin/settings/checkout">Checkout settings</TextLink> : null}>
            Reminders can go out by themselves, a few hours after someone leaves. They only go to customers who ticked the reminder box.
          </Banner>
        ) : null}
        <Figures
          items={[
            { label: "Reached checkout", value: figures.reached },
            { label: "Ordered", value: `${figures.ordered} (${percent(figures.ordered, figures.reached)})` },
            { label: "Reminded", value: figures.reminded },
            { label: "Ordered after a reminder", value: figures.recovered },
          ]}
        />
        <Card flush>
          <IndexFilters
            tabs={[
              { label: "All", value: "" },
              { label: "Can be reminded", value: "open" },
              { label: "Reminded", value: "reminded" },
            ]}
          />
          {rows.length === 0 ? (
            <EmptyState icon={ShoppingBasket} title="No unfinished checkouts">
              Good news: nobody is stuck. Baskets show here when someone starts the checkout and doesn&apos;t finish it.
            </EmptyState>
          ) : (
            <ul className="border-t border-ad-line">
              {rows.map((b) => (
                <li key={b.id} className="grid gap-x-6 gap-y-3 border-b border-ad-line px-4 py-3.5 last:border-0 md:grid-cols-[13rem_minmax(0,1fr)_auto]">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{b.contact?.name ?? "A visitor"}</p>
                    <p className="text-ad-sub">{whenText(b.at)}</p>
                    {b.contact ? (
                      <>
                        <p className="truncate text-ad-sub">{b.contact.email}</p>
                        <p className="mt-1.5">{b.remindedAt ? <Badge tone="info">Reminded {whenInText(b.remindedAt)}</Badge> : null}</p>
                      </>
                    ) : (
                      <p className="mt-1 text-ad-sub">Didn&apos;t ask for a reminder</p>
                    )}
                  </div>
                  <ul className="grid min-w-0 content-start gap-1.5">
                    {b.items.map((i, n) => (
                      <li key={n} className="flex items-center gap-2.5">
                        <Thumb url={i.image} name={i.title} size="sm" />
                        <span className="min-w-0 flex-1 truncate">
                          {i.quantity} × {i.title}
                          <span className="text-ad-sub">, {i.variant}</span>
                          {i.stock !== null && i.stock < i.quantity ? <span className="text-ad-warn-ink"> ({i.stock <= 0 ? "sold out" : `only ${i.stock} left`})</span> : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center gap-2 md:flex-col md:items-end">
                    <span className="font-semibold tabular-nums max-md:mr-auto">{formatINR(b.totalPaise)}</span>
                    {canRemind && b.contact ? (
                      <>
                        <ActionButton
                          action={remindCartAction.bind(null, b.id)}
                          disabled={!mailReady}
                          confirm={b.remindedAt ? { title: "Send another reminder?", text: "This customer already got one. Too many emails can annoy people.", button: "Send again" } : undefined}
                        >
                          {b.remindedAt ? "Remind again" : "Send a reminder"}
                        </ActionButton>
                        {b.contact.phone ? (
                          <a
                            href={whatsAppHref(
                              b.contact.phone,
                              `Hi ${firstName(b.contact.name)}, this is ${settings.store.name}. You left ${b.items.length === 1 ? b.items[0]!.title : `${b.items[0]!.title} and more`} in your basket. Can we help you with your order?`,
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className={adButton()}
                          >
                            WhatsApp
                          </a>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Pager path="/admin/orders/abandoned" params={params} page={page} size={size} total={total} />
        </Card>
      </Stack>
    </Page>
  );
}
