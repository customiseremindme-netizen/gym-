"use client";

import { Heart } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";

type Api = { ids: ReadonlySet<string>; toggle: (productId: string, title: string) => void };
const WishlistContext = createContext<Api>({ ids: new Set(), toggle: () => {} });
export const useWishlist = () => useContext(WishlistContext);

export function WishlistProvider({ initialIds, children }: { initialIds: string[]; children: ReactNode }) {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set(initialIds));
  const toast = useToast();
  const toggle = useCallback(
    (productId: string, title: string) => {
      const save = !ids.has(productId);
      const before = ids;
      const next = new Set(ids);
      if (save) next.add(productId);
      else next.delete(productId);
      setIds(next);
      fetch("/api/wishlist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ productId, save }), keepalive: true })
        .then((r) => r.json())
        .then((answer: { ok: boolean; ids?: string[]; message?: string }) => {
          if (answer.ids) setIds(new Set(answer.ids));
          if (!answer.ok) throw new Error(answer.message);
          toast(save ? `${title} is on your list` : `${title} is off your list`);
        })
        .catch((e: Error) => {
          setIds(before);
          toast(e.message || "We couldn't save that. Please try again.", { tone: "bad" });
        });
    },
    [ids, toast],
  );
  const value = useMemo(() => ({ ids, toggle }), [ids, toggle]);
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

/** The heart on a product. */
export function SaveButton({ productId, title, className, withText }: { productId: string; title: string; className?: string; withText?: boolean }) {
  const { ids, toggle } = useWishlist();
  const saved = ids.has(productId);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={withText ? undefined : saved ? `Take ${title} off your list` : `Save ${title} for later`}
      onClick={() => toggle(productId, title)}
      className={cn("inline-flex items-center justify-center gap-2 text-ink", className)}
    >
      <Heart aria-hidden className={cn("size-5 transition-transform", saved && "scale-110 fill-[#c02b4b] text-[#c02b4b]")} strokeWidth={1.9} />
      {withText ? (saved ? "Saved" : "Save for later") : null}
    </button>
  );
}
