"use client";

import { Archive, ChevronDown, Copy, Download, Ellipsis, ExternalLink, Eye, Mail, Pencil, Printer, Trash2, Upload, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ConfirmModal, useAction, type Answer, type Confirm } from "./action-button";
import { adButton, Spinner, type ButtonLook } from "./button";
import { Popover } from "./popover";

const ICONS = { archive: Archive, copy: Copy, download: Download, open: ExternalLink, view: Eye, mail: Mail, edit: Pencil, print: Printer, delete: Trash2, upload: Upload } satisfies Record<string, LucideIcon>;

export type MenuItem = {
  label: string;
  hint?: string;
  icon?: keyof typeof ICONS;
  tone?: "critical";
  disabled?: boolean;
  /** Opens a page … */
  href?: string;
  newTab?: boolean;
  /** … or runs a server action (after asking, if `confirm` is set) … */
  action?: () => Promise<Answer>;
  confirm?: Confirm;
  goTo?: string;
  /** … or does something on the page. */
  onSelect?: () => void;
  /** Draws a line above this item. */
  line?: boolean;
};

const row = "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-black/5 focus-visible:bg-black/5 disabled:text-[#999] md:py-1.5";

/** A button that opens a list of things to do. */
export function Menu({ label, items, align, look, iconOnly, className }: { label: string; items: MenuItem[]; align?: "start" | "end"; look?: ButtonLook; iconOnly?: boolean; className?: string }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [asking, setAsking] = useState<MenuItem | null>(null);
  const go = (item: MenuItem) =>
    run(item.action!, (answer) => {
      setAsking(null);
      if (answer.ok && item.goTo) router.push(item.goTo);
    });
  if (items.length === 0) return null;

  const content = (item: MenuItem): ReactNode => {
    const Icon = item.icon ? ICONS[item.icon] : null;
    return (
      <>
        {Icon ? <Icon aria-hidden className="size-4 shrink-0" /> : null}
        <span className="min-w-0 flex-1">
          {item.label}
          {item.hint ? <span className="block text-xs text-ad-sub">{item.hint}</span> : null}
        </span>
      </>
    );
  };

  return (
    <>
      <Popover
        align={align}
        trigger={(props) => (
          <button type="button" {...props} disabled={busy} aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined} className={adButton({ ...look, size: iconOnly ? "icon" : look?.size, className })}>
            {iconOnly ? (
              busy ? (
                <Spinner />
              ) : (
                <Ellipsis aria-hidden />
              )
            ) : (
              <>
                {label}
                {busy ? <Spinner /> : <ChevronDown aria-hidden />}
              </>
            )}
          </button>
        )}
      >
        {(close) => (
          <ul>
            {items.map((item) => {
              const look = cn(row, item.tone === "critical" && "text-ad-bad-ink hover:bg-ad-bad/60");
              return (
                <li key={item.label} className={cn(item.line && "mt-1.5 border-t border-ad-line pt-1.5")}>
                  {item.href && !item.disabled ? (
                    item.newTab ? (
                      <a href={item.href} target="_blank" rel="noreferrer" className={look} onClick={close}>
                        {content(item)}
                      </a>
                    ) : (
                      <Link href={item.href} className={look} onClick={close}>
                        {content(item)}
                      </Link>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={item.disabled}
                      className={look}
                      onClick={() => {
                        close();
                        if (item.onSelect) item.onSelect();
                        else if (item.confirm) setAsking(item);
                        else if (item.action) go(item);
                      }}
                    >
                      {content(item)}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Popover>
      {asking?.confirm ? <ConfirmModal confirm={asking.confirm} open busy={busy} onClose={() => setAsking(null)} onYes={() => go(asking)} /> : null}
    </>
  );
}
