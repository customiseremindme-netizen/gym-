"use client";

import { Tag } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { ShopOffer } from "@/lib/commerce/offers";
import { useToast } from "@/components/ui/toast";
import { useCart } from "./cart-context";

/** Offers a product counts for, on its page. A code can be put into the basket with one tap. */
export function ProductOffers({ offers }: { offers: ShopOffer[] }) {
  const { cart, applyCode } = useCart();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (offers.length === 0) return null;
  const use = async (code: string) => {
    setBusy(true);
    const answer = await applyCode(code);
    setBusy(false);
    const kept = answer.cart?.code === code;
    toast(kept ? `Code ${code} is in your basket.${answer.message ? ` ${answer.message}` : ""}` : (answer.message ?? "We couldn't use that code."), { tone: kept ? "plain" : "bad" });
  };
  return (
    <section aria-label="Offers">
      <h2 className="narrow text-lg font-bold">{offers.length === 1 ? "Offer" : "Offers"}</h2>
      <ul className="mt-2 space-y-3">
        {offers.map((o) => (
          <li key={o.id} className="flex items-start gap-3">
            <Tag aria-hidden className="mt-0.5 size-5 shrink-0 text-leaf" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">{o.title}</p>
              <p className="text-[0.95rem] text-muted">{[o.text, o.code ? null : "applies by itself"].filter(Boolean).join(", ")}</p>
            </div>
            {o.code ? (
              <button type="button" disabled={busy || cart.code === o.code} onClick={() => void use(o.code!)} className="control min-h-11 shrink-0 border-2 border-dashed border-line-strong px-3 font-semibold text-ink enabled:hover:border-ink disabled:text-muted">
                {cart.code === o.code ? `${o.code} in use` : `Use ${o.code}`}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** After a link with a code (/discount/…): says that the code is in the basket, or that the offer is over. */
export function OfferNote() {
  const { cart, loaded } = useCart();
  const path = usePathname();
  const toast = useToast();
  useEffect(() => {
    const url = new URL(location.href);
    const code = url.searchParams.get("offer");
    if (!code || !loaded) return;
    url.searchParams.delete("offer");
    history.replaceState(history.state, "", url);
    if (cart.code === code) toast(`Code ${code} is in your basket.`);
    else toast("This offer is not running at the moment.", { tone: "bad" });
  }, [path, loaded, cart.code, toast]);
  return null;
}
