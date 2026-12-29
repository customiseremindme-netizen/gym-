/** Where a content page appears on the public website. */
export function publicPathFor(kind: string, slug: string): string {
  if (kind === "policy") return `/policies/${slug}`;
  if (kind === "post") return `/journal/${slug}`;
  if (kind === "recipe") return `/recipes/${slug}`;
  if (slug === "about") return "/about";
  return `/pages/${slug}`;
}

export const KIND_LABELS: Record<string, string> = { page: "Page", policy: "Policy", post: "Journal post", recipe: "Recipe" };
