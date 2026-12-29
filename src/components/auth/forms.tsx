"use client";

import Link from "next/link";
import { forgotPasswordAction, registerAction, signInAction, updatePasswordAction } from "@/app/actions/auth";
import { verifyTwoStepAction } from "@/app/actions/security";
import { setupOwnerAction } from "@/app/actions/setup";
import { useForm } from "@/lib/use-form";
import { LinkButton } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Note, SpamTrap } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { PasswordInput } from "./password-field";

const GOOD_PASSWORD = "8 characters or more, with a letter and a number";
const withNext = (path: string, next: string) => (next ? `${path}?next=${encodeURIComponent(next)}` : path);

/** Continue with Google, or with a mobile number, when the owner has set those up. */
function OtherWays({ google, phone, next }: { google: boolean; phone: boolean; next: string }) {
  if (!google && !phone) return null;
  return (
    <div className="mt-7 border-t border-line pt-7">
      <div className="grid gap-3">
        {google ? (
          // A full page load: it leaves for Google.
          <a href={withNext("/auth/google", next)} className="control flex h-12 items-center justify-center gap-3 border border-line-strong bg-white font-semibold text-ink hover:border-ink">
            <svg aria-hidden viewBox="0 0 18 18" className="size-[18px]">
              <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
              <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
              <path fill="#FBBC05" d="M3.96 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3-2.33Z" />
              <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58Z" />
            </svg>
            Continue with Google
          </a>
        ) : null}
        {phone ? (
          <LinkButton href={withNext("/login/phone", next)} variant="outline" className="h-12">
            Use my mobile number
          </LinkButton>
        ) : null}
      </div>
    </div>
  );
}

export function LoginForm({ next, google, phone }: { next: string; google: boolean; phone: boolean }) {
  const { answer, typed, action, pending } = useForm(signInAction);
  const errors = answer?.errors ?? {};
  return (
    <>
      <form action={action} className="space-y-5">
        <input type="hidden" name="next" value={next} />
        <Field label="Email address" name="email" error={errors.email}>
          {(c) => <Input {...c} type="email" autoComplete="username" maxLength={254} defaultValue={typed.email} />}
        </Field>
        <Field
          label={
            <span className="flex items-baseline justify-between gap-4">
              Password
              <Link href="/forgot-password" className="font-semibold text-leaf underline-offset-4 hover:underline">
                Forgot it?
              </Link>
            </span>
          }
          name="password"
          error={errors.password}
        >
          {(c) => <PasswordInput {...c} autoComplete="current-password" />}
        </Field>
        <FormMessage answer={answer} />
        <SubmitButton pending={pending} size="lg" className="w-full">
          Sign in
        </SubmitButton>
      </form>
      <OtherWays google={google} phone={phone} next={next} />
      <p className="mt-7">
        New here?{" "}
        <Link href={withNext("/register", next)} className="font-semibold text-leaf underline underline-offset-4">
          Make an account
        </Link>
      </p>
    </>
  );
}

export function RegisterForm({ next, email, google, phone, news }: { next: string; email: string; google: boolean; phone: boolean; news: string | null }) {
  const { answer, typed, action, pending } = useForm(registerAction);
  if (answer?.ok) return <FormMessage answer={answer} />;
  const errors = answer?.errors ?? {};
  return (
    <>
      <form action={action} className="relative space-y-5">
        <SpamTrap />
        <input type="hidden" name="next" value={next} />
        <Field label="Your name" name="full_name" error={errors.full_name}>
          {(c) => <Input {...c} autoComplete="name" maxLength={120} defaultValue={typed.full_name} />}
        </Field>
        <Field label="Email address" name="email" error={errors.email}>
          {(c) => <Input {...c} type="email" autoComplete="email" maxLength={254} defaultValue={typed.email ?? email} />}
        </Field>
        <Field label="Password" name="password" error={errors.password} hint={GOOD_PASSWORD}>
          {(c) => <PasswordInput {...c} autoComplete="new-password" />}
        </Field>
        {news ? <Checkbox name="marketing" defaultChecked={typed.marketing === "on"} label={news} /> : null}
        <FormMessage answer={answer} />
        <SubmitButton pending={pending} size="lg" className="w-full">
          Make my account
        </SubmitButton>
      </form>
      <OtherWays google={google} phone={phone} next={next} />
      <p className="mt-7">
        Have one already?{" "}
        <Link href={withNext("/login", next)} className="font-semibold text-leaf underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </>
  );
}

export function ForgotForm() {
  const { answer, typed, action, pending } = useForm(forgotPasswordAction);
  if (answer?.ok) return <FormMessage answer={answer} />;
  return (
    <form action={action} className="space-y-5">
      <Field label="Email address" name="email" error={answer?.errors?.email}>
        {(c) => <Input {...c} type="email" autoComplete="username" maxLength={254} defaultValue={typed.email} />}
      </Field>
      <FormMessage answer={answer} />
      <SubmitButton pending={pending} size="lg" className="w-full">
        Send me a link
      </SubmitButton>
    </form>
  );
}

/** A new password. Asks for the current one unless an emailed link was just opened. */
export function PasswordForm({ askCurrent, done }: { askCurrent: boolean; /** Where the button after success leads. */ done?: { href: string; label: string } }) {
  const { answer, action, pending } = useForm(updatePasswordAction);
  const errors = answer?.errors ?? {};
  if (answer?.ok) {
    return (
      <div className="space-y-5">
        <FormMessage answer={answer} />
        {done ? <LinkButton href={done.href}>{done.label}</LinkButton> : null}
      </div>
    );
  }
  return (
    <form action={action} className="space-y-5">
      {askCurrent || errors.current ? (
        <Field label="Current password" name="current" error={errors.current}>
          {(c) => <PasswordInput {...c} autoComplete="current-password" />}
        </Field>
      ) : null}
      <Field label="New password" name="password" error={errors.password} hint={GOOD_PASSWORD}>
        {(c) => <PasswordInput {...c} autoComplete="new-password" />}
      </Field>
      <FormMessage answer={answer} />
      <SubmitButton pending={pending}>Set new password</SubmitButton>
    </form>
  );
}

export function TwoStepForm({ next }: { next: string }) {
  const { answer, action, pending } = useForm(verifyTwoStepAction);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="next" value={next} />
      <Field label="Code" name="code" error={answer?.errors?.code} hint="Lost your phone? Type one of your recovery codes instead.">
        {(c) => <Input {...c} autoFocus autoComplete="one-time-code" maxLength={20} className="narrow h-14 text-2xl tabular-nums tracking-[0.12em]" />}
      </Field>
      <FormMessage answer={answer} />
      <SubmitButton pending={pending} size="lg" className="w-full">
        Sign in
      </SubmitButton>
    </form>
  );
}

export function OwnerForm() {
  const { answer, typed, action, pending } = useForm(setupOwnerAction);
  const errors = answer?.errors ?? {};
  return (
    <form action={action} className="space-y-5">
      <Field label="Setup key" name="setup_key" error={errors.setup_key} hint="The SETUP_KEY you typed in your hosting settings">
        {(c) => <PasswordInput {...c} autoComplete="off" />}
      </Field>
      <Field label="Your name" name="full_name" error={errors.full_name}>
        {(c) => <Input {...c} autoComplete="name" maxLength={120} defaultValue={typed.full_name} />}
      </Field>
      <Field label="Email address" name="email" error={errors.email} hint="You sign in with this">
        {(c) => <Input {...c} type="email" autoComplete="username" maxLength={254} defaultValue={typed.email} />}
      </Field>
      <Field label="Password" name="password" error={errors.password} hint={GOOD_PASSWORD}>
        {(c) => <PasswordInput {...c} autoComplete="new-password" />}
      </Field>
      <FormMessage answer={answer} />
      <SubmitButton pending={pending} size="lg" className="w-full">
        Make the owner account
      </SubmitButton>
      <Note>This can be done once. Later you add other people under Settings, Staff.</Note>
    </form>
  );
}
