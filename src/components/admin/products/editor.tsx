"use client";

import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteProductsAction, duplicateProductAction, saveProductAction, setProductStatusAction } from "@/app/admin/_actions/products";
import type { PickItem } from "@/lib/admin/pick-types";
import type { LoadedProduct, ProductChoices } from "@/lib/admin/products";
import type { ProductDraft } from "@/lib/products/draft";
import { packTitle, pickedTexts } from "@/lib/products/packs";
import { cn, plainText, pluralize } from "@/lib/utils";
import { useAction } from "../ui/action-button";
import { ProductBadge } from "../ui/badge";
import { adButton, Button, LinkButton, TextLink } from "../ui/button";
import { CheckField, SelectField, TagField, TextareaField, TextField } from "../ui/fields";
import { SaveBar, useAdminForm } from "../ui/form";
import { MarkdownField } from "../ui/markdown-field";
import { Menu } from "../ui/menu";
import { Modal } from "../ui/modal";
import { Card, Columns, Page } from "../ui/page";
import { PickField } from "../ui/picker";
import { SearchListing } from "../ui/search-listing";
import { FactCards } from "./facts";
import { PacksCards } from "./packs";
import { PicturesCard } from "./pictures";

const STATUS_HINTS = { published: "Customers can find and buy it.", draft: "Only staff can see it.", archived: "Hidden. Kept so you can look it up." } as const;

export function ProductEditor({
  product,
  start,
  choices,
  site,
  canStock,
  pairs,
  around,
}: {
  /** Null for a new product. */
  product: Pick<LoadedProduct, "id" | "demo" | "waiting" | "sold" | "publishedAt"> | null;
  start: ProductDraft;
  choices: ProductChoices;
  site: { name: string; url: string };
  canStock: boolean;
  pairs: PickItem[];
  around?: { before: { href: string; title: string } | null; after: { href: string; title: string } | null };
}) {
  const router = useRouter();
  const [copying, setCopying] = useState(false);
  const form = useAdminForm({
    initial: start,
    isNew: !product,
    together: [["options", "packs", "pictures"]],
    save: (values: ProductDraft) => saveProductAction(product?.id ?? null, values),
    onSaved: (data) => {
      if (!product && data) router.replace(`/admin/products/${data.id}`);
    },
  });
  const { values, set, field, errors } = form;
  const packs = values.packs.map((p, i) => ({ key: p.key, label: packTitle(pickedTexts(values.options, p.picks)) || `pack ${i + 1}` }));
  const byHand = choices.collections.filter((c) => c.kind === "manual");
  const byRule = choices.collections.filter((c) => c.kind === "smart").map((c) => c.id);
  const shopPath = `/products/${start.slug}`;
  const viewHref = start.status === "published" ? shopPath : `/api/preview?path=${encodeURIComponent(shopPath)}`;

  return (
    <Page
      title={product ? start.title : "Add product"}
      back={{ href: "/admin/products", label: "products" }}
      badges={product ? <ProductBadge status={start.status} /> : undefined}
      subtitle={product?.demo ? "Example product that came with the shop" : undefined}
      actions={
        product ? (
          <>
            <a href={viewHref} target="_blank" rel="noreferrer" className={adButton()}>
              <ExternalLink aria-hidden />
              {start.status === "published" ? "View in shop" : "Preview"}
            </a>
            <Menu
              label="More actions"
              items={[
                { label: "Copy this product", icon: "copy", onSelect: () => setCopying(true) },
                start.status === "archived"
                  ? { label: "Bring back as draft", icon: "archive", action: setProductStatusAction.bind(null, "draft", [product.id]) }
                  : { label: "Archive", hint: "Hides it, keeps everything", icon: "archive", action: setProductStatusAction.bind(null, "archived", [product.id]) },
                {
                  label: "Delete",
                  icon: "delete",
                  tone: "critical",
                  line: true,
                  action: deleteProductsAction.bind(null, [product.id]),
                  goTo: "/admin/products",
                  confirm: { title: `Delete ${start.title}?`, text: "The product, its packs and its stock history are deleted for good. Orders keep what was bought. To only hide it, archive it instead.", button: "Delete product", tone: "critical" },
                },
              ]}
            />
            {around ? (
              <span className="flex">
                <Step to={around.before} label="Product before" icon="before" />
                <Step to={around.after} label="Product after" icon="after" />
              </span>
            ) : null}
          </>
        ) : (
          <Button variant="primary" busy={form.saving} onClick={form.submit}>
            Save
          </Button>
        )
      }
    >
      <SaveBar form={form} label={product ? undefined : "New product, not saved"} />
      <Columns
        aside={
          <>
            <Card title="Status">
              <SelectField
                labelHidden
                label="Status"
                {...field("status")}
                onChange={(v) => set({ status: v as ProductDraft["status"] })}
                options={[
                  { value: "published", label: "Active" },
                  { value: "draft", label: "Draft" },
                  { value: "archived", label: "Archived" },
                ]}
                hint={STATUS_HINTS[values.status]}
              />
            </Card>
            {product ? (
              <Card title="Last 90 days">
                <p className="text-ad-sub">{product.sold.packs ? `${pluralize(product.sold.packs, "pack")} sold in ${pluralize(product.sold.orders, "order")}.` : "Nothing sold yet."}</p>
                {product.waiting ? (
                  <p className="mt-2">
                    <TextLink href="/admin/products/inventory?view=waiting">{pluralize(product.waiting, "person", "people")} waiting</TextLink> for it to come back.
                  </p>
                ) : null}
              </Card>
            ) : null}
            <Card title="Where it belongs">
              <div className="grid gap-4">
                <SelectField
                  label="Category"
                  {...field("category_id")}
                  options={[{ value: "", label: "Not in a category" }, ...choices.categories.map((c) => ({ value: c.id, label: c.parent ? `${c.parent} › ${c.name}` : c.name }))]}
                  hint={values.category_id ? undefined : "Without one, people find it only by searching."}
                />
                <TextField label="Brand or farm" {...field("vendor")} list="vendors" maxLength={120} />
                <TextField label="Product type" {...field("product_type")} list="types" maxLength={80} hint="For your own lists and rules" />
                <datalist id="vendors">
                  {choices.vendors.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
                <datalist id="types">
                  {choices.types.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
                <TagField label="Tags" {...field("tags")} suggestions={choices.tags} />
                {byHand.length || values.collections.length ? <PickField label="Collections" kind="collections" {...field("collections")} hide={byRule} button="Choose" /> : null}
                <CheckField label="Featured" hint="Comes first in recommended lists." value={values.is_featured} onChange={(is_featured) => set({ is_featured })} />
                <CheckField label="Fresh product" hint="Shows a Fresh label, and has its own delivery and return rules." value={values.is_perishable} onChange={(is_perishable) => set({ is_perishable })} />
              </div>
            </Card>
            <Card title="Goes well with">
              <PickField label={<span className="text-ad-sub">Shown on the product page</span>} kind="products" {...field("pairs_with")} initial={pairs} ordered hide={product ? [product.id] : []} max={20} />
            </Card>
          </>
        }
      >
        <Card>
          <div className="grid gap-4">
            <TextField label="Name" {...field("title")} maxLength={160} placeholder="Turmeric powder" autoFocus={!product} />
            <TextareaField label="In one sentence" {...field("short_description")} rows={2} maxLength={400} counter={160} hint="Shown in lists and at the top of the product page." />
            <MarkdownField label="Description" {...field("description_md")} rows={7} pictures="products" />
          </div>
        </Card>
        <PicturesCard pictures={values.pictures} onChange={(update) => set((now) => ({ pictures: update(now.pictures) }))} packs={packs} title={values.title} error={errors.pictures} />
        <PacksCards options={values.options} packs={values.packs} onChange={set} errors={errors} gst={values.gst_rate} canStock={canStock} />
        <FactCards values={values} set={set} errors={errors} choices={choices} />
        <SearchListing
          site={site}
          path="/products/"
          values={values}
          onChange={set}
          errors={errors}
          title={values.title}
          description={values.short_description || plainText(values.description_md).slice(0, 200)}
          savedSlug={product ? start.slug : undefined}
          live={!!product?.publishedAt}
        />
        {product ? null : (
          <div className="flex justify-end">
            <Button variant="primary" size="lg" busy={form.saving} onClick={form.submit}>
              Save product
            </Button>
          </div>
        )}
      </Columns>
      {product && copying ? <CopyProduct id={product.id} title={start.title} onClose={() => setCopying(false)} /> : null}
    </Page>
  );
}

function Step({ to, label, icon }: { to: { href: string; title: string } | null; label: string; icon: "before" | "after" }) {
  const Icon = icon === "before" ? ChevronLeft : ChevronRight;
  if (!to) {
    return (
      <span className={cn(adButton({ variant: "quiet", size: "icon" }), "opacity-35")} aria-hidden>
        <Icon />
      </span>
    );
  }
  return (
    <LinkButton href={to.href} variant="quiet" size="icon" aria-label={`${label}: ${to.title}`} title={to.title}>
      <Icon aria-hidden />
    </LinkButton>
  );
}

function CopyProduct({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [name, setName] = useState(`${title} (copy)`);
  const [pictures, setPictures] = useState(true);
  return (
    <Modal
      open
      onClose={onClose}
      title="Copy this product"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={name.trim().length < 2}
            onClick={() =>
              run(
                () => duplicateProductAction(id, name, pictures),
                (answer) => {
                  if (!answer.ok) return;
                  onClose();
                  router.push(`/admin/products/${(answer.data as { id: string }).id}`);
                },
              )
            }
          >
            Copy
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <TextField label="Name of the copy" value={name} onChange={setName} maxLength={160} autoFocus />
        <CheckField label="Copy the pictures too" value={pictures} onChange={setPictures} />
        <p className="text-ad-sub">The copy starts as a draft without stock. It gets its own web address and SKUs.</p>
      </div>
    </Modal>
  );
}
