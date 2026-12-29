"use client";

import { checkGiftCardAction } from "@/app/actions/gift-cards";
import { formatINR } from "@/lib/money";
import { useForm } from "@/lib/use-form";
import { formatDate } from "@/lib/utils";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function GiftCardCheck() {
  const { answer, typed, action, pending } = useForm(checkGiftCardAction);
  const card = answer?.ok ? answer.card : null;
  return (
    <>
      <form action={action} className="space-y-5">
        <Field label="Gift card number" name="code" error={answer?.errors?.code} hint="It's in the email you got">
          {(c) => <Input {...c} autoComplete="off" spellCheck={false} maxLength={24} placeholder="GIFT-XXXX-XXXX-XXXX" className="narrow h-14 text-xl uppercase tracking-[0.06em]" defaultValue={typed.code} />}
        </Field>
        <FormMessage answer={answer} />
        <SubmitButton pending={pending} size="lg">
          Check the balance
        </SubmitButton>
      </form>
      <div aria-live="polite">
        {card ? (
          <div className="box mt-8 border border-line-strong p-6">
            <p className="text-muted">Card ending in {card.last4}</p>
            <p className="display mt-1 text-5xl">{formatINR(card.balancePaise)}</p>
            <p className="mt-2">{card.expiresOn ? `Use it by ${formatDate(card.expiresOn)}.` : "It doesn't run out."} Type the number at checkout to pay with it.</p>
          </div>
        ) : null}
      </div>
    </>
  );
}
