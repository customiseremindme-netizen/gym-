"use client";

import { ArrowDown, ArrowUp, GripVertical, Search, X } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { PickItem, PickKind } from "@/lib/admin/pick-types";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Badge } from "./badge";
import { Button, Spinner } from "./button";
import { Tick } from "./fields";
import { Modal } from "./modal";
import { Thumb } from "./thumb";

const WORDS: Record<PickKind, { title: string; search: string; none: string; one: string; many: string }> = {
  products: { title: "Choose products", search: "Search products", none: "No product matches.", one: "product", many: "products" },
  variants: { title: "Choose products", search: "Search by product, brand, SKU or barcode", none: "No product matches.", one: "pack", many: "packs" },
  categories: { title: "Choose categories", search: "Search categories", none: "No category matches.", one: "category", many: "categories" },
  collections: { title: "Choose collections", search: "Search collections", none: "No collection matches.", one: "collection", many: "collections" },
  links: { title: "Choose a page", search: "Search your shop", none: "No page matches.", one: "page", many: "pages" },
  customers: { title: "Choose a customer", search: "Search by name, email or phone", none: "No customer matches.", one: "customer", many: "customers" },
};

async function load(kind: PickKind, query: { q?: string; ids?: string[] }, signal?: AbortSignal): Promise<PickItem[]> {
  const params = new URLSearchParams({ kind });
  if (query.q) params.set("q", query.q);
  if (query.ids?.length) params.set("ids", query.ids.join(","));
  const res = await fetch(`/api/admin/pick?${params}`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return ((await res.json()) as { items: PickItem[] }).items;
}

/** The list for a search text, loaded a moment after typing stops. */
export function usePickSearch(kind: PickKind, q: string, enabled = true) {
  const key = `${kind}:${q}`;
  const [state, setState] = useState<{ key: string; items: PickItem[]; failed: boolean }>({ key: "", items: [], failed: false });
  useEffect(() => {
    if (!enabled) return;
    const stop = new AbortController();
    const timer = setTimeout(
      () =>
        load(kind, { q }, stop.signal).then(
          (items) => setState({ key, items, failed: false }),
          () => {
            if (!stop.signal.aborted) setState({ key, items: [], failed: true });
          },
        ),
      q ? 220 : 0,
    );
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [key, kind, q, enabled]);
  return { items: state.items, busy: enabled && state.key !== key, failed: state.failed };
}

type PickModalProps = {
  kind: PickKind;
  open: boolean;
  onClose: () => void;
  /** What is chosen already: ticked, and kept unless unticked. */
  chosen?: PickItem[];
  onChoose: (items: PickItem[]) => void;
  /** Things that can't be chosen here, like the product itself. */
  hide?: string[];
  title?: string;
  max?: number;
};

export function PickModal(props: PickModalProps) {
  return props.open ? <PickBody {...props} /> : null;
}

function PickBody({ kind, open, onClose, chosen = [], onChoose, hide = [], title, max = 250 }: PickModalProps) {
  const words = WORDS[kind];
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<PickItem[]>(chosen);
  const { items, busy, failed } = usePickSearch(kind, q);
  const shown = items.filter((i) => !hide.includes(i.id));
  const has = (id: string) => picked.some((p) => p.id === id);
  const toggle = (list: PickItem[], on: boolean) => setPicked((now) => (on && max === 1 ? list.slice(0, 1) : on ? [...now, ...list.filter((i) => !now.some((n) => n.id === i.id))].slice(0, max) : now.filter((n) => !list.some((i) => i.id === n.id))));

  const groups = new Map<string, PickItem[]>();
  if (kind === "variants") for (const i of shown) groups.set(i.group!.id, [...(groups.get(i.group!.id) ?? []), i]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title ?? words.title}
      size="md"
      flush
      footer={
        <>
          <span className="mr-auto text-ad-sub tabular-nums">
            {picked.length} {picked.length === 1 ? words.one : words.many} chosen
          </span>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => onChoose(picked)}>
            Done
          </Button>
        </>
      }
    >
      <div className="sticky top-0 z-10 border-b border-ad-line bg-white p-3">
        <SearchBox label={words.search} value={q} onChange={setQ} busy={busy} />
      </div>
      <div className="min-h-[45dvh]">
        {!busy && shown.length === 0 ? <p className="px-4 py-10 text-center text-ad-sub">{failed ? "The list could not be loaded. Please try again." : words.none}</p> : null}
        {kind === "variants" ? (
          <ul>
            {[...groups.values()].map((packs) => {
              const group = packs[0]!.group!;
              const on = packs.filter((p) => has(p.id)).length;
              return (
                <li key={group.id} className="border-b border-ad-line last:border-0">
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-ad-hover">
                    <Tick checked={on === packs.length} some={on > 0} onChange={(v) => toggle(packs, v)} label={`All packs of ${group.title}`} />
                    <Thumb url={group.image} name={group.title} size="sm" />
                    <span className="min-w-0 flex-1 font-medium">{group.title}</span>
                    {group.badge ? <Badge tone="info">{group.badge}</Badge> : null}
                  </label>
                  <ul>
                    {packs.map((p) => (
                      <li key={p.id}>
                        <label className="flex cursor-pointer items-center gap-3 border-t border-ad-line/60 py-2.5 pl-11 pr-4 hover:bg-ad-hover md:py-2">
                          <Tick checked={has(p.id)} onChange={(v) => toggle([p], v)} label={`${group.title}, ${p.title}`} />
                          <span className="min-w-0 flex-1">{p.title}</span>
                          <span className={cn("shrink-0 text-ad-sub tabular-nums", p.stock !== null && p.stock !== undefined && p.stock <= 0 && "text-ad-bad-ink")}>{p.stock === null || p.stock === undefined ? "Not counted" : `${p.stock} in stock`}</span>
                          <span className="w-16 shrink-0 text-right tabular-nums">{formatINR(p.pricePaise ?? 0)}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        ) : (
          <ul>
            {shown.map((i) => (
              <li key={i.id} className="border-b border-ad-line last:border-0">
                <label className={cn("flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-ad-hover md:py-2", i.inset && "pl-10")}>
                  <Tick checked={has(i.id)} onChange={(v) => toggle([i], v)} label={i.title} />
                  {i.image !== undefined ? <Thumb url={i.image} name={i.title} size="sm" /> : null}
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{i.title}</span>
                    {i.hint ? <span className="block text-ad-sub">{i.hint}</span> : null}
                  </span>
                  {i.badge ? <Badge tone="info">{i.badge}</Badge> : null}
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

export function SearchBox({ label, value, onChange, busy, id, autoFocus }: { label: string; value: string; onChange: (value: string) => void; busy?: boolean; id?: string; autoFocus?: boolean }) {
  return (
    <span className="relative block">
      <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ad-sub" />
      <input
        id={id}
        type="search"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="ad-control h-10 w-full rounded-lg border border-ad-edge bg-white pl-8.5 pr-9 placeholder:text-[#767676] hover:border-[#616161] md:h-8"
      />
      {busy ? <Spinner className="absolute right-3 top-1/2 -mt-1.75 text-ad-sub" /> : null}
    </span>
  );
}

/** Names and pictures for a list of saved ids, loaded once and kept while the list changes. */
function useKnown(kind: PickKind, ids: string[], initial: PickItem[]) {
  const [known, setKnown] = useState<PickItem[]>(initial);
  const missing = ids.filter((id) => !known.some((k) => k.id === id));
  const key = missing.join(",");
  useEffect(() => {
    if (!key) return;
    const stop = new AbortController();
    load(kind, { ids: key.split(",") }, stop.signal).then(
      (items) => setKnown((now) => [...now, ...items.filter((i) => !now.some((n) => n.id === i.id))]),
      () => undefined,
    );
    return () => stop.abort();
  }, [key, kind]);
  return { known, learn: (items: PickItem[]) => setKnown((now) => [...now, ...items.filter((i) => !now.some((n) => n.id === i.id))]) };
}

/** A form field that holds chosen products, categories or collections. */
export function PickField({
  label,
  kind,
  value,
  onChange,
  initial = [],
  hint,
  error,
  ordered,
  hide,
  max,
  button,
  empty,
  className,
}: {
  label: ReactNode;
  kind: Exclude<PickKind, "customers" | "links">;
  value: string[];
  onChange: (ids: string[]) => void;
  initial?: PickItem[];
  hint?: ReactNode;
  error?: string;
  /** Lets people put the list in order. */
  ordered?: boolean;
  hide?: string[];
  max?: number;
  button?: string;
  empty?: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { known, learn } = useKnown(kind, value, initial);
  const labelId = useId();
  const chosen = value.map((id) => known.find((k) => k.id === id) ?? { id, title: "…" });
  const move = (from: number, to: number) => {
    if (to < 0 || to >= value.length) return;
    const next = [...value];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  const [held, setHeld] = useState<number | null>(null);

  return (
    <div className={cn("min-w-0", className)} role="group" aria-labelledby={labelId}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span id={labelId}>{label}</span>
        <Button onClick={() => setOpen(true)} aria-invalid={error ? true : undefined}>
          {button ?? (value.length ? "Change" : "Choose")}
        </Button>
      </div>
      {error ? <p className="mb-1 text-ad-bad-ink">{error}</p> : hint ? <p className="mb-1 text-ad-sub">{hint}</p> : null}
      {chosen.length ? (
        <ul className="overflow-hidden rounded-lg border border-ad-line">
          {chosen.map((item, i) => (
            <li
              key={item.id}
              draggable={ordered}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                setHeld(i);
              }}
              onDragOver={(e) => {
                if (held === null) return;
                e.preventDefault();
                if (held !== i) {
                  move(held, i);
                  setHeld(i);
                }
              }}
              onDragEnd={() => setHeld(null)}
              className={cn("flex items-center gap-2 border-b border-ad-line bg-white py-1.5 pl-3 pr-1.5 last:border-0", ordered && "cursor-grab pl-1.5", held === i && "bg-ad-hover opacity-60")}
            >
              {ordered ? <GripVertical aria-hidden className="size-4 shrink-0 text-[#a0a0a0] max-md:hidden" /> : null}
              {item.image !== undefined || item.group ? <Thumb url={item.image ?? item.group?.image} name={item.group?.title ?? item.title} size="sm" /> : null}
              <span className="min-w-0 flex-1 truncate">{item.group ? `${item.group.title}, ${item.title}` : item.title}</span>
              {item.badge ? <Badge tone="info">{item.badge}</Badge> : null}
              {ordered ? (
                <>
                  <IconButton label={`Move ${item.title} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                    <ArrowUp aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`Move ${item.title} down`} disabled={i === value.length - 1} onClick={() => move(i, i + 1)}>
                    <ArrowDown aria-hidden className="size-4" />
                  </IconButton>
                </>
              ) : null}
              <IconButton label={`Remove ${item.title}`} onClick={() => onChange(value.filter((v) => v !== item.id))}>
                <X aria-hidden className="size-4" />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : empty ? (
        <p className="rounded-lg border border-dashed border-[#c9c9c9] px-3 py-4 text-center text-ad-sub">{empty}</p>
      ) : null}
      <PickModal
        kind={kind}
        open={open}
        onClose={() => setOpen(false)}
        chosen={chosen}
        hide={hide}
        max={max}
        onChoose={(items) => {
          learn(items);
          onChange(items.map((i) => i.id));
          setOpen(false);
        }}
      />
    </div>
  );
}

export function IconButton({ label, children, onClick, disabled, className }: { label: string; children: ReactNode; onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className={cn("grid size-9 shrink-0 place-items-center rounded-lg text-ad-sub hover:bg-black/5 hover:text-ad-text disabled:pointer-events-none disabled:opacity-30 md:size-7", className)}>
      {children}
    </button>
  );
}
