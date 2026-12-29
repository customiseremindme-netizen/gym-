"use client";

import { subscribeNewsletterAction } from "@/app/actions/engagement";
import { useForm } from "@/lib/use-form";
import { FormMessage, Input, SpamTrap } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function NewsletterForm({ consentText, source }: { consentText: string; source: string }) {
  const { answer, typed, action, pending } = useForm(subscribeNewsletterAction);
  if (answer?.ok) return <FormMessage answer={answer} />;
  return (
    <form action={action} className="relative">
      <SpamTrap />
      <input type="hidden" name="source" value={source} />
      <label htmlFor={`news-${source}`} className="mb-1.5 block font-semibold">
        Email address
      </label>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <Input id={`news-${source}`} name="email" type="email" required autoComplete="email" defaultValue={typed.email} placeholder="you@example.com" className="sm:flex-1" aria-invalid={answer?.errors?.email ? true : undefined} />
        <SubmitButton pending={pending} variant="ink" className="h-12">
          Sign me up
        </SubmitButton>
      </div>
      <label className="mt-3 flex items-start gap-3 text-[0.95rem]">
        <input type="checkbox" name="consent" required className="mt-0.5 size-5 shrink-0 accent-ink" />
        <span>{consentText}</span>
      </label>
      <div className="mt-3 empty:hidden">
        {answer?.errors ? <p className="text-sm font-semibold text-danger">{Object.values(answer.errors)[0]}</p> : null}
        <FormMessage answer={answer} />
      </div>
    </form>
  );
}
