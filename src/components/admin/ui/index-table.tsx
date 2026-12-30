"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ConfirmModal, useAction, type Answer, type Confirm } from "./action-button";
import { adButton, Button } from "./button";
import { TextField, Tick } from "./fields";
import { Menu } from "./menu";
import { Modal } from "./modal";

export type Column = {
  key: string;
  label: string;
  align?: "right" | "center";
  /** Sort values for this column: first click, second click ("total-desc", "total"; or "name", "name-za" for words). */
  sort?: [string, string];
  className?: string;
};
export type Row = {
  id: string;
  /** Read aloud for the tick box. */
  label: string;
  href?: string;
  /** The first one becomes the link to the row, so it can't hold links or buttons of its own. */
  cells: Record<string, ReactNode>;
  /** What phones show instead of the table row. */
  small?: ReactNode;
  className?: string;
};
export type Bulk = {
  label: string;
  /** Runs on the ticked rows (with the typed text, if `input` is set) … */
  run?: (ids: string[], text: string) => Promise<Answer>;
  confirm?: Confirm;
  /** Asks for a short text first, for example a tag. */
  input?: { title: string; label: string; button: string; hint?: string; options?: string[] };
  /** … or opens a page with them in the address (…?ids=a,b). */
  href?: string;
  newTab?: boolean;
  tone?: "critical";
};

/**
 * The list on most admin pages: a table on wide screens, a plain list on phones.
 * Ticking rows shows what can be done with all of them at once.
 */
export function IndexTable({ columns, rows, bulk = [], label }: { columns: Column[]; rows: Row[]; bulk?: Bulk[]; label: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState<Bulk | null>(null);
  const [text, setText] = useState("");
  const { busy, run } = useAction();

  const chosen = rows.filter((r) => ticked.has(r.id)).map((r) => r.id);
  const all = rows.length > 0 && chosen.length === rows.length;
  const toggle = (id: string, on: boolean) =>
    setTicked((now) => {
      const next = new Set(now);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const go = (b: Bulk) =>
    run(
      () => b.run!(chosen, text),
      (answer) => {
        setAsking(null);
        if (answer.ok) setTicked(new Set());
      },
    );
  const act = (b: Bulk) => {
    if (b.href) {
      const to = `${b.href}${b.href.includes("?") ? "&" : "?"}ids=${chosen.join(",")}`;
      if (b.newTab) window.open(to, "_blank", "noopener");
      else router.push(to);
    } else if (b.confirm || b.input) {
      setText("");
      setAsking(b);
    } else go(b);
  };
  const sort = params.get("sort");
  const sortHref = (pair: [string, string]) => {
    const next = new URLSearchParams(params);
    next.set("sort", sort === pair[0] ? pair[1] : pair[0]);
    next.delete("page");
    return `${pathname}?${next}`;
  };
  /** Which way a column is sorted now. Words go from A to Z on the first click, numbers from the largest down. */
  const wayOf = (pair?: [string, string]) => {
    const at = pair && sort ? pair.indexOf(sort) : -1;
    return at < 0 ? undefined : (at === 0) === pair![1].endsWith("-za") ? "ascending" : "descending";
  };
  const shown = bulk.slice(0, 2);
  const more = bulk.slice(2);

  return (
    <div className="relative">
      {chosen.length ? (
        <div className="sticky top-14 z-20 flex min-h-11 flex-wrap items-center gap-2 border-b border-ad-line bg-white px-3 py-1.5 md:min-h-9 md:px-4">
          <Tick checked={all} some onChange={(on) => setTicked(on ? new Set(rows.map((r) => r.id)) : new Set())} label={all ? "Untick all" : "Tick all"} />
          <span className="mr-auto font-semibold tabular-nums">{chosen.length} selected</span>
          {shown.map((b) => (
            <Button key={b.label} variant={b.tone === "critical" ? "quiet-critical" : "secondary"} busy={busy && !asking} onClick={() => act(b)}>
              {b.label}
            </Button>
          ))}
          {more.length ? <Menu label="More actions" iconOnly items={more.map((b) => ({ label: b.label, tone: b.tone, onSelect: () => act(b) }))} /> : null}
          <button type="button" className={adButton({ variant: "quiet" })} onClick={() => setTicked(new Set())}>
            Cancel
          </button>
        </div>
      ) : null}

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left" aria-label={label}>
          <thead className={cn("border-b border-ad-line bg-ad-hover text-xs text-ad-sub", chosen.length && "sr-only")}>
            <tr>
              {bulk.length ? (
                <th className="w-10 py-2 pl-4">
                  <Tick checked={all} onChange={(on) => setTicked(on ? new Set(rows.map((r) => r.id)) : new Set())} label="Tick all" />
                </th>
              ) : null}
              {columns.map((c, i) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={wayOf(c.sort)}
                  className={cn("whitespace-nowrap px-2 py-2 font-[550]", i === 0 && !bulk.length && "pl-4", i === columns.length - 1 && "pr-4", c.align === "right" && "text-right", c.align === "center" && "text-center", c.className)}
                >
                  {c.sort ? (
                    <Link href={sortHref(c.sort)} replace scroll={false} className={cn("group inline-flex items-center gap-1 rounded align-middle hover:text-ad-text", c.align === "right" && "flex-row-reverse")}>
                      {c.label}
                      {wayOf(c.sort) === "ascending" ? <ArrowUp aria-hidden className="size-3.5" /> : <ArrowDown aria-hidden className={cn("size-3.5", !wayOf(c.sort) && "opacity-0 group-hover:opacity-60")} />}
                    </Link>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const on = ticked.has(r.id);
              return (
                <tr
                  key={r.id}
                  onClick={(e) => {
                    if (!r.href || (e.target as Element).closest("a, button, input, label, select, dialog, [popover]") || window.getSelection()?.toString()) return;
                    if (e.ctrlKey || e.metaKey) window.open(r.href, "_blank");
                    else router.push(r.href);
                  }}
                  className={cn("border-b border-ad-line last:border-0", r.href && "cursor-pointer", on ? "bg-[#f1f1f1]" : "hover:bg-ad-hover", r.className)}
                >
                  {bulk.length ? (
                    <td className="w-10 py-2 pl-4 align-middle">
                      <Tick checked={on} onChange={(v) => toggle(r.id, v)} label={`Tick ${r.label}`} />
                    </td>
                  ) : null}
                  {columns.map((c, i) => (
                    <td key={c.key} className={cn("px-2 py-2 align-middle", i === 0 && !bulk.length && "pl-4", i === columns.length - 1 && "pr-4", c.align === "right" && "text-right tabular-nums", c.align === "center" && "text-center", c.className)}>
                      {i === 0 && r.href ? (
                        <Link href={r.href} className="block w-fit max-w-full rounded outline-offset-4">
                          {r.cells[c.key]}
                        </Link>
                      ) : (
                        r.cells[c.key]
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="md:hidden" aria-label={label}>
        {rows.map((r) => (
          <li key={r.id} className={cn("flex items-stretch border-b border-ad-line last:border-0", ticked.has(r.id) && "bg-[#f1f1f1]")}>
            {bulk.length ? (
              <span className="grid w-11 shrink-0 place-items-center">
                <Tick checked={ticked.has(r.id)} onChange={(v) => toggle(r.id, v)} label={`Tick ${r.label}`} />
              </span>
            ) : null}
            {r.small && r.href ? (
              <Link href={r.href} className={cn("block min-w-0 flex-1 py-3 pr-3 active:bg-ad-hover", !bulk.length && "pl-3")}>
                {r.small}
              </Link>
            ) : (
              <div className={cn("min-w-0 flex-1 py-3 pr-3", !bulk.length && "pl-3")}>{r.small ?? columns.map((c) => <div key={c.key}>{r.cells[c.key]}</div>)}</div>
            )}
          </li>
        ))}
      </ul>
      {asking?.input ? (
        <Modal
          open
          onClose={() => setAsking(null)}
          title={asking.input.title}
          footer={
            <>
              <Button onClick={() => setAsking(null)}>Cancel</Button>
              <Button variant="primary" busy={busy} disabled={!text.trim()} onClick={() => go(asking)}>
                {asking.input.button}
              </Button>
            </>
          }
        >
          <TextField label={asking.input.label} hint={asking.input.hint} value={text} onChange={setText} maxLength={40} autoFocus list="bulk-options" />
          <datalist id="bulk-options">
            {asking.input.options?.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </Modal>
      ) : null}
      {asking?.confirm ? (
        <ConfirmModal confirm={{ ...asking.confirm, title: asking.confirm.title.replace("{n}", String(chosen.length)) }} open busy={busy} onClose={() => setAsking(null)} onYes={() => go(asking)} />
      ) : null}
    </div>
  );
}
