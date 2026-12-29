import "server-only";
import { permanentRedirect } from "next/navigation";
import { findRedirect } from "@/lib/data/content";

/** Sends the visitor on if the owner added a redirect for this address (Online store → Redirects). */
export async function applyRedirect(path: string): Promise<void> {
  const target = await findRedirect(path);
  if (target && target !== path) permanentRedirect(target);
}
