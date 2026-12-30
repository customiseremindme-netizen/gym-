"use client";

import { useState } from "react";
import { checkPaymentAction, collectCashAction, confirmUpiAction, markPaidAction, paymentLinkAction } from "@/app/admin/_actions/orders";
import { formatINR } from "@/lib/money";
import { ActionButton, useAction } from "../ui/action-button";
import { Button } from "../ui/button";
import { SelectField, TextField } from "../ui/fields";
import { Modal } from "../ui/modal";
import { PayLink } from "./pay-link";

type Facts = {
  id: string;
  number: string;
  name: string;
  phone: string;
  noMail: string | null;
  /** Still to be paid. */
  duePaise: number;
  /** Waiting for a payment before it counts as an order. */
  waiting: boolean;
  method: string;
  cashDue: boolean;
  storeName: string;
  canPayOnline: boolean;
};

/** Buttons for money that still has to come in. */
export function PayActions({ order }: { order: Facts }) {
  const [open, setOpen] = useState<"paid" | "upi" | "link" | null>(null);
  const [url, setUrl] = useState<{ url: string; emailed: boolean } | null>(null);
  const { busy, run } = useAction();
  const close = () => setOpen(null);
  const link = (email: boolean) =>
    run(
      () => paymentLinkAction(order.id, email),
      (answer) => {
        const data = answer.data as { url: string } | undefined;
        if (answer.ok && data) setUrl({ url: data.url, emailed: email });
      },
    );

  if (order.cashDue) {
    return (
      <ActionButton variant="primary" action={() => collectCashAction(order.id)} confirm={{ title: "Cash received?", text: `Marks ${formatINR(order.duePaise)} as paid${order.noMail ? "" : " and emails the invoice"}.`, button: "Cash received" }}>
        Cash received
      </ActionButton>
    );
  }
  if (!order.waiting) return null;
  return (
    <>
      {["razorpay", "phonepe"].includes(order.method) ? <ActionButton action={() => checkPaymentAction(order.id)}>Check the payment</ActionButton> : null}
      {order.canPayOnline ? <Button onClick={() => setOpen("link")}>Send a link to pay</Button> : null}
      <Button variant="primary" onClick={() => setOpen(order.method === "upi_manual" ? "upi" : "paid")}>
        {order.method === "upi_manual" ? "Confirm UPI payment" : "Mark as paid"}
      </Button>
      {open === "paid" ? <PaidModal order={order} onClose={close} /> : null}
      {open === "upi" ? <UpiModal order={order} onClose={close} onOther={() => setOpen("paid")} /> : null}
      {open === "link" ? (
        <Modal
          open
          onClose={() => {
            close();
            setUrl(null);
          }}
          title="Link to pay"
          footer={
            url ? null : (
              <>
                <Button busy={busy} onClick={() => link(false)}>
                  Just make the link
                </Button>
                {!order.noMail ? (
                  <Button variant="primary" busy={busy} onClick={() => link(true)}>
                    Email it to the customer
                  </Button>
                ) : null}
              </>
            )
          }
        >
          {url ? (
            <PayLink url={url.url} name={order.name} phone={order.phone} number={order.number} totalPaise={order.duePaise} storeName={order.storeName} emailed={url.emailed} />
          ) : (
            <p>
              The customer opens the link, sees this order and pays {formatINR(order.duePaise)} there. {!order.noMail ? "You can email it, or copy it and send it on WhatsApp." : "Copy it and send it on WhatsApp."} An older link for this order stops working.
            </p>
          )}
        </Modal>
      ) : null}
    </>
  );
}

const WAYS = ["Cash", "UPI", "Bank transfer", "Card machine", "Cheque", "Other"];

function PaidModal({ order, onClose }: { order: Facts; onClose: () => void }) {
  const [how, setHow] = useState("Cash");
  const [reference, setReference] = useState("");
  const { busy, run } = useAction();
  return (
    <Modal
      open
      onClose={onClose}
      title={`Mark ${formatINR(order.duePaise)} as paid`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            busy={busy}
            onClick={() =>
              run(
                () => markPaidAction(order.id, how, reference),
                (answer) => {
                  if (answer.ok) onClose();
                },
              )
            }
          >
            Mark as paid
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <p>Only do this when the money has arrived. The order is confirmed and ready to pack, and the customer gets an email.</p>
        <SelectField label="Paid by" value={how} onChange={setHow} options={WAYS.map((w) => ({ value: w, label: w }))} />
        <TextField label="Payment number (optional)" value={reference} onChange={setReference} maxLength={40} hint="From your UPI app or bank, to find it again later." spellCheck={false} />
      </div>
    </Modal>
  );
}

function UpiModal({ order, onClose, onOther }: { order: Facts; onClose: () => void; onOther: () => void }) {
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string>();
  const { busy, run } = useAction();
  return (
    <Modal
      open
      onClose={onClose}
      title="Confirm UPI payment"
      footer={
        <>
          <Button onClick={onOther}>Paid another way</Button>
          <Button
            variant="primary"
            busy={busy}
            onClick={() =>
              run(
                () => confirmUpiAction(order.id, reference),
                (answer) => {
                  if (answer.ok) onClose();
                  else setError(answer.errors?.reference);
                },
              )
            }
          >
            Confirm payment
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <p>
          Look in your UPI app for {formatINR(order.duePaise)} with the note {order.number}. When it&apos;s there, type its UPI transaction number.
        </p>
        <TextField label="UPI transaction number (UTR)" value={reference} onChange={setReference} error={error} inputMode="numeric" spellCheck={false} />
      </div>
    </Modal>
  );
}
