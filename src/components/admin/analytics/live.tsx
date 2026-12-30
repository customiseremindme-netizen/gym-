"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { whenInText } from "@/lib/admin/format";
import type { Live } from "@/lib/admin/overview";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { BarList, ColumnChart, StatTile } from "../charts";
import { PaymentBadge } from "../ui/badge";
import { Card, Page } from "../ui/page";

const EVERY = 10_000;
const MINUTES = Array.from({ length: 30 }, (_, i) => (i === 29 ? "Now" : `${29 - i} min ago`));

/** The shop at this moment. Asks again every few seconds, but only while someone is looking. */
export function LiveView({ start, openOrders }: { start: Live; openOrders: boolean }) {
  const [now, setNow] = useState(start);
  const [lost, setLost] = useState(false);

  useEffect(() => {
    let over = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        try {
          const answer = await fetch("/api/admin/live", { cache: "no-store" });
          if (!answer.ok) throw new Error(String(answer.status));
          const fresh = (await answer.json()) as Live;
          if (over) return;
          setNow(fresh);
          setLost(false);
        } catch {
          if (over) return;
          setLost(true);
        }
      }
      clearTimeout(timer);
      timer = setTimeout(look, EVERY);
    };
    const back = () => {
      if (document.visibilityState === "visible") void look();
    };
    timer = setTimeout(look, EVERY);
    document.addEventListener("visibilitychange", back);
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, []);

  return (
    <Page
      title="Live view"
      back={{ href: "/admin/analytics", label: "analytics" }}
      width="full"
      badges={
        <span className="flex items-center gap-1.5 text-ad-sub">
          <span aria-hidden className={cn("size-2 rounded-full", lost ? "bg-ad-danger" : "bg-[#29845a] motion-safe:animate-pulse")} />
          {lost ? "Can't reach the shop, trying again" : "Updates every 10 seconds"}
        </span>
      }
    >
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="In your shop right now">
          <p className="text-5xl/none font-semibold tabular-nums">{now.visitors_now.toLocaleString("en-IN")}</p>
          <p className="mt-1 text-ad-sub">{now.visitors_now === 1 ? "visitor" : "visitors"} in the last 5 minutes</p>
          <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-ad-line pt-3">
            {(
              [
                ["Filled a basket", now.with_basket],
                ["At the checkout", now.checking_out],
                ["Open baskets", now.open_baskets],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-ad-sub">{label}</dt>
                <dd className="text-lg/6 font-semibold tabular-nums">{value.toLocaleString("en-IN")}</dd>
              </div>
            ))}
          </dl>
          <h3 className="mb-2 mt-5 font-medium text-ad-sub">Visitors last seen, minute by minute</h3>
          <ColumnChart values={now.per_minute} labels={MINUTES} unit="count" label="Visitors in the last 30 minutes" height={112} />
        </Card>
        <div className="grid content-start gap-3">
          <div className="grid grid-cols-2 gap-3">
            <StatTile label="Sales today" value={now.sales_today_paise} unit="money" />
            <StatTile label="Orders today" value={now.orders_today} unit="count" />
            <StatTile label="Visits today" value={now.sessions_today} unit="count" />
            <StatTile label="Pages viewed today" value={now.views_today} unit="count" />
          </div>
          <Card title="Where today's visitors come from">
            <BarList unit="count" rows={now.sources.map((s) => ({ label: s.label, value: s.sessions }))} share={now.sessions_today} empty="No visitors yet today" />
          </Card>
        </div>
        <Card title="Orders in the last 24 hours" flush={now.orders.length > 0} className="lg:col-span-2">
          {now.orders.length ? (
            <ul className="border-t border-ad-line">
              {now.orders.map((o) => {
                const row = (
                  <>
                    <span className="font-semibold">{o.order_number}</span>
                    <span className="min-w-0 truncate text-ad-sub max-sm:order-3 max-sm:col-span-2">
                      {o.city ? `${o.city}, ` : "Ordered "}
                      {whenInText(o.placed_at)}
                    </span>
                    <span className="max-sm:hidden">
                      <PaymentBadge status={o.payment_status} />
                    </span>
                    <span className="text-right font-medium tabular-nums">{formatINR(o.total_paise)}</span>
                  </>
                );
                const look = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2.5 sm:grid-cols-[6.5rem_minmax(0,1fr)_auto_6rem]";
                return (
                  <li key={o.id} className="border-b border-ad-line last:border-0">
                    {openOrders ? (
                      <Link href={`/admin/orders/${o.id}`} className={cn(look, "hover:bg-ad-hover")}>
                        {row}
                      </Link>
                    ) : (
                      <div className={look}>{row}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-ad-sub">No orders yet. New ones show here by themselves.</p>
          )}
        </Card>
      </div>
    </Page>
  );
}
