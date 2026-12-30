"use client";

import { saveSettingsAction } from "@/app/admin/_actions/settings";
import { Icon } from "@/components/ui/icon";
import { ICON_LABELS, ICON_NAMES, type IconName } from "@/lib/cms/sections";
import { fillTokens, type StoreToken } from "@/lib/cms/tokens";
import type { AllSettings } from "@/lib/settings/schema";
import { StoreWords } from "../content/store-words";
import { TextLink } from "../ui/button";
import { SwitchField, TextField } from "../ui/fields";
import { RowList } from "../ui/fold";
import { SaveBar, useAdminForm } from "../ui/form";
import { IconField } from "../ui/looks";
import { MarkdownField } from "../ui/markdown-field";
import { Card, Columns } from "../ui/page";
import { Popover } from "../ui/popover";

type Values = AllSettings["product_page"];

const asIcon = (name: string): IconName => (ICON_NAMES.includes(name as IconName) ? (name as IconName) : "leaf");

/** What every product page shows besides the product itself. */
export function ProductPageSettings({ initial, words }: { initial: Values; words: Record<StoreToken, string> }) {
  const form = useAdminForm<Values>({ initial, save: (values) => saveSettingsAction({ product_page: values }, "Product page") });
  const { values: d, set, field, errors } = form;
  const fill = (text: string) => fillTokens(text, words);
  return (
    <>
      <SaveBar form={form} />
      <Columns
        aside={
          <Card title="How the points look" hint="Under the price on every product page. The first two are in the basket too.">
            {d.points.some((p) => p.text.trim()) ? (
              <ul className="grid gap-2.5">
                {d.points
                  .filter((p) => p.text.trim())
                  .map((p, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <Icon name={p.icon} className="mt-0.5 size-4.5 shrink-0 text-leaf" />
                      <span className="min-w-0 break-words">{fill(p.text)}</span>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="text-ad-sub">Nothing yet.</p>
            )}
          </Card>
        }
      >
        <Card title="Beside the price">
          <div className="grid gap-5">
            <SwitchField label="Price per kilo or litre" hint="Lets people compare packs: ₹240 / kg. It comes from the contents of each pack." value={d.show_unit_price} onChange={(show_unit_price) => set({ show_unit_price })} />
            <SwitchField
              label="Batch and best-before date"
              hint={
                <>
                  Shows the batch that is sold now, from <TextLink href="/admin/products/inventory">Inventory</TextLink>.
                </>
              }
              value={d.show_batch}
              onChange={(show_batch) => set({ show_batch })}
            />
            <RowList
              label="Short points"
              hint="Facts that answer the last question before buying. Promise only what you always do."
              rows={d.points}
              onChange={(points) => set({ points })}
              blank={() => ({ icon: "truck", text: "" })}
              addLabel="Add point"
              removeLabel={(p) => `Remove ${p.text || "this point"}`}
              max={4}
              grid="grid-cols-[2.75rem_minmax(0,1fr)] md:grid-cols-[2.25rem_minmax(0,1fr)]"
              movable
            >
              {(p, change, i) => (
                <>
                  <Popover
                    align="start"
                    className="w-72 p-3"
                    trigger={(props) => (
                      <button type="button" {...props} aria-label={`Icon of point ${i + 1}: ${ICON_LABELS[asIcon(p.icon)]}`} title="Choose an icon" className="grid h-10 w-full place-items-center rounded-lg border border-ad-edge bg-white hover:bg-ad-hover md:h-8.5">
                        <Icon name={p.icon} className="size-4.5" />
                      </button>
                    )}
                  >
                    {() => <IconField label="Icon" value={asIcon(p.icon)} onChange={(icon) => change({ icon })} />}
                  </Popover>
                  <TextField label={`Point ${i + 1}`} labelHidden value={p.text} onChange={(text) => change({ text })} maxLength={80} placeholder="Cash on delivery in most areas" error={errors[`points.${i}.text`]} />
                </>
              )}
            </RowList>
          </div>
        </Card>
        <Card title="Delivery and returns">
          <MarkdownField label="Text" {...field("delivery_returns_md")} rows={8} fill={fill} hint="Opens under the points. Leave it empty to show nothing." />
        </Card>
        <StoreWords words={words} />
      </Columns>
    </>
  );
}
