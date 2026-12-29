"use client";

import { stockAlertAction } from "@/app/actions/engagement";
import { useForm } from "@/lib/use-form";
import { FormMessage, Input, SpamTrap } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

/** One email when a sold-out pack is back. */
export function StockAlertForm({ variantId, pack, email }: { variantId: string; pack: string; email: string | null }) {
  const { answer, typed, action, pending } = useForm(stockAlertAction);
  if (answer?.ok) return <FormMessage answer={answer} />;
  return (
    <form action={action} id="tell-me" className="box relative scroll-mt-40 bg-wash p-4">
      <SpamTrap />
      <input type="hidden" name="variant_id" value={variantId} />
      <label htmlFor="alert-email" className="block font-semibold text-ink">
        {pack} is sold out. Shall we tell you when it&apos;s back?
      </label>
      <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
        <Input id="alert-email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" defaultValue={typed.email ?? email ?? ""} className="sm:flex-1" />
        <SubmitButton pending={pending} variant="ink" className="h-12">
          Tell me
        </SubmitButton>
      </div>
      <p className="mt-2 text-sm text-muted">One email about this pack, nothing else.</p>
      {answer?.errors?.email ? <p className="mt-2 text-sm font-semibold text-danger">{answer.errors.email}</p> : null}
      <FormMessage answer={answer} />
    </form>
  );
}
