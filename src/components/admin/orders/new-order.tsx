"use client";

import { Package, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { createStaffOrderAction, quoteStaffOrderAction, type StaffOrderDone, type StaffOrderInput, type StaffQuoteView } from "@/app/admin/_actions/staff-orders";
import { useToast } from "@/components/ui/toast";
import type { PickAddress, PickItem } from "@/lib/admin/pick-types";
import { ask } from "@/lib/ask";
import { dayLabel } from "@/lib/commerce/delivery-slots";
import type { CheckoutMethod } from "@/lib/commerce/types";
import { formatINR } from "@/lib/money";
import { cn, pluralize } from "@/lib/utils";
import { Badge } from "../ui/badge";
import { Button, LinkButton, Spinner } from "../ui/button";
import { CheckField, ChoiceField, MoneyField, NumberField, SelectField, TagField, TextareaField, TextField } from "../ui/fields";
import { SaveBar } from "../ui/form";
import { Modal } from "../ui/modal";
import { Banner, Card, CardBand, Columns } from "../ui/page";
import { IconButton, PickModal, SearchBox, usePickSearch } from "../ui/picker";
import { Thumb } from "../ui/thumb";
import { AdminAddress, EMPTY_PICK_ADDRESS } from "./address-form";
import { PayLink } from "./pay-link";

export type NewOrderStart = { items: { info: PickItem; quantity: number }[]; email: string; shipping: PickAddress | null; billing: PickAddress | null; tags: string[] };

type Discount = { kind: "amount" | "percent"; value: string; title: string };
type Delivery = { kind: "area" | "custom"; title: string; amount: string };
type Form = {
  items: { info: PickItem; quantity: number | null }[];
  discount: Discount | null;
  delivery: Delivery;
  email: string;
  shipping: PickAddress;
  billing: PickAddress | null;
  delivery_date: string;
  delivery_slot: string;
  customer_note: string;
  staff_note: string;
  tags: string[];
  payment: "link" | "paid" | "cod";
  online: "razorpay" | "phonepe" | "upi_manual" | null;
  paid_by: string;
  other: string;
  reference: string;
  hold_hours: string;
  cod_fee: boolean;
  notify: boolean;
};

const ONLINE_LABEL: Record<string, string> = { razorpay: "Razorpay", phonepe: "PhonePe", upi_manual: "UPI to your UPI ID" };
const PAID_BY = ["Cash", "UPI", "Bank transfer", "Card machine"];

/** Making an order for a customer who called, wrote or came by. */
export function NewOrder({
  start,
  methods,
  storeName,
  pickup,
  codFeePaise,
  slots,
  days,
  knownTags,
}: {
  start: NewOrderStart | null;
  methods: CheckoutMethod[];
  storeName: string;
  /** The shop's own address, for orders that are picked up. */
  pickup: Omit<PickAddress, "full_name" | "phone" | "landmark"> | null;
  codFeePaise: number;
  slots: string[];
  days: string[];
  knownTags: string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const online = methods.filter((m): m is "razorpay" | "phonepe" | "upi_manual" => m !== "cod");
  const [initial] = useState<Form>(() => ({
    items: start?.items ?? [],
    discount: null,
    delivery: { kind: "area", title: "", amount: "" },
    email: start?.email ?? "",
    shipping: start?.shipping ?? EMPTY_PICK_ADDRESS,
    billing: start?.billing ?? null,
    delivery_date: "",
    delivery_slot: "",
    customer_note: "",
    staff_note: "",
    tags: start?.tags ?? [],
    payment: online.length ? "link" : "paid",
    online: online[0] ?? null,
    paid_by: "Cash",
    other: "",
    reference: "",
    hold_hours: "24",
    cod_fee: codFeePaise > 0,
    notify: true,
  }));
  const [form, setForm] = useState<Form>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState<"discount" | "delivery" | null>(null);
  const [saving, startSaving] = useTransition();
  const [done, setDone] = useState<StaffOrderDone | null>(null);

  const set = (patch: Partial<Form>) => {
    setForm((now) => ({ ...now, ...patch }));
    setErrors((now) => (Object.keys(now).length ? Object.fromEntries(Object.entries(now).filter(([k]) => !Object.keys(patch).some((p) => k === p || k.startsWith(`${p}.`)))) : now));
  };
  const field = <K extends keyof Form>(key: K) => ({ value: form[key], onChange: (value: Form[K]) => set({ [key]: value } as unknown as Partial<Form>), error: errors[key] });

  // What the order costs, worked out by the shop from live prices each time something changes.
  const basket = {
    items: form.items.filter((i) => i.quantity && i.quantity > 0).map((i) => ({ variant_id: i.info.id, quantity: i.quantity! })),
    discount: form.discount,
    delivery: form.delivery,
    payment: form.payment,
    cod_fee: form.cod_fee,
    pincode: form.shipping.pincode,
    state: form.shipping.state,
  };
  const key = basket.items.length ? JSON.stringify(basket) : "";
  const [priced, setPriced] = useState<{ key: string; quote: StaffQuoteView | null; problem: string | null }>({ key: "", quote: null, problem: null });
  useEffect(() => {
    if (!key) return;
    let current = true;
    const timer = setTimeout(async () => {
      const answer = await ask(quoteStaffOrderAction(JSON.parse(key)));
      if (current) setPriced({ key, quote: answer.ok && "data" in answer ? (answer.data ?? null) : null, problem: answer.ok ? null : answer.message });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key]);
  const quote = key ? priced.quote : null;
  const pricing = !!key && priced.key !== key;

  const submit = () =>
    startSaving(async () => {
      const input: StaffOrderInput = {
        items: form.items.map((i) => ({ variant_id: i.info.id, quantity: i.quantity ?? 0 })),
        discount: form.discount,
        delivery: form.delivery,
        payment: form.payment,
        cod_fee: form.cod_fee,
        email: form.email,
        shipping: form.shipping,
        billing: form.billing,
        delivery_date: form.delivery_date,
        delivery_slot: form.delivery_slot,
        customer_note: form.customer_note,
        staff_note: form.staff_note,
        tags: form.tags,
        online: form.online,
        paid_by: form.paid_by === "Other" ? form.other : form.paid_by,
        reference: form.reference,
        hold_hours: Number(form.hold_hours),
        notify: form.notify,
      };
      const answer = await ask(createStaffOrderAction(input));
      if (!answer.ok || !("data" in answer) || !answer.data) {
        setErrors(answer.errors ?? {});
        toast(answer.message ?? "The order could not be made.", { tone: "bad" });
        setTimeout(() => {
          const first = document.querySelector<HTMLElement>("main [aria-invalid='true']");
          first?.focus({ preventScroll: true });
          first?.scrollIntoView({ block: "center" });
        });
        return;
      }
      setDone(answer.data);
      if (answer.message) toast(answer.message);
      if (!answer.data.url) router.push(`/admin/orders/${answer.data.id}`);
    });

  const takeCustomer = (c: NonNullable<PickItem["customer"]>) =>
    set({
      email: c.email,
      shipping: c.address ? { ...EMPTY_PICK_ADDRESS, ...c.address, full_name: c.address.full_name || c.name, phone: c.address.phone || c.phone } : { ...EMPTY_PICK_ADDRESS, full_name: c.name, phone: c.phone },
      billing: null,
    });

  const dirty = !done && JSON.stringify(form) !== JSON.stringify(initial);
  const quantityError = (i: number) => errors[`items.${i}.quantity`];

  return (
    <>
      <SaveBar form={{ dirty, saving, submit, discard: () => (setForm(initial), setErrors({})), isNew: true }} label="Order not created yet" />
      <Columns
        aside={
          <>
            <Card title="Notes and tags">
              <div className="grid gap-3">
                <TextareaField label="Note from the customer" {...field("customer_note")} rows={2} hint="Shown on the order and the packing slip." />
                <TextareaField label="Note for your team" {...field("staff_note")} rows={2} hint="Customers never see this." />
                <TagField label="Tags" {...field("tags")} suggestions={knownTags} placeholder="Phone order" />
              </div>
            </Card>
            {slots.length ? (
              <Card title="Delivery day">
                <div className="grid gap-3">
                  <SelectField label="Day" {...field("delivery_date")} options={[{ value: "", label: "No fixed day" }, ...days.map((d) => ({ value: d, label: dayLabel(d) }))]} />
                  {form.delivery_date ? <SelectField label="Time" {...field("delivery_slot")} options={[{ value: "", label: "Any time" }, ...slots.map((s) => ({ value: s, label: s }))]} /> : null}
                </div>
              </Card>
            ) : null}
          </>
        }
      >
        <Card
          title="Products"
          flush
          actions={
            form.items.length ? (
              <Button onClick={() => setPicking(true)}>
                <Plus aria-hidden />
                Add products
              </Button>
            ) : null
          }
        >
          {form.items.length === 0 ? (
            <div className="border-t border-ad-line px-4 py-8 text-center">
              <Package aria-hidden className="mx-auto mb-2 size-7 text-ad-sub" strokeWidth={1.5} />
              <p className={cn("mb-3 text-ad-sub", errors.items && "text-ad-bad-ink")}>{errors.items ?? "What would the customer like?"}</p>
              <Button variant="primary" onClick={() => setPicking(true)} aria-invalid={errors.items ? true : undefined}>
                Add products
              </Button>
            </div>
          ) : (
            <ul>
              {form.items.map((item, i) => {
                const p = item.info;
                return (
                  <li key={p.id} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-ad-line px-4 py-3 sm:grid-cols-[2.5rem_minmax(0,1fr)_5.5rem_5rem_2rem]">
                    <Thumb url={p.group?.image} name={p.group?.title ?? p.title} />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{p.group?.title}</p>
                      <p className="text-ad-sub">
                        {p.title}, {formatINR(p.pricePaise ?? 0)}
                        {p.stock !== null && p.stock !== undefined ? <span className={cn((item.quantity ?? 0) > p.stock && "text-ad-bad-ink")}>, {p.stock} in stock</span> : null}
                      </p>
                      {p.group?.badge ? <Badge tone="info">{p.group.badge}</Badge> : null}
                    </div>
                    <NumberField
                      label={`Packs of ${p.group?.title}, ${p.title}`}
                      labelHidden
                      min={1}
                      max={999}
                      value={item.quantity}
                      error={quantityError(i)}
                      onChange={(quantity) => set({ items: form.items.map((x, n) => (n === i ? { ...x, quantity } : x)) })}
                      className="max-sm:col-start-2 max-sm:w-24"
                    />
                    <span className="text-right tabular-nums max-sm:col-start-3 max-sm:row-start-1">{formatINR((p.pricePaise ?? 0) * (item.quantity ?? 0))}</span>
                    <IconButton label={`Remove ${p.group?.title}, ${p.title}`} onClick={() => set({ items: form.items.filter((_, n) => n !== i) })} className="max-sm:col-start-3 max-sm:justify-self-end">
                      <Trash2 aria-hidden className="size-4" />
                    </IconButton>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <CustomerCard form={form} errors={errors} set={set} onTake={takeCustomer} pickup={pickup} />

        <Card title="Payment">
          {quote?.errors.length ? (
            <Banner tone="bad" className="mb-3">
              {quote.errors.map((e) => (
                <p key={e}>{e}</p>
              ))}
            </Banner>
          ) : null}
          {priced.problem && key ? (
            <Banner tone="bad" className="mb-3">
              {priced.problem}
            </Banner>
          ) : null}
          <dl className="grid gap-2" aria-busy={pricing}>
            <Line label="Subtotal" note={quote ? pluralize(quote.itemCount, "pack") : "No products yet"} value={quote ? formatINR(quote.subtotalPaise) : "–"} />
            <Line
              label={
                <Button variant="link" onClick={() => setOpen("discount")} disabled={!key}>
                  {form.discount ? "Discount" : "Add a discount"}
                </Button>
              }
              note={form.discount?.title || (form.discount?.kind === "percent" ? `${form.discount.value}%` : undefined)}
              value={quote?.discountPaise ? `−${formatINR(quote.discountPaise)}` : "–"}
            />
            <Line
              label={
                <Button variant="link" onClick={() => setOpen("delivery")} disabled={!key}>
                  {form.delivery.kind === "area" ? "Delivery" : "Your own delivery charge"}
                </Button>
              }
              note={quote?.shippingTitle ?? (form.delivery.kind === "area" ? "Follows the address" : undefined)}
              value={quote?.shippingTitle ? (quote.shippingPaise ? formatINR(quote.shippingPaise) : "Free") : "–"}
            />
            {quote?.codFeePaise ? <Line label="Cash on delivery charge" value={formatINR(quote.codFeePaise)} /> : null}
            {quote && !quote.taxIncluded && quote.taxPaise ? <Line label="GST" value={formatINR(quote.taxPaise)} /> : null}
            <Line label="Total" strong value={quote ? formatINR(quote.totalPaise) : "–"} note={quote?.taxIncluded && quote.taxPaise ? `Includes ${formatINR(quote.taxPaise)} GST` : undefined} busy={pricing} />
          </dl>
          {quote?.notes.map((n) => (
            <p key={n} className="mt-2 text-ad-wait-ink">
              {n}
            </p>
          ))}
          <CardBand className="mt-4">
            <ChoiceField
              label={<span className="font-semibold">How does the customer pay?</span>}
              value={form.payment}
              onChange={(payment) => set({ payment })}
              options={[
                {
                  value: "link",
                  label: "Send a link to pay online",
                  hint: online.length ? "The order is confirmed as soon as they pay. Until then the items are kept for them." : "Connect Razorpay or PhonePe, or add your UPI ID, under Settings, Payments.",
                  disabled: online.length === 0,
                  extra: (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {online.length > 1 ? <SelectField label="They pay with" value={form.online ?? ""} onChange={(v) => set({ online: v as Form["online"] })} options={online.map((m) => ({ value: m, label: ONLINE_LABEL[m]! }))} /> : null}
                      <SelectField
                        label="Keep the items for"
                        {...field("hold_hours")}
                        options={[
                          { value: "2", label: "2 hours" },
                          { value: "24", label: "1 day" },
                          { value: "48", label: "2 days" },
                          { value: "72", label: "3 days" },
                        ]}
                      />
                    </div>
                  ),
                },
                {
                  value: "paid",
                  label: "It is paid already",
                  hint: "Cash, UPI, bank transfer or your card machine.",
                  extra: (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <SelectField label="Paid by" value={form.paid_by} onChange={(paid_by) => set({ paid_by })} error={form.paid_by === "Other" ? undefined : errors.paid_by} options={[...PAID_BY, "Other"].map((v) => ({ value: v, label: v }))} />
                      {form.paid_by === "Other" ? <TextField label="How?" value={form.other} onChange={(other) => set({ other })} error={errors.paid_by} maxLength={40} /> : null}
                      <TextField label="Payment number (optional)" {...field("reference")} maxLength={40} hint="From your UPI app or bank." />
                    </div>
                  ),
                },
                {
                  value: "cod",
                  label: "Cash on delivery",
                  extra: codFeePaise > 0 ? <CheckField label={`Add the ${formatINR(codFeePaise)} cash on delivery charge`} value={form.cod_fee} onChange={(cod_fee) => set({ cod_fee })} /> : null,
                },
              ]}
            />
          </CardBand>
          <CardBand className="flex flex-wrap items-center justify-between gap-3">
            <CheckField label="Email the customer about this order" value={form.notify && !!form.email} disabled={!form.email} hint={form.email ? undefined : "Add an email address first."} onChange={(notify) => set({ notify })} />
            <Button variant="primary" size="lg" busy={saving} onClick={submit}>
              Create order
            </Button>
          </CardBand>
        </Card>
      </Columns>

      <PickModal
        kind="variants"
        open={picking}
        onClose={() => setPicking(false)}
        chosen={form.items.map((i) => i.info)}
        max={100}
        onChoose={(chosen) => {
          set({ items: chosen.map((info) => form.items.find((i) => i.info.id === info.id) ?? { info, quantity: 1 }) });
          setPicking(false);
        }}
      />
      {open === "discount" ? <DiscountModal value={form.discount} onClose={() => setOpen(null)} onSave={(discount) => (set({ discount }), setOpen(null))} /> : null}
      {open === "delivery" ? <DeliveryModal value={form.delivery} area={quote?.hasZone ? quote.shippingTitle : null} onClose={() => setOpen(null)} onSave={(delivery) => (set({ delivery }), setOpen(null))} /> : null}
      <Modal
        open={!!done?.url}
        onClose={() => router.push(`/admin/orders/${done!.id}`)}
        title={`Order ${done?.number ?? ""} is ready to pay`}
        footer={
          <LinkButton href={`/admin/orders/${done?.id ?? ""}`} variant="primary">
            Open the order
          </LinkButton>
        }
      >
        {done?.url ? <PayLink url={done.url} name={done.name} phone={done.phone} number={done.number} totalPaise={done.totalPaise} storeName={storeName} emailed={done.emailed} /> : null}
      </Modal>
    </>
  );
}

function Line({ label, note, value, strong, busy }: { label: React.ReactNode; note?: string; value: string; strong?: boolean; busy?: boolean }) {
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 sm:grid-cols-[13rem_minmax(0,1fr)_auto]", strong && "border-t border-ad-line pt-2 font-semibold")}>
      <dt>{label}</dt>
      <dd className="text-ad-sub font-normal max-sm:order-last max-sm:col-span-2 max-sm:-mt-1.5 max-sm:empty:hidden">{note}</dd>
      <dd className="flex items-center justify-end gap-2 text-right tabular-nums">
        {busy ? <Spinner className="text-ad-sub" /> : null}
        {value}
      </dd>
    </div>
  );
}

function CustomerCard({ form, errors, set, onTake, pickup }: { form: Form; errors: Record<string, string>; set: (patch: Partial<Form>) => void; onTake: (c: NonNullable<PickItem["customer"]>) => void; pickup: Omit<PickAddress, "full_name" | "phone" | "landmark"> | null }) {
  const [q, setQ] = useState("");
  const { items, busy } = usePickSearch("customers", q, q.trim().length > 1);
  const hits = q.trim().length > 1 ? items : [];
  return (
    <Card title="Customer">
      <div className="grid gap-4">
        <div>
          <SearchBox label="Find an earlier customer by name, phone or email" value={q} onChange={setQ} busy={busy} />
          {q.trim().length > 1 && !busy ? (
            <ul className="mt-1.5 max-h-64 overflow-y-auto rounded-lg border border-ad-line">
              {hits.map((h) => (
                <li key={h.id} className="border-b border-ad-line last:border-0">
                  <button
                    type="button"
                    className="block w-full px-3 py-2 text-left hover:bg-ad-hover"
                    onClick={() => {
                      onTake(h.customer!);
                      setQ("");
                    }}
                  >
                    <span className="block font-medium">{h.title}</span>
                    <span className="block text-ad-sub">{[h.hint, h.customer?.address?.city].filter(Boolean).join(", ")}</span>
                  </button>
                </li>
              ))}
              {hits.length === 0 ? <li className="px-3 py-2.5 text-ad-sub">Nobody found. Fill in the details below.</li> : null}
            </ul>
          ) : null}
        </div>
        <TextField label="Email (optional)" type="email" value={form.email} onChange={(email) => set({ email })} error={errors.email} hint="For the confirmation, the invoice and updates." />
        <AdminAddress value={form.shipping} onChange={(shipping) => set({ shipping })} errors={errors} prefix="shipping." />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <CheckField label="The bill goes to another name or address" value={!!form.billing} onChange={(on) => set({ billing: on ? { ...form.shipping } : null })} />
          {pickup ? (
            <Button
              variant="link"
              onClick={() => set({ shipping: { ...form.shipping, ...pickup, landmark: "" }, delivery: { kind: "custom", title: "Picked up at the shop", amount: "0" } })}
            >
              They pick it up at the shop
            </Button>
          ) : null}
        </div>
        {form.billing ? (
          <div className="border-t border-ad-line pt-4">
            <h3 className="mb-3 font-semibold">Billing address</h3>
            <AdminAddress billing value={form.billing} onChange={(billing) => set({ billing })} errors={errors} prefix="billing." />
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function DiscountModal({ value, onClose, onSave }: { value: Discount | null; onClose: () => void; onSave: (value: Discount | null) => void }) {
  const [d, setD] = useState<Discount>(value ?? { kind: "amount", value: "", title: "" });
  return (
    <Modal
      open
      onClose={onClose}
      title="Discount"
      footer={
        <>
          {value ? (
            <Button variant="quiet-critical" className="mr-auto" onClick={() => onSave(null)}>
              Remove
            </Button>
          ) : null}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => onSave(d.value.trim() ? d : null)}>
            Apply
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <SelectField
            label="Kind"
            value={d.kind}
            onChange={(kind) => setD({ ...d, kind: kind as Discount["kind"] })}
            options={[
              { value: "amount", label: "Amount" },
              { value: "percent", label: "Percentage" },
            ]}
          />
          {d.kind === "amount" ? <MoneyField label="Off the order" value={d.value} onChange={(v) => setD({ ...d, value: v })} autoFocus /> : <TextField label="Off the order" suffix="%" inputMode="decimal" value={d.value} onChange={(v) => setD({ ...d, value: v })} autoFocus />}
        </div>
        <TextField label="Reason" value={d.title} onChange={(title) => setD({ ...d, title })} maxLength={60} placeholder="Regular customer" hint="The customer sees this." />
      </div>
    </Modal>
  );
}

function DeliveryModal({ value, area, onClose, onSave }: { value: Delivery; area: string | null; onClose: () => void; onSave: (value: Delivery) => void }) {
  const [d, setD] = useState<Delivery>(value);
  return (
    <Modal
      open
      onClose={onClose}
      title="Delivery"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => onSave(d)}>
            Apply
          </Button>
        </>
      }
    >
      <ChoiceField
        label="Delivery charge"
        labelHidden
        value={d.kind}
        onChange={(kind) => setD({ ...d, kind })}
        options={[
          { value: "area", label: "Your normal charge", hint: area ? `From your delivery area ${area}.` : "From your delivery areas. It shows once the address has a PIN code." },
          {
            value: "custom",
            label: "Set it yourself",
            extra: (
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Name" value={d.title} onChange={(title) => setD({ ...d, title })} placeholder="Delivery" maxLength={60} />
                <MoneyField label="Charge" value={d.amount} onChange={(amount) => setD({ ...d, amount })} hint="0 makes it free." />
              </div>
            ),
          },
        ]}
      />
    </Modal>
  );
}
