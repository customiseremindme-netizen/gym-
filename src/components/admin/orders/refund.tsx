"use client";

import { useState } from "react";
import { refundAction } from "@/app/admin/_actions/orders";
import { formatINR } from "@/lib/money";
import type { RefundRoom } from "@/lib/orders/refund-room";
import { useAction } from "../ui/action-button";
import { Button } from "../ui/button";
import { CopyLine } from "../ui/copy";
import { CheckField, ChoiceField, MoneyField, TextField } from "../ui/fields";
import { Modal } from "../ui/modal";

type Way = "provider" | "gift_card" | "store_credit" | "manual";

const REASONS = ["Item was damaged", "Wrong item sent", "Item was out of stock", "Customer changed their mind", "Late delivery", "Quality problem"];

/** Sends money back, or notes that you did. */
export function RefundModal({
  order,
  room,
  returnId,
  suggestPaise,
  reason: firstReason = "",
  canRestock,
  onClose,
}: {
  order: { id: string; provider: "Razorpay" | "PhonePe" | null; noMail: string | null };
  room: RefundRoom;
  returnId?: string;
  /** What the returned items were sold for. */
  suggestPaise?: number;
  reason?: string;
  /** Nothing was sent yet, so the items can go back in stock. */
  canRestock?: boolean;
  onClose: () => void;
}) {
  const [way, setWay] = useState<Way>(room.online > 0 ? "provider" : room.giftCard > 0 ? "gift_card" : "manual");
  const most = way === "provider" ? room.online : way === "gift_card" ? room.giftCard : room.left;
  const [amount, setAmount] = useState(() => ((suggestPaise ? Math.min(suggestPaise, most) : most) / 100).toFixed(2).replace(/\.00$/, ""));
  const [reason, setReason] = useState(firstReason);
  const [restock, setRestock] = useState(false);
  const [notify, setNotify] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [code, setCode] = useState<string | null>(null);
  const { busy, run } = useAction();
  const all = Number(amount) * 100 >= room.left;

  if (code) {
    return (
      <Modal open onClose={onClose} title="Store credit is ready" footer={<Button onClick={onClose}>Done</Button>}>
        <div className="grid gap-3">
          <p>{!order.noMail ? "The customer gets this code by email too." : "Send this code to the customer. They type it at checkout."} We can&apos;t show it again later.</p>
          <CopyLine text={code} label="Gift card code" />
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title="Refund"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            busy={busy}
            onClick={() =>
              run(
                () => refundAction({ orderId: order.id, amount, way, reason, restock: !!canRestock && all && restock, returnId, notify: !order.noMail && notify }),
                (answer) => {
                  if (!answer.ok) setErrors(answer.errors ?? {});
                  else if ((answer.data as { code?: string } | undefined)?.code) setCode((answer.data as { code: string }).code);
                  else onClose();
                },
              )
            }
          >
            {way === "manual" ? "Note the refund" : way === "store_credit" ? "Give store credit" : "Send refund"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <ChoiceField<Way>
          label="How does the money go back?"
          value={way}
          onChange={setWay}
          options={[
            ...(order.provider ? [{ value: "provider" as const, label: `Back the way it was paid, through ${order.provider}`, hint: room.online > 0 ? `Up to ${formatINR(room.online)}. The bank needs 5 to 7 working days.` : "Everything paid online went back already.", disabled: room.online <= 0 }] : []),
            ...(room.giftCard > 0 ? [{ value: "gift_card" as const, label: "Back on the gift card they used", hint: `Up to ${formatINR(room.giftCard)}. Right away.` }] : []),
            { value: "store_credit" as const, label: "As store credit", hint: "Makes a gift card for the customer, with a code for their next order." },
            { value: "manual" as const, label: "I send it myself", hint: "For example by UPI, bank transfer or cash. This only notes it here." },
          ]}
        />
        <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
          <MoneyField label="Amount" value={amount} onChange={setAmount} hint={`At most ${formatINR(most)}`} error={errors.amount} />
          <TextField label="Reason" value={reason} onChange={setReason} list="refund-reasons" maxLength={300} error={errors.reason} hint="Kept with the order." />
          <datalist id="refund-reasons">
            {REASONS.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </div>
        {canRestock ? <CheckField label="Put the items back in stock" hint={all ? undefined : "Only when the whole amount goes back."} disabled={!all} value={all && restock} onChange={setRestock} /> : null}
        {way !== "store_credit" ? <CheckField label="Email the customer about the refund" hint={order.noMail ?? undefined} disabled={!!order.noMail} value={!order.noMail && notify} onChange={setNotify} /> : null}
      </div>
    </Modal>
  );
}
