import type { Metadata } from "next";
import { ChevronRight, CircleCheck } from "lucide-react";
import Link from "next/link";
import { FulfilmentBadge, PaymentBadge } from "@/components/admin/ui/badge";
import { TextLink } from "@/components/admin/ui/button";
import { Metrics } from "@/components/admin/home/metrics";
import { SetupGuide } from "@/components/admin/home/setup-guide";
import { Card, Columns, Page, Stack } from "@/components/admin/ui/page";
import { Thumb } from "@/components/admin/ui/thumb";
import { getAdminAlerts } from "@/lib/admin/alerts";
import { getLaunchChecklist } from "@/lib/admin/checklist";
import { resolveRange } from "@/lib/admin/date-range";
import { whenText } from "@/lib/admin/format";
import { loadOverview } from "@/lib/admin/overview";
import { requireStaffPage } from "@/lib/auth/session";
import { getUserDb } from "@/lib/db/client";
import { getReadyPool } from "@/lib/db/install";
import { all, decode } from "@/lib/db/rpc/helpers";
import { formatINR } from "@/lib/money";
import { getAllSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Home" };

const DOTS = { bad: "bg-ad-danger", wait: "bg-[#d69e00]", plain: "bg-[#8a8a8a]" } as const;

export default async function AdminHome() {
  const { access } = await requireStaffPage("dashboard.view");
  const can = access.permissions;
  const db = (await getUserDb())!;
  const pool = await getReadyPool();
  const range = resolveRange({ range: "30d" });
  const seesSetup = can.has("settings.write");

  const [settings, overview, alerts, steps, orders, low, demo] = await Promise.all([
    getAllSettings(),
    can.has("reports.view") ? loadOverview(db, range) : null,
    getAdminAlerts(can),
    seesSetup ? getLaunchChecklist() : [],
    can.has("orders.read")
      ? all(
          pool,
          `SELECT id, order_number, customer_name, total_paise, status, payment_status, fulfillment_status, placed_at FROM orders
            WHERE status = 'placed' ORDER BY placed_at DESC LIMIT 6`,
        )
      : [],
    can.has("inventory.read")
      ? all(
          pool,
          `SELECT v.id, v.title, v.stock, p.id AS product_id, p.title AS product, (SELECT url FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order LIMIT 1) AS image
             FROM product_variants v JOIN products p ON p.id = v.product_id
            WHERE v.is_active = 1 AND v.track_stock = 1 AND p.status = 'published' AND v.stock <= v.low_stock_threshold ORDER BY v.stock, p.title LIMIT 6`,
        )
      : [],
    all(pool, "SELECT COUNT(*) AS n FROM products WHERE is_demo = 1"),
  ]);
  const live = settings.launch.live;
  const guide = seesSetup && steps.some((s) => !s.done);

  return (
    <Page title="Home" subtitle={overview ? "The last 30 days, compared with the 30 days before" : undefined}>
      <Stack>
        {guide ? <SetupGuide items={steps} live={live} demoCount={Number(demo[0]?.n ?? 0)} canLaunch={seesSetup} /> : null}
        {overview ? <Metrics metrics={overview.metrics.slice(0, 4)} period="Last 30 days" open={overview.open} /> : null}
        <Columns
          asideFirst
          aside={
            <Card title="Waiting for you" flush={alerts.items.length > 0}>
              {alerts.items.length ? (
                <ul className="border-t border-ad-line">
                  {alerts.items.map((a) => (
                    <li key={a.id} className="border-b border-ad-line last:border-0">
                      <Link href={a.href} className="flex items-start gap-2.5 px-4 py-2.5 hover:bg-ad-hover">
                        <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOTS[a.tone])} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">{a.text}</span>
                          <span className="block text-ad-sub">{a.hint}</span>
                        </span>
                        <ChevronRight aria-hidden className="mt-0.5 size-4 shrink-0 text-ad-sub" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex items-start gap-2 text-ad-sub">
                  <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
                  All caught up. New orders, returns and messages show here.
                </p>
              )}
            </Card>
          }
        >
          {can.has("orders.read") ? (
            <Card title="Latest orders" flush={orders.length > 0} actions={orders.length ? <TextLink href="/admin/orders">See all</TextLink> : null}>
              {orders.length ? (
                <ul className="border-t border-ad-line">
                  {orders.map((row) => {
                    const o = decode<{ id: string; order_number: string; customer_name: string; total_paise: number; status: string; payment_status: string; fulfillment_status: string; placed_at: string }>(
                      "orders",
                      row,
                    )!;
                    return (
                      <li key={o.id} className="border-b border-ad-line last:border-0">
                        <Link href={`/admin/orders/${o.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 hover:bg-ad-hover sm:grid-cols-[6.5rem_minmax(0,1fr)_auto_auto]">
                          <span className="font-semibold">{o.order_number}</span>
                          <span className="min-w-0 truncate max-sm:order-3 max-sm:col-span-2">
                            {o.customer_name}
                            <span className="block truncate text-ad-sub">{whenText(o.placed_at)}</span>
                          </span>
                          <span className="flex flex-wrap gap-1.5 max-sm:order-4 max-sm:col-span-2 sm:justify-end">
                            <PaymentBadge status={o.payment_status} />
                            <FulfilmentBadge status={o.fulfillment_status} />
                          </span>
                          <span className="text-right font-medium tabular-nums sm:w-20">{formatINR(o.total_paise)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-ad-sub">Your first order will show here. You can also add one yourself, for example after a phone call.</p>
              )}
            </Card>
          ) : null}
          {low.length ? (
            <Card title="Running low" flush actions={<TextLink href="/admin/products/inventory?view=low">See all</TextLink>}>
              <ul className="border-t border-ad-line">
                {low.map((v) => (
                  <li key={v.id} className="border-b border-ad-line last:border-0">
                    <Link href={`/admin/products/${v.product_id}`} className="flex items-center gap-2.5 px-4 py-2 hover:bg-ad-hover">
                      <Thumb url={v.image} name={v.product} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{v.product}</span>
                        <span className="block truncate text-ad-sub">{v.title}</span>
                      </span>
                      <span className={cn("shrink-0 tabular-nums", v.stock <= 0 ? "font-semibold text-ad-bad-ink" : "text-ad-sub")}>{v.stock <= 0 ? "Sold out" : `${v.stock} left`}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </Columns>
      </Stack>
    </Page>
  );
}
