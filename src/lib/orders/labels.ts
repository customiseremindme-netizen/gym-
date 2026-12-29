/** How an order was paid, in plain words (safe to use in the browser too). */
export function paymentMethodLabel(method: string): string {
  switch (method) {
    case "cod":
      return "Cash on delivery";
    case "razorpay":
      return "Online (Razorpay)";
    case "phonepe":
      return "Online (PhonePe)";
    case "upi_manual":
      return "UPI";
    case "gift_card":
      return "Gift card";
    case "manual":
      return "Paid to the store";
    default:
      return method;
  }
}

export const refundProviderLabel = (provider: string): string =>
  ({ razorpay: "Razorpay", phonepe: "PhonePe", manual: "Sent by you", gift_card: "Gift card", store_credit: "Store credit" })[provider] ?? provider;

export const RETURN_STATUS: Record<string, string> = {
  requested: "Waiting for reply",
  approved: "Approved",
  received: "Items received",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};
