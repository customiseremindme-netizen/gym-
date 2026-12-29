"use client";

import { useState } from "react";
import { requestReturnAction } from "@/app/actions/orders";
import { useForm } from "@/lib/use-form";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export type Returnable = { id: string; title: string; variant: string | null; max: number; until: string };

/** Ask to send items back, or report something wrong with them. */
export function ReturnForm({ orderNumber, token, items, reasons }: { orderNumber: string; token: string | null; items: Returnable[]; reasons: string[] }) {
  const [open, setOpen] = useState(false);
  const { answer, typed, action, pending } = useForm(requestReturnAction);
  if (answer?.ok) return <FormMessage answer={answer} />;
  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        Return or report a problem
      </Button>
    );
  }
  const errors = answer?.errors ?? {};
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="order_number" value={orderNumber} />
      <input type="hidden" name="token" value={token ?? ""} />
      <fieldset>
        <legend className="mb-2 text-[0.95rem] font-semibold text-ink">Which items?</legend>
        <ul className="divide-y divide-line border-y border-line">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-4 py-3">
              <Checkbox
                name={`item.${item.id}`}
                defaultChecked={typed[`item.${item.id}`] === "on"}
                className="flex-1"
                label={
                  <span className="font-semibold text-ink">
                    {item.title}
                    {item.variant ? <span className="font-normal text-muted">, {item.variant}</span> : null}
                  </span>
                }
                hint={`Until ${item.until}`}
              />
              {item.max > 1 ? (
                <Select name={`quantity.${item.id}`} aria-label={`How many of ${item.title}`} defaultValue={typed[`quantity.${item.id}`] ?? "1"} className="h-10 w-20">
                  {Array.from({ length: item.max }, (_, i) => (
                    <option key={i}>{i + 1}</option>
                  ))}
                </Select>
              ) : null}
            </li>
          ))}
        </ul>
        {errors.items ? <p className="mt-1.5 text-sm font-medium text-danger">{errors.items}</p> : null}
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="What went wrong?" name="reason" error={errors.reason}>
          {(c) => (
            <Select key={typed.reason} {...c} defaultValue={typed.reason ?? ""}>
              <option value="">Choose a reason</option>
              {reasons.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="What would you like?" name="preferred" error={errors.preferred}>
          {(c) => (
            <Select key={typed.preferred} {...c} defaultValue={typed.preferred ?? ""}>
              <option value="">Choose one</option>
              <option value="refund">My money back</option>
              <option value="replacement">The same item again</option>
            </Select>
          )}
        </Field>
      </div>
      <Field label="Tell us more" name="details" optional error={errors.details} hint="If something is damaged, say what you see. You can reply to our email with photos.">
        {(c) => <Textarea {...c} maxLength={1000} defaultValue={typed.details} />}
      </Field>
      <FormMessage answer={answer} />
      <div className="flex flex-wrap gap-3">
        <SubmitButton pending={pending}>Send request</SubmitButton>
        <Button variant="quiet" onClick={() => setOpen(false)}>
          Never mind
        </Button>
      </div>
    </form>
  );
}
