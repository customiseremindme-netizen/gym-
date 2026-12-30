"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { addRedirectsAction, deleteRedirectsAction, saveRedirectAction } from "@/app/admin/_actions/store";
import type { RedirectRow } from "@/lib/admin/storefront";
import { ConfirmModal, useAction } from "../ui/action-button";
import { Button } from "../ui/button";
import { TextareaField, TextField } from "../ui/fields";
import { LinkField } from "../ui/link-field";
import { Modal } from "../ui/modal";

export function AddRedirects({ single }: { /** Only the main button, for the empty page. */ single?: boolean }) {
  const [open, setOpen] = useState<"one" | "many" | null>(null);
  return (
    <>
      {single ? null : <Button onClick={() => setOpen("many")}>Add several</Button>}
      <Button variant="primary" onClick={() => setOpen("one")}>
        Add redirect
      </Button>
      {single ? (
        <Button variant="link" onClick={() => setOpen("many")}>
          Or paste a list
        </Button>
      ) : null}
      {open === "one" ? <RedirectModal onClose={() => setOpen(null)} /> : null}
      {open === "many" ? <ListModal onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/** Opened by ?edit=… in the address, so a row of the table is a normal link. */
export function EditRedirect({ row }: { row: RedirectRow }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const close = () => {
    const next = new URLSearchParams(params);
    next.delete("edit");
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  };
  return <RedirectModal key={row.id} row={row} onClose={close} />;
}

function RedirectModal({ row, onClose }: { row?: RedirectRow; onClose: () => void }) {
  const [value, setValue] = useState({ from: row?.from ?? "", to: row?.to ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState(false);
  const { busy, run } = useAction();
  const save = () =>
    run(
      () => saveRedirectAction(row?.id ?? null, value),
      (answer) => {
        if (answer.ok) onClose();
        else setErrors(answer.errors ?? {});
      },
    );
  if (deleting && row) {
    return (
      <ConfirmModal
        open
        busy={busy}
        onClose={() => setDeleting(false)}
        confirm={{ title: "Delete this redirect?", text: `Visitors who open ${row.from} will see “page not found”.`, button: "Delete", tone: "critical" }}
        onYes={() => run(() => deleteRedirectsAction([row.id]), (answer) => (answer.ok ? onClose() : setDeleting(false)))}
      />
    );
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={row ? "Redirect" : "Add redirect"}
      footer={
        <>
          {row ? (
            <Button variant="quiet-critical" onClick={() => setDeleting(true)} className="mr-auto">
              Delete
            </Button>
          ) : null}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" busy={busy} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) save();
        }}
      >
        <TextField label="Old address" value={value.from} onChange={(from) => setValue({ ...value, from })} error={errors.from} placeholder="/product/red-rice" hint="You can paste the full address of the old page." maxLength={1000} autoFocus={!row} />
        <LinkField label="Send visitors to" value={value.to} onChange={(to) => setValue({ ...value, to })} error={errors.to} known={row?.target ? [{ ...row.target, id: row.to }] : []} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function ListModal({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const { busy, run } = useAction();
  return (
    <Modal
      open
      onClose={onClose}
      title="Add several redirects"
      size="md"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" busy={busy} onClick={() => run(() => addRedirectsAction(text), (answer) => (answer.ok ? onClose() : setError(answer.errors?.list)))}>
            Add
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <p>One redirect per line: the old address, a comma, the new address. Two columns copied from a spreadsheet work too.</p>
        <TextareaField label="Redirects" value={text} onChange={setText} rows={10} placeholder={"/product/red-rice, /products/red-rice\n/shop-by-category, /shop"} className="[&_textarea]:font-mono [&_textarea]:text-xs" error={error ? "Please correct the list" : undefined} />
        {error ? (
          <ul role="alert" className="list-disc pl-5 text-ad-bad-ink">
            {error.split("\n").map((line) => (
              <li key={line} className="break-words">
                {line}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Modal>
  );
}
