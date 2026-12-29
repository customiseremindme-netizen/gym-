"use client";

import { Download, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { confirmLinkPhoneAction, removeLinkedPhoneAction, requestLinkPhoneCodeAction } from "@/app/actions/phone-auth";
import { beginTwoStepAction, confirmTwoStepAction, deleteAccountAction, disableTwoStepAction, newRecoveryCodesAction, signOutEverywhereAction, type TwoStepAnswer, type TwoStepStatus } from "@/app/actions/security";
import { ask } from "@/lib/ask";
import { PasswordInput } from "@/components/auth/password-field";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Note } from "@/components/ui/field";

type Answer = { ok: boolean; message: string | null };

/** Runs one thing at a time and keeps what came back. */
function useStep() {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const run = async <T extends Answer>(step: Promise<T>): Promise<T | null> => {
    setBusy(true);
    setAnswer(null);
    const result = await ask(step);
    setAnswer(result);
    setBusy(false);
    return "lost" in result ? null : (result as T);
  };
  return { busy, answer, run };
}

const Row = ({ title, text, children }: { title: string; text: ReactNode; children: ReactNode }) => (
  <section className="grid gap-x-12 gap-y-4 border-t border-line py-8 lg:grid-cols-[20rem_minmax(0,1fr)]">
    <div>
      <h2 className="display-md text-2xl">{title}</h2>
      <p className="mt-1.5 text-muted">{text}</p>
    </div>
    <div className="max-w-md space-y-4">{children}</div>
  </section>
);

function Send({ busy, children, ...props }: React.ComponentProps<typeof Button> & { busy: boolean }) {
  return (
    <Button disabled={busy} aria-busy={busy} {...props}>
      {busy ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : null}
      {children}
    </Button>
  );
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  return (
    <div className="box border border-line-strong p-5">
      <p className="font-semibold text-ink">Keep these recovery codes somewhere safe</p>
      <p className="mt-1 text-muted">Each works once, if you lose your phone. They are shown only now.</p>
      <ul className="narrow mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-lg tabular-nums text-ink">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <a download="recovery-codes.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(codes.join("\n"))}`} className="mt-4 inline-flex min-h-11 items-center gap-2 font-semibold text-leaf underline-offset-4 hover:underline">
        <Download aria-hidden className="size-4" /> Save as a file
      </a>
    </div>
  );
}

const CodeInput = (props: React.ComponentProps<typeof Input>) => <Input {...props} inputMode="text" autoComplete="one-time-code" maxLength={20} className="narrow text-xl tabular-nums tracking-[0.1em]" />;

function TwoStep({ status }: { status: TwoStepStatus }) {
  const router = useRouter();
  const { busy, answer, run } = useStep();
  const [setup, setSetup] = useState<TwoStepAnswer | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<"off" | "codes" | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const clear = () => {
    setCode("");
    setPassword("");
    setMode(null);
    setSetup(null);
  };
  const finish = (fresh: string[]) => {
    clear();
    setCodes(fresh);
  };

  if (codes) {
    return (
      <>
        <FormMessage answer={answer} />
        <RecoveryCodes codes={codes} />
        <Button
          variant="outline"
          onClick={() => {
            setCodes(null);
            router.refresh();
          }}
        >
          I&apos;ve saved them
        </Button>
      </>
    );
  }
  if (setup?.secret) {
    return (
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const done = await run(confirmTwoStepAction(code));
          if (done?.ok && done.recoveryCodes) finish(done.recoveryCodes);
        }}
      >
        <p>Scan this with an authenticator app, like Google Authenticator, then type the code it shows.</p>
        <div role="img" aria-label="QR code for your authenticator app" className="box w-48 border border-line bg-white p-2 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: setup.qrSvg ?? "" }} />
        <p className="text-sm text-muted">
          Can&apos;t scan? Type this key: <span className="break-all font-semibold text-ink">{setup.secret}</span>
        </p>
        <Field label="Code from the app" name="totp">
          {(c) => <CodeInput {...c} autoFocus value={code} onChange={(e) => setCode(e.target.value)} />}
        </Field>
        <FormMessage answer={answer} />
        <div className="flex gap-3">
          <Send type="submit" busy={busy}>
            Switch it on
          </Send>
          <Button variant="quiet" onClick={clear}>
            Cancel
          </Button>
        </div>
      </form>
    );
  }
  if (!status.enabled) {
    return (
      <>
        {status.needed ? <Note tone="warn">This store asks its staff to use two-step sign-in. Switch it on to open the admin.</Note> : null}
        <FormMessage answer={answer} />
        <Send
          busy={busy}
          onClick={async () => {
            const begun = await run(beginTwoStepAction());
            if (begun?.ok) setSetup(begun);
          }}
        >
          Set it up
        </Send>
      </>
    );
  }
  return (
    <>
      <p>
        <strong className="font-semibold text-good">It&apos;s on.</strong> {status.recoveryLeft === 1 ? "1 recovery code is" : `${status.recoveryLeft} recovery codes are`} left.
      </p>
      {mode ? (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (mode === "codes") {
              const done = await run(newRecoveryCodesAction(code));
              if (done?.ok && done.recoveryCodes) finish(done.recoveryCodes);
            } else if ((await run(disableTwoStepAction(password, code)))?.ok) {
              clear();
              router.refresh();
            }
          }}
        >
          {mode === "off" ? (
            <Field label="Your password" name="two-step-password">
              {(c) => <PasswordInput {...c} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
          ) : null}
          <Field label="Code from the app" name="totp">
            {(c) => <CodeInput {...c} value={code} onChange={(e) => setCode(e.target.value)} />}
          </Field>
          <FormMessage answer={answer} />
          <div className="flex gap-3">
            <Send type="submit" busy={busy} variant={mode === "off" ? "danger" : "primary"}>
              {mode === "off" ? "Switch it off" : "Make new codes"}
            </Send>
            <Button variant="quiet" onClick={clear}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <FormMessage answer={answer} />
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => setMode("codes")}>
              New recovery codes
            </Button>
            {status.required ? null : (
              <Button variant="outline" onClick={() => setMode("off")}>
                Switch it off
              </Button>
            )}
          </div>
        </>
      )}
    </>
  );
}

function PhoneSignIn({ linked }: { linked: string | null }) {
  const router = useRouter();
  const { busy, answer, run } = useStep();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  if (linked) {
    return (
      <>
        <p>
          You can sign in with <strong className="font-semibold text-ink">{linked}</strong>.
        </p>
        <FormMessage answer={answer} />
        <Send busy={busy} variant="outline" onClick={async () => (await run(removeLinkedPhoneAction()))?.ok && router.refresh()}>
          Take it off
        </Send>
      </>
    );
  }
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const done = await run(sent ? confirmLinkPhoneAction(phone, code) : requestLinkPhoneCodeAction(phone));
        if (!done?.ok) return;
        if (sent) router.refresh();
        else setSent(true);
      }}
    >
      {sent ? (
        <Field label={`Code sent to ${phone}`} name="phone-code" hint="It's in your WhatsApp">
          {(c) => <CodeInput {...c} autoFocus value={code} onChange={(e) => setCode(e.target.value)} />}
        </Field>
      ) : (
        <Field label="Mobile number" name="link-phone" hint="We send a code to this number on WhatsApp">
          {(c) => <Input {...c} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} />}
        </Field>
      )}
      <FormMessage answer={answer} />
      <Send type="submit" busy={busy}>
        {sent ? "Confirm" : "Send me a code"}
      </Send>
    </form>
  );
}

function DeleteAccount({ email, twoStep }: { email: string; twoStep: boolean }) {
  const { busy, answer, run } = useStep();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [code, setCode] = useState("");
  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        Delete my account
      </Button>
    );
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(deleteAccountAction(typed, code));
      }}
    >
      <Field label={`Type ${email} to confirm`} name="confirm-email">
        {(c) => <Input {...c} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />}
      </Field>
      {twoStep ? (
        <Field label="Code from your authenticator app" name="delete-code">
          {(c) => <CodeInput {...c} value={code} onChange={(e) => setCode(e.target.value)} />}
        </Field>
      ) : null}
      <FormMessage answer={answer} />
      <div className="flex gap-3">
        <Send type="submit" busy={busy} variant="danger">
          Delete it for good
        </Send>
        <Button variant="quiet" onClick={() => setOpen(false)}>
          Keep it
        </Button>
      </div>
    </form>
  );
}

export function Security({ email, status, phone }: { email: string; status: TwoStepStatus; /** Null when mobile sign-in isn't set up in this store. */ phone: { linked: string | null } | null }) {
  const everywhere = useStep();
  return (
    <>
      <Row title="Two-step sign-in" text="After your password, a code from your phone. Someone who guesses your password still can't get in.">
        <TwoStep status={status} />
      </Row>
      {phone ? (
        <Row title="Mobile sign-in" text="Sign in with a code instead of a password.">
          <PhoneSignIn linked={phone.linked} />
        </Row>
      ) : null}
      <Row title="Other devices" text="Left an account open somewhere? Close it from here.">
        <FormMessage answer={everywhere.answer} />
        <Send busy={everywhere.busy} variant="outline" onClick={() => everywhere.run(signOutEverywhereAction())}>
          Sign out everywhere else
        </Send>
      </Row>
      {status.staff ? null : (
        <Row title="Delete account" text="Your sign-in, details, addresses and saved items are removed. The shop keeps past orders for its books.">
          <DeleteAccount email={email} twoStep={status.enabled} />
        </Row>
      )}
    </>
  );
}
