"use client";

import { useState } from "react";
import { slugify } from "@/lib/validation/common";
import { Button } from "./button";
import { TextareaField, TextField } from "./fields";
import { Card } from "./page";

export type SearchFields = { slug: string; seo_title: string; seo_description: string };

/** How a page looks in Google, with its title, description and web address to change. */
export function SearchListing({
  site,
  path,
  values,
  onChange,
  errors,
  title,
  description,
  savedSlug,
  live,
  fixedSlug,
}: {
  /** Name and address of the shop. */
  site: { name: string; url: string };
  /** What comes before the web address, like "/products/". */
  path: string;
  values: SearchFields;
  onChange: (patch: Partial<SearchFields>) => void;
  errors: Record<string, string>;
  /** Used while nothing else is written. */
  title: string;
  description: string;
  /** The saved address: a change is explained, because people may have the old link. */
  savedSlug?: string;
  live?: boolean;
  /** The address can't be changed (policy pages). */
  fixedSlug?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const invalid = ["slug", "seo_title", "seo_description"].some((k) => errors[k]);
  const [was, setWas] = useState(false);
  if (invalid !== was) {
    setWas(invalid);
    if (invalid) setEditing(true);
  }
  const slug = values.slug || slugify(title);
  const shownTitle = values.seo_title.trim() || title.trim();
  const shownText = values.seo_description.trim() || description.trim();
  const host = site.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const moved = !!savedSlug && !!values.slug && values.slug !== savedSlug;
  return (
    <Card
      title="Google and shared links"
      actions={
        <Button variant="link" onClick={() => setEditing((v) => !v)}>
          {editing ? "Close" : "Edit"}
        </Button>
      }
    >
      {shownTitle ? (
        <div className="min-w-0">
          <p className="truncate text-ad-text">{site.name}</p>
          <p className="truncate text-xs text-ad-sub">
            {host}
            {path.split("/").filter(Boolean).map((p) => ` › ${p}`)}
            {slug ? ` › ${slug}` : ""}
          </p>
          <p className="mt-1 text-[1.05rem]/6 text-[#1a0dab]">{shownTitle.length > 62 ? `${shownTitle.slice(0, 60)} …` : shownTitle}</p>
          <p className="mt-0.5 text-ad-sub">{shownText ? (shownText.length > 160 ? `${shownText.slice(0, 157)} …` : shownText) : "Add a short description: it shows here."}</p>
        </div>
      ) : (
        <p className="text-ad-sub">Enter a name to see how this page will look in Google.</p>
      )}
      {editing ? (
        <div className="mt-4 grid gap-4 border-t border-ad-line pt-4">
          <TextField label="Title" value={values.seo_title} onChange={(seo_title) => onChange({ seo_title })} error={errors.seo_title} placeholder={title} counter={60} maxLength={160} />
          <TextareaField label="Description" value={values.seo_description} onChange={(seo_description) => onChange({ seo_description })} error={errors.seo_description} placeholder={description} counter={155} maxLength={300} rows={3} />
          {fixedSlug ? null : (
            <TextField
              label="Web address"
              value={values.slug}
              onChange={(v) => onChange({ slug: v.toLowerCase().replace(/\s+/g, "-") })}
              onBlur={() => values.slug && onChange({ slug: slugify(values.slug) })}
              error={errors.slug}
              placeholder={slugify(title)}
              spellCheck={false}
              hint={moved && live ? `Links to the old address will lead to the new one: ${host}${path}${values.slug}` : `${host}${path}${slug || "…"}`}
            />
          )}
        </div>
      ) : null}
    </Card>
  );
}
