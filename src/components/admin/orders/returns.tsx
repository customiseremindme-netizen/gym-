"use client";

import { useState } from "react";
import { closeReturnAction, decideReturnAction, receiveReturnAction } from "@/app/admin/_actions/orders";
import type { RefundRoom } from "@/lib/orders/refund-room";
import { ActionButton, useAction } from "../ui/action-button";
import { Button, LinkButton } from "../ui/button";
import { CheckField, NumberField, TextareaField } from "../ui/fields";
import { Modal } from "../ui/modal";
import { RefundModal } from "./refund";

type Props = {
  request: { id: string; status: string; preferred: string | null; reason: string; items: { order_item_id: string; title: string; quantity: number }[] };
  order: { id: string; provider: "Razorpay" | "PhonePe" | null; noMail: string | null; paid: boolean };
  room: RefundRoom;
  /** What the returned items were sold for, less discounts. */
  worthPaise: number;
  can: { write: boolean; refund: boolean };
};

/** The next step of a return: answer it, note what came back, send the money. */
export function ReturnActions({ request, order, room, worthPaise, can }: Props) {
  const [open, setOpen] = useState<"approved" | "declined" | "receive" | "refund" | null>(null);
  const close = () => setOpen(null);
  const replacement = request.preferred === "replacement";
  const refund =
    can.refund && order.paid && room.left > 0 ? (
      <Button variant={replacement ? "secondary" : "primary"} onClick={() => setOpen("refund")}>
        Refund
      </Button>
    ) : null;
  if (["completed", "declined", "cancelled"].includes(request.status)) return null;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {request.status === "requested" && can.write ? (
        <>
          <Button onClick={() => setOpen("declined")}>Decline</Button>
          <Button variant="primary" onClick={() => setOpen("approved")}>
            Approve
          </Button>
        </>
      ) : null}
      {request.status === "approved" ? (
        <>
          {refund}
          {can.write ? (
            <Button variant={refund && !replacement ? "secondary" : "primary"} onClick={() => setOpen("receive")}>
              Items came back
            </Button>
          ) : null}
        </>
      ) : null}
      {request.status === "received" ? (
        <>
          {can.write ? (
            <ActionButton action={() => closeReturnAction(request.id)} confirm={{ title: "Close this return?", text: "Do this when everything is settled, for example after you sent a replacement.", button: "Close return" }}>
              Close
            </ActionButton>
          ) : null}
          {refund}
          {replacement && can.write ? (
            <LinkButton href={`/admin/orders/new?from=${order.id}`} variant="primary">
              Send a replacement
            </LinkButton>
          ) : null}
        </>
      ) : null}
      {open === "approved" || open === "declined" ? <AnswerModal decision={open} returnId={request.id} replacement={replacement} noMail={order.noMail} onClose={close} /> : null}
      {open === "receive" ? <ReceiveModal request={request} onClose={close} /> : null}
      {open === "refund" ? <RefundModal order={order} room={room} returnId={request.id} suggestPaise={worthPaise} reason={`Return: ${request.reason}`} onClose={close} /> : null}
    </div>
  );
}

function AnswerModal({ decision, returnId, replacement, noMail, onClose }: { decision: "approved" | "declined"; returnId: string; replacement: boolean; noMail: string | null; onClose: () => void }) {
  const yes = decision === "approved";
  const [reply, setReply] = useState(yes ? (replacement ? "We'll send you a replacement. Please keep the item until we've been in touch." : "Please pack the items well. We'll be in touch about the pickup, and your refund follows once they reach us.") : "");
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState<string>();
  const { busy, run } = useAction();
  return (
    <Modal
      open
      onClose={onClose}
      title={yes ? "Approve this return" : "Decline this return"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant={yes ? "primary" : "critical"}
            busy={busy}
            onClick={() =>
              run(
                () => decideReturnAction({ returnId, decision, reply, notify: !noMail && notify }),
                (answer) => {
                  if (answer.ok) onClose();
                  else setError(answer.errors?.reply);
                },
              )
            }
          >
            {yes ? "Approve" : "Decline"}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <TextareaField label={yes ? "What should the customer do next?" : "Why?"} value={reply} onChange={setReply} rows={3} maxLength={1000} error={error} hint="The customer sees this on their order page." />
        <CheckField label="Email the customer" hint={noMail ?? undefined} disabled={!!noMail} value={!noMail && notify} onChange={setNotify} />
      </div>
    </Modal>
  );
}

function ReceiveModal({ request, onClose }: { request: Props["request"]; onClose: () => void }) {
  const [rows, setRows] = useState(() => request.items.map((i) => ({ ...i, max: i.quantity, restock: false })));
  const { busy, run } = useAction();
  const change = (id: string, patch: Partial<(typeof rows)[number]>) => setRows((now) => now.map((r) => (r.order_item_id === id ? { ...r, ...patch } : r)));
  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title="What came back?"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!rows.some((r) => r.quantity > 0)}
            onClick={() =>
              run(
                () => receiveReturnAction({ returnId: request.id, items: rows.map((r) => ({ order_item_id: r.order_item_id, quantity: Math.min(r.max, Math.max(0, Math.trunc(r.quantity))), restock: r.restock })) }),
                (answer) => {
                  if (answer.ok) onClose();
                },
              )
            }
          >
            Save
          </Button>
        </>
      }
    >
      <ul className="grid gap-4">
        {rows.map((r) => (
          <li key={r.order_item_id} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_7rem] sm:items-start">
            <span>
              <span className="block font-medium">{r.title}</span>
              <CheckField className="mt-1.5" label="It can be sold again: put it back in stock" value={r.restock} onChange={(restock) => change(r.order_item_id, { restock })} />
            </span>
            <NumberField label={`How many of ${r.title} came back`} labelHidden value={r.quantity} onChange={(v) => change(r.order_item_id, { quantity: v ?? 0 })} min={0} max={r.max} suffix={`of ${r.max}`} />
          </li>
        ))}
      </ul>
    </Modal>
  );
}
