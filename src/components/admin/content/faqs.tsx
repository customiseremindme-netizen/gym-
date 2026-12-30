"use client";

import { ArrowDown, ArrowUp, MessageCircleQuestion } from "lucide-react";
import { useState } from "react";
import { deleteFaqAction, orderFaqsAction, saveFaqAction, type FaqDraft } from "@/app/admin/_actions/content";
import type { FaqRow } from "@/lib/admin/content";
import { fillTokens, type StoreToken } from "@/lib/cms/tokens";
import { ConfirmModal, useAction } from "../ui/action-button";
import { Badge } from "../ui/badge";
import { adButton, Button } from "../ui/button";
import { CheckField, TextareaField, TextField } from "../ui/fields";
import { MarkdownField } from "../ui/markdown-field";
import { Modal } from "../ui/modal";
import { Card, EmptyState, Page, Stack } from "../ui/page";
import { IconButton } from "../ui/picker";

const swapped = <T,>(list: T[], i: number, n: number) => {
  const next = [...list];
  [next[i], next[n]] = [next[n]!, next[i]!];
  return next;
};

/** Questions and answers, by topic. Arrows change the order at once. */
export function Faqs({ faqs, words }: { faqs: FaqRow[]; words: Record<StoreToken, string> }) {
  const { busy, run } = useAction();
  const [list, setList] = useState(faqs);
  const [seen, setSeen] = useState(faqs);
  if (faqs !== seen) {
    setSeen(faqs);
    setList(faqs);
  }
  const [editing, setEditing] = useState<{ id: string | null; draft: FaqDraft } | null>(null);
  const topics = [...new Set(list.map((f) => f.category))].map((name) => ({ name, items: list.filter((f) => f.category === name) }));

  const store = (next: FaqRow[]) => {
    setList(next);
    run(
      () => orderFaqsAction(next.map((f) => f.id)),
      (answer) => {
        if (!answer.ok) setList(faqs);
      },
    );
  };
  const moveTopic = (i: number, n: number) => store(swapped(topics, i, n).flatMap((t) => t.items));
  const moveItem = (topic: number, i: number, n: number) => store(topics.flatMap((t, x) => (x === topic ? swapped(t.items, i, n) : t.items)));
  const arrows = (name: string, i: number, last: number, move: (n: number) => void) => (
    <span className="flex shrink-0">
      <IconButton label={`Move ${name} up`} disabled={i === 0 || busy} onClick={() => move(i - 1)}>
        <ArrowUp aria-hidden className="size-4" />
      </IconButton>
      <IconButton label={`Move ${name} down`} disabled={i === last || busy} onClick={() => move(i + 1)}>
        <ArrowDown aria-hidden className="size-4" />
      </IconButton>
    </span>
  );
  const add = (topic = "") => setEditing({ id: null, draft: { question: "", answer: "", topic, shown: true, home: false } });

  return (
    <Page
      title="FAQs"
      subtitle="Short answers save you messages. Google can show them too."
      actions={
        list.length ? (
          <>
            <a href="/faqs" target="_blank" rel="noreferrer" className={adButton()}>
              View in shop
            </a>
            <Button variant="primary" onClick={() => add()}>
              Add question
            </Button>
          </>
        ) : undefined
      }
    >
      <Stack>
        {topics.length === 0 ? (
          <Card flush>
            <EmptyState
              icon={MessageCircleQuestion}
              title="What do people ask you?"
              action={
                <Button variant="primary" onClick={() => add()}>
                  Add question
                </Button>
              }
            >
              Delivery times, returns, how to store things: answer each question once, here.
            </EmptyState>
          </Card>
        ) : (
          topics.map((t, ti) => (
            <Card key={t.name} flush>
              <div className="flex items-center gap-2 border-b border-ad-line py-1.5 pl-4 pr-2">
                <h2 className="min-w-0 flex-1 text-sm font-semibold">{t.name}</h2>
                <Button variant="quiet" onClick={() => add(t.name)}>
                  Add
                </Button>
                {topics.length > 1 ? arrows(`the topic ${t.name}`, ti, topics.length - 1, (n) => moveTopic(ti, n)) : null}
              </div>
              <ul>
                {t.items.map((f, i) => (
                  <li key={f.id} className="flex items-center gap-2 border-b border-ad-line pr-2 last:border-0 hover:bg-ad-hover">
                    <button
                      type="button"
                      onClick={() => setEditing({ id: f.id, draft: { question: f.question, answer: f.answer_md, topic: f.category, shown: f.is_published, home: f.show_on_home } })}
                      className="min-w-0 flex-1 py-2.5 pl-4 text-left"
                    >
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-medium">{fillTokens(f.question, words)}</span>
                        {f.is_published ? f.show_on_home ? <Badge tone="info">On the homepage</Badge> : null : <Badge>Hidden</Badge>}
                      </span>
                      <span className="mt-0.5 line-clamp-1 text-ad-sub">{fillTokens(f.answer_md, words).replace(/[*_#>[\]]|\(\/[^)]*\)/g, "")}</span>
                    </button>
                    {arrows(f.question, i, t.items.length - 1, (n) => moveItem(ti, i, n))}
                  </li>
                ))}
              </ul>
            </Card>
          ))
        )}
      </Stack>
      {editing ? <FaqModal key={editing.id ?? "new"} id={editing.id} start={editing.draft} topics={topics.map((t) => t.name)} words={words} onClose={() => setEditing(null)} /> : null}
    </Page>
  );
}

function FaqModal({ id, start, topics, words, onClose }: { id: string | null; start: FaqDraft; topics: string[]; words: Record<StoreToken, string>; onClose: () => void }) {
  const { busy, run } = useAction();
  const [d, setD] = useState(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState(false);
  const field = <K extends keyof FaqDraft>(name: K) => ({ value: d[name], onChange: (value: FaqDraft[K]) => setD((now) => ({ ...now, [name]: value })), error: errors[name] });
  const save = () =>
    run(
      () => saveFaqAction(id, d),
      (answer) => {
        if (answer.ok) onClose();
        else setErrors(answer.errors ?? {});
      },
    );
  if (deleting) {
    return (
      <ConfirmModal
        open
        busy={busy}
        onClose={() => setDeleting(false)}
        confirm={{ title: "Delete this question?", text: start.question, button: "Delete", tone: "critical" }}
        onYes={() =>
          run(
            () => deleteFaqAction(id!),
            (answer) => (answer.ok ? onClose() : setDeleting(false)),
          )
        }
      />
    );
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={id ? "Edit question" : "Add question"}
      size="lg"
      footer={
        <>
          {id ? (
            <Button variant="quiet-critical" className="mr-auto" onClick={() => setDeleting(true)}>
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
      <div className="grid gap-4">
        <TextareaField label="Question" {...field("question")} rows={1} maxLength={300} placeholder="How fast do you deliver?" />
        <MarkdownField label="Answer" {...field("answer")} rows={7} fill={(t) => fillTokens(t, words)} />
        <TextField label="Topic" {...field("topic")} maxLength={60} list="faq-topics" placeholder="Delivery" hint="Questions with the same topic stand together." />
        <datalist id="faq-topics">
          {topics.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <CheckField label="Shown in the shop" {...field("shown")} />
        <CheckField label="Also on the homepage" {...field("home")} hint="In the questions section, if your homepage has one." />
      </div>
    </Modal>
  );
}
