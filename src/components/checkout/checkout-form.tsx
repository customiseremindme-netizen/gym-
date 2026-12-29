"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Banknote, ChevronDown, CreditCard, LoaderCircle, Lock, QrCode, Smartphone } from "lucide-react";
import { placeOrderAction, quoteCheckoutAction, rememberCheckoutAction, type QuoteSummary } from "@/app/actions/checkout";
import { ask, askRepeatedly } from "@/lib/ask";
import { dayLabel } from "@/lib/commerce/delivery-slots";
import type { CheckoutMethod } from "@/lib/commerce/types";
import { formatINR } from "@/lib/money";
import { cn, pluralize } from "@/lib/utils";
import { useCart } from "@/components/cart/cart-context";
import { CodeForm } from "@/components/cart/code-form";
import { buttonClass, LinkButton } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Checkbox, Field, Input, Note, Textarea } from "@/components/ui/field";
import { AddressFields, EMPTY_ADDRESS, fromSaved, type AddressForm, type SavedAddress } from "./address-fields";
import { GiftCardForm } from "./gift-card-form";
import { payWithRazorpay } from "./razorpay";
import { SummaryLines, SummaryTotals } from "./summary";

const METHODS: Record<CheckoutMethod, { icon: typeof CreditCard; title: string; text: string }> = {
  razorpay: { icon: CreditCard, title: "Pay online", text: "UPI, card, net banking or wallet, through Razorpay" },
  phonepe: { icon: Smartphone, title: "PhonePe", text: "UPI or card on PhonePe's own page" },
  upi_manual: { icon: QrCode, title: "UPI to our account", text: "Scan our QR code from any UPI app after you order. We confirm once we see the payment." },
  cod: { icon: Banknote, title: "Cash on delivery", text: "Pay the delivery person when your order arrives" },
};

function Choice({ id, name, value, checked, onChoose, children, className }: { id?: string; name: string; value: string; checked: boolean; onChoose: () => void; children: ReactNode; className?: string }) {
  return (
    <label
      className={cn(
        "control relative flex cursor-pointer border bg-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-info",
        checked ? "border-ink shadow-[inset_0_0_0_1px_var(--color-ink)]" : "border-line-strong hover:border-ink",
        className,
      )}
    >
      <input id={id} type="radio" name={name} value={value} checked={checked} onChange={onChoose} className="sr-only" />
      {children}
    </label>
  );
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-line py-7 first:border-t-0 first:pt-0">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="display-md text-[1.6rem]">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export type CheckoutFormProps = {
  signedIn: boolean;
  email: string;
  /** What to start with: the visitor's name and phone, or only the PIN code from the header. */
  start: Partial<AddressForm>;
  addresses: SavedAddress[];
  methods: CheckoutMethod[];
  /** Days a customer can pick, where we deliver by day and time. */
  days: string[];
  slots: string[];
  offerReminder: boolean;
  offerWhatsApp: boolean;
  offerNews: string | null;
  firstQuote: QuoteSummary | null;
};

export function CheckoutForm({ signedIn, email: knownEmail, start, addresses, methods, days, slots, offerReminder, offerWhatsApp, offerNews, firstQuote }: CheckoutFormProps) {
  const router = useRouter();
  const { cart, loaded, settled } = useCart();
  const main = addresses.find((a) => a.is_default) ?? addresses[0];
  const [email, setEmail] = useState(knownEmail);
  const [chosen, setChosen] = useState<string>(main?.id ?? "new");
  const [typed, setTyped] = useState<AddressForm>({ ...EMPTY_ADDRESS, ...start });
  const [billingSame, setBillingSame] = useState(true);
  const [billing, setBilling] = useState<AddressForm>(EMPTY_ADDRESS);
  const [picked, setMethod] = useState<CheckoutMethod>(methods[0] ?? "cod");
  const [day, setDay] = useState(days[0] ?? "");
  const [slot, setSlot] = useState("");
  const [giftCard, setGiftCard] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [reminder, setReminder] = useState(false);
  const [quote, setQuote] = useState<QuoteSummary | null>(firstQuote);
  const [asking, setAsking] = useState(false);
  const [askFailed, setAskFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  const saved = addresses.find((a) => a.id === chosen);
  const address = saved ? fromSaved(saved) : typed;

  // Cash on delivery may not be offered for this place or amount: fall back to the first online way.
  const place = quote?.shipping.status === "ok" ? quote.shipping : null;
  const usable = methods.filter((m) => m !== "cod" || !place || quote?.codAvailable);
  const method = usable.includes(picked) ? picked : (usable[0] ?? picked);
  const nothingToPay = !!quote?.giftCard && quote.duePaise === 0;
  const pickSlot = !!place?.slotsOffered && slots.length > 0 && days.length > 0;

  const basketKey = `${cart.code}|${cart.lines.map((l) => `${l.variantId}:${l.quantity}`).join(",")}`;
  const first = useRef(true);
  useEffect(() => {
    if (!loaded) return;
    if (first.current && firstQuote && address.pincode === (main?.pincode ?? start.pincode ?? "")) {
      first.current = false; // The page came with this answer.
      return;
    }
    first.current = false;
    let stale = false;
    const timer = setTimeout(async () => {
      setAsking(true);
      const answer = await askRepeatedly(async () => (stale ? null : quoteCheckoutAction({ pincode: address.pincode, state: address.state, paymentMethod: method, email, giftCardCode: giftCard })));
      if (stale) return;
      if (answer) setQuote(answer);
      setAskFailed(!answer);
      setAsking(false);
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- firstQuote, main and start never change after the page opened
  }, [address.pincode, address.state, method, email, giftCard, basketKey, loaded, tries]);

  const remember = (consent: boolean) => {
    void ask(rememberCheckoutAction({ email, name: address.full_name, phone: address.phone, consent }));
  };

  /** A red note goes away as soon as its field is changed. */
  const drop = (...names: string[]) => {
    if (names.some((n) => errors[n])) setErrors((now) => Object.fromEntries(Object.entries(now).filter(([n]) => !names.includes(n))));
  };
  const dropChanged = (prefix: string, before: AddressForm, after: AddressForm) => drop(...(Object.keys(after) as (keyof AddressForm)[]).filter((k) => after[k] !== before[k]).map((k) => `${prefix}${k}`));

  const fail = (text: string | null, found: Record<string, string> = {}) => {
    setErrors(found);
    setMessage(text);
    setSending(false);
    const input = Object.keys(found)
      .map((field) => document.getElementById(field.replace(/\W/g, "-")))
      .find(Boolean);
    if (input) input.focus();
    else top.current?.scrollIntoView({ block: "start" });
  };

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const has = (name: string) => form.get(name) === "on";
    setSending(true);
    setMessage(null);
    setErrors({});
    await settled();
    const answer = await ask(
      placeOrderAction({
        email,
        phone: address.phone,
        shipping: address,
        billing_same: billingSame,
        billing: billingSame ? undefined : { ...billing, phone: address.phone },
        payment_method: method,
        gift_card_code: giftCard,
        delivery_date: pickSlot ? day : "",
        delivery_slot: pickSlot ? slot : "",
        customer_note: String(form.get("customer_note") ?? ""),
        terms: has("terms"),
        marketing_consent: has("marketing_consent"),
        whatsapp_updates: has("whatsapp_updates"),
        save_address: signedIn && !saved && has("save_address"),
        recovery_consent: offerReminder ? reminder : undefined,
      }),
    );
    if (!answer.ok) return fail(answer.message, answer.errors);
    // The button stays busy from here on: the next page is on its way.
    if (answer.next === "leave") return window.location.assign(answer.url);
    if (answer.next === "order") return router.push(answer.href);
    const paid = await payWithRazorpay(answer.payment);
    if (paid.outcome === "done") return router.push(`${paid.href}${paid.href.includes("?") ? "&" : "?"}new=1`);
    // Closed without paying: the order waits on its own page, with buttons to pay or cancel.
    router.push(`/orders/${answer.payment.orderNumber}?token=${encodeURIComponent(answer.payment.token)}${paid.outcome === "unavailable" ? "&payment=unavailable" : ""}`);
  }

  if (loaded && cart.lines.length === 0 && !sending) {
    return (
      <Empty title="Your basket is empty" text="Put something in it first, then come back here to order.">
        <LinkButton href="/shop">Start shopping</LinkButton>
      </Empty>
    );
  }

  const pinNote = place ? (
    <span className="text-good">
      We deliver to {place.zoneName}
      {place.deliveryEstimate && !place.slotsOffered ? `, ${place.deliveryEstimate.charAt(0).toLowerCase()}${place.deliveryEstimate.slice(1)}` : ""}
    </span>
  ) : address.pincode.length === 6 && quote?.shipping.status === "unserviceable" ? (
    <span className="font-medium text-danger">{quote.shipping.reason}</span>
  ) : (
    "We check at once if we deliver there"
  );
  const problem = quote && quote.shipping.status !== "pending_address" ? quote.errors.find((e) => e !== (quote.shipping.status === "unserviceable" ? quote.shipping.reason : "")) : null;
  const due = quote ? formatINR(quote.duePaise) : "";
  const label = nothingToPay || method === "cod" || method === "upi_manual" ? "Place order" : `Pay ${due}`;
  const afterwards = nothingToPay ? "Your gift card pays for all of it." : method === "cod" ? `You pay ${due} when it arrives.` : method === "upi_manual" ? `Next, you pay ${due} from your UPI app.` : "You pay in a secure window. We never see your card or UPI details.";

  const totals = (
    <div className="space-y-4">
      <CodeForm onChanged={() => setTries((n) => n + 1)} />
      <GiftCardForm code={giftCard} onChange={setGiftCard} quote={quote} busy={asking} />
      <SummaryTotals quote={quote} busy={asking} cod={method === "cod"} />
      {askFailed ? (
        <Note tone="warn">
          We couldn&apos;t work out the total.{" "}
          <button type="button" className="font-semibold underline underline-offset-2" onClick={() => setTries((n) => n + 1)}>
            Try again
          </button>
        </Note>
      ) : null}
    </div>
  );

  return (
    <div ref={top} className="grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_25rem] xl:grid-cols-[minmax(0,1fr)_28rem]">
      {/* On phones the summary folds away under the total. */}
      <div className="-mx-4 mb-7 bg-wash sm:-mx-6 lg:hidden">
        <button type="button" aria-expanded={summaryOpen} onClick={() => setSummaryOpen(!summaryOpen)} className="flex min-h-13 w-full items-center gap-2 px-4 text-left font-semibold text-ink sm:px-6">
          {pluralize(cart.itemCount, "item")} in your order
          <ChevronDown aria-hidden className={cn("size-5 transition-transform", summaryOpen && "rotate-180")} />
          <span className="narrow ml-auto text-xl font-bold tabular-nums">{due}</span>
        </button>
        {summaryOpen ? (
          <div className="border-t border-line px-4 pb-6 sm:px-6">
            <SummaryLines />
            <div className="mt-3">{totals}</div>
          </div>
        ) : null}
      </div>

      <form onSubmit={submit} noValidate>
        <div role="alert">{message ? <Note tone="bad" className="mb-6">{message}</Note> : null}</div>

        <Section
          title="Your email"
          aside={
            signedIn ? null : (
              <Link href="/login?next=/checkout" className="font-semibold text-leaf underline-offset-4 hover:underline">
                Sign in
              </Link>
            )
          }
        >
          <Field label="Email address" name="email" error={errors.email} hint="Your receipt and delivery updates go here">
            {(c) => <Input {...c} type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => (setEmail(e.target.value), drop("email"))} onBlur={() => (reminder ? remember(true) : undefined)} />}
          </Field>
          {offerReminder ? (
            <Checkbox
              name="recovery_consent"
              className="mt-4"
              checked={reminder}
              onChange={(e) => {
                setReminder(e.target.checked);
                remember(e.target.checked);
              }}
              label="Email me if I leave before finishing this order"
            />
          ) : null}
        </Section>

        <Section title="Where to">
          {addresses.length ? (
            <div role="radiogroup" aria-label="Delivery address" className="grid gap-3 sm:grid-cols-2">
              {addresses.map((a) => (
                <Choice key={a.id} name="address" value={a.id} checked={chosen === a.id} onChoose={() => setChosen(a.id)} className="flex-col px-4 py-3">
                  <span className="font-semibold text-ink">
                    {a.full_name}
                    {a.label ? <span className="font-normal text-muted">, {a.label}</span> : null}
                  </span>
                  <span className="text-[0.95rem] text-body">{[a.line1, a.line2, a.city, `${a.state} ${a.pincode}`].filter(Boolean).join(", ")}</span>
                  <span className="text-sm text-muted">{a.phone}</span>
                </Choice>
              ))}
              <Choice name="address" value="new" checked={chosen === "new"} onChoose={() => setChosen("new")} className="items-center px-4 py-3">
                <span className="font-semibold text-ink">Somewhere else</span>
              </Choice>
            </div>
          ) : null}
          {saved ? (
            quote?.shipping.status === "unserviceable" ? (
              <Note tone="bad" className="mt-4">
                {quote.shipping.reason}
              </Note>
            ) : null
          ) : (
            <div className={addresses.length ? "mt-6" : undefined}>
              <AddressFields prefix="shipping." value={typed} onChange={(next) => (setTyped(next), dropChanged("shipping.", typed, next))} errors={errors} pinNote={pinNote} />
              {signedIn ? <Checkbox name="save_address" defaultChecked className="mt-5" label="Save this address to my account" /> : null}
            </div>
          )}
          <Checkbox name="billing_same" className="mt-5" checked={billingSame} onChange={(e) => setBillingSame(e.target.checked)} label="The bill goes to the same address" />
          {billingSame ? null : (
            <div className="mt-5">
              <AddressFields prefix="billing." purpose="billing" value={billing} onChange={(next) => (setBilling(next), dropChanged("billing.", billing, next))} errors={errors} />
            </div>
          )}
        </Section>

        {pickSlot ? (
          <Section title="When">
            <fieldset>
              <legend className="mb-2 text-[0.95rem] font-semibold text-ink">Day</legend>
              <div className="flex flex-wrap gap-2">
                {days.map((d) => (
                  <Choice key={d} name="delivery_date" value={d} checked={day === d} onChoose={() => setDay(d)} className="h-11 items-center px-4 font-semibold text-ink">
                    {dayLabel(d)}
                  </Choice>
                ))}
              </div>
            </fieldset>
            <fieldset className="mt-5" aria-describedby={errors.delivery_slot ? "slot-error" : undefined}>
              <legend className="mb-2 text-[0.95rem] font-semibold text-ink">Time</legend>
              <div className="flex flex-wrap gap-2">
                {slots.map((s, i) => (
                  <Choice key={s} id={i ? undefined : "delivery_slot"} name="delivery_slot" value={s} checked={slot === s} onChoose={() => (setSlot(s), drop("delivery_slot"))} className="h-11 items-center px-4 font-semibold text-ink">
                    {s}
                  </Choice>
                ))}
              </div>
              {errors.delivery_slot ? (
                <p id="slot-error" className="mt-2 text-sm font-medium text-danger">
                  {errors.delivery_slot}
                </p>
              ) : null}
            </fieldset>
          </Section>
        ) : null}

        <Section title="How you pay">
          {nothingToPay ? (
            <Note tone="good">Your gift card covers this order. There is nothing left to pay.</Note>
          ) : usable.length === 0 ? (
            <Note tone="warn">We can&apos;t take payment for this order right now. Please contact us and we&apos;ll help you order.</Note>
          ) : (
            <div role="radiogroup" aria-label="How you pay" className="grid gap-3">
              {usable.map((m) => {
                const { icon: MethodIcon, title, text } = METHODS[m];
                return (
                  <Choice key={m} name="payment_method" value={m} checked={method === m} onChoose={() => setMethod(m)} className="items-center gap-4 px-4 py-3.5">
                    <MethodIcon aria-hidden className={cn("size-6 shrink-0", method === m ? "text-leaf" : "text-muted")} strokeWidth={1.8} />
                    <span>
                      <span className="block font-semibold text-ink">
                        {title}
                        {m === "cod" && quote && quote.codFeePaise > 0 ? <span className="font-normal text-muted">, {formatINR(quote.codFeePaise)} extra</span> : null}
                      </span>
                      <span className="block text-sm text-muted">{text}</span>
                    </span>
                  </Choice>
                );
              })}
            </div>
          )}
          {methods.includes("cod") && !usable.includes("cod") ? <p className="mt-3 text-sm text-muted">Cash on delivery isn&apos;t offered for this order.</p> : null}
        </Section>

        <Section title="Before you order">
          <div className="space-y-4">
            {noteOpen ? (
              <Field label="Note for the delivery person" name="customer_note" optional error={errors.customer_note}>
                {(c) => <Textarea {...c} autoFocus maxLength={500} rows={3} className="min-h-20" placeholder="Leave it with the security desk" />}
              </Field>
            ) : (
              <button type="button" onClick={() => setNoteOpen(true)} className="flex min-h-8 items-center font-semibold text-leaf hover:underline">
                Add a note for the delivery person
              </button>
            )}
            {offerWhatsApp ? <Checkbox name="whatsapp_updates" label="Send order updates on WhatsApp too" /> : null}
            {offerNews ? <Checkbox name="marketing_consent" label={offerNews} /> : null}
            <Checkbox
              name="terms"
              error={errors.terms}
              onChange={() => drop("terms")}
              label={
                <>
                  I accept the{" "}
                  <Link href="/policies/terms" target="_blank" className="font-semibold text-leaf underline underline-offset-2">
                    terms
                  </Link>
                  , the{" "}
                  <Link href="/policies/returns-policy" target="_blank" className="font-semibold text-leaf underline underline-offset-2">
                    returns policy
                  </Link>{" "}
                  and the{" "}
                  <Link href="/policies/privacy-policy" target="_blank" className="font-semibold text-leaf underline underline-offset-2">
                    privacy policy
                  </Link>
                </>
              }
            />
          </div>
          {problem ? (
            <Note tone="warn" className="mt-6">
              {problem}
            </Note>
          ) : null}
          <button type="submit" disabled={sending || (!nothingToPay && usable.length === 0)} aria-busy={sending} className={buttonClass({ size: "lg" }, "mt-6 w-full")}>
            {sending ? <LoaderCircle aria-hidden className="size-5 animate-spin" /> : method === "razorpay" || method === "phonepe" ? <Lock aria-hidden className="size-5" /> : null}
            {sending ? "One moment" : label}
          </button>
          <p className="mt-3 text-center text-sm text-muted">{afterwards}</p>
        </Section>
      </form>

      <aside aria-label="Your order" className="hidden lg:block">
        <div className="box sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto bg-wash px-6 py-6">
          <div className="flex items-baseline justify-between">
            <h2 className="display-md text-2xl">{pluralize(cart.itemCount, "item")}</h2>
            <Link href="/cart" className="font-semibold text-leaf underline-offset-4 hover:underline">
              Change
            </Link>
          </div>
          <SummaryLines className="mt-2" />
          <div className="mt-3 border-t border-line pt-4">{totals}</div>
        </div>
      </aside>
    </div>
  );
}
