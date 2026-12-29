import type { Metadata } from "next";
import { listCmsPages } from "@/lib/data/content";
import { PageTitle } from "@/components/content/page-title";
import { RecipeCard } from "@/components/content/recipe-card";
import { LinkButton } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";

export const metadata: Metadata = { title: "Recipes", description: "Everyday Indian recipes, with everything you need for them one tap away.", alternates: { canonical: "/recipes" } };

export default async function RecipesPage() {
  const recipes = await listCmsPages("recipe");
  return (
    <>
      <PageTitle title="What shall we cook?" text="Everyday food from the things in this shop. Each recipe lets you put its ingredients in your basket." />
      <div className="wrap-site pt-9">
        {recipes.length ? (
          <ul className="grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {recipes.map((r) => (
              <li key={r.id}>
                <RecipeCard page={r} sizes="(min-width: 1024px) 31vw, (min-width: 640px) 46vw, 92vw" />
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="Recipes are on the way" text="We're still tasting. Have a look at the shop meanwhile.">
            <LinkButton href="/shop">See all products</LinkButton>
          </Empty>
        )}
      </div>
    </>
  );
}
