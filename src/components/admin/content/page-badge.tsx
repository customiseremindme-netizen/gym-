import type { PageState } from "@/lib/admin/content";
import { formatDate } from "@/lib/utils";
import { Badge } from "../ui/badge";

/** Where a page stands: in the shop, waiting, or hidden. */
export function PageBadge({ state, since }: { state: PageState; since: string | null }) {
  if (state === "hidden") return <Badge>Hidden</Badge>;
  if (state === "planned") return <Badge tone="info">From {since ? formatDate(since) : "later"}</Badge>;
  if (state === "changed") return <Badge tone="wait">Changes waiting</Badge>;
  return <Badge tone="good">In the shop</Badge>;
}
