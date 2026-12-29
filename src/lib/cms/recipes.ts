import { z } from "zod";

/** The recipe part of a content page (cms_pages.data for kind "recipe"). */
export const recipeSchema = z.object({
  serves: z.number().int().min(1).max(50).catch(2).default(2),
  prep_minutes: z.number().int().min(0).max(2880).catch(0).default(0),
  cook_minutes: z.number().int().min(0).max(1440).catch(0).default(0),
  ingredients: z
    .array(z.object({ text: z.string().trim().min(1).max(200), product_id: z.string().max(36).default("") }))
    .max(40)
    .catch([])
    .default([]),
  steps: z.array(z.string().trim().min(1).max(1200)).max(30).catch([]).default([]),
  tip: z.string().trim().max(600).catch("").default(""),
});

export type RecipeData = z.output<typeof recipeSchema>;

export function parseRecipe(raw: unknown): RecipeData {
  const parsed = recipeSchema.safeParse(raw && typeof raw === "object" ? raw : {});
  return parsed.success ? parsed.data : recipeSchema.parse({});
}

export function minutesLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
