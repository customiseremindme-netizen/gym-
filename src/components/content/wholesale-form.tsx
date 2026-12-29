"use client";

import { useState } from "react";
import { submitWholesaleAction } from "@/app/actions/b2b";
import { BUSINESS_TYPES, QUANTITY_RANGES } from "@/lib/b2b/options";
import { useForm } from "@/lib/use-form";
import { INDIAN_STATES } from "@/lib/validation/common";
import { cn } from "@/lib/utils";
import { Field, FormMessage, Input, Select, SpamTrap, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function WholesaleForm({ categories }: { categories: string[] }) {
  const { answer, typed, action, pending } = useForm(submitWholesaleAction);
  const [picked, setPicked] = useState<string[]>([]);
  if (answer?.ok) return <FormMessage answer={answer} />;
  const errors = answer?.errors ?? {};
  const options = (list: readonly { value: string; label: string }[]) =>
    list.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ));
  return (
    <form action={action} className="relative space-y-6">
      <SpamTrap />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Business name" name="business_name" error={errors.business_name}>
          {(c) => <Input {...c} autoComplete="organization" maxLength={160} defaultValue={typed.business_name} />}
        </Field>
        <Field label="What kind of business?" name="business_type" error={errors.business_type}>
          {(c) => (
            <Select key={typed.business_type} {...c} defaultValue={typed.business_type ?? ""}>
              <option value="">Choose one</option>
              {options(BUSINESS_TYPES)}
            </Select>
          )}
        </Field>
        <Field label="Your name" name="contact_name" error={errors.contact_name}>
          {(c) => <Input {...c} autoComplete="name" maxLength={120} defaultValue={typed.contact_name} />}
        </Field>
        <Field label="Mobile number" name="phone" error={errors.phone}>
          {(c) => <Input {...c} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={16} defaultValue={typed.phone} />}
        </Field>
        <Field label="Email address" name="email" error={errors.email}>
          {(c) => <Input {...c} type="email" autoComplete="email" maxLength={254} defaultValue={typed.email} />}
        </Field>
        <Field label="GSTIN" name="gstin" optional error={errors.gstin}>
          {(c) => <Input {...c} autoComplete="off" maxLength={15} className="uppercase" defaultValue={typed.gstin} />}
        </Field>
        <Field label="City" name="city" error={errors.city}>
          {(c) => <Input {...c} autoComplete="address-level2" maxLength={80} defaultValue={typed.city} />}
        </Field>
        <Field label="State" name="state" error={errors.state}>
          {(c) => (
            <Select key={typed.state} {...c} autoComplete="address-level1" defaultValue={typed.state ?? ""}>
              <option value="">Choose a state</option>
              {INDIAN_STATES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-[0.95rem] font-semibold text-ink">What do you need?</legend>
        <div className="flex flex-wrap gap-2">
          {categories.map((name) => {
            const on = picked.includes(name);
            return (
              <label key={name} className={cn("control flex min-h-11 cursor-pointer items-center border px-3.5 font-semibold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-info", on ? "border-ink bg-ink text-on-ink" : "border-line-strong text-ink hover:border-ink")}>
                <input type="checkbox" name="products" value={name} checked={on} onChange={() => setPicked(on ? picked.filter((n) => n !== name) : [...picked, name])} className="sr-only" />
                {name}
              </label>
            );
          })}
        </div>
        {errors.products ? <p className="mt-2 text-sm font-medium text-danger">{errors.products}</p> : null}
      </fieldset>
      <Field label="How much?" name="quantity" error={errors.quantity} className="max-w-sm">
        {(c) => (
          <Select key={typed.quantity} {...c} defaultValue={typed.quantity ?? ""}>
            <option value="">Choose a quantity</option>
            {options(QUANTITY_RANGES)}
          </Select>
        )}
      </Field>
      <Field label="Anything else we should know?" name="message" optional error={errors.message}>
        {(c) => <Textarea {...c} maxLength={2000} placeholder="Products, pack sizes, how often" defaultValue={typed.message} />}
      </Field>
      <FormMessage answer={answer} />
      <SubmitButton pending={pending} size="lg">
        Ask for prices
      </SubmitButton>
    </form>
  );
}
