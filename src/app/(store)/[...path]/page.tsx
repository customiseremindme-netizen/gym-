import { notFound } from "next/navigation";
import { applyRedirect } from "@/lib/redirects";

/** Any address that isn't a page: follow a redirect the owner set up, or say it isn't here. */
export default async function UnknownPage({ params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  await applyRedirect(`/${path.map((p) => decodeURIComponent(p)).join("/")}`);
  notFound();
}
