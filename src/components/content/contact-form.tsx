"use client";

import { submitContactAction } from "@/app/actions/engagement";
import { useForm } from "@/lib/use-form";
import { Field, FormMessage, Input, SpamTrap, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function ContactForm({ name, email, subject }: { name: string; email: string; subject: string }) {
  const { answer, typed, action, pending } = useForm(submitContactAction);
  if (answer?.ok) return <FormMessage answer={answer} />;
  const errors = answer?.errors ?? {};
  return (
    <form action={action} className="relative space-y-5">
      <SpamTrap />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Your name" name="name" error={errors.name}>
          {(c) => <Input {...c} autoComplete="name" maxLength={120} defaultValue={typed.name ?? name} />}
        </Field>
        <Field label="Email address" name="email" error={errors.email}>
          {(c) => <Input {...c} type="email" autoComplete="email" maxLength={254} defaultValue={typed.email ?? email} />}
        </Field>
        <Field label="Mobile number" name="phone" optional error={errors.phone}>
          {(c) => <Input {...c} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={16} defaultValue={typed.phone} />}
        </Field>
        <Field label="What is it about?" name="subject" optional error={errors.subject}>
          {(c) => <Input {...c} maxLength={160} defaultValue={typed.subject ?? subject} />}
        </Field>
      </div>
      <Field label="Message" name="message" error={errors.message}>
        {(c) => <Textarea {...c} maxLength={4000} rows={6} defaultValue={typed.message} />}
      </Field>
      <FormMessage answer={answer} />
      <SubmitButton pending={pending} size="lg">
        Send
      </SubmitButton>
    </form>
  );
}
