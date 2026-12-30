/** How much of an order can still go back, and by which way. Safe to use in the browser too. */
export type RefundRoom = {
  /** Everything that wasn't refunded yet. */
  left: number;
  /** What the payment provider can send back. */
  online: number;
  /** What can go back on the gift card used for the order. */
  giftCard: number;
};

export function refundRoomOf(
  order: { payment_method: string; total_paise: number; refunded_paise: number; gift_card_paise: number },
  refunds: { provider: string; amount_paise: number; status: string }[],
): RefundRoom {
  const back = (names: string[]) => refunds.filter((r) => names.includes(r.provider) && r.status !== "failed").reduce((sum, r) => sum + r.amount_paise, 0);
  const left = Math.max(0, order.total_paise - order.refunded_paise);
  const paidOnline = ["razorpay", "phonepe"].includes(order.payment_method);
  return {
    left,
    online: paidOnline ? Math.max(0, Math.min(left, order.total_paise - order.gift_card_paise - back(["razorpay", "phonepe"]))) : 0,
    giftCard: Math.max(0, Math.min(left, order.gift_card_paise - back(["gift_card"]))),
  };
}

/** What a number of returned pieces of one line was sold for, after discounts. */
export function piecesValue(line: { line_total_paise: number; discount_paise: number; quantity: number }, pieces: number): number {
  if (line.quantity <= 0) return 0;
  return Math.round(((line.line_total_paise - line.discount_paise) * Math.min(pieces, line.quantity)) / line.quantity);
}
