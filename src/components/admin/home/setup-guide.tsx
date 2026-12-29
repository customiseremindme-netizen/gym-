"use client";

import { Check, ChevronDown, Circle, Rocket } from "lucide-react";
import { useState } from "react";
import { launchStoreAction, removeDemoProductsAction } from "@/app/admin/_actions/settings";
import type { ChecklistItem } from "@/lib/admin/checklist";
import { cn } from "@/lib/utils";
import { ActionButton } from "../ui/action-button";
import { LinkButton } from "../ui/button";

/** The steps before a store can open, worked out from what is really set up. */
export function SetupGuide({ items, live, demoCount, canLaunch }: { items: ChecklistItem[]; live: boolean; demoCount: number; canLaunch: boolean }) {
  const done = items.filter((i) => i.done).length;
  const waiting = items.filter((i) => i.required && !i.done);
  const [folded, setFolded] = useState(live);
  const [openId, setOpenId] = useState(items.find((i) => !i.done)?.id ?? null);

  return (
    <section className="overflow-hidden rounded-xl bg-white shadow-ad-card" aria-label="Setup guide">
      <div className="flex items-start gap-3 px-4 pb-3 pt-3.5">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm/5 font-semibold">{live ? "Finish setting up" : "Get your store ready"}</h2>
          <p className="mt-0.5 text-ad-sub">{live ? "Your store is open. These steps are still worth doing." : "Take these steps in any order. Everything you change shows on the website right away."}</p>
          <div className="mt-2.5 flex items-center gap-2.5">
            <span className="shrink-0 tabular-nums text-ad-sub">
              {done} of {items.length} done
            </span>
            <span className="h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-black/10" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={items.length} aria-label="Setup progress">
              <span className="block h-full rounded-full bg-ad-text" style={{ width: `${(done / items.length) * 100}%` }} />
            </span>
          </div>
        </div>
        <button type="button" onClick={() => setFolded(!folded)} aria-expanded={!folded} aria-label={folded ? "Show the steps" : "Hide the steps"} className="grid size-9 place-items-center rounded-lg hover:bg-black/5 md:size-7">
          <ChevronDown aria-hidden className={cn("size-4 transition-transform", !folded && "rotate-180")} />
        </button>
      </div>
      {folded ? null : (
        <ol className="grid gap-0.5 px-2 pb-2">
          {items.map((item) => {
            const open = openId === item.id;
            return (
              <li key={item.id} className={cn("rounded-lg", open ? "bg-ad-fill" : "hover:bg-ad-hover")}>
                <button type="button" onClick={() => setOpenId(open ? null : item.id)} aria-expanded={open} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2.5 text-left md:py-2">
                  {item.done ? (
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ad-text text-white">
                      <Check aria-hidden className="size-3" strokeWidth={3} />
                    </span>
                  ) : (
                    <Circle aria-hidden className="size-5 shrink-0 text-ad-edge" strokeDasharray="3.2 3" />
                  )}
                  <span className={cn("min-w-0 flex-1", open && "font-semibold")}>
                    {item.label}
                    <span className="sr-only">{item.done ? " (done)" : " (to do)"}</span>
                  </span>
                  {!item.required && !item.done ? <span className="text-xs text-ad-sub">Optional</span> : null}
                </button>
                {open ? (
                  <div className="pb-3 pl-9.5 pr-3">
                    <p className="max-w-prose text-ad-sub">{item.detail}</p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <LinkButton href={item.href} variant={item.done ? "secondary" : "primary"}>
                        {item.action}
                      </LinkButton>
                      {item.id === "products" && demoCount > 0 ? (
                        <ActionButton
                          action={removeDemoProductsAction}
                          confirm={{
                            title: `Remove ${demoCount} sample products?`,
                            text: "Only the products that came with the store are deleted, with their photos and stock. Products you added stay. This can't be undone.",
                            button: "Remove sample products",
                            tone: "critical",
                          }}
                        >
                          Remove sample products
                        </ActionButton>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      {!live && canLaunch ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-ad-line px-4 py-3">
          <p className="min-w-0 flex-1 basis-60 text-ad-sub">Until you open, visitors see a small note that the shop is being set up, and Google doesn&apos;t list it.</p>
          <ActionButton
            variant="primary"
            action={launchStoreAction}
            confirm={{
              title: "Open your store?",
              button: "Open store",
              text: waiting.length ? (
                <>
                  <p>Customers will be able to find the store and order from it. These steps are still open:</p>
                  <ul className="mt-2 list-disc pl-5">
                    {waiting.map((w) => (
                      <li key={w.id}>{w.label}</li>
                    ))}
                  </ul>
                  <p className="mt-2">You can open now and finish them later.</p>
                </>
              ) : (
                "Customers will be able to find the store and order from it. You can put it back into setup at any time in Settings."
              ),
            }}
          >
            <Rocket aria-hidden />
            Open store
          </ActionButton>
        </div>
      ) : null}
    </section>
  );
}
