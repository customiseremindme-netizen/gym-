"use client";

import { ExternalLink, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { deleteCollectionsAction, saveCollectionAction } from "@/app/admin/_actions/shelves";
import type { PickItem } from "@/lib/admin/pick-types";
import type { ProductChoices } from "@/lib/admin/products";
import { COLLECTION_SORTS, OP_LABELS, RULE_FIELDS, type CollectionRule, type RuleField, type RuleOp } from "@/lib/commerce/collections";
import { formatINR } from "@/lib/money";
import { blankRule, ruleProblem, type CollectionDraft } from "@/lib/products/shelves";
import { cn, plainText, pluralize } from "@/lib/utils";
import { adButton, Button, Spinner } from "../ui/button";
import { Badge } from "../ui/badge";
import { ChoiceField, SelectField, SwitchField, TextField } from "../ui/fields";
import { SaveBar, useAdminForm } from "../ui/form";
import { ToneField } from "../ui/looks";
import { MarkdownField } from "../ui/markdown-field";
import { Menu } from "../ui/menu";
import { Card, Columns, Page } from "../ui/page";
import { IconButton, PickField } from "../ui/picker";
import { PictureField } from "../ui/pictures";
import { SearchListing } from "../ui/search-listing";
import { Thumb } from "../ui/thumb";

type Choices = Pick<ProductChoices, "tags" | "vendors" | "types" | "dietary" | "categories">;

export function CollectionEditor({ id, start, choices, site, picked }: { id: string | null; start: CollectionDraft; choices: Choices; site: { name: string; url: string }; picked: PickItem[] }) {
  const router = useRouter();
  const form = useAdminForm({
    initial: start,
    isNew: !id,
    save: (values: CollectionDraft) => saveCollectionAction(id, values),
    onSaved: (data) => {
      if (!id && data) router.replace(`/admin/products/collections/${data.id}`);
    },
  });
  const { values, set, field, errors } = form;
  const smart = values.kind === "smart";
  return (
    <Page
      title={id ? start.title : "Add collection"}
      back={{ href: "/admin/products/collections", label: "collections" }}
      badges={id && !start.is_active ? <Badge>Hidden</Badge> : undefined}
      actions={
        id ? (
          <>
            {start.is_active ? (
              <a href={`/collections/${start.slug}`} target="_blank" rel="noreferrer" className={adButton()}>
                <ExternalLink aria-hidden />
                View in shop
              </a>
            ) : null}
            <Menu
              label="More actions"
              items={[
                {
                  label: "Delete",
                  icon: "delete",
                  tone: "critical",
                  action: deleteCollectionsAction.bind(null, [id]),
                  goTo: "/admin/products/collections",
                  confirm: { title: `Delete ${start.title}?`, text: "The products in it stay in your shop. Links to this collection stop working.", button: "Delete collection", tone: "critical" },
                },
              ]}
            />
          </>
        ) : (
          <Button variant="primary" busy={form.saving} onClick={form.submit}>
            Save
          </Button>
        )
      }
    >
      <SaveBar form={form} label={id ? undefined : "New collection, not saved"} />
      <Columns
        aside={
          <>
            <Card>
              <SwitchField label="Shown in the shop" hint="You can link to it from the menu and the homepage." value={values.is_active} onChange={(is_active) => set({ is_active })} />
            </Card>
            <Card title="Look">
              <div className="grid gap-4">
                <PictureField label="Picture" {...field("picture")} error={errors["picture.url"]} folder="collections" altHint="Read aloud to people who can't see it." />
                <ToneField label="Colour" value={values.tone} onChange={(tone) => set({ tone })} hint="The ground of the header, with or without a picture." />
              </div>
            </Card>
          </>
        }
      >
        <Card>
          <div className="grid gap-4">
            <TextField label="Name" {...field("title")} maxLength={120} placeholder="Gluten-free favourites" autoFocus={!id} />
            <MarkdownField label="Description" {...field("description_md")} rows={4} hint="Shown at the top of the collection. One or two sentences are enough." />
          </div>
        </Card>
        <Card title="Products">
          <div className="grid gap-5">
            <ChoiceField
              labelHidden
              label="How products get in"
              value={values.kind}
              onChange={(kind) => set({ kind, ...(kind === "smart" && !values.rules.length ? { rules: [blankRule()] } : {}), ...(kind === "smart" && values.sort_by === "manual" ? { sort_by: "best_selling" } : {}) })}
              options={[
                { value: "manual", label: "I choose the products" },
                { value: "smart", label: "Products come in by rules", hint: "New products that fit join by themselves." },
              ]}
            />
            <SelectField
              className="sm:max-w-72"
              label="Order in the shop"
              value={values.sort_by}
              onChange={(sort_by) => set({ sort_by })}
              options={COLLECTION_SORTS.map((s) => ({ value: s.value, label: s.value === "manual" ? (smart ? "Recommended" : "My own order") : s.label }))}
            />
            {smart ? (
              <Rules rules={values.rules} mode={values.match_mode} sort={values.sort_by} choices={choices} errors={errors} onRules={(rules) => set({ rules })} onMode={(match_mode) => set({ match_mode })} />
            ) : (
              <PickField label="Products" kind="products" {...field("products")} initial={picked} ordered={values.sort_by === "manual"} button={values.products.length ? "Add or remove" : "Choose products"} empty="No products chosen yet." />
            )}
          </div>
        </Card>
        <SearchListing site={site} path="/collections/" values={values} onChange={set} errors={errors} title={values.title} description={plainText(values.description_md)} savedSlug={id ? start.slug : undefined} live={!!id} />
        {id ? null : (
          <div className="flex justify-end">
            <Button variant="primary" size="lg" busy={form.saving} onClick={form.submit}>
              Save collection
            </Button>
          </div>
        )}
      </Columns>
    </Page>
  );
}

function Rules({
  rules,
  mode,
  sort,
  choices,
  errors,
  onRules,
  onMode,
}: {
  rules: CollectionRule[];
  mode: "all" | "any";
  sort: string;
  choices: Choices;
  errors: Record<string, string>;
  onRules: (rules: CollectionRule[]) => void;
  onMode: (mode: "all" | "any") => void;
}) {
  const lists: Partial<Record<RuleField, string[]>> = { tag: choices.tags, vendor: choices.vendors, type: choices.types, dietary: choices.dietary };
  const change = (i: number, patch: Partial<CollectionRule>) => onRules(rules.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  return (
    <div className="grid gap-4">
      {rules.length > 1 ? (
        <ChoiceField
          inline
          label="A product joins when it fits"
          value={mode}
          onChange={onMode}
          options={[
            { value: "all", label: "all rules" },
            { value: "any", label: "at least one rule" },
          ]}
        />
      ) : null}
      <div>
        <ul className="grid gap-2 max-sm:gap-4">
          {rules.map((rule, i) => {
            const def = RULE_FIELDS.find((f) => f.value === rule.field)!;
            const error = errors[`rules.${i}.value`];
            const words = lists[rule.field];
            return (
              // Rules have no name of their own; only their values change.
              <li key={i} className="flex items-start gap-1">
                <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,6fr)]">
                  <SelectField labelHidden label={`Rule ${i + 1}: what to look at`} value={rule.field} onChange={(v) => onRules(rules.map((r, n) => (n === i ? blankRule(v as RuleField) : r)))} options={RULE_FIELDS.map((f) => ({ value: f.value, label: f.label }))} />
                  <SelectField labelHidden label={`Rule ${i + 1}: how to compare`} value={rule.op} onChange={(v) => change(i, { op: v as RuleOp })} options={def.ops.map((o) => ({ value: o, label: OP_LABELS[o] }))} />
                  <div className="max-sm:col-span-2">
                    {def.input === "none" ? null : def.input === "category" ? (
                      <SelectField
                        labelHidden
                        label={`Rule ${i + 1}: category`}
                        value={rule.value}
                        onChange={(value) => change(i, { value })}
                        error={error}
                        options={[{ value: "", label: "Choose …" }, ...choices.categories.map((c) => ({ value: c.id, label: c.parent ? `${c.parent} › ${c.name}` : c.name }))]}
                      />
                    ) : (
                      <>
                        <TextField
                          labelHidden
                          label={`Rule ${i + 1}: value`}
                          value={rule.value}
                          onChange={(value) => change(i, { value })}
                          error={error}
                          inputMode={def.input === "number" ? "decimal" : undefined}
                          suffix={rule.field === "discount" ? "%" : rule.field === "new" ? "days" : undefined}
                          prefix={rule.field === "price" ? "₹" : undefined}
                          list={words?.length ? `rule-${rule.field}` : undefined}
                          maxLength={120}
                        />
                      </>
                    )}
                  </div>
                </div>
                <IconButton label={`Remove rule ${i + 1}`} disabled={rules.length === 1} onClick={() => onRules(rules.filter((_, n) => n !== i))} className="mt-0.5">
                  <X aria-hidden className="size-4" />
                </IconButton>
              </li>
            );
          })}
        </ul>
        {Object.entries(lists).map(([field, words]) =>
          words?.length ? (
            <datalist key={field} id={`rule-${field}`}>
              {words.map((w) => (
                <option key={w} value={w} />
              ))}
            </datalist>
          ) : null,
        )}
        {errors.rules ? <p className="mt-1 text-ad-bad-ink">{errors.rules}</p> : null}
        {rules.length < 30 ? (
          <Button className="mt-2" onClick={() => onRules([...rules, blankRule()])}>
            <Plus aria-hidden />
            Add a rule
          </Button>
        ) : null}
      </div>
      <Matches rules={rules} mode={mode} sort={sort} />
    </div>
  );
}

type Found = { total: number; items: { id: string; title: string; image: string | null; price: number }[] };

/** What the rules find right now. */
function Matches({ rules, mode, sort }: { rules: CollectionRule[]; mode: "all" | "any"; sort: string }) {
  const ready = rules.filter((r) => !ruleProblem(r));
  const key = ready.length ? new URLSearchParams({ rules: JSON.stringify(ready), mode, sort }).toString() : "";
  const [state, setState] = useState<{ key: string; found: Found | null }>({ key: "", found: null });
  useEffect(() => {
    if (!key) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/admin/collections/match?${key}`, { signal: stop.signal, cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<Found>) : null))
        .then(
          (found) => setState({ key, found }),
          () => undefined,
        );
    }, 300);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [key]);
  if (!key) return <p className="rounded-lg bg-ad-fill px-3 py-2.5 text-ad-sub">Fill in a rule to see which products fit.</p>;
  const busy = state.key !== key;
  const { found } = state;
  return (
    <div className={cn("rounded-lg bg-ad-fill p-3", busy && "opacity-60")}>
      <p aria-live="polite" className="flex items-center gap-2 font-medium">
        {busy ? <Spinner className="size-3.5" /> : null}
        {found ? (found.total ? `${pluralize(found.total, "product")} ${found.total === 1 ? "fits" : "fit"} now` : "No product fits yet") : busy ? "Looking …" : "Could not check the rules."}
      </p>
      {found?.items.length ? (
        <ul className="mt-2 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
          {found.items.map((p) => (
            <li key={p.id} className="flex min-w-0 items-center gap-2">
              <Thumb url={p.image} name={p.title} size="sm" />
              <span className="min-w-0 flex-1 truncate">{p.title}</span>
              <span className="shrink-0 text-ad-sub tabular-nums">{formatINR(p.price)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {found && found.total > found.items.length ? <p className="mt-2 text-ad-sub">and {found.total - found.items.length} more</p> : null}
    </div>
  );
}
