/**
 * Helpers for tests against a real MySQL / MariaDB server.
 * TEST_DATABASE_URL must point at a database that may be emptied, e.g.
 *
 *   TEST_DATABASE_URL=mysql://shop:shoppw@127.0.0.1:3306/shop_test npm run test:db
 */
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";

export const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

export async function emptyDatabase(): Promise<Pool> {
  if (!/_test$/.test(new URL(url!).pathname)) throw new Error("The test database's name must end in _test, because these tests delete everything in it.");
  // allowPublicKeyRetrieval: local test databases only
  const pool = mysql.createPool({ uri: url!, connectionLimit: 6, dateStrings: true, timezone: "Z", allowPublicKeyRetrieval: true });
  const conn = await pool.getConnection();
  const [tables] = await conn.query<RowDataPacket[]>("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()");
  await conn.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const row of tables) await conn.query(`DROP TABLE \`${row.t}\``);
  await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  conn.release();
  return pool;
}

export async function rows<T = RowDataPacket>(pool: Pool, sql: string, params: unknown[] = []): Promise<T[]> {
  const [result] = await pool.query<RowDataPacket[]>(sql, params);
  return result as T[];
}

export async function count(pool: Pool, table: string, where = "1 = 1", params: unknown[] = []): Promise<number> {
  return Number((await rows<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM \`${table}\` WHERE ${where}`, params))[0]!.n);
}
