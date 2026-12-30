"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { archiveOrdersAction, cancelOrderAction, resendEmailAction } from "@/app/admin/_actions/orders";
import { formatINR } from "@/lib/money";
import type { RefundRoom } from "@/lib/orders/refund-room";
import { useAction } from "../ui/action-button";
import { Button, LinkButton } from "../ui/button";
import { CheckField, SelectField, TextField } from "../ui/fields";
import { Menu, type MenuItem } from "../ui/menu";
import { Modal } from "../ui/modal";
import { RefundModal } from "./refund";

type Facts = {
  id: string;
  number: string;
  noMail: string | null;
  provider: "Razorpay" | "PhonePe" | null;
  archived: boolean;
  cancelled: boolean;
  open: boolean;
  invoice: boolean;
  paid: boolean;
  nothingSent: boolean;
  room: RefundRoom;
  mails: { value: string; label: string }[];
  newer: string | null;
  older: string | null;
  can: { write: boolean; refund: boolean; cancel: boolean };
};

type Mail = Parameters<typeof resendEmailAction>[1];

/** The buttons at the top of an order. */
export function OrderActions({ order }: { order: Facts }) {
  const [open, setOpen] = useState<"refund" | "cancel" | "mail" | null>(null);
  const close = () => setOpen(null);
  const { can } = order;
  const print: MenuItem[] = [
    { label: "Packing slip", icon: "print", href: `/admin/print/packing?ids=${order.id}`, newTab: true },
    ...(order.invoice
      ? [
          { label: "Invoice", icon: "print" as const, href: `/invoice/${encodeURIComponent(order.number)}`, newTab: true },
          { label: "Invoice as PDF", icon: "download" as const, href: `/invoice/${encodeURIComponent(order.number)}/pdf`, newTab: true },
        ]
      : []),
  ];
  const more: MenuItem[] = [
    ...(can.write ? [{ label: "Make another like this", icon: "copy" as const, href: `/admin/orders/new?from=${order.id}` }] : []),
    ...(can.write && !order.noMail && order.mails.length ? [{ label: "Send an email again", icon: "mail" as const, onSelect: () => setOpen("mail") }] : []),
    ...(can.write ? [order.archived ? { label: "Bring back from the archive", icon: "archive" as const, action: () => archiveOrdersAction(false, [order.id]) } : { label: "Archive", icon: "archive" as const, action: () => archiveOrdersAction(true, [order.id]) }] : []),
    ...(can.cancel && order.open ? [{ label: "Cancel order", icon: "delete" as const, tone: "critical" as const, line: true, onSelect: () => setOpen("cancel") }] : []),
  ];
  return (
    <>
      {can.refund && order.paid && order.room.left > 0 ? <Button onClick={() => setOpen("refund")}>Refund</Button> : null}
      <Menu label="Print" items={print} />
      <Menu label="More actions" items={more} />
      <span className="flex gap-1 max-sm:hidden">
        {order.newer ? (
          <LinkButton href={`/admin/orders/${order.newer}`} size="icon" aria-label="Newer order" title="Newer order">
            <ChevronLeft aria-hidden />
          </LinkButton>
        ) : null}
        {order.older ? (
          <LinkButton href={`/admin/orders/${order.older}`} size="icon" aria-label="Older order" title="Older order">
            <ChevronRight aria-hidden />
          </LinkButton>
        ) : null}
      </span>
      {open === "refund" ? <RefundModal order={{ id: order.id, provider: order.provider, noMail: order.noMail }} room={order.room} canRestock={order.nothingSent && !order.cancelled} onClose={close} /> : null}
      {open === "cancel" ? <CancelModal order={order} onClose={close} /> : null}
      {open === "mail" ? <MailModal order={order} onClose={close} /> : null}
    </>
  );
}

const REASONS = ["The customer changed their mind", "An item is out of stock", "The payment didn't arrive", "We can't deliver to this address", "The customer didn't answer", "This order was a mistake"];

function CancelModal({ order, onClose }: { order: Facts; onClose: () => void }) {
  const [choice, setChoice] = useState(REASONS[0]!);
  const [other, setOther] = useState("");
  const [restock, setRestock] = useState(true);
  const [refund, setRefund] = useState(true);
  const [notify, setNotify] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const owed = order.paid && order.room.left > 0;
  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title={`Cancel ${order.number}?`}
      footer={
        <>
          <Button onClick={onClose}>Keep the order</Button>
          <Button
            variant="critical"
            busy={busy}
            onClick={() =>
              run(
                () => cancelOrderAction({ orderId: order.id, reason: choice || other, restock, refund: owed && refund, notify: !order.noMail && notify }),
                (answer) => {
                  if (answer.ok) onClose();
                  else setErrors(answer.errors ?? {});
                },
              )
            }
          >
            Cancel order
          </Button>
        </>
      }
    >
      <div className="grid gap-3.5">
        <SelectField label="Why?" value={choice} onChange={setChoice} options={[...REASONS.map((r) => ({ value: r, label: r })), { value: "", label: "Something else" }]} hint="The customer sees this reason." />
        {choice === "" ? <TextField label="Your reason" value={other} onChange={setOther} maxLength={300} error={errors.reason} /> : null}
        <CheckField label="Put the items back in stock" value={restock} onChange={setRestock} />
        {owed && order.can.refund ? (
          <CheckField
            label={`Refund ${formatINR(order.room.online || order.room.left)}`}
            hint={order.room.online > 0 ? `Goes back through ${order.provider}.` : "Only notes the refund. You send the money yourself, for example by UPI."}
            value={refund}
            onChange={setRefund}
          />
        ) : null}
        <CheckField label="Email the customer" hint={order.noMail ?? undefined} disabled={!!order.noMail} value={!order.noMail && notify} onChange={setNotify} />
      </div>
    </Modal>
  );
}

function MailModal({ order, onClose }: { order: Facts; onClose: () => void }) {
  const [mail, setMail] = useState(order.mails[0]!.value);
  const { busy, run } = useAction();
  return (
    <Modal
      open
      onClose={onClose}
      title="Send an email again"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            busy={busy}
            onClick={() =>
              run(
                () => resendEmailAction(order.id, mail as Mail),
                (answer) => {
                  if (answer.ok) onClose();
                },
              )
            }
          >
            Send
          </Button>
        </>
      }
    >
      <SelectField label="Which one?" value={mail} onChange={setMail} options={order.mails} />
    </Modal>
  );
}
