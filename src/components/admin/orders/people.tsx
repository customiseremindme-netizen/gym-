"use client";

import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { addNoteAction, saveOrderContactAction, saveOrderNotesAction } from "@/app/admin/_actions/orders";
import type { PickAddress } from "@/lib/admin/pick-types";
import { whatsAppHref, type WaTemplate } from "@/lib/whatsapp-templates";
import { useAction } from "../ui/action-button";
import { adButton, Button } from "../ui/button";
import { CheckField, SelectField, TagField, TextareaField, TextField } from "../ui/fields";
import { SaveBar, useAdminForm } from "../ui/form";
import { Modal } from "../ui/modal";
import { AdminAddress } from "./address-form";

/** Picks a ready-written message, lets staff change it, and opens WhatsApp with it. */
export function WhatsAppButton({ phone, templates, name, className }: { phone: string; templates: WaTemplate[]; name: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [id, setId] = useState(templates[0]!.id);
  const [text, setText] = useState(templates[0]!.text);
  return (
    <>
      <Button className={className} onClick={() => setOpen(true)}>
        <MessageCircle aria-hidden />
        WhatsApp
      </Button>
      {open ? (
        <Modal
          open
          size="md"
          onClose={() => setOpen(false)}
          title={`Message to ${name}`}
          footer={
            <>
              <Button onClick={() => setOpen(false)}>Cancel</Button>
              <a href={whatsAppHref(phone, text)} target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className={adButton({ variant: "primary" })}>
                Open WhatsApp
              </a>
            </>
          }
        >
          <div className="grid gap-3">
            <SelectField
              label="Message"
              value={id}
              onChange={(v) => {
                setId(v);
                setText(templates.find((t) => t.id === v)?.text ?? "");
              }}
              options={templates.map((t) => ({ value: t.id, label: t.label }))}
            />
            <TextareaField label="Text" value={text} onChange={setText} rows={7} hint="WhatsApp opens with this text. You press send there." />
          </div>
        </Modal>
      ) : null}
    </>
  );
}

/** Corrects the contact details and address of an order. */
export function EditContact({ orderId, email, phone, shipping, billing, locked }: { orderId: string; email: string; phone: string; shipping: PickAddress; billing: PickAddress | null; /** Already sent: the address stays. */ locked: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="link" onClick={() => setOpen(true)}>
        Edit
      </Button>
      {open ? <ContactModal orderId={orderId} start={{ email, phone, shipping, billing }} locked={locked} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ContactModal({ orderId, start, locked, onClose }: { orderId: string; start: { email: string; phone: string; shipping: PickAddress; billing: PickAddress | null }; locked: boolean; onClose: () => void }) {
  const [value, setValue] = useState(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title="Contact and address"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            busy={busy}
            onClick={() =>
              run(
                () => saveOrderContactAction({ orderId, ...value }),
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
      <div className="grid gap-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Email" type="email" value={value.email} onChange={(email) => setValue({ ...value, email })} error={errors.email} hint="Updates and the invoice go here." />
          <TextField label="Phone" type="tel" value={value.phone} onChange={(phone) => setValue({ ...value, phone })} error={errors.phone} />
        </div>
        <section>
          <h3 className="mb-2 font-semibold">Delivery address</h3>
          {locked ? <p className="mb-2 text-ad-sub">This order was already sent. You can still correct the name and number.</p> : null}
          <AdminAddress value={value.shipping} onChange={(shipping) => setValue({ ...value, shipping })} errors={errors} prefix="shipping." />
        </section>
        <section className="grid gap-3">
          <CheckField label="The bill goes to another name or address" value={value.billing !== null} onChange={(on) => setValue({ ...value, billing: on ? { ...value.shipping } : null })} />
          {value.billing ? <AdminAddress billing value={value.billing} onChange={(billing) => setValue({ ...value, billing })} errors={errors} prefix="billing." /> : null}
        </section>
      </div>
    </Modal>
  );
}

/** Note for the team and tags, saved with the bar at the top. */
export function OrderNotes({ orderId, note, tags, knownTags, readOnly }: { orderId: string; note: string; tags: string[]; knownTags: string[]; readOnly: boolean }) {
  const form = useAdminForm({ initial: { staff_note: note, tags }, save: (values) => saveOrderNotesAction(orderId, values) });
  if (readOnly) {
    return (
      <div className="grid gap-2">
        <p className="whitespace-pre-line">{note || "No note."}</p>
        {tags.length ? <p className="text-ad-sub">{tags.join(", ")}</p> : null}
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      <SaveBar form={form} />
      <TextareaField label="Note for your team" {...form.field("staff_note")} rows={2} maxLength={3000} hint="Customers never see this." />
      <TagField label="Tags" {...form.field("tags")} suggestions={knownTags} max={30} />
    </div>
  );
}

/** Adds a line to the timeline: for the team, or for the customer to see. */
export function NoteBox({ orderId }: { orderId: string }) {
  const [text, setText] = useState("");
  const [shown, setShown] = useState(false);
  const { busy, run } = useAction();
  return (
    <div className="rounded-lg border border-ad-line p-3">
      <TextareaField label="Add a note" labelHidden value={text} onChange={setText} rows={2} maxLength={1000} placeholder={shown ? "Write to the customer…" : "Write a note for your team…"} />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <CheckField label="Show it to the customer" hint={shown ? "It appears on their order page." : undefined} value={shown} onChange={setShown} />
        <Button
          busy={busy}
          disabled={!text.trim()}
          onClick={() =>
            run(
              () => addNoteAction(orderId, text, shown),
              (answer) => {
                if (answer.ok) setText("");
              },
            )
          }
        >
          Post
        </Button>
      </div>
    </div>
  );
}
