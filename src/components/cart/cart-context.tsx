"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CartView } from "@/lib/commerce/cart";
import { askRepeatedly } from "@/lib/ask";
import { useToast } from "@/components/ui/toast";

type Answer = { ok: boolean; cart?: CartView; message?: string | null };

export type CartApi = {
  cart: CartView;
  /** False until the first answer from the shop. */
  loaded: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  /** How many of a pack are in the basket, counting taps still on their way to the shop. */
  quantityOf: (variantId: string) => number;
  /** Packs in the basket, counting taps still on their way. */
  count: number;
  change: (variantId: string, quantity: number, max?: number) => void;
  addMany: (items: { variantId: string; quantity: number }[]) => Promise<Answer>;
  applyCode: (code: string | null) => Promise<Answer>;
  /** Waits until the shop knows about every tap. */
  settled: () => Promise<void>;
  /** Reads the basket again (after an order, or when a price changed). */
  refresh: () => Promise<void>;
  busy: boolean;
};

const EMPTY: CartView = {
  id: null,
  lines: [],
  itemCount: 0,
  subtotalPaise: 0,
  mrpTotalPaise: 0,
  discountPaise: 0,
  discounts: [],
  code: null,
  codeError: null,
  offers: [],
  freeDelivery: null,
  totalPaise: 0,
};

const CartContext = createContext<CartApi | null>(null);

export function useCart(): CartApi {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used inside CartProvider");
  return value;
}

const OFFLINE = "We couldn't reach the shop. Please check your connection and try again.";

async function send(body: unknown): Promise<Answer> {
  try {
    // keepalive: a tap just before leaving the page still counts.
    const res = await fetch("/api/cart", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true });
    return (await res.json()) as Answer;
  } catch {
    return { ok: false, message: OFFLINE };
  }
}

/**
 * The basket on the visitor's screen. Taps show at once and are sent to the shop
 * a moment later, one after another, so ten quick taps on "+" are one request and
 * the numbers always end up the way the shop has them.
 */
export function CartProvider({ children, hasBasket }: { children: ReactNode; /** False = this visitor has no basket yet, so there is nothing to ask for. */ hasBasket: boolean }) {
  const [cart, setCart] = useState<CartView>(EMPTY);
  const [loaded, setLoaded] = useState(!hasBasket);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<ReadonlyMap<string, number>>(new Map());
  const wanted = useRef(new Map<string, number>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const toast = useToast();

  const inOrder = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(job, job);
    queue.current = next.catch(() => {});
    return next;
  }, []);

  const refresh = useCallback(
    () =>
      inOrder(async () => {
        const answer = await askRepeatedly(async () => {
          const res = await fetch("/api/cart", { cache: "no-store" });
          if (!res.ok) throw new Error(String(res.status));
          return (await res.json()) as Answer;
        });
        if (answer?.cart) setCart(answer.cart);
        setLoaded(true);
      }),
    [inOrder],
  );

  useEffect(() => {
    if (hasBasket) void refresh();
  }, [hasBasket, refresh]);

  // Coming back with the browser's Back button can show an old copy of the page.
  useEffect(() => {
    const again = (e: PageTransitionEvent) => {
      if (e.persisted) void refresh();
    };
    window.addEventListener("pageshow", again);
    return () => window.removeEventListener("pageshow", again);
  }, [refresh]);

  const flush = useCallback(
    (variantId: string) => {
      clearTimeout(timers.current.get(variantId));
      timers.current.delete(variantId);
      return inOrder(async () => {
        const quantity = wanted.current.get(variantId);
        if (quantity === undefined) return;
        const answer = await send({ op: "set", variantId, quantity });
        if (answer.cart) setCart(answer.cart);
        // Tapped again meanwhile? Then a newer request is on its way and its number stays on screen.
        if (wanted.current.get(variantId) === quantity) {
          wanted.current.delete(variantId);
          setPending(new Map(wanted.current));
        }
        if (answer.message) toast(answer.message, { tone: answer.ok ? "plain" : "bad" });
      });
    },
    [inOrder, toast],
  );

  const change = useCallback(
    (variantId: string, quantity: number, max?: number) => {
      const capped = Math.max(0, max === undefined ? quantity : Math.min(quantity, Math.max(1, max)));
      if (max !== undefined && quantity > max) toast(max > 0 ? `You can add up to ${max} of this pack.` : "This pack is sold out.");
      wanted.current.set(variantId, capped);
      setPending(new Map(wanted.current));
      clearTimeout(timers.current.get(variantId));
      timers.current.set(
        variantId,
        setTimeout(() => void flush(variantId), 220),
      );
    },
    [flush, toast],
  );

  const settled = useCallback(async () => {
    await Promise.all([...timers.current.keys()].map((id) => flush(id)));
    await queue.current;
  }, [flush]);

  const addMany = useCallback(
    (items: { variantId: string; quantity: number }[]) =>
      inOrder(async () => {
        const answer = await send({ op: "many", items });
        if (answer.cart) setCart(answer.cart);
        return answer;
      }),
    [inOrder],
  );

  const applyCode = useCallback(
    (code: string | null) =>
      inOrder(async () => {
        const answer = await send({ op: "code", code });
        if (answer.cart) setCart(answer.cart);
        return answer;
      }),
    [inOrder],
  );

  const quantityOf = useCallback((variantId: string) => pending.get(variantId) ?? cart.lines.find((l) => l.variantId === variantId)?.quantity ?? 0, [pending, cart.lines]);

  const count = useMemo(() => {
    const ids = new Set([...cart.lines.map((l) => l.variantId), ...pending.keys()]);
    return [...ids].reduce((sum, id) => sum + quantityOf(id), 0);
  }, [cart.lines, pending, quantityOf]);

  const value = useMemo<CartApi>(
    () => ({ cart, loaded, open, setOpen, quantityOf, count, change, addMany, applyCode, settled, refresh, busy: pending.size > 0 }),
    [cart, loaded, open, quantityOf, count, change, addMany, applyCode, settled, refresh, pending.size],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
