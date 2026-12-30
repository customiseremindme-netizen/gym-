import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const TONES = {
  plain: "bg-black/[0.07] text-ad-text",
  good: "bg-ad-good text-ad-good-ink",
  info: "bg-ad-info text-ad-info-ink",
  wait: "bg-ad-wait text-ad-wait-ink",
  warn: "bg-ad-warn text-ad-warn-ink",
  bad: "bg-ad-bad text-ad-bad-ink",
} as const;

export type BadgeTone = keyof typeof TONES;
export type Progress = "none" | "half" | "full";

/** The small dot that shows how far something is: empty, half or full. */
function Pip({ progress }: { progress: Progress }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden className="-ml-0.5 size-2.5 shrink-0">
      <circle cx="6" cy="6" r="4.6" fill={progress === "full" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.7" />
      {progress === "half" ? <path d="M6 1.4a4.6 4.6 0 0 0 0 9.2z" fill="currentColor" /> : null}
    </svg>
  );
}

export function Badge({ tone = "plain", progress, children, className }: { tone?: BadgeTone; progress?: Progress; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex w-max max-w-full items-center gap-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-xs/4 font-[550]", TONES[tone], className)}>
      {progress ? <Pip progress={progress} /> : null}
      {children}
    </span>
  );
}

type Look = { label: string; tone: BadgeTone; progress?: Progress };

const PAYMENT: Record<string, Look> = {
  paid: { label: "Paid", tone: "plain", progress: "full" },
  cod_collected: { label: "Paid (cash)", tone: "plain", progress: "full" },
  cod_pending: { label: "Cash on delivery", tone: "warn", progress: "none" },
  unpaid: { label: "Payment pending", tone: "warn", progress: "none" },
  failed: { label: "Payment failed", tone: "bad", progress: "none" },
  expired: { label: "Expired", tone: "plain", progress: "none" },
  partially_refunded: { label: "Partly refunded", tone: "plain", progress: "half" },
  refunded: { label: "Refunded", tone: "plain", progress: "full" },
};

const FULFILMENT: Record<string, Look> = {
  unfulfilled: { label: "Unfulfilled", tone: "wait", progress: "none" },
  processing: { label: "Processing", tone: "wait", progress: "half" },
  packed: { label: "Packed", tone: "info", progress: "half" },
  partially_shipped: { label: "Partly sent", tone: "wait", progress: "half" },
  shipped: { label: "Sent", tone: "info", progress: "full" },
  delivered: { label: "Delivered", tone: "plain", progress: "full" },
  returned: { label: "Returned", tone: "plain", progress: "full" },
  cancelled: { label: "Cancelled", tone: "plain" },
};

const PARCEL: Record<string, Look> = {
  pending: { label: "Waiting for collection", tone: "wait", progress: "none" },
  packed: { label: "Packed", tone: "info", progress: "half" },
  shipped: { label: "Sent", tone: "info", progress: "half" },
  in_transit: { label: "On the way", tone: "info", progress: "half" },
  out_for_delivery: { label: "Out for delivery", tone: "info", progress: "half" },
  delivered: { label: "Delivered", tone: "good", progress: "full" },
  returned: { label: "Coming back", tone: "warn", progress: "full" },
  cancelled: { label: "Cancelled", tone: "plain" },
};

const PRODUCT: Record<string, Look> = {
  published: { label: "Active", tone: "good" },
  draft: { label: "Draft", tone: "info" },
  archived: { label: "Archived", tone: "plain" },
};

const RETURN: Record<string, Look> = {
  requested: { label: "Return requested", tone: "wait", progress: "none" },
  approved: { label: "Return approved", tone: "info", progress: "half" },
  received: { label: "Return received", tone: "warn", progress: "half" },
  completed: { label: "Return closed", tone: "plain", progress: "full" },
  declined: { label: "Return declined", tone: "plain" },
  cancelled: { label: "Return cancelled", tone: "plain" },
};

const known = (map: Record<string, Look>, value: string): Look => map[value] ?? { label: value.replace(/_/g, " "), tone: "plain" };

export function PaymentBadge({ status, orderStatus }: { status: string; orderStatus?: string }) {
  const look = orderStatus === "expired" && status === "unpaid" ? PAYMENT.expired! : orderStatus === "cancelled" && ["unpaid", "cod_pending"].includes(status) ? { label: "Nothing to pay", tone: "plain" as const } : known(PAYMENT, status);
  return (
    <Badge tone={look.tone} progress={look.progress}>
      {look.label}
    </Badge>
  );
}
export function FulfilmentBadge({ status }: { status: string }) {
  const look = known(FULFILMENT, status);
  return (
    <Badge tone={look.tone} progress={look.progress}>
      {look.label}
    </Badge>
  );
}
export function ParcelBadge({ status }: { status: string }) {
  const look = known(PARCEL, status);
  return (
    <Badge tone={look.tone} progress={look.progress}>
      {look.label}
    </Badge>
  );
}
export function ProductBadge({ status }: { status: string }) {
  const look = known(PRODUCT, status);
  return <Badge tone={look.tone}>{look.label}</Badge>;
}
export function ReturnBadge({ status }: { status: string }) {
  const look = known(RETURN, status);
  return (
    <Badge tone={look.tone} progress={look.progress}>
      {look.label}
    </Badge>
  );
}
export const PAYMENT_LABELS = Object.fromEntries(Object.entries(PAYMENT).map(([k, v]) => [k, v.label]));
export const PARCEL_LABELS = Object.fromEntries(Object.entries(PARCEL).map(([k, v]) => [k, v.label]));
export const FULFILMENT_LABELS = Object.fromEntries(Object.entries(FULFILMENT).map(([k, v]) => [k, v.label]));
