import Link from "next/link";
import type { CmsPage } from "@/lib/data/content";
import { minutesLabel, parseRecipe } from "@/lib/cms/recipes";
import { lookFor } from "@/lib/design/tones";
import { Photo } from "@/components/ui/photo";
import { Plot } from "@/components/ui/plot";

export function RecipeCard({ page, sizes = "(min-width: 1024px) 24vw, 70vw" }: { page: CmsPage; sizes?: string }) {
  const recipe = parseRecipe(page.data);
  const minutes = recipe.prep_minutes + recipe.cook_minutes;
  return (
    <Link href={`/recipes/${page.slug}`} className="group/card block">
      <div className="box aspect-[4/3] overflow-hidden bg-wash">
        {page.cover_image_url ? (
          <Photo src={page.cover_image_url} alt="" sizes={sizes} className="size-full object-cover transition-transform duration-500 group-hover/card:scale-[1.04]" />
        ) : (
          <Plot {...lookFor(page.slug)} className="size-full rounded-none" />
        )}
      </div>
      <h3 className="display-md mt-3 text-2xl group-hover/card:underline">{page.title}</h3>
      <p className="mt-1 text-[0.95rem] text-muted">
        {[minutes ? minutesLabel(minutes) : null, `serves ${recipe.serves}`].filter(Boolean).join(", ")}
      </p>
    </Link>
  );
}
