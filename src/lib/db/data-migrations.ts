import type { PoolConnection } from "mysql2/promise";

/**
 * Versioned data fixes for stores that were set up earlier.
 *
 * Starter data is loaded only once, so a correction to it never reaches a
 * database that already exists. Each step below repairs such a database.
 * Rules every step follows:
 * - it runs once (its id is stored in schema_meta) and is safe to run again;
 * - it only changes a value that is STILL exactly what the old starter data
 *   wrote, so anything the owner edited in the dashboard is left alone;
 * - it never inserts duplicates and never deletes anything.
 *
 * To add a fix: append a new step with a new id. Never edit or reorder old ones.
 */
export type DataMigration = { id: string; description: string; run: (conn: PoolConnection) => Promise<void> };

export const DATA_MIGRATIONS: DataMigration[] = [];

/** Runs the steps that haven't run yet, in order. Returns their ids. */
export async function runDataMigrations(conn: PoolConnection, done: Set<string>, markDone: (id: string) => Promise<void>, steps = DATA_MIGRATIONS): Promise<string[]> {
  const ran: string[] = [];
  for (const step of steps) {
    if (done.has(step.id)) continue;
    await conn.beginTransaction();
    try {
      await step.run(conn);
      await markDone(step.id);
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    }
    ran.push(step.id);
  }
  return ran;
}
