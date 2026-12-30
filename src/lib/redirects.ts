import "server-only";
import { permanentRedirect } from "next/navigation";
import { after } from "next/server";
import { findRedirect } from "@/lib/data/content";
import { getReadyPool } from "@/lib/db/install";
import { exec } from "@/lib/db/rpc/helpers";
import { logError } from "@/lib/monitoring";
import { oldAddress } from "@/lib/redirect-rules";

/** Sends the visitor on if the owner added a redirect for this address (Online store, Redirects). */
export async function applyRedirect(path: string): Promise<void> {
  const from = oldAddress(path);
  const target = await findRedirect(from);
  if (!target || target === from) return;
  // Shows the owner which old links are still in use.
  after(async () => {
    try {
      await exec(await getReadyPool(), "UPDATE redirects SET hits = hits + 1, updated_at = updated_at WHERE from_path = ?", [from]);
    } catch (error) {
      logError("redirect.count", error);
    }
  });
  permanentRedirect(target);
}
