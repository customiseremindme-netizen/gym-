"use client";

import { Bold, Heading2, ImagePlus, Italic, Link as LinkIcon, List, ListOrdered } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { Markdown } from "@/components/ui/markdown";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { adInput, FieldShell, TextField } from "./fields";
import { Modal } from "./modal";
import { PictureLibrary } from "./pictures";

type Edit = { text: string; from: number; to: number };

/** Puts marks around the selection, or takes them away when they are there. */
function wrap({ text, from, to }: Edit, mark: string, sample: string): Edit {
  const picked = text.slice(from, to);
  const n = mark.length;
  if (picked && text.slice(from - n, from) === mark && text.slice(to, to + n) === mark) return { text: text.slice(0, from - n) + picked + text.slice(to + n), from: from - n, to: to - n };
  const inner = picked || sample;
  return { text: text.slice(0, from) + mark + inner + mark + text.slice(to), from: from + n, to: from + n + inner.length };
}

/** Starts every chosen line with a sign ("- "), or takes it away when all have it. */
function lines({ text, from, to }: Edit, sign: (i: number) => string, has: RegExp): Edit {
  const start = text.lastIndexOf("\n", from - 1) + 1;
  const next = text.indexOf("\n", to);
  const end = next === -1 ? text.length : next;
  const rows = text.slice(start, end).split("\n");
  const off = rows.every((r) => has.test(r));
  const changed = rows.map((r, i) => (off ? r.replace(has, "") : sign(i) + r.replace(/^(#{1,4}\s+|[-*]\s+|\d+\.\s+)/, ""))).join("\n");
  return { text: text.slice(0, start) + changed + text.slice(end), from: start, to: start + changed.length };
}

/** A larger text with simple formatting: headings, bold, lists, links and pictures, with a preview. */
export function MarkdownField({
  label,
  labelHidden,
  hint,
  error,
  value,
  onChange,
  rows = 8,
  pictures,
  placeholder,
  className,
  fill,
}: {
  label: string;
  labelHidden?: boolean;
  hint?: ReactNode;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  /** Folder for pictures in the text. Without it, there is no picture button. */
  pictures?: string;
  placeholder?: string;
  className?: string;
  /** Fills in words like {{store_name}} for the preview. */
  fill?: (text: string) => string;
}) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const [link, setLink] = useState<{ text: string; url: string; from: number; to: number } | null>(null);
  const [library, setLibrary] = useState(false);

  const now = (): Edit => ({ text: value, from: box.current?.selectionStart ?? value.length, to: box.current?.selectionEnd ?? value.length });
  const apply = (next: Edit) => {
    onChange(next.text);
    // Select the changed part again, once the new text is on the page.
    setTimeout(() => {
      box.current?.focus();
      box.current?.setSelectionRange(next.from, next.to);
    });
  };
  const insert = (text: string, from: number, to: number) => apply({ text: value.slice(0, from) + text + value.slice(to), from: from + text.length, to: from + text.length });

  const tools = [
    { label: "Bold", icon: Bold, run: () => apply(wrap(now(), "**", "bold text")) },
    { label: "Italic", icon: Italic, run: () => apply(wrap(now(), "*", "slanted text")) },
    { label: "Heading", icon: Heading2, run: () => apply(lines(now(), () => "## ", /^##\s+/)) },
    { label: "List", icon: List, run: () => apply(lines(now(), () => "- ", /^[-*]\s+/)) },
    { label: "Numbered list", icon: ListOrdered, run: () => apply(lines(now(), (i) => `${i + 1}. `, /^\d+\.\s+/)) },
    {
      label: "Link",
      icon: LinkIcon,
      run: () => {
        const at = now();
        setLink({ text: at.text.slice(at.from, at.to), url: "", from: at.from, to: at.to });
      },
    },
    ...(pictures ? [{ label: "Picture", icon: ImagePlus, run: () => setLibrary(true) }] : []),
  ];

  return (
    <FieldShell id={id} label={label} labelHidden={labelHidden} hint={hint} error={error} className={className}>
      {(bind) => (
        <div className={cn("rounded-lg border bg-white", error ? "border-ad-danger" : "border-ad-edge")}>
          <div className="flex items-center gap-1 rounded-t-lg border-b border-ad-line bg-ad-fill p-1">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5">
              {tools.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  aria-label={t.label}
                  title={t.label}
                  disabled={preview}
                  onClick={t.run}
                  className="grid size-9 shrink-0 place-items-center rounded-md hover:bg-black/[0.07] disabled:opacity-35 md:size-7"
                >
                  <t.icon aria-hidden className="size-4" />
                </button>
              ))}
            </div>
            <Button variant="quiet" className="shrink-0 self-start" aria-pressed={preview} onClick={() => setPreview((v) => !v)}>
              {preview ? "Edit" : "Preview"}
            </Button>
          </div>
          {preview ? (
            <div className="min-h-24 overflow-x-auto px-4 py-3 font-sans text-base" style={{ minHeight: `${rows * 1.25 + 1}rem` }}>
              {value.trim() ? <Markdown text={fill ? fill(value) : value} /> : <p className="text-ad-sub">Nothing written yet.</p>}
            </div>
          ) : (
            <textarea
              {...bind}
              ref={box}
              value={value}
              placeholder={placeholder}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (!(e.ctrlKey || e.metaKey)) return;
                const key = e.key.toLowerCase();
                const tool = key === "b" ? tools[0] : key === "i" ? tools[1] : key === "k" ? tools[5] : undefined;
                if (!tool) return;
                e.preventDefault();
                e.stopPropagation();
                tool.run();
              }}
              className={cn(adInput, "block field-sizing-content max-h-[70vh] rounded-t-none border-0 bg-transparent")}
              style={{ minHeight: `${rows * 1.25 + 1}rem` }}
            />
          )}
          <Modal
            open={link !== null}
            onClose={() => setLink(null)}
            title="Add a link"
            footer={
              <>
                <Button onClick={() => setLink(null)}>Cancel</Button>
                <Button
                  variant="primary"
                  disabled={!link?.url.trim()}
                  onClick={() => {
                    if (!link) return;
                    const url = link.url.trim();
                    const target = /^(\/|#|https?:\/\/|mailto:|tel:)/i.test(url) ? url : url.includes("@") ? `mailto:${url}` : `https://${url}`;
                    insert(`[${link.text.trim() || url}](${target.replace(/\s/g, "%20").replace(/\)/g, "%29")})`, link.from, link.to);
                    setLink(null);
                  }}
                >
                  Add link
                </Button>
              </>
            }
          >
            {link ? (
              <div className="grid gap-3">
                <TextField label="Text" value={link.text} onChange={(text) => setLink({ ...link, text })} />
                <TextField label="Goes to" value={link.url} onChange={(url) => setLink({ ...link, url })} placeholder="/categories/spices-masalas" hint="A page of this shop like /categories/spices-masalas, or a full address like https://example.com" autoFocus />
              </div>
            ) : null}
          </Modal>
          {pictures ? (
            <PictureLibrary
              open={library}
              onClose={() => setLibrary(false)}
              folder={pictures}
              onChoose={([p]) => {
                setLibrary(false);
                if (!p) return;
                const at = now();
                insert(`${at.from && value[at.from - 1] !== "\n" ? "\n\n" : ""}![${(p.alt || "Picture").replace(/[[\]]/g, "")}](${p.url})\n\n`, at.from, at.to);
              }}
            />
          ) : null}
        </div>
      )}
    </FieldShell>
  );
}
