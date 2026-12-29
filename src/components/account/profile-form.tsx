"use client";

import { updateProfileAction } from "@/app/actions/account";
import { useForm } from "@/lib/use-form";
import { Checkbox, Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function ProfileForm({ name, phone, email, news, newsText }: { name: string; phone: string; email: string; news: boolean; newsText: string | null }) {
  const { answer, typed, action, pending } = useForm(updateProfileAction);
  const errors = answer?.errors ?? {};
  const sent = answer !== null;
  return (
    <form action={action} className="space-y-5">
      <Field label="Name" name="full_name" error={errors.full_name}>
        {(c) => <Input {...c} autoComplete="name" maxLength={120} defaultValue={typed.full_name ?? name} />}
      </Field>
      <Field label="Mobile number" name="phone" optional error={errors.phone} hint="Filled in for you at checkout">
        {(c) => <Input {...c} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={16} defaultValue={typed.phone ?? phone} />}
      </Field>
      <div>
        <p className="mb-1.5 text-[0.95rem] font-semibold text-ink">Email address</p>
        <p>{email}</p>
      </div>
      {newsText ? <Checkbox key={String(sent && typed.marketing_consent)} name="marketing_consent" defaultChecked={sent ? typed.marketing_consent === "on" : news} label={newsText} /> : news ? <input type="hidden" name="marketing_consent" value="on" /> : null}
      <FormMessage answer={answer} />
      <SubmitButton pending={pending}>Save</SubmitButton>
    </form>
  );
}
