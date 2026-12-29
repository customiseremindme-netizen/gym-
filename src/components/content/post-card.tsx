import Link from "next/link";
import type { CmsPage } from "@/lib/data/content";
import { lookFor } from "@/lib/design/tones";
import { formatDate } from "@/lib/utils";
import { Photo } from "@/components/ui/photo";
import { Plot } from "@/components/ui/plot";

/** One journal article in a list. The first one is shown large. */
export function PostCard({ post, large }: { post: CmsPage; large?: boolean }) {
  return (
    <Link href={`/journal/${post.slug}`} className={large ? "group/card grid items-center gap-x-12 gap-y-5 lg:grid-cols-2" : "group/card block"}>
      <div className={`box overflow-hidden ${large ? "aspect-[16/10]" : "aspect-[3/2]"}`}>
        {post.cover_image_url ? (
          <Photo src={post.cover_image_url} alt="" sizes={large ? "(min-width: 1024px) 46vw, 92vw" : "(min-width: 1024px) 31vw, 92vw"} priority={large} className="size-full object-cover transition-transform duration-500 group-hover/card:scale-[1.03]" />
        ) : (
          <Plot {...lookFor(post.slug)} scale={1.5} className="size-full rounded-none" />
        )}
      </div>
      <div className={large ? undefined : "mt-3"}>
        <h2 className={`${large ? "display text-4xl sm:text-5xl" : "display-md text-2xl"} group-hover/card:underline`}>{post.title}</h2>
        {post.excerpt ? <p className={large ? "mt-4 max-w-xl text-lg" : "mt-2"}>{post.excerpt}</p> : null}
        {post.published_at ? <p className="mt-2 text-[0.95rem] text-muted">{formatDate(post.published_at)}</p> : null}
      </div>
    </Link>
  );
}
