"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { readMessageAction, replyToMessageAction } from "@/app/admin/_actions/customers";
import { ask } from "@/lib/ask";
import { useAction } from "../ui/action-button";
import { Button } from "../ui/button";
import { TextareaField } from "../ui/fields";

/** Opening a new message takes it out of the "new" count. */
export function MarkRead({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => {
    let gone = false;
    ask(readMessageAction(id)).then((answer) => {
      if (answer.ok && !gone) router.refresh();
    });
    return () => {
      gone = true;
    };
  }, [id, router]);
  return null;
}

/** Writes an answer that goes out by email from the shop. */
export function AnswerBox({ id, email, again }: { id: string; email: string; /** They already got an answer. */ again: boolean }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const { busy, run } = useAction();
  const send = () =>
    run(
      () => replyToMessageAction(id, text),
      (answer) => {
        setError(answer.errors?.reply);
        if (answer.ok) setText("");
      },
    );
  return (
    <div className="grid gap-2.5">
      <TextareaField
        label={again ? "Write again" : "Your answer"}
        value={text}
        onChange={(next) => {
          setText(next);
          setError(undefined);
        }}
        rows={5}
        maxLength={5000}
        error={error}
        hint={`Goes to ${email} with your logo, a greeting and their message below it.`}
      />
      <div>
        <Button variant="primary" busy={busy} disabled={!text.trim()} onClick={send}>
          Send answer
        </Button>
      </div>
    </div>
  );
}
