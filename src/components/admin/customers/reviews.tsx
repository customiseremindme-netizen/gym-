"use client";

import { Play, X } from "lucide-react";
import { useState } from "react";
import { deleteReviewMediaAction, replyToReviewAction } from "@/app/admin/_actions/customers";
import { saveSettingsAction } from "@/app/admin/_actions/settings";
import type { AllSettings } from "@/lib/settings/schema";
import { ConfirmModal, useAction } from "../ui/action-button";
import { Button } from "../ui/button";
import { SwitchField, TextareaField } from "../ui/fields";
import { Modal } from "../ui/modal";

/** The shop's answer under a review: read it, write it, change it. */
export function ReviewAnswer({ id, reply, name }: { id: string; reply: string | null; name: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(reply ?? "");
  const [error, setError] = useState<string>();
  const { busy, run } = useAction();
  const save = (value: string) =>
    run(
      () => replyToReviewAction(id, value),
      (answer) => {
        setError(answer.errors?.reply);
        if (!answer.ok) return;
        setText(value);
        setOpen(false);
      },
    );
  if (!open)
    return (
      <>
        {reply ? (
          <div className="rounded-lg bg-ad-fill px-3 py-2">
            <p className="text-xs text-ad-sub">Your answer</p>
            <p className="whitespace-pre-line break-words">{reply}</p>
          </div>
        ) : null}
        <div>
          <Button variant="link" onClick={() => setOpen(true)}>
            {reply ? "Change the answer" : "Answer this review"}
          </Button>
        </div>
      </>
    );
  return (
    <div className="grid gap-2">
      <TextareaField label={`Your answer to ${name}`} value={text} onChange={setText} rows={3} maxLength={1000} error={error} hint="Shows below the review, for everyone." />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" busy={busy} disabled={!text.trim() && !reply} onClick={() => save(text)}>
          Save answer
        </Button>
        <Button onClick={() => setOpen(false)}>Cancel</Button>
        {reply ? (
          <Button variant="quiet-critical" busy={busy} onClick={() => save("")}>
            Remove
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Photos and the video of a review: open them, or take one out. */
export function ReviewMedia({ media, name }: { media: { id: string; kind: "image" | "video"; url: string }[]; name: string }) {
  const [shown, setShown] = useState<number | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const { busy, run } = useAction();
  const current = shown === null ? null : media[shown];
  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {media.map((m, i) => (
          <li key={m.id} className="relative">
            <button type="button" onClick={() => setShown(i)} className="grid size-18 place-items-center overflow-hidden rounded-lg border border-ad-line bg-ad-fill" aria-label={`Open ${m.kind === "video" ? "the video" : `photo ${i + 1}`} from ${name}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- private until approved, so it can't go through the picture service */}
              {m.kind === "video" ? <Play aria-hidden className="size-6 text-ad-sub" /> : <img src={m.url} alt="" className="size-full object-cover" />}
            </button>
            <button type="button" onClick={() => setAsking(m.id)} className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full border border-ad-line bg-white shadow-ad-key hover:bg-ad-fill" aria-label={`Take out ${m.kind === "video" ? "the video" : `photo ${i + 1}`}`}>
              <X aria-hidden className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <Modal open={!!current} onClose={() => setShown(null)} title={`From the review by ${name}`} size="lg">
        {current?.kind === "video" ? (
          <video src={current.url} controls className="mx-auto max-h-[70vh] w-full" />
        ) : current ? (
          // eslint-disable-next-line @next/next/no-img-element -- as above
          <img src={current.url} alt={`Photo from the review by ${name}`} className="mx-auto max-h-[70vh] max-w-full object-contain" />
        ) : null}
      </Modal>
      <ConfirmModal
        open={!!asking}
        busy={busy}
        onClose={() => setAsking(null)}
        onYes={() => run(() => deleteReviewMediaAction(asking!), () => setAsking(null))}
        confirm={{ title: "Take this out of the review?", text: "The review stays, without this picture or video.", button: "Take out", tone: "critical" }}
      />
    </>
  );
}

/** Who may write reviews, and what they may add. */
export function ReviewSettings({ reviews }: { reviews: AllSettings["reviews"] }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(reviews);
  const { busy, run } = useAction();
  const set = (patch: Partial<AllSettings["reviews"]>) => setValue({ ...value, ...patch });
  return (
    <>
      <Button
        onClick={() => {
          setValue(reviews);
          setOpen(true);
        }}
      >
        Review settings
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Review settings"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" busy={busy} onClick={() => run(() => saveSettingsAction({ reviews: value }, "Reviews"), (answer) => (answer.ok ? setOpen(false) : undefined))}>
              Save
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <SwitchField label="Reviews on product pages" hint="Switched off, nobody sees or writes reviews." value={value.enabled} onChange={(enabled) => set({ enabled })} />
          <SwitchField label="Only people who bought the product" hint="Otherwise everyone with an account can write one. Buyers get a mark either way." value={value.require_verified_purchase} onChange={(require_verified_purchase) => set({ require_verified_purchase })} disabled={!value.enabled} />
          <SwitchField label="Photos" value={value.allow_photos} onChange={(allow_photos) => set({ allow_photos })} disabled={!value.enabled} />
          <SwitchField label="A short video" value={value.allow_video} onChange={(allow_video) => set({ allow_video })} disabled={!value.enabled} />
        </div>
      </Modal>
    </>
  );
}
