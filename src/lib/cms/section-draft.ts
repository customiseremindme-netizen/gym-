import { isTone } from "@/lib/design/tones";
import { linkSchema } from "@/lib/validation/common";
import { ICON_NAMES, sectionInfo, SECTION_TYPES, type FieldDef, type IconName, type SectionType } from "./sections";

/**
 * What the homepage editor works with: the sections as they are being typed.
 * A draft may be unfinished; `sectionProblems` says what is missing before
 * visitors may see it.
 */
export type SectionDraft = { key: string; type: SectionType; visible: boolean; content: Content };
export type Content = Record<string, unknown>;

export const MAX_SECTIONS = 30;
const MAX_LINK = 500;
const MAX_ALT = 160;
const MAX_LINK_TEXT = 40;

const isObject = (v: unknown): v is Content => !!v && typeof v === "object" && !Array.isArray(v);
const clip = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Whether a field counts at the moment (some depend on the answer to another one). */
export const inUse = (field: FieldDef, content: Content) => !field.when || field.when.is.includes(String(content[field.when.field]));

function cleanFields(fields: readonly FieldDef[], raw: Content): Content {
  const out: Content = {};
  for (const f of fields) {
    const v = raw[f.name];
    switch (f.type) {
      case "text":
      case "textarea":
      case "markdown":
        out[f.name] = clip(v, f.max);
        break;
      case "image":
        out[f.name] = clip(v, MAX_LINK).trim();
        out[f.alt] = clip(raw[f.alt], MAX_ALT);
        break;
      case "link": {
        const link = isObject(v) ? v : {};
        out[f.name] = { label: clip(link.label, MAX_LINK_TEXT), href: clip(link.href, MAX_LINK).trim() };
        break;
      }
      case "target":
        out[f.name] = clip(v, MAX_LINK).trim();
        break;
      case "icon":
        out[f.name] = ICON_NAMES.includes(v as IconName) ? v : ICON_NAMES[0];
        break;
      case "switch":
        out[f.name] = v === true;
        break;
      case "number":
        out[f.name] = typeof v === "number" && Number.isFinite(v) ? Math.min(f.max, Math.max(f.min, Math.round(v))) : f.min;
        break;
      case "select":
        out[f.name] = f.options.some((o) => o.value === v) ? v : f.options[0]!.value;
        break;
      case "tone":
        out[f.name] = typeof v === "string" && isTone(v) ? v : "leaf";
        break;
      case "products":
      case "categories":
        out[f.name] = Array.isArray(v) ? [...new Set(v.filter((id): id is string => typeof id === "string" && id.length <= 36))].slice(0, f.max) : [];
        break;
      case "collection":
        out[f.name] = clip(v, 36);
        break;
      case "list":
        out[f.name] = Array.isArray(v) ? v.slice(0, f.max).map((item) => cleanFields(f.fields, isObject(item) ? item : {})) : [];
        break;
    }
  }
  return out;
}

/** Only the fields this kind of section has, within their limits. Unfinished text stays as it is. */
export const cleanContent = (type: SectionType, raw: unknown): Content => cleanFields(sectionInfo(type).fields, isObject(raw) ? raw : {});

const linkProblem = (href: string) => {
  const result = linkSchema.safeParse(href);
  return result.success ? null : result.error.issues[0]!.message;
};

function look(fields: readonly FieldDef[], content: Content, path: string, found: Record<string, string>) {
  for (const f of fields) {
    if (!inUse(f, content)) continue;
    const at = `${path}${f.name}`;
    const v = content[f.name];
    if (f.type === "link") {
      const { label, href } = (isObject(v) ? v : {}) as { label?: string; href?: string };
      if (label?.trim() && !href) found[`${at}.href`] = "Choose where it leads";
      if (href && !label?.trim()) found[`${at}.label`] = "Enter the text";
      if (href && linkProblem(href)) found[`${at}.href`] = linkProblem(href)!;
    } else if (f.type === "target") {
      const problem = typeof v === "string" && v ? linkProblem(v) : "Choose where it leads";
      if (problem) found[at] = problem;
    } else if (f.type === "number") {
      if (typeof v !== "number" || !Number.isInteger(v) || v < f.min || v > f.max) found[at] = `Enter a number from ${f.min} to ${f.max}`;
    } else if (f.type === "list") {
      const items = Array.isArray(v) ? (v as Content[]) : [];
      if (f.required && items.length === 0) found[at] = f.required;
      items.forEach((item, i) => look(f.fields, item, `${at}.${i}.`, found));
    } else if (f.required && (typeof v === "string" ? !v.trim() : Array.isArray(v) ? v.length === 0 : !v)) {
      found[at] = f.required;
    }
  }
}

/** What has to be finished before visitors may see this section, by field ("tiles.0.heading"). Hidden sections can wait. */
export function sectionProblems(section: Pick<SectionDraft, "type" | "visible" | "content">): Record<string, string> {
  const found: Record<string, string> = {};
  if (section.visible) look(sectionInfo(section.type).fields, section.content, "", found);
  return found;
}

/** The section's own words, to tell two sections of one kind apart. */
export function sectionWords({ type, content }: Pick<SectionDraft, "type" | "content">): string {
  const own = [content.headline, content.heading].find((v): v is string => typeof v === "string" && !!v.trim());
  if (own) return own;
  for (const f of sectionInfo(type).fields) {
    if (f.type !== "list") continue;
    const names = ((content[f.name] as Content[] | undefined) ?? []).map((item) => String(item[f.itemTitle] ?? "").trim()).filter(Boolean);
    if (names.length) return names.join(", ");
  }
  return "";
}

/** A new section with its starting text, and a name no other section has. */
export function newSection(type: SectionType, taken: readonly string[]): SectionDraft {
  const base = type.replaceAll("_", "-");
  let n = 1;
  while (taken.includes(n === 1 ? base : `${base}-${n}`)) n++;
  const start = SECTION_TYPES[type].schema.parse({}) as Content;
  return { key: n === 1 ? base : `${base}-${n}`, type, visible: true, content: cleanContent(type, start) };
}

/** An empty entry for a list inside a section. */
export const newItem = (fields: readonly FieldDef[]): Content => cleanFields(fields, {});

/** Every address inside the shop that the sections lead to. */
export function linksIn(sections: readonly { content: unknown }[]): string[] {
  const found = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (isObject(v)) {
      for (const [key, value] of Object.entries(v)) {
        if (key === "href" && typeof value === "string" && value.startsWith("/")) found.add(value);
        else walk(value);
      }
    }
  };
  sections.forEach((s) => walk(s.content));
  return [...found];
}
