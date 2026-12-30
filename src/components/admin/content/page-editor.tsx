"use client";

import { ExternalLink, Link2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ClipboardEvent } from "react";
import { deletePagesAction, discardPageAction, savePageAction, showPagesAction } from "@/app/admin/_actions/content";
import { publicPathFor } from "@/lib/admin/content-paths";
import type { LoadedPage } from "@/lib/admin/content";
import type { PickItem } from "@/lib/admin/pick-types";
import { areaOf, KIND_WORDS, PAGE_AREAS, pastedLines, type Ingredient, type PageDraft } from "@/lib/cms/page-draft";
import { fillTokens, STORE_TOKENS, type StoreToken } from "@/lib/cms/tokens";
import { ActionButton } from "../ui/action-button";
import { adButton, Button } from "../ui/button";
import { CopySign } from "../ui/copy";
import { CheckField, ChoiceField, NumberField, SelectField, TagField, TextareaField, TextField } from "../ui/fields";
import { Fold, RowList } from "../ui/fold";
import { SaveBar, useAdminForm } from "../ui/form";
import { MarkdownField } from "../ui/markdown-field";
import { Menu } from "../ui/menu";
import { Banner, Card, Columns, Page } from "../ui/page";
import { IconButton, PickModal } from "../ui/picker";
import { PictureField } from "../ui/pictures";
import { SearchListing } from "../ui/search-listing";
import { Thumb } from "../ui/thumb";
import { PageBadge } from "./page-badge";

const NAMES = { page: "Add page", policy: "Add policy", recipe: "Add recipe", post: "Add journal post" };

export function PageEditor({
  page,
  start,
  site,
  tags,
  products,
  words,
  canApprove,
  changed,
}: {
  /** Null for a new one. */
  page: Omit<LoadedPage, "draft"> | null;
  start: PageDraft;
  site: { name: string; url: string };
  /** Tags used before. */
  tags: string[];
  /** The products the ingredients link to. */
  products: PickItem[];
  /** What {{store_name}} and the like stand for. */
  words: Record<StoreToken, string>;
  canApprove: boolean;
  /** "Changed 12 Dec by Priya" */
  changed?: string;
}) {
  const router = useRouter();
  const form = useAdminForm({
    initial: start,
    isNew: !page,
    save: (values: PageDraft) => savePageAction(page?.id ?? null, values),
    onSaved: (data) => {
      if (!page && data) router.replace(data.path);
    },
  });
  const { values: d, set, field, errors } = form;
  const area = PAGE_AREAS[areaOf(d.kind)];
  const word = KIND_WORDS[d.kind];
  const recipe = d.kind === "recipe";
  const dated = recipe || d.kind === "post";
  const preview = page ? `/api/preview?path=${encodeURIComponent(publicPathFor(d.kind, start.slug))}` : null;

  return (
    <Page
      title={page ? start.title : NAMES[d.kind]}
      back={{ href: area.path, label: area.title.toLowerCase() }}
      badges={page ? <PageBadge state={page.state} since={page.shownSince} /> : undefined}
      subtitle={changed}
      actions={
        page ? (
          <>
            {page.state === "live" ? (
              <a href={page.path!} target="_blank" rel="noreferrer" className={adButton()}>
                <ExternalLink aria-hidden />
                View in shop
              </a>
            ) : (
              <a href={preview!} target="_blank" rel="noreferrer" className={adButton()}>
                <ExternalLink aria-hidden />
                Preview
              </a>
            )}
            <Menu
              label="More actions"
              items={[
                ...(page.state === "live" ? [] : page.path ? [{ label: "View in shop", icon: "view" as const, href: page.path, newTab: true }] : []),
                { label: "Make a copy", icon: "copy" as const, href: `${area.path}/new?from=${page.id}` },
                ...(page.fixed
                  ? []
                  : [
                      {
                        label: "Delete",
                        icon: "delete" as const,
                        tone: "critical" as const,
                        line: true,
                        action: () => deletePagesAction([page.id]),
                        goTo: area.path,
                        confirm: { title: `Delete ${start.title}?`, text: page.path ? "It disappears from the shop, and links to it stop working. To take it out of the shop for a while, choose Hidden instead." : "This can't be undone.", button: "Delete", tone: "critical" as const },
                      },
                    ]),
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
      <SaveBar form={form} label={page ? undefined : `New ${word}, not saved`} />
      {page?.state === "changed" ? (
        <Banner
          className="mb-4"
          tone="warn"
          title="The shop shows an earlier version"
          action={
            <span className="flex flex-wrap gap-2">
              <ActionButton action={() => showPagesAction(true, [page.id])} disabled={form.dirty}>
                Publish the changes
              </ActionButton>
              <ActionButton
                variant="quiet"
                action={() => discardPageAction(page.id)}
                disabled={form.dirty}
                confirm={{ title: "Go back to the version in the shop?", text: "The changes you kept aside will be lost.", button: "Go back", tone: "critical" }}
              >
                Drop them
              </ActionButton>
            </span>
          }
        >
          Your saved changes are kept aside until you publish them.
        </Banner>
      ) : null}
      {d.kind === "policy" && !start.approved ? (
        <Banner className="mb-4" tone="warn" title="Read this policy before you open the shop">
          It&apos;s a starting text. Change whatever isn&apos;t how you work, then tick &quot;I&apos;ve read it&quot; on this page and save. For legal questions, ask a professional.
        </Banner>
      ) : null}
      <Columns
        aside={
          <>
            {d.kind === "policy" ? (
              <Card title="Approval">
                <CheckField
                  label="I've read it, and it's how we work"
                  {...field("approved")}
                  disabled={!canApprove && !d.approved}
                  hint={errors.approved ? undefined : canApprove ? undefined : "An owner or admin has to approve it."}
                />
              </Card>
            ) : null}
            <Card title="In the shop">
              <div className="grid gap-3.5">
                {page?.fixed ? (
                  <p className="text-ad-sub">The shop links to this page, so it&apos;s always shown.</p>
                ) : (
                  <ChoiceField
                    labelHidden
                    label="In the shop"
                    value={d.live ? "yes" : "no"}
                    onChange={(v) => set({ live: v === "yes" })}
                    options={[
                      { value: "yes", label: "Shown", hint: dated && d.day ? undefined : "As soon as you save." },
                      { value: "no", label: "Hidden", hint: "Only you can see it, with Preview." },
                    ]}
                  />
                )}
                {d.live && dated ? <TextField label="Date" type="date" {...field("day")} hint="Empty means today. With a later day, it waits until then." /> : null}
                {page?.path && d.live ? <CheckField label="Keep my changes aside for now" {...field("later")} hint="The shop goes on showing the version it has." /> : null}
              </div>
            </Card>
            {d.kind === "policy" ? null : (
              <Card title="Picture">
                <PictureField
                  labelHidden
                  label="Picture"
                  value={d.picture}
                  onChange={(picture) => set({ picture })}
                  error={errors["picture.url"]}
                  folder="pages"
                  hint={d.picture.url ? undefined : dated ? "Shown at the top, on cards, and when someone shares the link." : "Optional. Shown at the top of the page."}
                />
              </Card>
            )}
            {dated ? (
              <Card title="Details">
                <div className="grid gap-4">
                  {d.kind === "post" ? <TextField label="Written by" {...field("author")} maxLength={80} placeholder="Optional" /> : null}
                  <TagField label="Tags" {...field("tags")} suggestions={tags} hint={recipe ? "For example Breakfast, Quick or Millets." : "For example Guides or Kitchen."} />
                </div>
              </Card>
            ) : null}
          </>
        }
      >
        <Card>
          <div className="grid gap-4">
            {!page && (d.kind === "page" || d.kind === "policy") ? (
              <SelectField
                className="sm:max-w-80"
                label="Kind"
                value={d.kind}
                onChange={(kind) => set({ kind: kind as PageDraft["kind"] })}
                options={[
                  { value: "page", label: "Page, like Our farmers" },
                  { value: "policy", label: "Policy, like Allergy information" },
                ]}
              />
            ) : null}
            <TextField label="Title" {...field("title")} maxLength={160} autoFocus={!page} placeholder={{ page: "Our farmers", policy: "Allergy information", recipe: "Lemon rice", post: "How to store rice" }[d.kind]} />
            <TextareaField label="In short" {...field("excerpt")} rows={2} maxLength={400} hint={d.kind === "policy" ? "One or two sentences. Used by Google." : "One or two sentences, shown under the title and in lists."} />
            {recipe ? null : (
              <MarkdownField label="Text" {...field("body")} rows={18} pictures="pages" fill={(t) => fillTokens(t, words)} hint="Use headings for longer texts: they make it easy to find something." />
            )}
          </div>
        </Card>
        {recipe ? <RecipeFields form={{ d, set, field, errors }} products={products} /> : null}
        {recipe ? null : (
          <Fold title="Words that fill themselves in" summary="Your store name, email, address and return times">
            <p className="text-ad-sub">Put these in your text. They always show what is in your settings, so you never have to correct a page when your phone number changes.</p>
            <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {(Object.keys(STORE_TOKENS) as StoreToken[]).map((key) => (
                <li key={key} className="flex min-w-0 items-center gap-1">
                  <span className="min-w-0 flex-1">
                    <code className="block truncate text-xs font-medium">{`{{${key}}}`}</code>
                    <span className="block truncate text-ad-sub">{words[key]}</span>
                  </span>
                  <CopySign text={`{{${key}}}`} label={`Copy {{${key}}}`} />
                </li>
              ))}
            </ul>
          </Fold>
        )}
        <SearchListing
          site={site}
          path={publicPathFor(d.kind, "x").replace(/x$/, "")}
          values={d}
          onChange={set}
          errors={errors}
          title={d.title}
          description={d.excerpt}
          savedSlug={page ? start.slug : undefined}
          live={!!page?.path}
          fixedSlug={page?.fixed}
        />
        {page ? null : (
          <div className="flex justify-end">
            <Button variant="primary" size="lg" busy={form.saving} onClick={form.submit}>
              Save {word}
            </Button>
          </div>
        )}
      </Columns>
    </Page>
  );
}

type Form = Pick<ReturnType<typeof useAdminForm<PageDraft>>, "set" | "field" | "errors"> & { d: PageDraft };

/** What goes in, and how it's made. */
function RecipeFields({ form: { d, set, field, errors }, products }: { form: Form; products: PickItem[] }) {
  const [known, setKnown] = useState(products);
  const [linking, setLinking] = useState<number | null>(null);
  const line = (i: number, patch: Partial<Ingredient>) => set((now) => ({ ingredients: now.ingredients.map((x, n) => (n === i ? { ...x, ...patch } : x)) }));

  // A list copied from somewhere else becomes one line each.
  const pasteList = (e: ClipboardEvent, put: (rows: string[]) => void) => {
    const rows = pastedLines(e.clipboardData.getData("text"));
    if (!rows) return;
    e.preventDefault();
    put(rows);
  };

  return (
    <>
      <Card title="Time and size">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <NumberField label="Feeds" {...field("serves")} min={1} max={50} suffix="people" />
          <NumberField label="Getting ready" {...field("prep")} min={0} suffix="min" />
          <NumberField label="On the stove" {...field("cook")} min={0} suffix="min" />
        </div>
      </Card>
      <Card>
        <RowList
          label="Ingredients"
          hint="Link the ones you sell: customers can put them all in the basket with one tap. You can paste a whole list."
          error={errors.ingredients}
          rows={d.ingredients}
          onChange={(ingredients) => set({ ingredients })}
          blank={() => ({ text: "", product_id: "" })}
          addLabel="Add an ingredient"
          removeLabel={(row, i) => `Remove ${row.text || `line ${i + 1}`}`}
          grid="sm:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]"
          movable
        >
          {(row, _set, i) => {
            const product = known.find((p) => p.id === row.product_id);
            return (
              <>
                <TextField
                  label={`Ingredient ${i + 1}`}
                  labelHidden
                  value={row.text}
                  onChange={(text) => line(i, { text })}
                  placeholder="2 cups cooked rice"
                  maxLength={200}
                  autoFocus={!row.text && i > 0}
                  onPaste={(e) => pasteList(e, (rows) => set((now) => ({ ingredients: [...now.ingredients.slice(0, i), { ...now.ingredients[i]!, text: rows[0]! }, ...rows.slice(1).map((text) => ({ text, product_id: "" })), ...now.ingredients.slice(i + 1)].slice(0, 40) })))}
                />
                {row.product_id ? (
                  <span className="flex h-10 min-w-0 items-center gap-2 rounded-lg bg-ad-fill pl-1.5 md:h-8">
                    <Thumb url={product?.image} name={product?.title ?? "Product"} size="sm" className="size-7 md:size-6" />
                    <span className="min-w-0 flex-1 truncate">{product?.title ?? "A deleted product"}</span>
                    <IconButton label={`Unlink ${product?.title ?? "the product"}`} onClick={() => line(i, { product_id: "" })}>
                      <X aria-hidden className="size-4" />
                    </IconButton>
                  </span>
                ) : (
                  <Button variant="quiet" className="justify-self-start" onClick={() => setLinking(i)}>
                    <Link2 aria-hidden />
                    Link a product
                  </Button>
                )}
              </>
            );
          }}
        </RowList>
      </Card>
      <Card>
        <RowList
          label="Steps"
          hint="One thing at a time. You can paste a whole list."
          error={errors.steps}
          rows={d.steps}
          onChange={(steps) => set({ steps })}
          blank={() => ({ text: "" })}
          addLabel="Add a step"
          removeLabel={(_row, i) => `Remove step ${i + 1}`}
          max={30}
          grid="grid-cols-[1.25rem_minmax(0,1fr)]"
          movable
        >
          {(row, change, i) => (
            <>
              <span aria-hidden className="pt-2 text-right font-semibold tabular-nums text-ad-sub">
                {i + 1}
              </span>
              <TextareaField
                label={`Step ${i + 1}`}
                labelHidden
                rows={2}
                value={row.text}
                onChange={(text) => change({ text })}
                maxLength={1200}
                onPaste={(e) => pasteList(e, (rows) => set((now) => ({ steps: [...now.steps.slice(0, i), ...rows.map((text) => ({ text })), ...now.steps.slice(i + 1)].slice(0, 30) })))}
              />
            </>
          )}
        </RowList>
        <TextareaField className="mt-5" label="Good to know" {...field("tip")} rows={2} maxLength={600} hint="Optional: a tip that makes it work." />
      </Card>
      <Fold title="More text" summary={d.body.trim() ? `${d.body.trim().slice(0, 90)} …` : "Optional, shown under the steps"}>
        <MarkdownField label="More text" labelHidden {...field("body")} rows={8} pictures="recipes" />
      </Fold>
      {linking !== null ? (
        <PickModal
          open
          kind="products"
          max={1}
          title={`Which product is it? ${d.ingredients[linking]?.text ?? ""}`.trim()}
          onClose={() => setLinking(null)}
          onChoose={([item]) => {
            if (item) {
              setKnown((now) => [...now.filter((k) => k.id !== item.id), item]);
              line(linking, { product_id: item.id });
            }
            setLinking(null);
          }}
        />
      ) : null}
    </>
  );
}
