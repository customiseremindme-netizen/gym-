"use client";

import { LoaderCircle, Lock, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { cancelPendingOrderAction, resumePaymentAction, submitUpiReferenceAction } from "@/app/actions/checkout";
import { ask } from "@/lib/ask";
import type { UpiDetails } from "@/lib/orders/upi-details";
import { formatINR } from "@/lib/money";
import { useForm } from "@/lib/use-form";
import { payWithRazorpay } from "@/components/checkout/razorpay";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { CopyButton } from "./copy-button";

/** Pay for an order that is still waiting, or call it off. */
export function PayAgain({ orderNumber, token, duePaise, online }: { orderNumber: string; token: string | null; duePaise: number; online: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"pay" | "cancel" | null>(null);
  const [answer, setAnswer] = useState<{ ok: boolean; message: string | null } | null>(null);

  // The payment may be confirmed a moment after the customer is back here.
  useEffect(() => {
    const timers = [4000, 12000, 30000].map((ms) => setTimeout(() => router.refresh(), ms));
    return () => timers.forEach(clearTimeout);
  }, [router]);

  const pay = async () => {
    setBusy("pay");
    setAnswer(null);
    const step = await ask(resumePaymentAction(orderNumber, token));
    if (!step.ok) setAnswer(step);
    else if (step.next === "leave") return window.location.assign(step.url);
    else if (step.next === "razorpay") {
      const paid = await payWithRazorpay(step.payment);
      if (paid.outcome === "done") router.refresh();
      else if (paid.outcome === "unavailable") setAnswer({ ok: false, message: "The payment window didn't open. Please check your connection and try again." });
      else if (paid.problem) setAnswer({ ok: false, message: `${paid.problem} You have not been charged.` });
    }
    setBusy(null);
  };
  const cancel = async () => {
    setBusy("cancel");
    setAnswer(await ask(cancelPendingOrderAction(orderNumber, token)));
    router.refresh();
    setBusy(null);
  };

  return (
    <div className="space-y-4">
      <FormMessage answer={answer} />
      <div className="flex flex-wrap gap-3">
        {online ? (
          <Button onClick={pay} disabled={busy !== null} aria-busy={busy === "pay"}>
            {busy === "pay" ? <LoaderCircle aria-hidden className="size-5 animate-spin" /> : <Lock aria-hidden className="size-4" />}
            Pay {formatINR(duePaise)}
          </Button>
        ) : null}
        <Button variant="outline" onClick={cancel} disabled={busy !== null} aria-busy={busy === "cancel"}>
          {busy === "cancel" ? <LoaderCircle aria-hidden className="size-5 animate-spin" /> : null}
          Cancel this order
        </Button>
      </div>
    </div>
  );
}

/** Pay to the shop's own UPI ID, then type the reference so staff can find the payment. */
export function UpiPanel({ orderNumber, token, upi }: { orderNumber: string; token: string | null; upi: UpiDetails }) {
  const router = useRouter();
  const amount = formatINR(upi.amountPaise);
  const { answer, typed, action, pending } = useForm(async (data) => {
    const result = await submitUpiReferenceAction(orderNumber, token, String(data.get("utr") ?? ""));
    if (result.ok) router.refresh();
    return result;
  });
  return (
    <div className="grid gap-8 sm:grid-cols-[12rem_1fr]">
      <div>
        <div role="img" aria-label={`QR code to pay ${amount} to ${upi.payeeName}`} className="box overflow-hidden border border-line bg-white p-2 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: upi.qrSvg }} />
        <p className="mt-2 text-center text-sm text-muted">Scan with any UPI app</p>
      </div>
      <div>
        <p className="text-ink">
          Pay <strong className="font-semibold">{amount}</strong> to <strong className="font-semibold">{upi.payeeName}</strong> and put <strong className="font-semibold">{orderNumber}</strong> in the note.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <a href={upi.link} className={buttonClass({}, "sm:hidden")}>
            <Smartphone aria-hidden className="size-5" /> Open my UPI app
          </a>
          <CopyButton value={upi.upiId} label={upi.upiId} />
        </div>
        <form action={action} className="mt-6 border-t border-line pt-5">
          <Field label="Paid? Type the UPI transaction ID" name="utr" hint="Your app shows it with the payment, often 12 digits long. It is also called UTR." error={answer && !answer.ok ? answer.message : null}>
            {(c) => <Input {...c} inputMode="numeric" autoComplete="off" maxLength={40} defaultValue={typed.utr} />}
          </Field>
          <SubmitButton variant="ink" pending={pending} className="mt-3">
            Tell the shop
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}
