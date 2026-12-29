"use client";

import { unsubscribeAction } from "@/app/actions/engagement";
import { useForm } from "@/lib/use-form";
import { FormMessage } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export function UnsubscribeForm({ token }: { token: string }) {
  const { answer, action, pending } = useForm(unsubscribeAction);
  return (
    <form action={action} className="max-w-md space-y-5">
      <input type="hidden" name="token" value={token} />
      <FormMessage answer={answer} />
      {answer?.ok ? null : (
        <SubmitButton pending={pending} variant="ink" size="lg">
          Take me off the list
        </SubmitButton>
      )}
    </form>
  );
}
