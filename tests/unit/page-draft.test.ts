import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { blankPage, indiaDay, isFixedPage, pageToDraft, pastedLines, readPage, type PageDraft, type PageKind } from "@/lib/cms/page-draft";
import { toFieldErrors } from "@/lib/validation/common";

const now = new Date("2027-01-10T20:00:00Z"); // 11 January in India
const read = (kind: PageKind, patch: Partial<PageDraft>, was: string | null = null) => readPage({ ...blankPage(kind), title: "Our farmers", body: "Text", ...patch }, { now, was });
const errorsOf = (run: () => unknown) => {
  try {
    run();
    return {};
  } catch (e) {
    if (e instanceof ZodError) return toFieldErrors(e);
    throw e;
  }
};

describe("the form for pages", () => {
  it("makes an address from the title", () => {
    expect(read("page", {}).slug).toBe("our-farmers");
    expect(read("page", { slug: "farmers" }).slug).toBe("farmers");
  });

  it("asks for a text only when the page is shown", () => {
    expect(errorsOf(() => read("page", { body: " " }))).toEqual({ body: "Write something, or keep it hidden" });
    expect(errorsOf(() => read("page", { body: " ", live: false }))).toEqual({});
    expect(Object.keys(errorsOf(() => read("page", { title: "", body: "" }))).sort()).toEqual(["body", "title"]);
    expect(errorsOf(() => read("page", { picture: { url: "javascript:alert(1)", alt: "" } }))).toEqual({ "picture.url": "Choose the picture again" });
  });

  it("keeps only complete lines of a recipe", () => {
    const r = read("recipe", { serves: 2, cook: 10, ingredients: [{ text: " 1 cup rice ", product_id: "" }, { text: "", product_id: "" }], steps: [{ text: "Cook it." }, { text: " " }] });
    expect(r.data).toEqual({ serves: 2, prep_minutes: 0, cook_minutes: 10, ingredients: [{ text: "1 cup rice", product_id: "" }], steps: ["Cook it."], tip: "" });
    expect(Object.keys(errorsOf(() => read("recipe", { serves: null }))).sort()).toEqual(["ingredients", "serves", "steps"]);
  });

  it("takes the day in India, and keeps the time on the same day", () => {
    expect(indiaDay("2027-01-10T20:00:00Z")).toBe("2027-01-11");
    expect(read("post", {}).published_at).toBeNull();
    expect(read("post", { day: "2027-01-11" }).published_at).toBe(now.toISOString());
    expect(read("post", { day: "2027-01-20" }).published_at).toBe("2027-01-19T18:30:00.000Z");
    expect(read("post", { day: "2026-12-08" }, "2026-12-08T10:11:12.000Z").published_at).toBe("2026-12-08T10:11:12.000Z");
    expect(read("page", { day: "2027-01-20" }).published_at).toBeNull();
  });

  it("comes back from the database the way it was typed", () => {
    const typed: PageDraft = { ...blankPage("recipe"), title: "Lemon rice", slug: "lemon-rice", excerpt: "Quick.", tags: ["Quick"], serves: 3, prep: 5, cook: 10, ingredients: [{ text: "2 cups rice", product_id: "" }], steps: [{ text: "Mix." }], tip: "Rest it.", picture: { url: "/media/a.webp", alt: "Rice" } };
    const row = readPage(typed, { now, was: null });
    expect(pageToDraft(row as never, { live: true, later: false, shownSince: null })).toEqual(typed);
  });

  it("protects the pages the shop links to", () => {
    expect(isFixedPage("policy", "terms")).toBe(true);
    expect(isFixedPage("page", "about")).toBe(true);
    expect(isFixedPage("page", "terms")).toBe(false);
  });

  it("splits a pasted list into lines", () => {
    expect(pastedLines("- 2 cups rice\n• 1 lemon\n\n3. Salt\n1/4 tsp turmeric")).toEqual(["2 cups rice", "1 lemon", "Salt", "1/4 tsp turmeric"]);
    expect(pastedLines("one line")).toBeNull();
  });
});
