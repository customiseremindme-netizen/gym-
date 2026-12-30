"use client";

import { ChevronDown, ExternalLink, Link2, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import type { PickItem } from "@/lib/admin/pick-types";
import { cn } from "@/lib/utils";
import { linkSchema } from "@/lib/validation/common";
import { Badge } from "./badge";
import { adInput, FieldShell } from "./fields";
import { IconButton, SearchBox, usePickSearch } from "./picker";
import { Popover } from "./popover";

/** Names of places chosen since the page was opened; the others come with the page. */
const chosen = new Map<string, PickItem>();

/** Turns what somebody typed or pasted into an address, or null if it isn't one. */
export function typedAddress(text: string, home: string): string | null {
  let t = text.trim();
  if (!t || /\s/.test(t)) return null;
  // A full address of this shop becomes the short one, so it still works after a change of domain.
  const domain = home.replace(/^https?:\/\//i, "").toLowerCase();
  const inShop = domain && t.toLowerCase().replace(/^https?:\/\//, "");
  if (inShop && (inShop === domain || inShop.startsWith(`${domain}/`))) t = t.replace(/^https?:\/\//i, "").slice(domain.length) || "/";
  if (/^[^\s@/:]+@[^\s@/]+\.[a-z]{2,}$/i.test(t)) t = `mailto:${t}`;
  else if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(t)) t = `https://${t}`;
  else if (/^http:\/\//i.test(t)) t = t.replace(/^http/i, "https");
  return /^(\/|https:|mailto:|tel:)/i.test(t) && linkSchema.safeParse(t).success ? t : null;
}

/**
 * Where a button or menu entry leads: a page of the shop, found by name, or any
 * other address, pasted.
 */
export function LinkField({
  label,
  labelHidden,
  hint,
  error,
  value,
  onChange,
  known = [],
  className,
}: {
  label: ReactNode;
  labelHidden?: boolean;
  hint?: ReactNode;
  error?: string;
  value: string;
  onChange: (href: string) => void;
  /** Names of the addresses that were saved already. */
  known?: PickItem[];
  className?: string;
}) {
  const id = useId();
  const [asked, setAsked] = useState(false);
  const [q, setQ] = useState("");
  const { items, busy, failed } = usePickSearch("links", q.trim(), asked);
  const item = chosen.get(value) ?? known.find((k) => k.id === value);
  const own = typedAddress(q, typeof window === "undefined" ? "" : window.location.origin);

  return (
    <FieldShell id={id} label={label} labelHidden={labelHidden} hint={hint} error={error} className={className}>
      {(bind) => (
        <span className="relative block">
          <Popover
            align="start"
            className="w-80"
            onOpen={() => {
              setAsked(true);
              setQ("");
            }}
            trigger={(props) => (
              <button type="button" {...bind} {...props} aria-label={typeof label === "string" ? `${label}: ${item?.title ?? (value || "nothing chosen")}` : undefined} className={cn(adInput, "flex items-center gap-2 text-left", value && "pr-10")}>
                {/^https?:/i.test(value) ? <ExternalLink aria-hidden className="size-4 shrink-0 text-ad-sub" /> : <Link2 aria-hidden className="size-4 shrink-0 text-ad-sub" />}
                <span className={cn("min-w-0 flex-1 truncate", !value && "text-ad-sub")}>
                  {item ? item.title : value || "Choose a page"}
                  {item ? <span className="text-ad-sub">, {item.hint?.toLowerCase()}</span> : null}
                </span>
                {item?.badge ? <Badge tone="info">{item.badge}</Badge> : null}
                {value ? null : <ChevronDown aria-hidden className="size-4 shrink-0 text-ad-sub" />}
              </button>
            )}
          >
            {(close) => {
              const take = (href: string, picked?: PickItem) => {
                if (picked) chosen.set(href, picked);
                onChange(href);
                close();
              };
              return (
                <>
                  <div className="p-1">
                    <SearchBox label="Search, or paste an address" value={q} onChange={setQ} busy={busy} />
                  </div>
                  <ul className="max-h-72 overflow-y-auto">
                    {own ? (
                      <li>
                        <button type="button" onClick={() => take(own)} className="w-full rounded-lg px-2 py-2 text-left hover:bg-black/5 focus-visible:bg-black/5">
                          <span className="block font-medium">Use this address</span>
                          <span className="block break-all text-ad-sub">{own}</span>
                        </button>
                      </li>
                    ) : null}
                    {items.map((i) => (
                      <li key={i.id}>
                        <button type="button" onClick={() => take(i.id, i)} aria-current={i.id === value || undefined} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-black/5 focus-visible:bg-black/5 aria-current:bg-ad-fill md:py-1.5">
                          <span className="min-w-0 flex-1 truncate">{i.title}</span>
                          {i.badge ? <Badge tone="info">{i.badge}</Badge> : null}
                          <span className="shrink-0 text-ad-sub">{i.hint}</span>
                        </button>
                      </li>
                    ))}
                    {!busy && !own && !items.length ? <li className="px-2 py-6 text-center text-ad-sub">{failed ? "The list could not be loaded. Please try again." : "No page matches. You can also paste a full address."}</li> : null}
                  </ul>
                </>
              );
            }}
          </Popover>
          {value ? (
            <IconButton label="Remove the link" onClick={() => onChange("")} className="absolute right-0 top-1/2 -translate-y-1/2 md:right-0.5">
              <X aria-hidden className="size-4" />
            </IconButton>
          ) : null}
        </span>
      )}
    </FieldShell>
  );
}
