"use client";

import { Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { deleteAddressAction, saveAddressAction, setMainAddressAction } from "@/app/actions/account";
import { ask } from "@/lib/ask";
import { AddressFields, EMPTY_ADDRESS, fromSaved, type AddressForm, type SavedAddress } from "@/components/checkout/address-fields";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Checkbox, Field, FormMessage, Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";

type Editing = { id?: string; label: string; main: boolean; address: AddressForm };

export function Addresses({ items, name, phone }: { items: SavedAddress[]; name: string; phone: string }) {
  const toast = useToast();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const open = (a?: SavedAddress) => {
    setErrors({});
    setMessage(null);
    setEditing(a ? { id: a.id, label: a.label ?? "", main: a.is_default, address: fromSaved(a) } : { label: "", main: items.length === 0, address: { ...EMPTY_ADDRESS, full_name: name, phone } });
  };
  const save = () =>
    start(async () => {
      if (!editing) return;
      const answer = await ask(saveAddressAction({ id: editing.id, label: editing.label, is_default: editing.main, ...editing.address }));
      setErrors(answer.errors ?? {});
      setMessage(answer.ok ? null : answer.message);
      if (answer.ok) {
        setEditing(null);
        toast("Address saved");
      }
    });
  const run = (action: Promise<{ ok: boolean; message: string | null }>) =>
    start(async () => {
      const answer = await ask(action);
      if (answer.message) toast(answer.message, { tone: answer.ok ? "plain" : "bad" });
    });

  return (
    <>
      {items.length ? (
        <>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((a) => (
              <li key={a.id} className="box flex flex-col border border-line p-5">
                <p className="font-semibold text-ink">
                  {a.full_name}
                  {a.label ? <span className="font-normal text-muted">, {a.label}</span> : null}
                </p>
                <p className="mt-1">
                  {[a.line1, a.line2].filter(Boolean).join(", ")}
                  <br />
                  {a.landmark ? (
                    <>
                      Near {a.landmark}
                      <br />
                    </>
                  ) : null}
                  {a.city}, {a.state} {a.pincode}
                  <br />
                  {a.phone}
                </p>
                <div className="mt-auto flex flex-wrap items-center gap-x-5 pt-4 font-semibold text-leaf">
                  <button type="button" className="min-h-10 underline-offset-4 hover:underline" onClick={() => open(a)}>
                    Change
                  </button>
                  <button type="button" disabled={busy} className="min-h-10 underline-offset-4 hover:underline" onClick={() => run(deleteAddressAction(a.id))}>
                    Delete
                  </button>
                  {a.is_default ? (
                    <span className="ml-auto text-sm font-normal text-muted">Main address</span>
                  ) : (
                    <button type="button" disabled={busy} className="ml-auto min-h-10 underline-offset-4 hover:underline" onClick={() => run(setMainAddressAction(a.id))}>
                      Make main
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Button className="mt-6" onClick={() => open()}>
            <Plus aria-hidden className="size-5" /> Add an address
          </Button>
        </>
      ) : (
        <Empty title="No addresses yet" text="Save one and checkout fills it in for you.">
          <Button onClick={() => open()}>Add an address</Button>
        </Empty>
      )}
      <Sheet
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? "Change address" : "Add an address"}
        footer={
          <Button className="w-full" onClick={save} disabled={busy}>
            Save address
          </Button>
        }
      >
        {editing ? (
          <form
            className="space-y-5 p-5"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <FormMessage answer={message ? { ok: false, message } : null} />
            <AddressFields prefix="" value={editing.address} onChange={(address) => setEditing({ ...editing, address })} errors={errors} />
            <Field label="Name for this address" name="label" optional error={errors.label}>
              {(c) => <Input {...c} maxLength={40} placeholder="Home" value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value })} />}
            </Field>
            <Checkbox name="is_default" checked={editing.main} onChange={(e) => setEditing({ ...editing, main: e.target.checked })} label="Use this as my main address" />
            <button className="hidden" tabIndex={-1} aria-hidden />
          </form>
        ) : null}
      </Sheet>
    </>
  );
}
