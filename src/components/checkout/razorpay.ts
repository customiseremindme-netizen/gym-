"use client";

import type { RazorpayPayment } from "@/app/actions/checkout";

type Success = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type RazorpayWindow = { open: () => void; on: (event: string, handler: (r: { error?: { description?: string } }) => void) => void };

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayWindow;
  }
}

const SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
let loading: Promise<boolean> | null = null;

/** Razorpay's own script, loaded only when somebody is about to pay with it. */
function loadRazorpay(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  loading ??= new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve(!!window.Razorpay);
    script.onerror = () => {
      loading = null;
      resolve(false);
    };
    document.body.append(script);
  });
  return loading;
}

export type PayOutcome =
  /** Checked by the shop: go to the order. */
  | { outcome: "done"; href: string }
  /** Closed without paying. `problem` is what the bank said, if a try failed. */
  | { outcome: "closed"; problem: string | null }
  | { outcome: "unavailable" };

const orderHref = (p: RazorpayPayment) => `/orders/${p.orderNumber}${p.token ? `?token=${encodeURIComponent(p.token)}` : ""}`;

/** Opens Razorpay's payment window and waits until it is paid or closed. */
export async function payWithRazorpay(payment: RazorpayPayment): Promise<PayOutcome> {
  if (!(await loadRazorpay()) || !window.Razorpay) return { outcome: "unavailable" };
  return new Promise((resolve) => {
    let problem: string | null = null;
    const popup = new window.Razorpay!({
      key: payment.keyId,
      order_id: payment.razorpayOrderId,
      amount: payment.amountPaise,
      currency: "INR",
      name: payment.name,
      description: payment.description,
      prefill: payment.prefill,
      notes: { order_number: payment.orderNumber },
      theme: { color: payment.color },
      retry: { enabled: true, max_count: 3 },
      modal: { confirm_close: true, ondismiss: () => resolve({ outcome: "closed", problem }) },
      handler: async (paid: Success) => {
        try {
          const res = await fetch("/api/payments/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...paid, order_number: payment.orderNumber, token: payment.token || undefined }),
          });
          const answer = (await res.json()) as { redirectTo?: string };
          resolve({ outcome: "done", href: answer.redirectTo ?? orderHref(payment) });
        } catch {
          // The connection dropped after paying: Razorpay tells the shop itself.
          resolve({ outcome: "done", href: orderHref(payment) });
        }
      },
    });
    popup.on("payment.failed", (r) => {
      problem = r.error?.description ?? "The payment didn't go through.";
    });
    popup.open();
  });
}
