"use client";

import { ArrowDown, ArrowUp, GripVertical, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { orderCategoriesAction } from "@/app/admin/_actions/shelves";
import { Plot } from "@/components/ui/plot";
import type { CategoryRow } from "@/lib/admin/shelves";
import { photoUrl } from "@/lib/photos/address";
import { cn, pluralize } from "@/lib/utils";
import { useAction } from "../ui/action-button";
import { Badge } from "../ui/badge";
import { IconButton } from "../ui/picker";

const moved = <T,>(list: T[], from: number, to: number) => {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};

/** All categories, in the order of the menu. Arrows and dragging change the order at once. */
export function CategoryTree({ rows, canWrite }: { rows: CategoryRow[]; canWrite: boolean }) {
  const { busy, run } = useAction();
  const [list, setList] = useState(rows);
  // Fresh rows from the server take over once they arrive.
  const [seen, setSeen] = useState(rows);
  if (rows !== seen) {
    setSeen(rows);
    setList(rows);
  }
  const [held, setHeld] = useState<string | null>(null);

  const store = (next: CategoryRow[], ids: string[]) => {
    setList(next);
    run(
      () => orderCategoriesAction(ids),
      (answer) => {
        if (!answer.ok) setList(rows);
      },
    );
  };
  const moveMain = (from: number, to: number) => {
    const next = moved(list, from, to);
    store(next, next.map((c) => c.id));
  };
  const moveInside = (main: CategoryRow, from: number, to: number) => {
    const children = moved(main.children, from, to);
    store(
      list.map((c) => (c.id === main.id ? { ...c, children } : c)),
      children.map((c) => c.id),
    );
  };
  const arrows = (name: string, i: number, last: number, move: (from: number, to: number) => void) =>
    canWrite ? (
      <span className="flex shrink-0">
        <IconButton label={`Move ${name} up`} disabled={i === 0 || busy} onClick={() => move(i, i - 1)}>
          <ArrowUp aria-hidden className="size-4" />
        </IconButton>
        <IconButton label={`Move ${name} down`} disabled={i === last || busy} onClick={() => move(i, i + 1)}>
          <ArrowDown aria-hidden className="size-4" />
        </IconButton>
      </span>
    ) : null;
  const state = (c: CategoryRow) => (c.active ? c.inMenu ? null : <Badge>Not in the menu</Badge> : <Badge>Hidden</Badge>);

  return (
    <ul>
      {list.map((c, i) => (
        <li
          key={c.id}
          onDragOver={(e) => {
            if (!held) return;
            e.preventDefault();
            const from = list.findIndex((x) => x.id === held);
            if (from !== i) setList(moved(list, from, i));
          }}
          className={cn("border-b border-ad-line last:border-0", held === c.id && "bg-ad-hover opacity-60")}
        >
          <div className="flex items-center gap-3 px-4 py-2.5">
            {canWrite ? (
              <span
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  setHeld(c.id);
                }}
                onDragEnd={() => {
                  setHeld(null);
                  if (list.some((x, n) => x.id !== rows[n]?.id)) store(list, list.map((x) => x.id));
                }}
                className="-ml-1.5 cursor-grab max-md:hidden"
              >
                <GripVertical aria-hidden className="size-4 text-[#a0a0a0]" />
              </span>
            ) : null}
            <Plot tone={c.tone} pattern={c.pattern} scale={0.6} className="grid size-11 shrink-0 place-items-center rounded-lg">
              {c.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- our own photo route already makes the right size
                <img src={photoUrl(c.image, 96)} alt="" className="size-full object-cover" />
              ) : null}
            </Plot>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Name row={c} canWrite={canWrite} className="font-semibold" />
                {state(c)}
              </p>
              <p className="truncate text-ad-sub">
                {pluralize(c.products + c.children.reduce((n, x) => n + x.products, 0), "product")}
                {c.localName ? <span lang="und">, {c.localName}</span> : null}
              </p>
            </div>
            {canWrite ? (
              <Link href={`/admin/products/categories/new?parent=${c.id}`} aria-label={`Add a category inside ${c.name}`} title={`Add a category inside ${c.name}`} className="grid size-9 shrink-0 place-items-center rounded-lg text-ad-sub hover:bg-black/5 hover:text-ad-text md:size-7">
                <Plus aria-hidden className="size-4" />
              </Link>
            ) : null}
            {arrows(c.name, i, list.length - 1, moveMain)}
          </div>
          {c.children.length ? (
            <ul className="mb-2.5 ml-[2.4rem] border-l border-ad-line pl-4 md:ml-[3.6rem]">
              {c.children.map((x, n) => (
                <li key={x.id} className="flex min-h-9 items-center gap-2 pr-4 md:min-h-8">
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
                    <Name row={x} canWrite={canWrite} />
                    <span className="text-ad-sub tabular-nums">{x.products}</span>
                    {state(x)}
                  </span>
                  {arrows(x.name, n, c.children.length - 1, (from, to) => moveInside(c, from, to))}
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Name({ row, canWrite, className }: { row: CategoryRow; canWrite: boolean; className?: string }) {
  if (!canWrite) return <span className={className}>{row.name}</span>;
  return (
    <Link href={`/admin/products/categories/${row.id}`} className={cn("py-1 hover:underline", className)}>
      {row.name}
    </Link>
  );
}
