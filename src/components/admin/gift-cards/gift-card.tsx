"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { changeGiftCardAction, createGiftCardAction, saveGiftCardAction, switchGiftCardAction } from "@/app/admin/_actions/gift-cards";
import type { GiftCardState } from "@/lib/admin/gift-cards";
import type { PickItem } from "@/lib/admin/pick-types";
import { formatINR } from "@/lib/money";
import { blankGiftCard, GIFT_CARD_AMOUNTS, type GiftCardDraft } from "@/lib/products/gift-card";
import { whatsAppHref } from "@/lib/whatsapp-templates";
import { ActionButton, useAction } from "../ui/action-button";
import { adButton, Button } from "../ui/button";
import { CopyButton } from "../ui/copy";
import { CheckField, ChoiceField, MoneyField, TextareaField, TextField } from "../ui/fields";
import { SaveBar, useAdminForm } from "../ui/form";
import { Modal } from "../ui/modal";
import { Card, Page, Stack } from "../ui/page";
import { PickModal } from "../ui/picker";

const inOneYear = (today: string) => `${Number(today.slice(0, 4)) + 1}${today.slice(4) === "-02-29" ? "-02-28" : today.slice(4)}`;

export function NewGiftCard({ today, mailReady, shop }: { today: string; mailReady: boolean; shop: string }) {
  const router = useRouter();
  const [choosing, setChoosing] = useState(false);
  const [phone, setPhone] = useState("");
  const [made, setMade] = useState<{ id: string; code: string; paise: number; mailed: boolean } | null>(null);
  const form = useAdminForm({
    initial: { ...blankGiftCard(), send: mailReady },
    isNew: true,
    save: (values: GiftCardDraft) => createGiftCardAction(values),
    onSaved: (data) => {
      if (data) setMade(data);
    },
  });
  const { values, set, field } = form;

  const take = (item: PickItem | undefined) => {
    setChoosing(false);
    if (!item?.customer) return;
    set({ recipient_name: item.customer.name, recipient_email: item.customer.email });
    setPhone(item.customer.phone);
  };
  const leave = () => router.push(`/admin/products/gift-cards/${made!.id}`);
  const text = made ? `${values.recipient_name ? `Hi ${values.recipient_name.split(" ")[0]}, here` : "Here"} is a ${formatINR(made.paise)} gift card for ${shop}: ${made.code}. Type the code in the gift card box at checkout.${values.message ? `\n\n${values.message}` : ""}` : "";

  return (
    <Page title="New gift card" width="narrow" back={{ href: "/admin/products/gift-cards", label: "gift cards" }}>
      <Stack>
        <Card>
          <div className="grid gap-4">
            <div>
              <MoneyField label="Amount" className="max-w-52" {...field("amount")} />
              <div className="mt-2 flex flex-wrap gap-2">
                {GIFT_CARD_AMOUNTS.map((a) => (
                  <Button key={a} onClick={() => set({ amount: a })} aria-pressed={values.amount === a}>
                    {formatINR(Number(a) * 100)}
                  </Button>
                ))}
              </div>
            </div>
            <ChoiceField
              label="How long it works"
              value={values.expires_on ? "until" : "always"}
              onChange={(v) => set({ expires_on: v === "always" ? "" : inOneYear(today) })}
              options={[
                { value: "always", label: "Until it's used up" },
                { value: "until", label: "Until a day", extra: <TextField label="Last day" labelHidden type="date" min={today} className="max-w-52" {...field("expires_on")} /> },
              ]}
            />
          </div>
        </Card>
        <Card title="Customer" hint="Optional. You can also hand over or post the code." actions={<Button onClick={() => setChoosing(true)}>Choose customer</Button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Name" maxLength={120} {...field("recipient_name")} />
            <TextField label="Email" type="email" {...field("recipient_email")} />
            <TextareaField label="Message" rows={3} maxLength={300} placeholder="Happy birthday!" hint="Goes into the email." className="sm:col-span-2" {...field("message")} />
            <CheckField
              className="sm:col-span-2"
              label="Email the code to the customer"
              hint={mailReady ? undefined : "Email isn't connected yet. You get the code on the next screen."}
              disabled={!mailReady || !values.recipient_email.trim()}
              {...field("send")}
              value={mailReady && values.send && !!values.recipient_email.trim()}
            />
          </div>
        </Card>
        <Card>
          <TextareaField label="Note" hint="Only for you and your staff." rows={2} maxLength={300} {...field("note")} />
        </Card>
        <div className="flex justify-end">
          <Button variant="primary" busy={form.saving} disabled={!!made} onClick={form.submit}>
            Make gift card
          </Button>
        </div>
      </Stack>
      <SaveBar form={form} label="Unsaved gift card" />
      <PickModal kind="customers" open={choosing} onClose={() => setChoosing(false)} max={1} onChoose={(items) => take(items[0])} />
      {made ? (
        <Modal
          open
          onClose={leave}
          title={`Gift card of ${formatINR(made.paise)}`}
          footer={
            <Button variant="primary" onClick={leave}>
              Done
            </Button>
          }
        >
          <p className="text-center font-mono text-xl/8 font-semibold tracking-wide">{made.code}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <CopyButton text={made.code} label="Copy code" />
            <a href={phone ? whatsAppHref(phone, text) : `https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className={adButton()}>
              Send on WhatsApp
            </a>
          </div>
          <p className="mt-4 rounded-lg bg-ad-wait px-3 py-2 text-ad-wait-ink">{made.mailed ? "The customer has the code by email. " : ""}Copy the code now if you need it. For safety, it can&apos;t be shown again.</p>
        </Modal>
      ) : null}
    </Page>
  );
}

type Details = Omit<GiftCardDraft, "amount" | "send">;

/** The parts of a card that can be changed later. */
export function GiftCardDetails({ id, start, today }: { id: string; start: Details; today: string }) {
  const form = useAdminForm({ initial: start, save: (values: Details) => saveGiftCardAction(id, values) });
  const { values, set, field } = form;
  return (
    <>
      <Card title="Customer">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Name" maxLength={120} {...field("recipient_name")} />
          <TextField label="Email" type="email" {...field("recipient_email")} />
        </div>
      </Card>
      <Card>
        <div className="grid gap-4">
          <ChoiceField
            label="How long it works"
            value={values.expires_on ? "until" : "always"}
            onChange={(v) => set({ expires_on: v === "always" ? "" : inOneYear(today) })}
            options={[
              { value: "always", label: "Until it's used up" },
              { value: "until", label: "Until a day", extra: <TextField label="Last day" labelHidden type="date" className="max-w-52" {...field("expires_on")} /> },
            ]}
          />
          <TextareaField label="Note" hint="Only for you and your staff." rows={2} maxLength={300} {...field("note")} />
        </div>
      </Card>
      <SaveBar form={form} />
    </>
  );
}

export function GiftCardButtons({ id, state, balance, initial }: { id: string; state: GiftCardState; balance: number; initial: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {state === "disabled" ? (
        <ActionButton action={switchGiftCardAction.bind(null, id, true)}>Switch on</ActionButton>
      ) : (
        <ActionButton
          action={switchGiftCardAction.bind(null, id, false)}
          confirm={{ title: "Switch this card off?", text: "Nobody can pay with it any more. The money stays on it, and you can switch it on again.", button: "Switch off", tone: "critical" }}
        >
          Switch off
        </ActionButton>
      )}
      <Button onClick={() => setOpen(true)}>Change balance</Button>
      {open ? <BalanceWindow id={id} balance={balance} initial={initial} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function BalanceWindow({ id, balance, initial, onClose }: { id: string; balance: number; initial: number; onClose: () => void }) {
  const [way, setWay] = useState<"add" | "take">(balance > 0 ? "take" : "add");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string>();
  const { busy, run } = useAction();
  return (
    <Modal
      open
      onClose={onClose}
      title="Change balance"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            busy={busy}
            onClick={() =>
              run(
                () => changeGiftCardAction(id, way, amount),
                (answer) => (answer.ok ? onClose() : setError(answer.errors?.amount)),
              )
            }
          >
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <p>
          {formatINR(balance)} left of {formatINR(initial)}.
        </p>
        <ChoiceField
          label="What to do"
          labelHidden
          inline
          value={way}
          onChange={(v) => {
            setWay(v);
            setError(undefined);
          }}
          options={[
            { value: "take", label: "Take away", disabled: balance <= 0 },
            { value: "add", label: "Give back", disabled: balance >= initial },
          ]}
        />
        <MoneyField label="Amount" className="max-w-52" value={amount} onChange={setAmount} error={error} autoFocus />
      </div>
    </Modal>
  );
}
