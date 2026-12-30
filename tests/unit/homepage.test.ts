import { describe, expect, it } from "vitest";
import { cleanContent, linksIn, MAX_SECTIONS, newItem, newSection, sectionProblems, sectionWords } from "@/lib/cms/section-draft";
import { ICON_NAMES, SECTION_TYPES, sectionInfo, type SectionType } from "@/lib/cms/sections";

const types = Object.keys(SECTION_TYPES) as SectionType[];

describe("homepage sections", () => {
  it("gives every new section its own name and content the shop can show", () => {
    const taken: string[] = [];
    for (const type of [...types, ...types]) {
      const section = newSection(type, taken);
      expect(taken).not.toContain(section.key);
      taken.push(section.key);
      expect(section.visible).toBe(true);
      expect(SECTION_TYPES[type].schema.safeParse(section.content).success, type).toBe(true);
    }
    expect(MAX_SECTIONS).toBeGreaterThan(types.length);
  });

  it("keeps only known fields, within their limits", () => {
    const hero = cleanContent("field_hero", { headline: "x".repeat(500), extra: "<script>", primary_cta: "wrong", category_ids: "wrong" });
    expect(hero).not.toHaveProperty("extra");
    expect((hero.headline as string).length).toBeLessThan(500);
    expect(hero.primary_cta).toEqual({ label: "", href: "" });
    expect(hero.category_ids).toEqual([]);
    // Whatever arrives, the result has the same fields as a proper section.
    for (const type of types) {
      for (const junk of [null, undefined, "text", 5, [], { heading: 5, items: [null, "a", { icon: "no-such-icon" }] }]) {
        expect(Object.keys(cleanContent(type, junk)).sort(), type).toEqual(Object.keys(cleanContent(type, {})).sort());
      }
    }
  });

  it("says what an unfinished section still needs, and leaves hidden ones alone", () => {
    const section = newSection("promo_tiles", []);
    const list = sectionInfo(section.type).fields.find((f) => f.type === "list")!;
    const content = { ...section.content, [list.name]: [newItem(list.type === "list" ? list.fields : [])] };
    const problems = sectionProblems({ ...section, content });
    expect(Object.keys(problems).every((path) => path.startsWith(`${list.name}.0.`))).toBe(true);
    expect(Object.keys(problems).length).toBeGreaterThan(0);
    expect(sectionProblems({ ...section, visible: false, content })).toEqual({});
  });

  it("asks for both halves of a link, and refuses unsafe ones", () => {
    const hero = newSection("field_hero", []);
    const link = sectionInfo("field_hero").fields.find((f) => f.type === "link")!.name;
    const at = (label: string, href: string) => sectionProblems({ ...hero, content: { ...hero.content, headline: "Hello", [link]: { label, href } } });
    expect(at("Shop", "")).toHaveProperty(`${link}.href`);
    expect(at("", "/shop")).toHaveProperty(`${link}.label`);
    expect(at("Shop", "javascript:alert(1)")).toHaveProperty(`${link}.href`);
    expect(at("Shop", "//evil.example")).toHaveProperty(`${link}.href`);
    expect(at("Shop", "/shop")).toEqual({});
  });

  it("names a section by its own words", () => {
    expect(sectionWords({ type: "field_hero", content: { headline: "Fresh this week" } })).toBe("Fresh this week");
    expect(sectionWords({ type: "field_hero", content: {} })).toBe("");
  });

  it("finds every link inside the shop, however deep", () => {
    const found = linksIn([
      { content: { primary: { label: "A", href: "/shop" }, tiles: [{ link: { href: "/categories/dals-pulses" } }, { link: { href: "https://example.org" } }] } },
      { content: { items: [{ href: "/shop" }] } },
    ]);
    expect(found).toEqual(["/shop", "/categories/dals-pulses"]);
  });

  it("has a name for every icon", () => {
    expect(new Set(ICON_NAMES).size).toBe(ICON_NAMES.length);
  });
});
