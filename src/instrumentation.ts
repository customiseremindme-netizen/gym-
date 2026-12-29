import { logError } from "@/lib/monitoring";

/**
 * Runs once when the server starts: opens the database, then gets missing photo sizes
 * ready in the background. Not waited for, so it can neither delay nor stop the site.
 */
export function register() {
  // Written as one condition around the import, so the parts that need Node.js are left out everywhere else.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    void import("@/lib/startup").then(({ warmUp }) => warmUp()).catch((error) => logError("startup", error));
  }
}
