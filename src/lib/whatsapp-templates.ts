import { formatINR } from "@/lib/money";
import { pluralize } from "@/lib/utils";

/**
 * Ready-written WhatsApp messages staff can send from the admin with one tap
 * (they open WhatsApp with the text filled in; nothing is sent automatically).
 * Only facts from the order and the store's settings are used.
 */
export type WaTemplate = { id: string; label: string; text: string };

type OrderLike = {
  order_number: string;
  customer_name: string;
  total_paise: number;
  gift_card_paise?: number | null;
  refunded_paise?: number | null;
  payment_method: string;
  payment_status: string;
  status: string;
  fulfillment_status: string;
  cancel_reason?: string | null;
};

type ShipmentLike = { carrier?: string | null; tracking_number?: string | null; tracking_url?: string | null } | null | undefined;

export function firstName(name: string | null | undefined): string {
  return String(name ?? "").trim().split(/\s+/)[0] || "there";
}

export function orderWhatsAppTemplates(input: {
  order: OrderLike;
  shipment?: ShipmentLike;
  siteUrl: string;
  storeName: string;
  upiId?: string;
  returns: { window_days: number; fresh_window_days: number };
}): WaTemplate[] {
  const { order, shipment, siteUrl, storeName, upiId, returns } = input;
  const hi = `Hi ${firstName(order.customer_name)},`;
  const no = order.order_number;
  const total = formatINR(order.total_paise);
  const due = formatINR(order.total_paise - (order.gift_card_paise ?? 0));
  const trackPage = `${siteUrl}/track-order?order=${encodeURIComponent(no)}`;
  const sign = `\n\n${storeName}`;
  const courier = shipment?.carrier?.trim();
  const awb = shipment?.tracking_number?.trim();
  const link = shipment?.tracking_url?.trim();
  // Opens a page on the shop's site with the number large and a "Copy" button:
  // WhatsApp itself can only copy a whole message, not just the number.
  const copyPage = awb && /^[A-Za-z0-9-]{4,40}$/.test(awb) ? `${siteUrl}/track/${encodeURIComponent(awb)}${courier ? `?c=${encodeURIComponent(courier)}` : ""}` : "";
  const trackLines = [
    courier ? `Courier: ${courier}` : "",
    awb ? `Tracking number: ${awb}` : "",
    copyPage ? `Copy the number: ${copyPage}` : "",
    `Track it here: ${link || trackPage}`,
  ]
    .filter(Boolean)
    .join("\n");
  const isCod = order.payment_method === "cod";
  const problemWindow = returns.window_days > 0 ? `within ${pluralize(returns.window_days, "day")}${returns.fresh_window_days > 0 ? ` (fresh items: ${returns.fresh_window_days === 1 ? "24 hours" : pluralize(returns.fresh_window_days, "day")})` : ""}` : "as soon as you can";

  const t: WaTemplate[] = [
    { id: "greeting", label: "Write your own", text: `${hi} this is ${storeName} about your order ${no}. ` },
    {
      id: "confirmed",
      label: "Order confirmed",
      text: `${hi} thank you for your order.\n\n${no} (${total}) is confirmed and we're getting it ready. We'll message you again when it ships.\n\nFollow it here: ${trackPage}${sign}`,
    },
  ];
  if (isCod) {
    t.push({
      id: "cod_confirm",
      label: "Confirm cash on delivery",
      text: `${hi} we have your cash on delivery order ${no} for ${due}.\n\nPlease reply YES so we can send it, and keep ${due} ready when it arrives.${sign}`,
    });
  }
  if (!isCod && ["unpaid", "failed"].includes(order.payment_status) && !["cancelled", "expired"].includes(order.status)) {
    t.push({
      id: "payment_reminder",
      label: "Payment reminder",
      text: `${hi} your order ${no} is waiting for a payment of ${due}.${
        upiId ? `\n\nYou can pay by UPI to ${upiId} and send us the screenshot here.` : "\n\nIf the payment didn't go through, reply here and we'll help you complete it."
      }${sign}`,
    });
  }
  if (["paid", "partially_refunded"].includes(order.payment_status)) {
    t.push({ id: "paid", label: "Payment received", text: `${hi} we've received your payment for order ${no}. Thank you. We'll ship it soon.${sign}` });
  }
  t.push(
    { id: "packed", label: "Packed", text: `${hi} your order ${no} is packed and goes to the courier next.${sign}` },
    {
      id: "shipped",
      label: "Shipped, with tracking",
      text: `${hi} your order ${no} is on its way.\n\n${trackLines}${isCod ? `\n\nPlease keep ${due} ready for when it arrives.` : ""}${sign}`,
    },
    { id: "out_for_delivery", label: "Out for delivery", text: `${hi} your order ${no} should reach you today. Please keep your phone near you for the delivery person.${isCod ? ` Amount to pay: ${due}.` : ""}${sign}` },
    { id: "delayed", label: "Running late", text: `${hi} sorry, your order ${no} is taking longer than we expected. We're following up with the courier and will write again soon.\n\nTrack it here: ${link || trackPage}${sign}` },
    { id: "delivered", label: "Delivered", text: `${hi} your order ${no} has been delivered.\n\nIf anything isn't right, tell us ${problemWindow}. A photo helps.${sign}` },
    { id: "address", label: "Confirm the address", text: `${hi} we're packing your order ${no}. Could you confirm your full address and PIN code, or share your location here?${sign}` },
    {
      id: "cancelled",
      label: "Cancelled",
      text: `${hi} your order ${no} has been cancelled.${order.cancel_reason ? `\nReason: ${order.cancel_reason}` : ""}${
        ["paid", "partially_refunded", "refunded"].includes(order.payment_status) ? "\n\nWhat you paid goes back the way it came." : ""
      }\n\nReply here if you have a question.${sign}`,
    },
  );
  if ((order.refunded_paise ?? 0) > 0) {
    t.push({
      id: "refunded",
      label: "Refund sent",
      text: `${hi} we've sent a refund of ${formatINR(order.refunded_paise ?? 0)} for order ${no}. Banks usually take 5 to 7 working days to show it.${sign}`,
    });
  }
  return t;
}

export function contactWhatsAppTemplates(input: { name: string; subject?: string | null; storeName: string; kind: "message" | "wholesale" | "customer"; company?: string | null }): WaTemplate[] {
  const hi = `Hi ${firstName(input.name)},`;
  const sign = `\n\n${input.storeName}`;
  if (input.kind === "wholesale") {
    const about = input.company ? ` for ${input.company}` : "";
    return [
      { id: "greeting", label: "Write your own", text: `${hi} this is ${input.storeName} about your wholesale enquiry${about}. ` },
      { id: "received", label: "Ask for details", text: `${hi} thank you for your wholesale enquiry${about}. Which products, how much of each and which city? We'll send you a quote.${sign}` },
      { id: "call", label: "Ask for a call time", text: `${hi} thank you for writing about wholesale. When is a good time to call you?${sign}` },
    ];
  }
  if (input.kind === "customer") {
    return [
      { id: "greeting", label: "Write your own", text: `${hi} this is ${input.storeName}. ` },
      { id: "thanks", label: "Thank you", text: `${hi} thank you for shopping with us. If you need anything, just reply here.${sign}` },
    ];
  }
  const about = input.subject ? ` about "${input.subject}"` : "";
  return [
    { id: "greeting", label: "Write your own", text: `${hi} this is ${input.storeName}, replying to your message${about}. ` },
    { id: "received", label: "Message received", text: `${hi} we have your message${about} and will get back to you soon.${sign}` },
  ];
}

/** The message that goes with a private link to pay for an order. */
export function paymentLinkText(input: { name: string; number: string; totalPaise: number; url: string; storeName: string }): string {
  return `Hi ${firstName(input.name)}, your order ${input.number} for ${formatINR(input.totalPaise)} is ready.\n\nYou can see it and pay here:\n${input.url}\n\n${input.storeName}`;
}

/** Opens WhatsApp with a message written for this Indian mobile number. */
export const whatsAppHref = (phone: string, text: string) => `https://wa.me/91${phone.replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(text)}`;
