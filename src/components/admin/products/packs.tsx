"use client";

import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useToast } from "@/components/ui/toast";
import { unitPrice } from "@/components/ui/price";
import { formatINR, rupeesToPaise } from "@/lib/money";
import { OPTION_NAMES } from "@/lib/products/draft";
import { addOption, combinations, freshKey, MAX_OPTIONS, MAX_PACKS, packTitle, pickedTexts, refill, removeOption, syncPacks, type OptionDraft, type PackDraft, type Unit } from "@/lib/products/packs";
import { cn } from "@/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { adInput, CheckField, MoneyField, NumberField, SelectField, SwitchField, TextField } from "../ui/fields";
import { Modal } from "../ui/modal";
import { Card, CardBand } from "../ui/page";
import { IconButton } from "../ui/picker";

type Change = (patch: { options?: OptionDraft[]; packs?: PackDraft[] }) => void;
type Errors = Record<string, string>;
type PackProps = { pack: PackDraft; set: (patch: Partial<PackDraft>) => void; error: (field: string) => string | undefined };

const UNITS = [
  { value: "", label: "Unit" },
  { value: "g", label: "g" },
  { value: "ml", label: "ml" },
  { value: "pc", label: "pieces" },
];

const labelOf = (options: OptionDraft[], pack: PackDraft, i: number) => packTitle(pickedTexts(options, pack.picks)) || `Pack ${i + 1}`;

/** What is left of the price after tax and cost. */
function profitOf(price: string, cost: string, gst: string): string | null {
  const paid = rupeesToPaise(price);
  const spent = rupeesToPaise(cost);
  if (!paid || spent === null) return null;
  const net = paid / (1 + Number(gst || 0) / 100);
  const left = Math.round(net - spent);
  return `Profit ${left < 0 ? "−" : ""}${formatINR(Math.abs(left))} (${Math.round(((net - spent) / net) * 100)}%)${Number(gst) ? `, after ${gst}% GST` : ""}`;
}

function PriceFields({ pack, set, error, gst }: PackProps & { gst: string }) {
  const per = unitPrice(rupeesToPaise(pack.price) ?? 0, pack.amount, pack.unit || null);
  const profit = profitOf(pack.price, pack.cost, gst);
  const notes = [rupeesToPaise(pack.price) ? per : null, profit].filter(Boolean);
  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-3">
        <MoneyField label="Price" value={pack.price} onChange={(price) => set({ price })} error={error("price")} hint="With GST" />
        <MoneyField label="MRP" value={pack.mrp} onChange={(mrp) => set({ mrp })} error={error("mrp")} hint="Printed on the pack. Shown crossed out when it's higher." />
        <MoneyField label="Costs you" value={pack.cost} onChange={(cost) => set({ cost })} error={error("cost")} hint="Never shown to customers" />
      </div>
      {notes.length ? <p className="mt-3 rounded-lg bg-ad-fill px-3 py-2 text-ad-sub tabular-nums">{notes.join(" · ")}</p> : null}
    </div>
  );
}

function StockFields({ pack, set, error, canStock, saved }: PackProps & { canStock: boolean; saved: boolean }) {
  return (
    <div className="grid gap-4">
      <SwitchField label="Count the stock" hint="Switch this off for things that never run out." value={pack.tracked} onChange={(tracked) => set({ tracked })} />
      {pack.tracked ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField
              label="Packs in stock"
              value={pack.stock}
              onChange={(stock) => set({ stock })}
              error={error("stock")}
              disabled={!canStock}
              placeholder="0"
              hint={canStock ? (saved ? "A change is noted in the stock history." : undefined) : "Someone who looks after the stock can change this."}
            />
            <NumberField label="Tell me when only this many are left" value={pack.lowAt} onChange={(lowAt) => set({ lowAt })} error={error("lowAt")} min={0} />
          </div>
          <CheckField label="Keep selling when it's sold out" hint="People can order, and you send it later." value={pack.backorder} onChange={(backorder) => set({ backorder })} />
        </>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="SKU (your own code)" value={pack.sku} onChange={(sku) => set({ sku: sku.replace(/\s/g, "-") })} error={error("sku")} placeholder="Made for you" spellCheck={false} maxLength={64} />
        <TextField label="Barcode" value={pack.barcode} onChange={(barcode) => set({ barcode })} error={error("barcode")} spellCheck={false} maxLength={64} />
      </div>
    </div>
  );
}

function ParcelFields({ pack, set, error }: PackProps) {
  const per = unitPrice(rupeesToPaise(pack.price) ?? 0, pack.amount, pack.unit || null);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <NumberField label="Weight when packed" suffix="g" value={pack.weight} onChange={(weight) => set({ weight })} error={error("weight")} min={0} hint="Used for delivery rates" />
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
        <NumberField label="Contains" value={pack.amount} onChange={(amount) => set({ amount })} error={error("amount")} min={0} hint={per ? `Shown as ${per}` : "For the price per 100 g or piece"} />
        <SelectField label="Unit" value={pack.unit} onChange={(unit) => set({ unit: unit as Unit | "" })} error={error("unit")} options={UNITS} />
      </div>
    </div>
  );
}

/**
 * How a product is sold. With one pack, its price, stock and weight are simply on the page.
 * With several (sizes, flavours …), they are in a list, each with its own details.
 */
export function PacksCards({ options, packs, onChange, errors, gst, canStock }: { options: OptionDraft[]; packs: PackDraft[]; onChange: Change; errors: Errors; gst: string; canStock: boolean }) {
  const toast = useToast();
  const [focus, setFocus] = useState("");
  const [openPack, setOpenPack] = useState<string | null>(null);
  const [forAll, setForAll] = useState(false);
  const single = options.length === 1 && options[0]!.values.length === 1;

  const setPack = (key: string, patch: Partial<PackDraft>) => onChange({ packs: packs.map((p) => (p.key === key ? { ...p, ...patch } : p)) });
  const errorOf = (i: number) => (field: string) => errors[`packs.${i}.${field}`];

  const rename = (o: number, v: number, text: string) => {
    const next = options.map((option, i) => (i === o ? { ...option, values: option.values.map((x, n) => (n === v ? { ...x, text } : x)) } : option));
    const key = options[o]!.values[v]!.key;
    onChange({ options: next, packs: packs.map((p) => (p.picks[o] === key ? refill(p, packTitle(pickedTexts(options, p.picks)), packTitle(pickedTexts(next, p.picks))) : p)) });
  };
  const setValues = (o: number, values: OptionDraft["values"]) => {
    const next = options.map((option, i) => (i === o ? { ...option, values } : option));
    if (combinations(next).length > MAX_PACKS) {
      toast(`A product can have ${MAX_PACKS} packs at most.`, { tone: "bad" });
      return;
    }
    onChange({ options: next, packs: syncPacks(next, packs, freshKey) });
  };
  const addValue = (o: number, after?: number) => {
    const value = { key: freshKey(), text: "" };
    const values = [...options[o]!.values];
    values.splice(after === undefined ? values.length : after + 1, 0, value);
    setFocus(value.key);
    setValues(o, values);
  };
  const add = () => {
    const value = { key: freshKey(), text: "" };
    const name = OPTION_NAMES.find((n) => !options.some((o) => o.name.toLowerCase() === n.toLowerCase())) ?? "";
    setFocus(value.key);
    onChange(addOption(options, packs, { key: freshKey(), name, values: [value] }, freshKey));
  };

  if (single) {
    const pack = packs[0]!;
    const props = { pack, set: (patch: Partial<PackDraft>) => setPack(pack.key, patch), error: errorOf(0) };
    return (
      <>
        <Card title="Pack and price">
          <div className="grid gap-4">
            <TextField
              className="sm:max-w-72"
              label={options[0]!.name || "Pack size"}
              value={options[0]!.values[0]!.text}
              onChange={(text) => rename(0, 0, text)}
              error={errors["options.0.values.0.text"] ?? errors.packs}
              placeholder="For example 500 g or 1 piece"
              maxLength={60}
            />
            <PriceFields {...props} gst={gst} />
          </div>
          <CardBand className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => addValue(0)}>
              <Plus aria-hidden />
              Add another {(options[0]!.name || "pack size").toLowerCase()}
            </Button>
            <Button variant="quiet" onClick={add}>
              <Plus aria-hidden />
              Add a choice, like flavour or scent
            </Button>
          </CardBand>
        </Card>
        <Card title="Stock">
          <StockFields {...props} canStock={canStock} saved={!!pack.id} />
        </Card>
        <Card title="Delivery">
          <ParcelFields {...props} />
        </Card>
      </>
    );
  }

  const index = packs.findIndex((p) => p.key === openPack);
  const open = packs[index];
  const cols = "md:grid-cols-[minmax(0,1fr)_6.5rem_6.5rem_5.5rem_1.75rem]";
  return (
    <Card
      title="Packs and prices"
      actions={
        packs.length > 1 ? (
          <Button variant="link" onClick={() => setForAll(true)}>
            Change several at once
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-3">
        {options.map((option, o) => (
          <OptionBlock
            key={option.key}
            option={option}
            focus={focus}
            nameError={errors[`options.${o}.name`]}
            valueError={(v) => errors[`options.${o}.values.${v}.text`]}
            onName={(name) => onChange({ options: options.map((x, i) => (i === o ? { ...x, name } : x)) })}
            onText={(v, text) => rename(o, v, text)}
            onAdd={(after) => addValue(o, after)}
            onValues={(values) => setValues(o, values)}
            onRemove={options.length > 1 ? () => onChange(removeOption(options, packs, o, freshKey)) : undefined}
          />
        ))}
        {options.length < MAX_OPTIONS ? (
          <div>
            <Button onClick={add}>
              <Plus aria-hidden />
              Add another choice, like flavour or scent
            </Button>
          </div>
        ) : null}
      </div>
      {errors.packs ? <p className="mt-3 text-ad-bad-ink">{errors.packs}</p> : null}

      <div className="-mx-4 mt-4 border-t border-ad-line">
        <div aria-hidden className={cn("hidden gap-2 border-b border-ad-line bg-ad-fill px-4 py-1.5 text-xs font-[550] text-ad-sub md:grid", cols)}>
          <span>Pack</span>
          <span>Price</span>
          <span>MRP</span>
          <span>In stock</span>
        </div>
        <ul>
          {packs.map((p, i) => {
            const name = labelOf(options, p, i);
            const error = errorOf(i);
            const per = unitPrice(rupeesToPaise(p.price) ?? 0, p.amount, p.unit || null);
            const hidden = ["sku", "barcode", "weight", "amount", "unit", "cost", "lowAt"].map(error).find(Boolean);
            return (
              <li key={p.key} className={cn("grid grid-cols-3 items-start gap-2 border-b border-ad-line px-4 py-3 last:border-0 md:py-2", cols)}>
                <div className="col-span-3 flex min-w-0 items-center gap-2 md:col-span-1 md:pt-1">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                      <span className="break-words">{name}</span>
                      {p.active ? null : <Badge>Off</Badge>}
                    </p>
                    <p className={cn("truncate text-xs", hidden ? "text-ad-bad-ink" : "text-ad-sub")}>{hidden ?? [p.sku || null, rupeesToPaise(p.price) ? per : null].filter(Boolean).join(" · ")}</p>
                  </div>
                  <span className="md:hidden">
                    <IconButton label={`Details of ${name}`} onClick={() => setOpenPack(p.key)}>
                      <Pencil aria-hidden className="size-4" />
                    </IconButton>
                  </span>
                </div>
                <Cell label="Price" name={name} money value={p.price} onChange={(price) => setPack(p.key, { price })} error={error("price")} />
                <Cell label="MRP" name={name} money value={p.mrp} onChange={(mrp) => setPack(p.key, { mrp })} error={error("mrp")} />
                {p.tracked ? (
                  <Cell label="In stock" name={name} number disabled={!canStock} value={p.stock === null ? "" : String(p.stock)} onChange={(v) => setPack(p.key, { stock: v.trim() === "" ? null : Number(v) })} error={error("stock")} />
                ) : (
                  <p className="text-ad-sub max-md:pt-6 md:pt-1.5">Not counted</p>
                )}
                <span className="max-md:hidden">
                  <IconButton label={`Details of ${name}`} onClick={() => setOpenPack(p.key)}>
                    <Pencil aria-hidden className="size-4" />
                  </IconButton>
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <Modal
        open={!!open}
        onClose={() => setOpenPack(null)}
        title={open ? labelOf(options, open, index) : ""}
        size="md"
        footer={
          <Button variant="primary" onClick={() => setOpenPack(null)}>
            Done
          </Button>
        }
      >
        {open ? <PackDetails pack={open} set={(patch) => setPack(open.key, patch)} error={errorOf(index)} gst={gst} canStock={canStock} /> : null}
      </Modal>
      {forAll ? <ForAll options={options} packs={packs} canStock={canStock} onClose={() => setForAll(false)} onChange={(next) => onChange({ packs: next })} /> : null}
    </Card>
  );
}

function PackDetails({ gst, canStock, ...props }: PackProps & { gst: string; canStock: boolean }) {
  return (
    <div className="grid gap-5">
      <SwitchField label="On sale" hint="Switch it off to hide this pack without deleting it." value={props.pack.active} onChange={(active) => props.set({ active })} />
      <hr className="border-ad-line" />
      <PriceFields {...props} gst={gst} />
      <hr className="border-ad-line" />
      <StockFields {...props} canStock={canStock} saved={!!props.pack.id} />
      <hr className="border-ad-line" />
      <ParcelFields {...props} />
    </div>
  );
}

/** One small field in the list of packs. */
function Cell({ label, name, value, onChange, error, money, number, disabled }: { label: string; name: string; value: string; onChange: (value: string) => void; error?: string; money?: boolean; number?: boolean; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-0.5 block text-xs text-ad-sub md:sr-only">
        {label} <span className="sr-only">of {name}</span>
      </label>
      <span className="relative block">
        {money ? <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ad-sub">₹</span> : null}
        <input
          id={id}
          type={number ? "number" : "text"}
          inputMode={number ? "numeric" : "decimal"}
          autoComplete="off"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          placeholder={money ? "0.00" : "0"}
          className={cn(adInput, "h-10 px-2 md:h-8", money && "pl-6")}
        />
      </span>
      {error ? (
        <p id={`${id}-error`} className="mt-0.5 text-xs text-ad-bad-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function OptionBlock({
  option,
  focus,
  nameError,
  valueError,
  onName,
  onText,
  onAdd,
  onValues,
  onRemove,
}: {
  option: OptionDraft;
  focus: string;
  nameError?: string;
  valueError: (v: number) => string | undefined;
  onName: (name: string) => void;
  onText: (v: number, text: string) => void;
  onAdd: (after?: number) => void;
  onValues: (values: OptionDraft["values"]) => void;
  onRemove?: () => void;
}) {
  const id = useId();
  const move = (from: number, to: number) => {
    const next = [...option.values];
    next.splice(to, 0, ...next.splice(from, 1));
    onValues(next);
  };
  return (
    <fieldset className="min-w-0 rounded-lg border border-ad-line p-3">
      <legend className="sr-only">{option.name || "Choice"}</legend>
      <div className="flex items-end gap-1">
        <TextField className="flex-1" label="What people choose" value={option.name} onChange={onName} error={nameError} list={`${id}-names`} maxLength={40} />
        <datalist id={`${id}-names`}>
          {OPTION_NAMES.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        {onRemove ? (
          <IconButton label={`Remove the choice ${option.name}`} onClick={onRemove}>
            <Trash2 aria-hidden className="size-4" />
          </IconButton>
        ) : null}
      </div>
      <p className="mb-1 mt-3" id={`${id}-values`}>
        Values
      </p>
      <ul aria-labelledby={`${id}-values`} className="grid gap-1.5">
        {option.values.map((v, i) => {
          const error = valueError(i);
          return (
            <li key={v.key}>
              <div className="flex items-center gap-1">
                <input
                  aria-label={`${option.name || "Value"} ${i + 1}`}
                  aria-invalid={error ? true : undefined}
                  autoFocus={v.key === focus}
                  autoComplete="off"
                  maxLength={60}
                  value={v.text}
                  placeholder={i === 0 ? "For example 250 g" : "Next one"}
                  onChange={(e) => onText(i, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    if (v.text.trim()) onAdd(i);
                  }}
                  className={cn(adInput, "h-10 flex-1 md:h-8")}
                />
                <IconButton label={`Move ${v.text || "value"} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                  <ArrowUp aria-hidden className="size-4" />
                </IconButton>
                <IconButton label={`Move ${v.text || "value"} down`} disabled={i === option.values.length - 1} onClick={() => move(i, i + 1)}>
                  <ArrowDown aria-hidden className="size-4" />
                </IconButton>
                <IconButton label={`Remove ${v.text || "value"}`} disabled={option.values.length === 1} onClick={() => onValues(option.values.filter((x) => x.key !== v.key))}>
                  <X aria-hidden className="size-4" />
                </IconButton>
              </div>
              {error ? <p className="mt-1 text-ad-bad-ink">{error}</p> : null}
            </li>
          );
        })}
      </ul>
      <Button variant="quiet" className="mt-1.5" onClick={() => onAdd()}>
        <Plus aria-hidden />
        Add a value
      </Button>
    </fieldset>
  );
}

/** Sets the same price, stock or weight on several packs. Empty fields leave things as they are. */
function ForAll({ options, packs, canStock, onClose, onChange }: { options: OptionDraft[]; packs: PackDraft[]; canStock: boolean; onClose: () => void; onChange: (packs: PackDraft[]) => void }) {
  const [which, setWhich] = useState("");
  const [v, setV] = useState({ price: "", mrp: "", cost: "", stock: null as number | null, weight: null as number | null, lowAt: null as number | null });
  const groups = options.length > 1 ? options.flatMap((o, i) => o.values.filter((x) => x.text.trim()).map((x) => ({ value: `${i}:${x.key}`, label: `${o.name}: ${x.text}` }))) : [];
  const hit = (p: PackDraft) => {
    if (!which) return true;
    const [i, key] = which.split(":");
    return p.picks[Number(i)] === key;
  };
  const count = packs.filter(hit).length;
  const apply = () => {
    onChange(
      packs.map((p) =>
        hit(p)
          ? {
              ...p,
              ...(v.price ? { price: v.price } : {}),
              ...(v.mrp ? { mrp: v.mrp } : {}),
              ...(v.cost ? { cost: v.cost } : {}),
              ...(v.stock !== null && p.tracked ? { stock: v.stock } : {}),
              ...(v.weight !== null ? { weight: v.weight } : {}),
              ...(v.lowAt !== null ? { lowAt: v.lowAt } : {}),
            }
          : p,
      ),
    );
    onClose();
  };
  const field = <K extends keyof typeof v>(name: K) => ({ value: v[name], onChange: (value: (typeof v)[K]) => setV({ ...v, [name]: value }) });
  const note: ReactNode = "What you leave empty stays as it is.";
  return (
    <Modal
      open
      onClose={onClose}
      title="Change several packs"
      size="md"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={apply}>
            Change {count} {count === 1 ? "pack" : "packs"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <p className="text-ad-sub">{note}</p>
        {groups.length ? <SelectField label="Which packs" value={which} onChange={setWhich} options={[{ value: "", label: "All packs" }, ...groups]} /> : null}
        <div className="grid gap-4 sm:grid-cols-3">
          <MoneyField label="Price" {...field("price")} />
          <MoneyField label="MRP" {...field("mrp")} />
          <MoneyField label="Costs you" {...field("cost")} />
          <NumberField label="In stock" {...field("stock")} disabled={!canStock} />
          <NumberField label="Warn at" {...field("lowAt")} />
          <NumberField label="Weight when packed" suffix="g" {...field("weight")} />
        </div>
      </div>
    </Modal>
  );
}
