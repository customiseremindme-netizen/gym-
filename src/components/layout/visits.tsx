"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

/** Tells the shop's own statistics that a page was opened (no cookies, see lib/analytics). */
export function VisitCounter() {
  const path = usePathname();
  const first = useRef(true);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const body = JSON.stringify({
      path,
      referrer: first.current ? document.referrer : null,
      utmSource: params.get("utm_source") ?? (params.has("gclid") ? "google" : params.has("fbclid") ? "facebook" : null),
      campaign: params.get("utm_campaign"),
    });
    first.current = false;
    // After the page has settled, so it never competes with loading it.
    const timer = setTimeout(() => void fetch("/api/visit", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {}), 600);
    return () => clearTimeout(timer);
  }, [path]);
  return null;
}

type Tag = { (...args: unknown[]): void; callMethod?: (...args: unknown[]) => void; queue?: unknown[]; push?: unknown; loaded?: boolean; version?: string };
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: Tag;
  }
}

const CHOICE = "shop:statistics";
const listeners = new Set<() => void>();
const readChoice = () => {
  try {
    return localStorage.getItem(CHOICE);
  } catch {
    return "no";
  }
};
function choose(value: "yes" | "no") {
  try {
    localStorage.setItem(CHOICE, value);
  } catch {
    // Not remembered: asked again on the next visit.
  }
  listeners.forEach((tell) => tell());
}

function addScript(src: string) {
  const script = document.createElement("script");
  script.async = true;
  script.src = src;
  document.head.append(script);
}

/** Google Analytics and Meta Pixel, only if the owner switched them on and only after the visitor says yes. */
export function OutsideStatistics({ ga4Id, metaPixelId }: { ga4Id: string; metaPixelId: string }) {
  const wanted = !!(ga4Id || metaPixelId);
  const choice = useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    readChoice,
    () => "unknown",
  );
  const path = usePathname();
  const [started, setStarted] = useState(false);
  const inEditor = path.startsWith("/preview/");

  useEffect(() => {
    if (!wanted || choice !== "yes" || started || inEditor) return;
    if (ga4Id && !window.gtag) {
      window.dataLayer = window.dataLayer ?? [];
      window.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params -- Google reads the arguments object itself
        window.dataLayer!.push(arguments);
      };
      window.gtag("js", new Date());
      window.gtag("config", ga4Id, { send_page_view: false });
      addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`);
    }
    if (metaPixelId && !window.fbq) {
      const fbq: Tag = (...args) => (fbq.callMethod ? fbq.callMethod(...args) : fbq.queue!.push(args));
      fbq.queue = [];
      fbq.push = fbq;
      fbq.loaded = true;
      fbq.version = "2.0";
      window.fbq = fbq;
      addScript("https://connect.facebook.net/en_US/fbevents.js");
      fbq("init", metaPixelId);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the outside scripts exist from here on
    setStarted(true);
  }, [wanted, choice, started, inEditor, ga4Id, metaPixelId]);

  useEffect(() => {
    if (!started) return;
    window.gtag?.("event", "page_view", { page_path: path, page_location: location.href });
    window.fbq?.("track", "PageView");
  }, [started, path]);

  if (!wanted || choice || inEditor) return null;
  return (
    <div role="region" aria-label="Statistics cookies" className="no-print box fixed inset-x-4 bottom-20 z-50 mx-auto max-w-xl animate-rise bg-white p-5 shadow-pop lg:bottom-6 lg:left-6 lg:mx-0">
      <p className="text-[0.95rem] text-body">May we use cookies from Google and Meta to count visits and see which adverts work? The shop works the same either way.</p>
      <div className="mt-4 flex gap-3">
        <Button size="sm" variant="ink" onClick={() => choose("yes")}>
          Allow
        </Button>
        <Button size="sm" variant="outline" onClick={() => choose("no")}>
          No thanks
        </Button>
      </div>
    </div>
  );
}

/** Reports a finished order to Google Analytics and Meta, once per order. */
export function PurchaseReport({ orderNumber, valuePaise }: { orderNumber: string; valuePaise: number }) {
  useEffect(() => {
    const key = `shop:reported:${orderNumber}`;
    const timer = setTimeout(() => {
      try {
        if (sessionStorage.getItem(key) || (!window.gtag && !window.fbq)) return;
        sessionStorage.setItem(key, "1");
      } catch {
        return;
      }
      window.gtag?.("event", "purchase", { transaction_id: orderNumber, value: valuePaise / 100, currency: "INR" });
      window.fbq?.("track", "Purchase", { value: valuePaise / 100, currency: "INR" });
    }, 1200);
    return () => clearTimeout(timer);
  }, [orderNumber, valuePaise]);
  return null;
}
