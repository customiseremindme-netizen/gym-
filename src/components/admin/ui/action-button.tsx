"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { useToast } from "@/components/ui/toast";
import { ask } from "@/lib/ask";
import { Button, type ButtonLook } from "./button";
import { Modal } from "./modal";

/** What a server action answers (see lib/admin/action.ts). */
export type Answer = { ok: boolean; message: string | null; errors?: Record<string, string>; data?: unknown };
export type Confirm = { title: string; text?: ReactNode; button: string; tone?: "critical" };

/**
 * Runs a server action from a button or menu: shows it is busy, tells what happened,
 * and refreshes the page so it shows the new state.
 */
export function useAction() {
  const router = useRouter();
  const toast = useToast();
  const [busy, start] = useTransition();
  const run = (action: () => Promise<Answer>, after?: (answer: Answer) => void) =>
    start(async () => {
      const answer = await ask(action());
      if (answer.message) toast(answer.message, { tone: answer.ok ? "plain" : "bad" });
      if (answer.ok) start(() => router.refresh());
      after?.(answer);
    });
  return { busy, run };
}

export function ConfirmModal({ confirm, open, busy, onClose, onYes }: { confirm: Confirm; open: boolean; busy: boolean; onClose: () => void; onYes: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={confirm.title}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={confirm.tone === "critical" ? "critical" : "primary"} busy={busy} onClick={onYes}>
            {confirm.button}
          </Button>
        </>
      }
    >
      {confirm.text ?? "Do you want to go ahead?"}
    </Modal>
  );
}

export function ActionButton({
  action,
  confirm,
  goTo,
  children,
  className,
  disabled,
  title,
  ...look
}: ButtonLook & {
  action: () => Promise<Answer>;
  confirm?: Confirm;
  /** Page to open when it worked. */
  goTo?: string;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  title?: string;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const { busy, run } = useAction();
  const go = () =>
    run(action, (answer) => {
      setAsking(false);
      if (answer.ok && goTo) router.push(goTo);
    });
  return (
    <>
      <Button {...look} className={className} busy={busy && !asking} disabled={disabled} title={title} aria-label={title} onClick={() => (confirm ? setAsking(true) : go())}>
        {children}
      </Button>
      {confirm ? <ConfirmModal confirm={confirm} open={asking} busy={busy} onClose={() => setAsking(false)} onYes={go} /> : null}
    </>
  );
}
