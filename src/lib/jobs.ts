import "server-only";
import { getReadyPool } from "@/lib/db/install";
import { exec, one } from "@/lib/db/rpc/helpers";

/**
 * The hourly job (/api/cron/reconcile) leaves a note each time it runs, so the
 * admin can see whether the timer at the hosting company really works.
 */
const KEY = "hourly_job";

export async function noteHourlyJob() {
  await exec(await getReadyPool(), "INSERT INTO schema_meta (`key`, value, updated_at) VALUES (?, ?, UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = VALUES(updated_at)", [KEY, new Date().toISOString()]);
}

/** When the job ran last, and whether that is recent enough to call it working. */
export async function hourlyJob(): Promise<{ last: string | null; working: boolean }> {
  const row = await one(await getReadyPool(), "SELECT value FROM schema_meta WHERE `key` = ?", [KEY]);
  const last = row ? String(row.value) : null;
  return { last, working: !!last && Date.now() - Date.parse(last) < 3 * 3_600_000 };
}
