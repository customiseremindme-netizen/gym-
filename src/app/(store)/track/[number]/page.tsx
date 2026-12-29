import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { getSetting } from "@/lib/settings";
import { courierTrackingUrl, findCourier } from "@/lib/shipping/couriers";
import { CopyButton } from "@/components/orders/copy-button";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Your tracking number", robots: { index: false, follow: false } };

/** Opened from the link in a "your order is on its way" message: the courier's number, ready to copy. */
export default async function TrackingNumberPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ c?: string }> }) {
  const [{ number: raw }, { c }] = await Promise.all([params, searchParams]);
  const number = decodeURIComponent(raw).trim();
  if (!/^[A-Za-z0-9-]{4,40}$/.test(number)) notFound();
  const courier = findCourier((await getSetting("shipping")).couriers, typeof c === "string" ? c.slice(0, 60) : null);
  const link = courierTrackingUrl(courier, number);
  return (
    <div className="wrap-site pt-8 lg:pt-12">
      <div className="max-w-2xl">
        <h1 className="display text-[2.6rem] sm:text-6xl">Your tracking number</h1>
        {courier ? <p className="mt-4 text-lg">Your parcel is with {courier.name}.</p> : null}
        <p className="box narrow mt-8 select-all break-all bg-wash px-5 py-4 text-3xl font-bold tabular-nums text-ink sm:text-4xl">{number}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <CopyButton value={number} label="Copy the number" variant="primary" size="lg" />
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: "outline", size: "lg" })}>
              Open {courier!.name} <ExternalLink aria-hidden className="size-4" />
            </a>
          ) : null}
        </div>
        {link && !courier?.tracking_url.includes("{awb}") ? <p className="mt-4 text-muted">Copy the number first, then paste it on the courier&apos;s page.</p> : null}
        <p className="mt-8">
          You can also{" "}
          <Link href="/track-order" className="font-semibold text-leaf underline underline-offset-4">
            look up your order here
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
