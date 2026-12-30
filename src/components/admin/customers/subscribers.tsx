"use client";

import { useState } from "react";
import { addSubscriberAction } from "@/app/admin/_actions/customers";
import { saveSettingsAction } from "@/app/admin/_actions/settings";
import type { AllSettings } from "@/lib/settings/schema";
import { useAction } from "../ui/action-button";
import { Button } from "../ui/button";
import { SwitchField, TextareaField, TextField } from "../ui/fields";
import { Modal } from "../ui/modal";

/** Puts someone on the mailing list who said yes to a member of the team. */
export function AddSubscriber({ email }: { /** Known already: on the page of a customer. */ email?: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState({ email: email ?? "", how: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const save = () =>
    run(
      () => addSubscriberAction(value),
      (answer) => {
        setErrors(answer.errors ?? {});
        if (!answer.ok) return;
        setOpen(false);
        setValue({ email: email ?? "", how: "" });
      },
    );
  return (
    <>
      <Button variant={email ? "link" : "primary"} onClick={() => setOpen(true)}>
        {email ? "Add to the mailing list" : "Add subscriber"}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add to the mailing list"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" busy={busy} onClick={save}>
              Add
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <p>Only add people who said yes to getting news from you. We keep how they agreed, in case someone asks.</p>
          <TextField label="Email" type="email" value={value.email} onChange={(next) => setValue({ ...value, email: next })} error={errors.email} disabled={!!email} />
          <TextField label="How did they agree?" value={value.how} onChange={(how) => setValue({ ...value, how })} error={errors.how} placeholder="At our market stall in Chennai" maxLength={200} />
        </div>
      </Modal>
    </>
  );
}

/** The sign-up form customers see: on or off, and the words they agree to. */
export function SignUpForm({ newsletter }: { newsletter: AllSettings["newsletter"] }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(newsletter);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const save = () =>
    run(
      () => saveSettingsAction({ newsletter: value }, "Newsletter"),
      (answer) => {
        setErrors(answer.errors ?? {});
        if (answer.ok) setOpen(false);
      },
    );
  return (
    <>
      <Button
        onClick={() => {
          setValue(newsletter);
          setOpen(true);
        }}
      >
        Sign-up form
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Sign-up form"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" busy={busy} onClick={save}>
              Save
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <SwitchField label="People can sign up for news" hint="On the homepage, at checkout and when they make an account." value={value.enabled} onChange={(enabled) => setValue({ ...value, enabled })} />
          <TextareaField label="What they agree to" value={value.consent_text} onChange={(consent_text) => setValue({ ...value, consent_text })} rows={2} maxLength={300} error={errors.consent_text} hint="Stands next to the box they tick, and is kept with each address." />
        </div>
      </Modal>
    </>
  );
}
