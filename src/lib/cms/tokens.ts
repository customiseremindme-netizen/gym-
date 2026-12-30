import type { PublicSettings } from "@/lib/settings";
import { pluralize } from "@/lib/utils";

/**
 * Words in double curly brackets that pages, policies and FAQs can use, so the
 * store's name and contact details are typed once (Settings) and are right
 * everywhere.
 */
export const STORE_TOKENS = {
  store_name: "Your store name",
  legal_name: "Legal business name",
  store_email: "Your email address",
  store_phone: "Your phone number",
  store_address: "Your address",
  returns_window: "How long packed items can be returned",
  fresh_window: "How long fresh items can be reported",
  hold_time: "How long an unpaid order is held",
} as const;

export type StoreToken = keyof typeof STORE_TOKENS;
type Filling = Pick<PublicSettings, "store" | "returns" | "checkout">;

/** What each word stands for at the moment. */
export function storeTokenValues({ store, returns, checkout }: Filling): Record<StoreToken, string> {
  const address = [...store.address_lines, [store.city, store.state, store.pincode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return {
    store_name: store.name,
    legal_name: store.legal_name || store.name,
    store_email: store.email || "the email on our contact page",
    store_phone: store.phone ? `+91 ${store.phone}` : "the number on our contact page",
    store_address: address || "the address on our contact page",
    returns_window: returns.window_days > 0 ? pluralize(returns.window_days, "day") : "0 days",
    fresh_window: returns.fresh_window_days === 1 ? "24 hours" : pluralize(returns.fresh_window_days, "day"),
    hold_time: pluralize(checkout.reservation_minutes, "minute"),
  };
}

export const fillTokens = (text: string, values: Record<StoreToken, string>) => text.replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, key: string) => values[key as StoreToken] ?? whole);

export function fillStoreTokens(text: string, settings: Filling): string {
  return text.includes("{{") ? fillTokens(text, storeTokenValues(settings)) : text;
}
