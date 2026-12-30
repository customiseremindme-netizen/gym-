"use client";

import { Check, X } from "lucide-react";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Admin form fields. Each takes `value` and `onChange(value)`, so a form can write
 * <TextField label="Title" {...form.field("title")} />.
 */
type Base = {
  label: ReactNode;
  /** Keep the label for screen readers only (when the place makes it clear). */
  labelHidden?: boolean;
  hint?: ReactNode;
  error?: string;
  className?: string;
  disabled?: boolean;
  /** Something next to the label, like a small link. */
  action?: ReactNode;
};

export const adInput =
  "ad-control w-full min-w-0 rounded-lg border border-ad-edge bg-white px-3 py-2 text-ad-text outline-offset-0 placeholder:text-[#8a8a8a] hover:border-[#616161] disabled:border-ad-line disabled:bg-ad-fill disabled:text-[#8a8a8a] aria-invalid:border-ad-danger aria-invalid:bg-[#fff6f5] md:py-1.5";

export function FieldShell({
  id,
  label,
  labelHidden,
  hint,
  error,
  className,
  action,
  children,
}: Omit<Base, "disabled"> & { id: string; children: (props: { id: string; "aria-invalid": true | undefined; "aria-describedby": string | undefined }) => ReactNode }) {
  const note = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn("min-w-0", className)}>
      <div className={cn("mb-1 flex items-baseline justify-between gap-2", labelHidden && !action && "sr-only")}>
        <label htmlFor={id} className={cn(labelHidden && "sr-only")}>
          {label}
        </label>
        {action}
      </div>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note })}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-ad-bad-ink">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1 text-ad-sub">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** The frame that holds a prefix or suffix together with the input. */
function Affixed({ prefix, suffix, children }: { prefix?: ReactNode; suffix?: ReactNode; children: ReactNode }) {
  if (!prefix && !suffix) return <>{children}</>;
  return (
    <span className="relative flex items-center">
      {prefix ? <span className="pointer-events-none absolute left-3 text-ad-sub">{prefix}</span> : null}
      {children}
      {suffix ? <span className="pointer-events-none absolute right-3 text-ad-sub">{suffix}</span> : null}
    </span>
  );
}

type TextProps = Base & {
  value: string;
  onChange: (value: string) => void;
  prefix?: ReactNode;
  suffix?: ReactNode;
  /** Shows how many letters are used, e.g. for search result titles. */
  counter?: number;
} & Pick<ComponentProps<"input">, "type" | "placeholder" | "maxLength" | "inputMode" | "autoComplete" | "min" | "max" | "step" | "list" | "autoFocus" | "onBlur" | "onPaste" | "required" | "spellCheck">;

export function TextField({ label, labelHidden, hint, error, className, action, value, onChange, prefix, suffix, counter, ...input }: TextProps) {
  const id = useId();
  return (
    <FieldShell
      id={id}
      label={label}
      labelHidden={labelHidden}
      hint={
        counter ? (
          <>
            {hint ? <>{hint} </> : null}
            <span className={cn("tabular-nums", value.length > counter && "text-ad-warn-ink")}>
              {value.length} of {counter} characters used
            </span>
          </>
        ) : (
          hint
        )
      }
      error={error}
      className={className}
      action={action}
    >
      {(bind) => (
        <Affixed prefix={prefix} suffix={suffix}>
          <input
            {...bind}
            autoComplete="off"
            {...input}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={cn(adInput, prefix && (typeof prefix === "string" && prefix.length > 1 ? "pl-10" : "pl-7"), suffix && "pr-12")}
          />
        </Affixed>
      )}
    </FieldShell>
  );
}

/** An amount in rupees, kept as typed text ("149.50"). */
export function MoneyField(props: Omit<TextProps, "prefix" | "inputMode" | "type">) {
  return <TextField {...props} prefix="₹" inputMode="decimal" placeholder={props.placeholder ?? "0.00"} />;
}

/** A whole number. Empty stays empty (null). */
export function NumberField({
  value,
  onChange,
  ...props
}: Omit<TextProps, "value" | "onChange" | "type" | "inputMode"> & { value: number | null; onChange: (value: number | null) => void }) {
  return (
    <TextField
      {...props}
      type="number"
      inputMode="numeric"
      value={value === null || Number.isNaN(value) ? "" : String(value)}
      onChange={(v) => onChange(v.trim() === "" ? null : Number(v))}
    />
  );
}

export function TextareaField({
  label,
  labelHidden,
  hint,
  error,
  className,
  action,
  value,
  onChange,
  rows = 3,
  counter,
  ...input
}: Base & { value: string; onChange: (value: string) => void; rows?: number; counter?: number } & Pick<ComponentProps<"textarea">, "placeholder" | "maxLength" | "onPaste">) {
  const id = useId();
  return (
    <FieldShell
      id={id}
      label={label}
      labelHidden={labelHidden}
      hint={
        counter ? (
          <>
            {hint ? <>{hint} </> : null}
            <span className={cn("tabular-nums", value.length > counter && "text-ad-warn-ink")}>
              {value.length} of {counter} characters used
            </span>
          </>
        ) : (
          hint
        )
      }
      error={error}
      className={className}
      action={action}
    >
      {(bind) => <textarea {...bind} {...input} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} className={cn(adInput, "block field-sizing-content max-h-[60vh] min-h-0")} style={{ minHeight: `${rows * 1.25 + 1}rem` }} />}
    </FieldShell>
  );
}

export type Option = { value: string; label: string; disabled?: boolean };

export function SelectField({
  label,
  labelHidden,
  hint,
  error,
  className,
  action,
  value,
  onChange,
  options,
  disabled,
}: Base & { value: string; onChange: (value: string) => void; options: (Option | { group: string; options: Option[] })[] }) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} labelHidden={labelHidden} hint={hint} error={error} className={className} action={action}>
      {(bind) => (
        <select {...bind} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} className={cn(adInput, "h-10 cursor-pointer appearance-none truncate bg-size-[1rem] bg-position-[right_0.6rem_center] bg-no-repeat pr-8 md:h-8")} style={{ backgroundImage: CHEVRON }}>
          {options.map((o) =>
            "group" in o ? (
              <optgroup key={o.group} label={o.group}>
                {o.options.map((x) => (
                  <option key={x.value} value={x.value} disabled={x.disabled}>
                    {x.label}
                  </option>
                ))}
              </optgroup>
            ) : (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </option>
            ),
          )}
        </select>
      )}
    </FieldShell>
  );
}
const CHEVRON = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23616161' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5 6.2 3-3 3 3M5 9.8l3 3 3-3'/%3E%3C/svg%3E")`;

const box = "peer size-5 shrink-0 cursor-pointer appearance-none rounded-[5px] border border-ad-edge bg-white hover:border-ad-text checked:border-ad-text checked:bg-ad-text indeterminate:border-ad-text indeterminate:bg-ad-text disabled:cursor-not-allowed disabled:border-ad-line disabled:bg-ad-fill md:size-4";

/** The bare tick box (used in tables). */
export function Tick({ checked, onChange, label, some, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: string; some?: boolean; disabled?: boolean }) {
  return (
    <span className="relative grid place-items-center">
      <input
        type="checkbox"
        aria-label={label}
        disabled={disabled}
        checked={checked}
        ref={(el) => {
          if (el) el.indeterminate = !!some && !checked;
        }}
        onChange={(e) => onChange(e.target.checked)}
        className={box}
      />
      <Check aria-hidden strokeWidth={3} className="pointer-events-none absolute size-3.5 text-white opacity-0 peer-checked:opacity-100 md:size-3" />
      <span aria-hidden className="pointer-events-none absolute h-0.5 w-2 rounded bg-white opacity-0 peer-indeterminate:opacity-100" />
    </span>
  );
}

export function CheckField({ label, hint, error, className, disabled, value, onChange }: Omit<Base, "action"> & { value: boolean; onChange: (value: boolean) => void }) {
  const id = useId();
  return (
    <div className={cn("flex gap-2.5 md:gap-2", className)}>
      <span className="relative mt-px grid h-5 place-items-center md:mt-0.5 md:h-4">
        <input id={id} type="checkbox" disabled={disabled} checked={value} onChange={(e) => onChange(e.target.checked)} aria-invalid={error ? true : undefined} aria-describedby={hint || error ? `${id}-hint` : undefined} className={box} />
        <Check aria-hidden strokeWidth={3} className="pointer-events-none absolute size-3.5 text-white opacity-0 peer-checked:opacity-100 md:size-3" />
      </span>
      <div className="min-w-0">
        <label htmlFor={id} className={cn("cursor-pointer", disabled && "text-[#8a8a8a]")}>
          {label}
        </label>
        {error || hint ? (
          <p id={`${id}-hint`} className={error ? "text-ad-bad-ink" : "text-ad-sub"}>
            {error ?? hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** An on/off switch that takes effect with the rest of the form. */
export function SwitchField({ label, hint, error, className, disabled, value, onChange }: Omit<Base, "action"> & { value: boolean; onChange: (value: boolean) => void }) {
  const id = useId();
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        <label htmlFor={id} className="cursor-pointer font-medium">
          {label}
        </label>
        {error || hint ? <p className={error ? "text-ad-bad-ink" : "text-ad-sub"}>{error ?? hint}</p> : null}
      </div>
      <Switch id={id} value={value} onChange={onChange} disabled={disabled} />
    </div>
  );
}

export function Switch({ id, value, onChange, disabled, label }: { id?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!value)}
      className={cn("relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50 md:h-5 md:w-8", value ? "bg-ad-text" : "bg-[#8a8a8a] hover:bg-[#707070]")}
    >
      <span aria-hidden className={cn("absolute left-1 top-1 size-4 rounded-full bg-white transition-transform md:size-3", value ? "translate-x-4 md:translate-x-3" : "")} />
    </button>
  );
}

/** Radio choices, each with an explanation. */
export function ChoiceField<T extends string>({
  label,
  labelHidden,
  hint,
  error,
  className,
  value,
  onChange,
  options,
  inline,
}: Omit<Base, "action"> & { value: T; onChange: (value: T) => void; options: { value: T; label: ReactNode; hint?: ReactNode; disabled?: boolean; extra?: ReactNode }[]; inline?: boolean }) {
  const name = useId();
  return (
    <fieldset className={cn("min-w-0", className)}>
      <legend className={cn("mb-1.5", labelHidden && "sr-only")}>{label}</legend>
      {hint ? <p className="-mt-1 mb-2 text-ad-sub">{hint}</p> : null}
      <div className={cn("grid gap-2", inline && "flex flex-wrap gap-x-5")}>
        {options.map((o) => (
          <div key={o.value} className="flex gap-2.5 md:gap-2">
            <input
              id={`${name}-${o.value}`}
              type="radio"
              name={name}
              value={o.value}
              disabled={o.disabled}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="mt-px size-5 shrink-0 cursor-pointer appearance-none rounded-full border border-ad-edge bg-white hover:border-ad-text checked:border-[6px] checked:border-ad-text disabled:border-ad-line md:mt-0.5 md:size-4 md:checked:border-[5px]"
            />
            <div className="min-w-0 flex-1">
              <label htmlFor={`${name}-${o.value}`} className={cn("cursor-pointer", o.disabled && "text-[#8a8a8a]")}>
                {o.label}
              </label>
              {o.hint ? <p className="text-ad-sub">{o.hint}</p> : null}
              {value === o.value && o.extra ? <div className="mt-2">{o.extra}</div> : null}
            </div>
          </div>
        ))}
      </div>
      {error ? <p className="mt-1 text-ad-bad-ink">{error}</p> : null}
    </fieldset>
  );
}

/** Several short texts, shown as removable tags. Enter or a comma adds one. */
export function TagField({
  label,
  labelHidden,
  hint,
  error,
  className,
  action,
  value,
  onChange,
  suggestions = [],
  placeholder,
  max = 50,
}: Base & { value: string[]; onChange: (value: string[]) => void; suggestions?: string[]; placeholder?: string; max?: number }) {
  const id = useId();
  const [text, setText] = useState("");
  const has = (tag: string) => value.some((v) => v.toLowerCase() === tag.toLowerCase());
  const add = (raw: string) => {
    const fresh = raw
      .split(",")
      .map((t) => t.trim())
      .filter((t, i, all) => t && !has(t) && all.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i);
    if (fresh.length) onChange([...value, ...fresh].slice(0, max));
    setText("");
  };
  const open = suggestions.filter((s) => !has(s));
  return (
    <FieldShell id={id} label={label} labelHidden={labelHidden} hint={hint} error={error} className={className} action={action}>
      {(bind) => (
        <>
          <input
            {...bind}
            list={open.length ? `${id}-list` : undefined}
            value={text}
            autoComplete="off"
            placeholder={placeholder}
            onChange={(e) => {
              const v = e.target.value;
              // Picking a suggestion from the list adds it at once.
              if (v.includes(",") || (open.includes(v) && !(e.nativeEvent as InputEvent).inputType?.startsWith("insertText"))) add(v);
              else setText(v);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add(text);
              }
            }}
            onBlur={() => add(text)}
            className={adInput}
          />
          {open.length ? (
            <datalist id={`${id}-list`}>
              {open.slice(0, 100).map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          ) : null}
          {value.length ? (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {value.map((tag) => (
                <li key={tag} className="inline-flex max-w-full items-center rounded-lg bg-black/[0.07] pl-2">
                  <span className="truncate py-1 md:py-0.5">{tag}</span>
                  <button type="button" aria-label={`Remove ${tag}`} onClick={() => onChange(value.filter((v) => v !== tag))} className="grid size-7 shrink-0 place-items-center rounded-lg hover:bg-black/10 md:size-6">
                    <X aria-hidden className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </FieldShell>
  );
}
