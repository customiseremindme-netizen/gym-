"use client";

import { Pencil } from "lucide-react";
import { useState, type ReactNode } from "react";
import { deleteBatchAction, saveBatchAction } from "@/app/admin/_actions/stock";
import { ActionButton, useAction } from "@/components/admin/ui/action-button";
import { Button, type ButtonLook } from "@/components/admin/ui/button";
import { DocumentField } from "@/components/admin/ui/document-field";
import { CheckField, NumberField, TextField } from "@/components/admin/ui/fields";
import { Modal } from "@/components/admin/ui/modal";
import { IconButton, PickField } from "@/components/admin/ui/picker";
import { blankBatch, suggestBatchCode, type BatchDraft } from "@/lib/products/stock";

type Known = { id: string; name: string };

/** Notes a new delivery. With a pack given, that one is meant; otherwise it is chosen in the window. */
export function AddBatchButton({ pack, taken = [], today, children = "Add delivery", ...look }: ButtonLook & { pack?: Known; taken?: string[]; today: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button {...look} onClick={() => setOpen(true)}>
        {children}
      </Button>
      {open ? <BatchWindow pack={pack} taken={taken} today={today} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function EditBatchButton({ id, pack, draft, today }: { id: string; pack: Known; draft: BatchDraft; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton label={`Change batch ${draft.batch_code}`} onClick={() => setOpen(true)}>
        <Pencil aria-hidden className="size-4" />
      </IconButton>
      {open ? <BatchWindow id={id} pack={pack} start={draft} taken={[]} today={today} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function BatchWindow({ id = null, pack, start, taken, today, onClose }: { id?: string | null; pack?: Known; start?: BatchDraft; taken: string[]; today: string; onClose: () => void }) {
  const [v, setV] = useState<BatchDraft>(start ?? blankBatch());
  const [chosen, setChosen] = useState<string[]>(pack ? [pack.id] : []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const change = (patch: Partial<BatchDraft>) => {
    setV((now) => ({ ...now, ...patch }));
    setErrors((now) => Object.fromEntries(Object.entries(now).filter(([k]) => !(k in patch))));
  };
  const field = <K extends keyof BatchDraft>(key: K) => ({ value: v[key], onChange: (value: BatchDraft[K]) => change({ [key]: value } as Partial<BatchDraft>), error: errors[key] });

  const save = () =>
    run(
      () => saveBatchAction(id, chosen[0] ?? "", v),
      (answer) => (answer.ok ? onClose() : setErrors(answer.errors ?? {})),
    );

  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title={id ? `Batch ${start?.batch_code}` : pack ? `New delivery of ${pack.name}` : "New delivery"}
      footer={
        <>
          {id ? (
            <span className="mr-auto">
              <ActionButton
                variant="quiet-critical"
                action={deleteBatchAction.bind(null, id)}
                confirm={{ title: "Delete this batch?", text: "The stock stays as it is. The shop no longer shows this batch.", button: "Delete", tone: "critical" }}
              >
                Delete
              </ActionButton>
            </span>
          ) : null}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" busy={busy} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {pack ? null : <PickField className="sm:col-span-2" label="Product" kind="variants" value={chosen} onChange={(ids) => setChosen(ids.slice(0, 1))} max={1} empty="Choose what came in" error={errors.pack} />}
        <TextField
          label="Batch number"
          hint="As printed on the pack."
          maxLength={60}
          action={
            id ? null : (
              <button type="button" className="text-ad-link hover:underline" onClick={() => change({ batch_code: suggestBatchCode(today, taken) })}>
                Make one
              </button>
            )
          }
          {...field("batch_code")}
        />
        {id ? <TextField label="Packs received" value={String(v.quantity ?? "")} onChange={() => undefined} disabled hint="To change the stock, use Change stock." /> : <NumberField label="Packs received" min={1} {...field("quantity")} />}
        <TextField label="Packed on" type="date" max={today} {...field("made_on")} />
        <TextField label="Best before" type="date" {...field("best_before")} />
        <TextField label="Where it comes from" placeholder="Village, district or farm" hint="Shown on the product page." maxLength={160} className="sm:col-span-2" {...field("origin")} />
        <DocumentField label="Lab report" hint="A PDF, a photo or a link. Customers can open it on the product page." className="sm:col-span-2" {...field("report_url")} />
        <TextField label="Note" hint="Only for you and your staff." maxLength={300} className="sm:col-span-2" {...field("note")} />
        {id ? null : <CheckField className="sm:col-span-2" label="Add these packs to the stock" hint="Untick this if they are counted already." {...field("add_to_stock")} />}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
