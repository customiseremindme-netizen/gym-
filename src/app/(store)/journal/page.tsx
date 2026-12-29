import type { Metadata } from "next";
import { listCmsPages } from "@/lib/data/content";
import { PageTitle } from "@/components/content/page-title";
import { PostCard } from "@/components/content/post-card";
import { LinkButton } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";

export const metadata: Metadata = { title: "Journal", description: "How organic food is grown, checked, stored and cooked.", alternates: { canonical: "/journal" } };

export default async function JournalPage() {
  const [first, ...rest] = await listCmsPages("post");
  return (
    <>
      <PageTitle title="Journal" text="How organic food is grown, checked, stored and cooked." />
      <div className="wrap-site pt-9">
        {first ? (
          <>
            <PostCard post={first} large />
            {rest.length ? (
              <ul className="mt-14 grid gap-x-5 gap-y-10 border-t border-line pt-10 sm:grid-cols-2 lg:grid-cols-3">
                {rest.map((p) => (
                  <li key={p.id}>
                    <PostCard post={p} />
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <Empty title="Nothing written yet" text="The first article is on its way.">
            <LinkButton href="/recipes">See the recipes</LinkButton>
          </Empty>
        )}
      </div>
    </>
  );
}
