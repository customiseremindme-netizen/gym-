"use client";

import { useState, type FormEvent } from "react";
import { completePhoneSignupAction, requestPhoneLoginCodeAction, verifyPhoneLoginCodeAction, type PhoneStep } from "@/app/actions/phone-auth";
import { ask } from "@/lib/ask";
import { useForm } from "@/lib/use-form";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

/** Sign in with a code sent to a mobile number on WhatsApp. */
export function PhoneLogin({ next }: { next: string }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [state, setState] = useState<PhoneStep>({ ok: true, message: null });
  const [busy, setBusy] = useState(false);
  const details = useForm(completePhoneSignupAction);

  const run = async (e: FormEvent, step: () => Promise<PhoneStep>) => {
    e.preventDefault();
    setBusy(true);
    const answer = await ask(step());
    setState((now) => ({ ...now, ...answer, step: answer.ok ? ("step" in answer ? answer.step : now.step) : now.step }));
    setBusy(false);
  };

  if (state.step === "details") {
    const errors = details.answer?.errors ?? {};
    return (
      <form action={details.action} className="space-y-5">
        <input type="hidden" name="next" value={next} />
        <p>Your number is confirmed. Two more things and your account is ready.</p>
        <Field label="Your name" name="full_name" error={errors.full_name}>
          {(c) => <Input {...c} autoFocus autoComplete="name" maxLength={120} defaultValue={details.typed.full_name} />}
        </Field>
        <Field label="Email address" name="email" error={errors.email} hint="For receipts and delivery updates">
          {(c) => <Input {...c} type="email" autoComplete="email" maxLength={254} defaultValue={details.typed.email} />}
        </Field>
        <FormMessage answer={details.answer} />
        <SubmitButton pending={details.pending} size="lg" className="w-full">
          Make my account
        </SubmitButton>
      </form>
    );
  }
  if (state.step === "code") {
    return (
      <form onSubmit={(e) => run(e, () => verifyPhoneLoginCodeAction(phone, code, next))} className="space-y-5">
        <Field label={`Code sent to ${state.masked}`} name="code" hint="It's in your WhatsApp. It works for 10 minutes.">
          {(c) => <Input {...c} autoFocus value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={8} className="narrow h-14 text-2xl tabular-nums tracking-[0.12em]" />}
        </Field>
        <FormMessage answer={state} />
        <SubmitButton pending={busy} size="lg" className="w-full">
          Sign in
        </SubmitButton>
        <button type="button" className="font-semibold text-leaf underline underline-offset-4" onClick={() => setState({ ok: true, message: null })}>
          Use another number
        </button>
      </form>
    );
  }
  return (
    <form onSubmit={(e) => run(e, () => requestPhoneLoginCodeAction(phone))} className="space-y-5">
      <Field label="Mobile number" name="phone" hint="We send a code to this number on WhatsApp">
        {(c) => <Input {...c} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} />}
      </Field>
      <FormMessage answer={state} />
      <SubmitButton pending={busy} size="lg" className="w-full">
        Send me a code
      </SubmitButton>
    </form>
  );
}
