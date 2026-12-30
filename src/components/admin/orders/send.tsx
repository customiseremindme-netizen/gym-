"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { bookShiprocketAction, cancelParcelAction, sendItemsAction, setStepAction, syncParcelAction, updateParcelAction } from "@/app/admin/_actions/orders";
import { pluralize } from "@/lib/utils";
import { useAction } from "../ui/action-button";
import { Button } from "../ui/button";
import { CheckField, NumberField, SelectField, TextField } from "../ui/fields";
import { Menu, type MenuItem } from "../ui/menu";
import { Modal } from "../ui/modal";
import { Thumb } from "../ui/thumb";

export type SendLine = { id: string; title: string; variant: string | null; sku: string | null; image: string | null; left: number };
export type CourierChoice = { name: string; link: string };

const OTHER = "__other";

type ParcelValues = { carrier: string; tracking_number: string; tracking_url: string };

/** Courier, tracking number and link of a parcel. */
function ParcelFields({ value, onChange, couriers, errors }: { value: ParcelValues; onChange: (value: ParcelValues) => void; couriers: CourierChoice[]; errors: Record<string, string> }) {
  const known = !value.carrier || couriers.some((c) => c.name === value.carrier);
  const [other, setOther] = useState(!known);
  const chosen = couriers.find((c) => c.name === value.carrier);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <SelectField
        label="Courier"
        value={other ? OTHER : value.carrier}
        onChange={(v) => {
          setOther(v === OTHER);
          onChange({ ...value, carrier: v === OTHER ? "" : v, tracking_url: "" });
        }}
        options={[{ value: "", label: "No courier, we deliver it" }, ...couriers.map((c) => ({ value: c.name, label: c.name })), { value: OTHER, label: "Another courier" }]}
        error={errors["parcel.carrier"] ?? errors.carrier}
      />
      {other ? <TextField label="Name of the courier" value={value.carrier} onChange={(carrier) => onChange({ ...value, carrier })} /> : null}
      <TextField
        label="Tracking number"
        value={value.tracking_number}
        onChange={(tracking_number) => onChange({ ...value, tracking_number })}
        hint={chosen?.link ? `Customers can follow it on the ${chosen.name} website.` : undefined}
        spellCheck={false}
        error={errors.tracking_number}
      />
      {other ? <TextField label="Tracking link (optional)" value={value.tracking_url} onChange={(tracking_url) => onChange({ ...value, tracking_url })} type="url" placeholder="https://" error={errors.tracking_url} className="sm:col-span-2" /> : null}
    </div>
  );
}

function Notify({ value, onChange, noMail, label, hint }: { value: boolean; onChange: (value: boolean) => void; noMail: string | null; label: string; hint?: string }) {
  return <CheckField label={label} hint={noMail ?? hint} disabled={!!noMail} value={!noMail && value} onChange={onChange} />;
}

/** Buttons below the items that still have to go out. */
export function SendActions({
  orderId,
  step,
  items,
  couriers,
  shiprocket,
  noMail,
}: {
  orderId: string;
  step: string;
  items: SendLine[];
  couriers: CourierChoice[];
  shiprocket: boolean;
  noMail: string | null;
}) {
  const [open, setOpen] = useState(false);
  const { busy, run } = useAction();
  const steps: MenuItem[] = [
    { label: "Not started", action: () => setStepAction("unfulfilled", false, [orderId]), disabled: step === "unfulfilled" },
    { label: "Being prepared", action: () => setStepAction("processing", false, [orderId]), disabled: step === "processing" },
    { label: "Packed", action: () => setStepAction("packed", false, [orderId]), disabled: step === "packed" },
  ];
  return (
    <>
      <Menu label="Change step" items={steps} />
      {shiprocket ? (
        <Button busy={busy} onClick={() => run(() => bookShiprocketAction(orderId))}>
          Book with Shiprocket
        </Button>
      ) : null}
      <Button variant="primary" onClick={() => setOpen(true)}>
        Mark as sent
      </Button>
      {open ? <SendModal orderId={orderId} items={items} couriers={couriers} noMail={noMail} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function SendModal({ orderId, items, couriers, noMail, onClose }: { orderId: string; items: SendLine[]; couriers: CourierChoice[]; noMail: string | null; onClose: () => void }) {
  const [amounts, setAmounts] = useState<Record<string, number | null>>(() => Object.fromEntries(items.map((i) => [i.id, i.left])));
  const [parcel, setParcel] = useState<ParcelValues>({ carrier: "", tracking_number: "", tracking_url: "" });
  const [notify, setNotify] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const pieces = items.reduce((sum, i) => sum + Math.min(i.left, Math.max(0, amounts[i.id] ?? 0)), 0);
  const total = items.reduce((sum, i) => sum + i.left, 0);
  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title="Mark as sent"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={pieces === 0}
            onClick={() =>
              run(
                () => sendItemsAction({ orderId, items: items.map((i) => ({ order_item_id: i.id, quantity: Math.min(i.left, Math.max(0, Math.trunc(amounts[i.id] ?? 0))) })), parcel, notify: !noMail && notify }),
                (answer) => {
                  if (answer.ok) onClose();
                  else setErrors(answer.errors ?? {});
                },
              )
            }
          >
            {pieces === total ? "Mark as sent" : `Mark ${pluralize(pieces, "item")} as sent`}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <ul className="grid gap-2.5">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-3">
              <Thumb url={i.image} name={i.title} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{i.title}</span>
                <span className="block text-ad-sub">{[i.variant, i.sku].filter(Boolean).join(", ")}</span>
              </span>
              <NumberField label={`How many of ${i.title}`} labelHidden value={amounts[i.id] ?? null} onChange={(v) => setAmounts((now) => ({ ...now, [i.id]: v }))} min={0} max={i.left} suffix={`of ${i.left}`} className="w-28 shrink-0" />
            </li>
          ))}
        </ul>
        <div className="border-t border-ad-line pt-4">
          <ParcelFields value={parcel} onChange={setParcel} couriers={couriers} errors={errors} />
        </div>
        <Notify value={notify} onChange={setNotify} noMail={noMail} label="Email the customer that it's on its way" hint={parcel.tracking_number ? "With the tracking number." : undefined} />
        {pieces < total ? <p className="text-ad-sub">The rest stays in “To send”, so you can send it later as another parcel.</p> : null}
      </div>
    </Modal>
  );
}

const MOVES: Record<string, { to: string; label: string }[]> = {
  pending: [
    { to: "packed", label: "Packed" },
    { to: "shipped", label: "Handed to the courier" },
    { to: "delivered", label: "Delivered" },
  ],
  packed: [
    { to: "shipped", label: "Handed to the courier" },
    { to: "delivered", label: "Delivered" },
  ],
  shipped: [
    { to: "in_transit", label: "On the way" },
    { to: "out_for_delivery", label: "Out for delivery" },
    { to: "delivered", label: "Delivered" },
    { to: "returned", label: "Coming back to us" },
  ],
  in_transit: [
    { to: "out_for_delivery", label: "Out for delivery" },
    { to: "delivered", label: "Delivered" },
    { to: "returned", label: "Coming back to us" },
  ],
  out_for_delivery: [
    { to: "delivered", label: "Delivered" },
    { to: "returned", label: "Coming back to us" },
  ],
  delivered: [{ to: "shipped", label: "Not delivered yet" }],
  returned: [{ to: "shipped", label: "On its way again" }],
};

/** What can be done with one parcel. */
export function ParcelActions({
  parcel,
  couriers,
  noMail,
}: {
  parcel: { id: string; status: string; carrier: string | null; tracking_number: string | null; tracking_url: string | null; label_url: string | null; synced: boolean };
  couriers: CourierChoice[];
  noMail: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const { busy, run } = useAction();
  const moves = MOVES[parcel.status] ?? [];
  const open = !["delivered", "returned", "cancelled"].includes(parcel.status);
  const items: MenuItem[] = [
    { label: parcel.tracking_number ? "Change tracking" : "Add tracking", icon: "edit", onSelect: () => setEditing(true) },
    ...(parcel.label_url ? [{ label: "Print the courier label", icon: "print" as const, href: parcel.label_url, newTab: true }] : []),
    ...(parcel.synced ? [{ label: "Update tracking", icon: "download" as const, action: () => syncParcelAction(parcel.id) }] : []),
    ...moves.map((m, i) => ({ label: m.label, line: i === 0, action: () => updateParcelAction({ shipmentId: parcel.id, status: m.to, notify: !noMail }) })),
    {
      label: "Cancel this parcel",
      icon: "delete",
      tone: "critical",
      line: true,
      action: () => cancelParcelAction(parcel.id),
      confirm: { title: "Cancel this parcel?", text: "Its items go back to “To send”. If you booked a courier, cancel the pickup there too.", button: "Cancel parcel", tone: "critical" },
    },
  ];
  return (
    <>
      {parcel.tracking_url ? (
        <a href={parcel.tracking_url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1 px-1 font-medium text-ad-link hover:underline md:min-h-7">
          Track
          <ExternalLink aria-hidden className="size-3.5" />
        </a>
      ) : null}
      <Menu label="Parcel" items={items} />
      {open ? (
        <Button busy={busy} onClick={() => run(() => updateParcelAction({ shipmentId: parcel.id, status: "delivered", notify: !noMail }))}>
          Mark as delivered
        </Button>
      ) : null}
      {editing ? <TrackingModal parcel={parcel} couriers={couriers} noMail={noMail} onClose={() => setEditing(false)} /> : null}
    </>
  );
}

function TrackingModal({
  parcel,
  couriers,
  noMail,
  onClose,
}: {
  parcel: { id: string; carrier: string | null; tracking_number: string | null; tracking_url: string | null };
  couriers: CourierChoice[];
  noMail: string | null;
  onClose: () => void;
}) {
  const [value, setValue] = useState<ParcelValues>({ carrier: parcel.carrier ?? "", tracking_number: parcel.tracking_number ?? "", tracking_url: parcel.tracking_url ?? "" });
  const [notify, setNotify] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title={parcel.tracking_number ? "Change tracking" : "Add tracking"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            busy={busy}
            onClick={() =>
              run(
                () => updateParcelAction({ shipmentId: parcel.id, parcel: value, notify: !noMail && notify }),
                (answer) => {
                  if (answer.ok) onClose();
                  else setErrors(answer.errors ?? {});
                },
              )
            }
          >
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <ParcelFields value={value} onChange={setValue} couriers={couriers} errors={errors} />
        <Notify value={notify} onChange={setNotify} noMail={noMail} label="Email the new tracking details to the customer" />
      </div>
    </Modal>
  );
}
