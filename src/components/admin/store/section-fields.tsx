"use client";

import { ArrowDown, ArrowUp, ChevronDown, CircleAlert, Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import type { PickItem } from "@/lib/admin/pick-types";
import { inUse, newItem, type Content } from "@/lib/cms/section-draft";
import type { FieldDef, IconName } from "@/lib/cms/sections";
import type { ToneName } from "@/lib/design/tones";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { NumberField, SelectField, SwitchField, TextareaField, TextField } from "../ui/fields";
import { LinkField } from "../ui/link-field";
import { IconField, ToneField } from "../ui/looks";
import { MarkdownField } from "../ui/markdown-field";
import { IconButton, PickField } from "../ui/picker";
import { PictureField } from "../ui/pictures";

type Props = {
  fields: readonly FieldDef[];
  content: Content;
  /** The changed values, and a name for the change (typing in one field is undone in one step). */
  onChange: (patch: Content, what: string) => void;
  /** What still has to be finished, by field. */
  problems: Record<string, string>;
  /** Names of the addresses used so far. */
  known: PickItem[];
  path?: string;
};

const text = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown) => (Array.isArray(v) ? v : []);

/** The settings of one section, drawn from its description in lib/cms/sections. */
export function SectionFields({ fields, content, onChange, problems, known, path = "" }: Props) {
  return (
    <>
      {fields
        .filter((f) => inUse(f, content))
        .map((f) => {
          const at = `${path}${f.name}`;
          const v = content[f.name];
          const set = (value: unknown) => onChange({ [f.name]: value }, at);
          const base = { label: f.label, hint: f.help, error: problems[at] };
          switch (f.type) {
            case "text":
              return <TextField key={f.name} {...base} value={text(v)} onChange={set} maxLength={f.max} placeholder={f.placeholder} />;
            case "textarea":
              return <TextareaField key={f.name} {...base} value={text(v)} onChange={set} maxLength={f.max} rows={f.rows ?? 3} placeholder={f.placeholder} />;
            case "markdown":
              return <MarkdownField key={f.name} {...base} value={text(v)} onChange={(value) => set(value.slice(0, f.max))} rows={9} placeholder={f.placeholder} />;
            case "image":
              return <PictureField key={f.name} {...base} folder="homepage" value={{ url: text(v), alt: text(content[f.alt]) }} onChange={(p) => onChange({ [f.name]: p.url, [f.alt]: p.alt }, at)} />;
            case "link": {
              const link = (v ?? { label: "", href: "" }) as { label: string; href: string };
              return (
                <fieldset key={f.name} className="grid gap-2 rounded-lg border border-ad-line p-3 pt-2">
                  <legend className="px-1 font-medium">{f.label}</legend>
                  <TextField label="Text" value={link.label} maxLength={40} error={problems[`${at}.label`]} onChange={(label) => onChange({ [f.name]: { ...link, label } }, `${at}.label`)} />
                  <LinkField label="Leads to" value={link.href} known={known} error={problems[`${at}.href`]} onChange={(href) => onChange({ [f.name]: { ...link, href } }, `${at}.href`)} />
                </fieldset>
              );
            }
            case "target":
              return <LinkField key={f.name} {...base} value={text(v)} known={known} onChange={set} />;
            case "icon":
              return <IconField key={f.name} label={f.label} value={v as IconName} onChange={set} />;
            case "switch":
              return <SwitchField key={f.name} label={f.label} hint={f.help} value={v === true} onChange={set} />;
            case "number":
              return <NumberField key={f.name} {...base} hint={f.help ?? `From ${f.min} to ${f.max}`} value={typeof v === "number" ? v : null} min={f.min} max={f.max} onChange={set} />;
            case "select":
              return <SelectField key={f.name} {...base} value={text(v)} onChange={set} options={[...f.options]} />;
            case "tone":
              return <ToneField key={f.name} label={f.label} hint={f.help} value={v as ToneName} onChange={set} />;
            case "products":
            case "categories":
              return <PickField key={f.name} {...base} kind={f.type} ordered max={f.max} value={list(v) as string[]} onChange={set} />;
            case "collection":
              return <PickField key={f.name} {...base} kind="collections" max={1} value={text(v) ? [text(v)] : []} onChange={(ids) => set(ids[0] ?? "")} />;
            case "list":
              return <ItemList key={f.name} field={f} items={list(v) as Content[]} onChange={(items, what) => onChange({ [f.name]: items }, what)} problems={problems} known={known} path={at} />;
          }
        })}
    </>
  );
}

/** The entries of a list inside a section: tiles, steps, links. One is open at a time. */
function ItemList({
  field,
  items,
  onChange,
  problems,
  known,
  path,
}: {
  field: Extract<FieldDef, { type: "list" }>;
  items: Content[];
  onChange: (items: Content[], what: string) => void;
  problems: Record<string, string>;
  known: PickItem[];
  path: string;
}) {
  const id = useId();
  const [open, setOpen] = useState<number | null>(null);
  const move = (from: number, to: number) => {
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next, `${path}.order`);
    setOpen((now) => (now === from ? to : now === to ? from : now));
  };
  return (
    <div role="group" aria-labelledby={id} className="min-w-0">
      <p id={id} className="mb-1.5 font-medium">
        {field.label}
      </p>
      {problems[path] ? <p className="mb-1.5 text-ad-bad-ink">{problems[path]}</p> : field.help ? <p className="mb-1.5 text-ad-sub">{field.help}</p> : null}
      {items.length ? (
        <ul className="mb-2 grid gap-2">
          {items.map((item, i) => {
            const name = text(item[field.itemTitle]).trim() || `${field.itemLabel} ${i + 1}`;
            const unfinished = Object.keys(problems).some((k) => k.startsWith(`${path}.${i}.`));
            const isOpen = open === i;
            return (
              <li key={i} className="min-w-0 rounded-lg border border-ad-line bg-white">
                <div className="flex items-center pr-1">
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i)} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2.5 text-left hover:bg-ad-hover md:py-2">
                    <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-ad-sub transition-transform", !isOpen && "-rotate-90")} />
                    <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
                    {unfinished ? <CircleAlert aria-label="Not finished" className="size-4 shrink-0 text-ad-bad-ink" /> : null}
                  </button>
                  <IconButton label={`Move ${name} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                    <ArrowUp aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`Move ${name} down`} disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>
                    <ArrowDown aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton
                    label={`Remove ${name}`}
                    onClick={() => {
                      onChange(
                        items.filter((_, n) => n !== i),
                        `${path}.remove`,
                      );
                      setOpen(null);
                    }}
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </IconButton>
                </div>
                {isOpen ? (
                  <div className="grid gap-3.5 border-t border-ad-line p-3">
                    <SectionFields
                      fields={field.fields}
                      content={item}
                      problems={problems}
                      known={known}
                      path={`${path}.${i}.`}
                      onChange={(patch, what) =>
                        onChange(
                          items.map((x, n) => (n === i ? { ...x, ...patch } : x)),
                          what,
                        )
                      }
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {items.length < field.max ? (
        <Button
          onClick={() => {
            onChange([...items, newItem(field.fields)], `${path}.add`);
            setOpen(items.length);
          }}
        >
          <Plus aria-hidden />
          Add {field.itemLabel.toLowerCase()}
        </Button>
      ) : (
        <p className="text-ad-sub">
          {field.max} is the most that fits here.
        </p>
      )}
    </div>
  );
}
