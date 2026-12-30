"use client";

import { useRouter } from "next/navigation";
import { deleteDiscountsAction, saveDiscountAction } from "@/app/admin/_actions/discounts";
import { DISCOUNT_KINDS, explainDraft, makeCode, type DiscountDraft, type DiscountState } from "@/lib/commerce/discount-draft";
import { normalizeCode } from "@/lib/commerce/discounts";
import type { PickItem } from "@/lib/admin/pick-types";
import { formatINR } from "@/lib/money";
import { pluralize } from "@/lib/utils";
import { Button } from "../ui/button";
import { CopyLine } from "../ui/copy";
import { CheckField, ChoiceField, MoneyField, NumberField, SelectField, SwitchField, TagField, TextField } from "../ui/fields";
import { SaveBar, useAdminForm } from "../ui/form";
import { Menu } from "../ui/menu";
import { Card, Columns, Facts, Page } from "../ui/page";
import { PickField } from "../ui/picker";
import { DiscountBadge } from "./state-badge";

type Target = "products" | "categories" | "collections";
export type DiscountPicked = Record<Target, PickItem[]>;

const randomBelow = (max: number) => crypto.getRandomValues(new Uint32Array(1))[0]! % max;

export function DiscountEditor({
  id,
  start,
  state,
  stats,
  picked,
  tags,
  site,
  today,
}: {
  id: string | null;
  start: DiscountDraft;
  state?: DiscountState;
  stats?: { orders: number; given: number; sales: number; last: string | null };
  picked: DiscountPicked;
  tags: string[];
  site: string;
  today: string;
}) {
  const router = useRouter();
  const form = useAdminForm({
    initial: start,
    isNew: !id,
    save: (values: DiscountDraft) => saveDiscountAction(id, values),
    onSaved: (data) => {
      if (!id && data) router.replace(`/admin/discounts/${data.id}`);
    },
  });
  const { values: d, set, field, errors } = form;
  const byCode = d.method === "code";
  const lines = explainDraft(d, today);
  const code = normalizeCode(d.code);
  return (
    <Page
      title={id ? (byCode ? start.code : start.title) : DISCOUNT_KINDS[d.kind].label}
      subtitle={id ? DISCOUNT_KINDS[d.kind].label : undefined}
      back={{ href: "/admin/discounts", label: "discounts" }}
      badges={state ? <DiscountBadge state={state} /> : undefined}
      actions={
        id ? (
          <Menu
            label="More actions"
            items={[
              { label: "Copy", icon: "copy", hint: "Starts a new one like it", href: `/admin/discounts/new?from=${id}` },
              {
                label: "Delete",
                icon: "delete",
                tone: "critical",
                action: deleteDiscountsAction.bind(null, [id]),
                goTo: "/admin/discounts",
                confirm: stats?.orders
                  ? { title: "Switch this discount off?", text: `It was used in ${pluralize(stats.orders, "order")}, so it stays in your records.`, button: "Switch off", tone: "critical" }
                  : { title: "Delete this discount?", text: "Nobody has used it yet. It's gone for good.", button: "Delete discount", tone: "critical" },
              },
            ]}
          />
        ) : (
          <Button variant="primary" busy={form.saving} onClick={form.submit}>
            Save
          </Button>
        )
      }
    >
      <SaveBar form={form} label={id ? undefined : "New discount, not saved"} />
      <Columns
        aside={
          <>
            <Card title="Summary">
              {byCode && code ? <p className="mb-2 break-all font-mono text-base font-semibold">{code}</p> : !byCode ? <p className="mb-2 font-semibold">Applies by itself</p> : null}
              {lines.length ? (
                <ul className="list-disc space-y-1 pl-4 marker:text-ad-sub">
                  {lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-ad-sub">Fill in the value, and you see here what the discount does.</p>
              )}
            </Card>
            <Card>
              <div className="grid gap-4">
                <SwitchField label="Switched on" hint="Off, nobody can use it, whatever the dates say." {...field("is_active")} />
                <SwitchField label="Show it in the shop" hint={d.eligibility === "tags" ? "Not possible for selected customers only." : "Listed on the products it is for, and in the basket. Leave it off for secret codes."} {...field("show_on_site")} disabled={d.eligibility === "tags"} />
              </div>
            </Card>
            {stats ? (
              <Card title="So far">
                <Facts
                  items={[
                    { label: "Orders", value: String(stats.orders) },
                    { label: "Given away", value: formatINR(stats.given) },
                    { label: "Sales with it", value: formatINR(stats.sales) },
                    ...(stats.last ? [{ label: "Last used", value: stats.last }] : []),
                  ]}
                />
              </Card>
            ) : null}
            {id && byCode ? (
              <Card title="Link for posts and messages">
                <div className="grid min-w-0 gap-2 *:min-w-0">
                  <CopyLine label="Link with the code" text={`${site}/discount/${encodeURIComponent(start.code)}`} />
                  <p className="break-words text-ad-sub">Opens the shop with the code already in the basket. Add ?to=/collections/gifts, or any other page, to choose where people land.</p>
                </div>
              </Card>
            ) : null}
          </>
        }
      >
        <Card>
          <div className="grid gap-4">
            <ChoiceField
              label="How do customers get it?"
              value={d.method}
              onChange={(method) => set({ method })}
              options={[
                { value: "code", label: "They type in a code" },
                { value: "automatic", label: "It applies by itself", hint: "As soon as the basket fits." },
              ]}
            />
            {byCode ? (
              <TextField
                label="Code"
                {...field("code")}
                onChange={(v) => set({ code: v.toUpperCase() })}
                maxLength={32}
                spellCheck={false}
                placeholder="DIWALI10"
                autoFocus={!id}
                hint="Small and capital letters count as the same."
                action={
                  <Button variant="link" onClick={() => set({ code: makeCode(randomBelow) })}>
                    Make one for me
                  </Button>
                }
              />
            ) : null}
            <TextField label="Name" {...field("title")} maxLength={120} placeholder={{ products: "10% off all honey", order: "10% off", buy: "Buy 2, get 1 free", shipping: "Free delivery" }[d.kind]} hint="Customers see it in the basket and on their order. Left empty, we describe the discount for you." />
          </div>
        </Card>

        <Card title={d.kind === "buy" ? "The offer" : d.kind === "shipping" ? "Free delivery" : "Value"}>
          <div className="grid gap-4">
            {d.kind === "products" || d.kind === "order" ? <Money d={d} set={set} errors={errors} /> : null}
            {d.kind === "shipping" ? <p>The delivery charge is dropped. It works together with a money discount, and in every delivery area you serve.</p> : null}
            {d.kind === "buy" ? <Buy d={d} set={set} errors={errors} /> : null}
            {d.kind === "products" || d.kind === "buy" ? <Targets d={d} set={set} errors={errors} picked={picked} /> : null}
          </div>
        </Card>

        {d.kind === "buy" ? null : (
          <Card title="Smallest purchase">
            <ChoiceField
              labelHidden
              label="Smallest purchase"
              value={d.minimum}
              onChange={(minimum) => set({ minimum })}
              options={[
                { value: "none", label: "None" },
                {
                  value: "amount",
                  label: d.kind === "products" ? "An amount, for the products of this offer" : "An amount",
                  extra: <MoneyField className="max-w-48" labelHidden label="Smallest amount" {...field("min_amount")} placeholder="499" />,
                },
                {
                  value: "quantity",
                  label: d.kind === "products" ? "A number of items, of the products of this offer" : "A number of items",
                  extra: <NumberField className="max-w-48" labelHidden label="Smallest number of items" {...field("min_quantity")} min={2} placeholder="3" />,
                },
              ]}
            />
          </Card>
        )}

        <Card title="Who can use it">
          <ChoiceField
            labelHidden
            label="Who can use it"
            value={d.eligibility}
            onChange={(eligibility) => set({ eligibility, ...(eligibility === "tags" ? { show_on_site: false } : {}) })}
            options={[
              { value: "all", label: "Everyone" },
              { value: "first_order", label: "Only on the first order", hint: "Known by the email address or the account at checkout." },
              { value: "tags", label: "Customers with a tag", hint: "You give tags on the page of a customer, for example Wholesale.", extra: <TagField labelHidden label="Tags" {...field("customer_tags")} suggestions={tags} max={20} placeholder="Wholesale" /> },
            ]}
          />
        </Card>

        <Card title="How often">
          <div className="grid gap-3">
            <CheckField label="Limit how often it can be used in total" {...field("limit_total")} />
            {d.limit_total ? <NumberField className="ml-6 max-w-48" labelHidden label="Uses in total" {...field("usage_limit")} min={1} placeholder="100" /> : null}
            <CheckField label="Limit how often each customer can use it" {...field("limit_customer")} onChange={(limit_customer) => set({ limit_customer, ...(limit_customer && !d.per_customer_limit ? { per_customer_limit: 1 } : {}) })} />
            {d.limit_customer ? <NumberField className="ml-6 max-w-48" labelHidden label="Uses per customer" {...field("per_customer_limit")} min={1} /> : null}
          </div>
        </Card>

        <Card title="When">
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3 sm:max-w-md">
              <TextField label="Starts on" type="date" {...field("start_day")} />
              <TextField label="at" type="time" {...field("start_time")} />
            </div>
            <CheckField label="Set an end" {...field("has_end")} />
            {d.has_end ? (
              <div className="grid grid-cols-2 gap-3 sm:max-w-md">
                <TextField label="Ends on" type="date" {...field("end_day")} min={d.start_day} />
                <TextField label="at" type="time" {...field("end_time")} />
              </div>
            ) : null}
          </div>
        </Card>
        {id ? null : (
          <div className="flex justify-end">
            <Button variant="primary" size="lg" busy={form.saving} onClick={form.submit}>
              Save discount
            </Button>
          </div>
        )}
      </Columns>
    </Page>
  );
}

type Part = { d: DiscountDraft; set: (patch: Partial<DiscountDraft>) => void; errors: Record<string, string> };

function Money({ d, set, errors }: Part) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <SelectField
        label="Kind of discount"
        value={d.unit}
        onChange={(unit) => set({ unit: unit as DiscountDraft["unit"] })}
        options={[
          { value: "percent", label: "Percent" },
          { value: "fixed", label: "Fixed amount" },
        ]}
      />
      {d.unit === "percent" ? (
        <>
          <NumberField label="Percent off" value={d.percent} onChange={(percent) => set({ percent })} error={errors.percent} min={1} max={100} suffix="%" placeholder="10" />
          <MoneyField label="Never more than" value={d.max_discount} onChange={(max_discount) => set({ max_discount })} error={errors.max_discount} placeholder="No limit" />
        </>
      ) : (
        <MoneyField label="Amount off" value={d.amount} onChange={(amount) => set({ amount })} error={errors.amount} placeholder="50" hint={d.kind === "products" ? "Taken off once per order, spread over the products." : undefined} />
      )}
    </div>
  );
}

function Buy({ d, set, errors }: Part) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <NumberField label="Buy" value={d.buy} onChange={(buy) => set({ buy })} error={errors.buy} min={1} />
      <NumberField label="Get" value={d.get} onChange={(get) => set({ get })} error={errors.get} min={1} />
      <SelectField
        label="These are"
        value={d.get_unit}
        onChange={(get_unit) => set({ get_unit: get_unit as DiscountDraft["get_unit"] })}
        options={[
          { value: "free", label: "Free" },
          { value: "percent", label: "Cheaper by" },
        ]}
      />
      {d.get_unit === "percent" ? <NumberField label="Percent off" value={d.get_percent} onChange={(get_percent) => set({ get_percent })} error={errors.get_percent} min={1} max={99} suffix="%" placeholder="50" /> : null}
      <p className="col-span-full text-ad-sub">Customers put all of them in the basket. The cheapest ones become {d.get_unit === "free" ? "free" : "cheaper"}, and it repeats: with 6 in the basket, buy 2 get 1 gives 2.</p>
    </div>
  );
}

function Targets({ d, set, errors, picked }: Part & { picked: DiscountPicked }) {
  const target = d.applies_to;
  return (
    <div className="grid gap-3">
      <SelectField
        className="sm:max-w-72"
        label="For"
        value={target}
        onChange={(applies_to) => set({ applies_to: applies_to as DiscountDraft["applies_to"] })}
        error={errors.applies_to}
        options={[
          ...(d.kind === "buy" ? [{ value: "order", label: "All products" }] : []),
          { value: "products", label: "Some products" },
          { value: "categories", label: "Categories" },
          { value: "collections", label: "Collections" },
        ]}
      />
      {target === "order" ? null : (
        <PickField
          key={target}
          label={{ products: "Products", categories: "Categories", collections: "Collections" }[target]}
          kind={target}
          value={d[target]}
          onChange={(ids) => set({ [target]: ids })}
          error={errors[target]}
          initial={picked[target]}
          button={d[target].length ? "Add or remove" : { products: "Choose products", categories: "Choose categories", collections: "Choose collections" }[target]}
          empty="Nothing chosen yet."
        />
      )}
    </div>
  );
}
