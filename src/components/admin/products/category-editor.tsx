"use client";

import { ExternalLink, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteCategoryAction, saveCategoryAction } from "@/app/admin/_actions/shelves";
import type { CategoryChoice } from "@/lib/admin/products";
import type { CategoryDraft } from "@/lib/products/shelves";
import { patternOf, toneOf } from "@/lib/design/tones";
import { pluralize } from "@/lib/utils";
import { useAction } from "../ui/action-button";
import { Badge } from "../ui/badge";
import { adButton, Button, LinkButton, TextLink } from "../ui/button";
import { CheckField, SelectField, SwitchField, TextareaField, TextField } from "../ui/fields";
import { SaveBar, useAdminForm } from "../ui/form";
import { LookPreview, PatternField, ToneField } from "../ui/looks";
import { Menu } from "../ui/menu";
import { Modal } from "../ui/modal";
import { Card, Columns, Page } from "../ui/page";
import { PictureField } from "../ui/pictures";
import { SearchListing } from "../ui/search-listing";

export type MainCategory = CategoryChoice & { tone: string; pattern: string };

export function CategoryEditor({
  category,
  start,
  mains,
  all,
  site,
}: {
  category: { id: string; products: number; children: { id: string; name: string }[] } | null;
  start: CategoryDraft;
  /** The main categories, for "belongs to". */
  mains: MainCategory[];
  all: CategoryChoice[];
  site: { name: string; url: string };
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const form = useAdminForm({
    initial: start,
    isNew: !category,
    save: (values: CategoryDraft) => saveCategoryAction(category?.id ?? null, values),
    onSaved: (data) => {
      if (!category && data) router.replace(`/admin/products/categories/${data.id}`);
    },
  });
  const { values, set, field, errors } = form;
  const parent = mains.find((m) => m.id === values.parent_id);
  const tone = parent ? toneOf(parent.tone) : values.tone;
  const pattern = parent ? patternOf(parent.pattern) : values.pattern;
  const inside = category?.children ?? [];

  return (
    <Page
      title={category ? start.name : "Add category"}
      back={{ href: "/admin/products/categories", label: "categories" }}
      badges={category && !start.is_active ? <Badge>Hidden</Badge> : undefined}
      actions={
        category ? (
          <>
            {start.is_active ? (
              <a href={`/categories/${start.slug}`} target="_blank" rel="noreferrer" className={adButton()}>
                <ExternalLink aria-hidden />
                View in shop
              </a>
            ) : null}
            <Menu
              label="More actions"
              items={[
                { label: "See its products", icon: "view", href: `/admin/products?category=${category.id}` },
                { label: "Delete", icon: "delete", tone: "critical", line: true, onSelect: () => setDeleting(true) },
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
      <SaveBar form={form} label={category ? undefined : "New category, not saved"} />
      <Columns
        aside={
          <>
            <Card>
              <div className="grid gap-4">
                <SwitchField label="Shown in the shop" value={values.is_active} onChange={(is_active) => set({ is_active })} hint={inside.length && !values.is_active ? "The categories inside it are hidden too." : undefined} />
                {values.is_active ? <CheckField label="In the menu" value={values.show_in_menu} onChange={(show_in_menu) => set({ show_in_menu })} /> : null}
              </div>
            </Card>
            <Card title="Look">
              <div className="grid gap-4">
                <LookPreview title={values.name} sub={values.local_name} tone={tone} pattern={pattern} />
                {parent ? (
                  <p className="text-ad-sub">It wears the colours of {parent.name}.</p>
                ) : (
                  <>
                    <ToneField label="Colour" value={values.tone} onChange={(v) => set({ tone: v })} />
                    <PatternField label="Pattern" tone={values.tone} value={values.pattern} onChange={(v) => set({ pattern: v })} />
                  </>
                )}
              </div>
            </Card>
            {category ? (
              <Card title="Products">
                <TextLink href={`/admin/products?category=${category.id}`}>{pluralize(category.products, "product")}</TextLink>
              </Card>
            ) : null}
          </>
        }
      >
        <Card>
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Name" {...field("name")} maxLength={80} placeholder="Spices" autoFocus={!category} />
              <TextField label="Name in your language" {...field("local_name")} maxLength={80} placeholder="மசாலா" hint="Optional. Shown next to the name." />
            </div>
            <SelectField
              className="sm:max-w-80"
              label="Belongs to"
              {...field("parent_id")}
              disabled={inside.length > 0}
              hint={inside.length ? "It has categories of its own, so it stays a main category." : undefined}
              options={[{ value: "", label: "Nothing: it's a main category" }, ...mains.filter((m) => m.id !== category?.id).map((m) => ({ value: m.id, label: m.name }))]}
            />
            <TextareaField label="Description" {...field("description")} rows={3} maxLength={1000} hint="Shown at the top of the category, and in Google." />
          </div>
        </Card>
        <Card title="Picture">
          <PictureField labelHidden label="Picture" {...field("picture")} error={errors["picture.url"]} folder="categories" wide hint={values.picture.url ? undefined : "Optional. Without one, the category shows its colour and pattern."} />
        </Card>
        {!values.parent_id && category ? (
          <Card
            title="Categories inside"
            actions={
              <LinkButton href={`/admin/products/categories/new?parent=${category.id}`}>
                <Plus aria-hidden />
                Add
              </LinkButton>
            }
          >
            {inside.length ? (
              <ul className="grid gap-1.5">
                {inside.map((c) => (
                  <li key={c.id}>
                    <TextLink href={`/admin/products/categories/${c.id}`}>{c.name}</TextLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ad-sub">For example whole spices, ground spices and blends inside Spices.</p>
            )}
          </Card>
        ) : null}
        <SearchListing site={site} path="/categories/" values={values} onChange={set} errors={errors} title={values.name} description={values.description} savedSlug={category ? start.slug : undefined} live={!!category} />
        {category ? null : (
          <div className="flex justify-end">
            <Button variant="primary" size="lg" busy={form.saving} onClick={form.submit}>
              Save category
            </Button>
          </div>
        )}
      </Columns>
      {category && deleting ? <DeleteCategory id={category.id} name={start.name} products={category.products} inside={inside.length} all={all} onClose={() => setDeleting(false)} /> : null}
    </Page>
  );
}

function DeleteCategory({ id, name, products, inside, all, onClose }: { id: string; name: string; products: number; inside: number; all: CategoryChoice[]; onClose: () => void }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [to, setTo] = useState("");
  if (inside) {
    return (
      <Modal open onClose={onClose} title={`Delete ${name}?`} footer={<Button onClick={onClose}>Close</Button>}>
        It has {pluralize(inside, "category", "categories")} inside. Delete those first, or open them and choose another main category.
      </Modal>
    );
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Delete ${name}?`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="critical"
            busy={busy}
            onClick={() =>
              run(
                () => deleteCategoryAction(id, name, to),
                (answer) => {
                  if (answer.ok) router.push("/admin/products/categories");
                },
              )
            }
          >
            Delete category
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <p>The products in it are not deleted. Old links lead to {to ? "the new category" : "the shop"}.</p>
        {products ? (
          <SelectField
            label={`Move its ${pluralize(products, "product")} to`}
            value={to}
            onChange={setTo}
            options={[{ value: "", label: "No category" }, ...all.filter((c) => c.id !== id).map((c) => ({ value: c.id, label: c.parent ? `${c.parent} › ${c.name}` : c.name }))]}
          />
        ) : null}
      </div>
    </Modal>
  );
}
