"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { changeStockAction } from "@/app/admin/_actions/stock";
import { useAction } from "@/components/admin/ui/action-button";
import { Button } from "@/components/admin/ui/button";
import { ChoiceField, NumberField, SelectField, TextField } from "@/components/admin/ui/fields";
import { Modal } from "@/components/admin/ui/modal";
import { REASONS, stockAfter, type StockWay } from "@/lib/products/stock";
import { cn } from "@/lib/utils";

type Pack = { id: string; name: string; available: number; inOrders: number };

/** The number of packs that can be sold, with a small window to change it. */
export function StockNumber({ pack, tone }: { pack: Pack; tone?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Change the stock of ${pack.name}, now ${pack.available}`}
        title="Change the stock"
        className={cn("group inline-flex h-8 min-w-20 items-center justify-between gap-2 rounded-lg border border-ad-line bg-white px-2.5 tabular-nums hover:border-[#616161]", tone)}
      >
        {pack.available}
        <Pencil aria-hidden className="size-3.5 text-[#a0a0a0] group-hover:text-ad-text" />
      </button>
      {open ? <StockWindow pack={pack} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function StockButton({ pack, variant = "primary" }: { pack: Pack; variant?: "primary" | "secondary" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        Change stock
      </Button>
      {open ? <StockWindow pack={pack} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function StockWindow({ pack, onClose }: { pack: Pack; onClose: () => void }) {
  const [way, setWay] = useState<StockWay>("add");
  const [amount, setAmount] = useState<number | null>(null);
  const [reason, setReason] = useState(REASONS.add[0]!.value);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const next = stockAfter(way, pack.available, amount, pack.inOrders);

  const changeAmount = (value: number | null) => {
    setAmount(value);
    setErrors({});
  };
  const save = () =>
    run(
      () => changeStockAction(pack.id, { way, amount, reason, note }),
      (answer) => (answer.ok ? onClose() : setErrors(answer.errors ?? {})),
    );

  return (
    <Modal
      open
      onClose={onClose}
      title={pack.name}
      footer={
        <>
          <span className="mr-auto text-ad-sub" aria-live="polite">
            {next === null ? (
              <>
                Now <b className="text-ad-text tabular-nums">{pack.available}</b>
              </>
            ) : next < 0 ? (
              <span className="text-ad-bad-ink">{way === "set" ? `${-next} missing for your orders` : `There are only ${pack.available}`}</span>
            ) : (
              <>
                {pack.available} becomes <b className="text-ad-text tabular-nums">{next}</b>
              </>
            )}
          </span>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" busy={busy} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <ChoiceField<StockWay>
          label="What happened?"
          labelHidden
          inline
          value={way}
          onChange={(v) => {
            setWay(v);
            setReason(REASONS[v][0]!.value);
            setErrors({});
          }}
          options={[
            { value: "add", label: "Add" },
            { value: "take", label: "Take away" },
            { value: "set", label: "Count the shelf" },
          ]}
        />
        <div className="grid items-start gap-3 sm:grid-cols-[7rem_1fr]">
          <NumberField label={way === "set" ? "On the shelf" : "Packs"} value={amount} onChange={changeAmount} error={errors.amount} min={0} autoFocus />
          <SelectField label="Reason" value={reason} onChange={setReason} options={REASONS[way]} error={errors.reason} />
        </div>
        {way === "set" && pack.inOrders ? (
          <p className="-mt-1 text-ad-sub">
            Count everything on the shelf. {pack.inOrders} of them {pack.inOrders === 1 ? "is" : "are"} in orders you haven&apos;t sent yet, so {pack.inOrders === 1 ? "that one" : "those"} can&apos;t be sold again.
          </p>
        ) : null}
        <TextField label="Note" hint="Only for you and your staff." value={note} onChange={setNote} maxLength={300} error={errors.note} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
