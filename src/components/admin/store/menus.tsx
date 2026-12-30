"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { saveSettingsAction } from "@/app/admin/_actions/settings";
import type { PickItem } from "@/lib/admin/pick-types";
import type { AllSettings } from "@/lib/settings/schema";
import { Button, TextLink } from "../ui/button";
import { Switch, TextareaField, TextField } from "../ui/fields";
import { RowList } from "../ui/fold";
import { SaveBar, useAdminForm } from "../ui/form";
import { LinkField } from "../ui/link-field";
import { Card, Stack } from "../ui/page";
import { IconButton } from "../ui/picker";

type Values = Pick<AllSettings, "announcement" | "navigation" | "footer">;
type NavLink = AllSettings["navigation"]["header"][number];

const TWO = "sm:grid-cols-2";

/** The announcement bar, the menu and the footer: the parts around every page. */
export function Menus({ initial, known, categories }: { initial: Values; known: PickItem[]; categories: string[] }) {
  const form = useAdminForm<Values>({ initial, save: (values) => saveSettingsAction(values, "Menus") });
  const { values, set, errors } = form;
  const { announcement, navigation, footer } = values;
  const nav = (patch: Partial<Values["navigation"]>) => set({ navigation: { ...navigation, ...patch } });
  const column = (i: number, patch: Partial<Values["navigation"]["footer"][number]>) => nav({ footer: navigation.footer.map((c, n) => (n === i ? { ...c, ...patch } : c)) });
  const moveColumn = (from: number, to: number) => {
    const next = [...navigation.footer];
    next.splice(to, 0, ...next.splice(from, 1));
    nav({ footer: next });
  };

  const links = (rows: NavLink[], onChange: (rows: NavLink[]) => void, path: string, max: number, label: string) => (
    <RowList
      label={label}
      rows={rows}
      onChange={onChange}
      blank={() => ({ label: "", href: "" })}
      addLabel="Add link"
      removeLabel={(r) => `Remove ${r.label || "this link"}`}
      max={max}
      heads={["Name", "Leads to"]}
      grid={TWO}
      movable
    >
      {(row, change, i) => (
        <>
          <TextField label={`Name of link ${i + 1}`} labelHidden value={row.label} onChange={(text) => change({ label: text })} maxLength={40} placeholder="Name" error={errors[`${path}.${i}.label`]} />
          <LinkField label={`Where link ${i + 1} leads`} labelHidden value={row.href} onChange={(href) => change({ href })} known={known} error={errors[`${path}.${i}.href`]} />
        </>
      )}
    </RowList>
  );

  return (
    <>
      <SaveBar form={form} />
      <Stack>
        <Card
          title="Announcement bar"
          hint="Short news at the very top of every page, side by side. On phones people swipe through them."
          actions={<Switch label="Show the announcement bar" value={announcement.enabled} onChange={(enabled) => set({ announcement: { ...announcement, enabled } })} />}
        >
          {announcement.enabled ? (
            <RowList
              label="Announcements"
              rows={announcement.messages}
              onChange={(messages) => set({ announcement: { ...announcement, messages } })}
              blank={() => ({ text: "", href: "" })}
              addLabel="Add announcement"
              removeLabel={(r) => `Remove ${r.text || "this announcement"}`}
              max={5}
              heads={["Text", "Leads to (optional)"]}
              grid={TWO}
              movable
            >
              {(row, change, i) => (
                <>
                  <TextField label={`Announcement ${i + 1}`} labelHidden value={row.text} onChange={(text) => change({ text })} maxLength={120} placeholder="Free delivery above ₹499" error={errors[`announcement.messages.${i}.text`]} />
                  <LinkField label={`Where announcement ${i + 1} leads`} labelHidden value={row.href} onChange={(href) => change({ href })} known={known} error={errors[`announcement.messages.${i}.href`]} />
                </>
              )}
            </RowList>
          ) : undefined}
        </Card>

        <Card title="Main menu">
          <div className="grid gap-4">
            <p className="text-ad-sub">
              Your categories are always in the menu: {categories.slice(0, 4).join(", ")}
              {categories.length > 4 ? ` and ${categories.length - 4} more` : ""}. Choose and sort them under <TextLink href="/admin/products/categories">Categories</TextLink>.
            </p>
            {links(navigation.header, (header) => nav({ header }), "navigation.header", 8, "Links beside the categories")}
            {navigation.header.length > 4 ? <p className="text-ad-sub">More than four links leave little room for your categories on a computer.</p> : null}
          </div>
        </Card>

        <Card title="Footer">
          <div className="grid gap-4">
            {navigation.footer.map((c, i) => (
              <section key={i} aria-label={c.title || `Column ${i + 1}`} className="min-w-0 rounded-lg border border-ad-line p-3">
                <div className="mb-3 flex items-end gap-1">
                  <TextField label={`Column ${i + 1}`} value={c.title} onChange={(title) => column(i, { title })} maxLength={40} placeholder="Shop" error={errors[`navigation.footer.${i}.title`]} className="min-w-0 flex-1 sm:max-w-72" />
                  <span className="ml-auto flex pb-0.5">
                    <IconButton label={`Move column ${i + 1} to the front`} disabled={i === 0} onClick={() => moveColumn(i, i - 1)}>
                      <ArrowUp aria-hidden className="size-4" />
                    </IconButton>
                    <IconButton label={`Move column ${i + 1} back`} disabled={i === navigation.footer.length - 1} onClick={() => moveColumn(i, i + 1)}>
                      <ArrowDown aria-hidden className="size-4" />
                    </IconButton>
                    <IconButton label={`Remove column ${i + 1}`} onClick={() => nav({ footer: navigation.footer.filter((_, n) => n !== i) })}>
                      <Trash2 aria-hidden className="size-4" />
                    </IconButton>
                  </span>
                </div>
                {links(c.links, (rows) => column(i, { links: rows }), `navigation.footer.${i}.links`, 10, "Links")}
              </section>
            ))}
            {navigation.footer.length < 4 ? (
              <Button className="justify-self-start" onClick={() => nav({ footer: [...navigation.footer, { title: "", links: [{ label: "", href: "" }] }] })}>
                <Plus aria-hidden />
                Add column
              </Button>
            ) : null}
            <TextareaField label="About your shop" value={footer.blurb} onChange={(blurb) => set({ footer: { ...footer, blurb } })} rows={2} maxLength={300} error={errors["footer.blurb"]} hint="Under your logo. Leave it empty to show your tagline." />
            <TextField label="Last line" value={footer.note} onChange={(note) => set({ footer: { ...footer, note } })} maxLength={300} error={errors["footer.note"]} hint="After the © line, for example who runs the shop." />
          </div>
        </Card>
      </Stack>
    </>
  );
}
