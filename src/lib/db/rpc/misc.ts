import type { Pool } from "mysql2/promise";
import { ROLE_PERMISSIONS, isStaffRole } from "@/lib/auth/permissions";
import { type DbContext } from "../rest/context";
import { toSqlDateTime } from "../values";
import { actorId, exec, insertRow, int, left, one, requireService, requireStaff, tx } from "./helpers";

/** Rate limiting (fixed window, shared by all server processes). Returns true when allowed. */
export async function check_rate_limit(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const windowSeconds = Math.max(1, int(args.p_window_seconds) ?? 60);
  const limit = int(args.p_limit) ?? 0;
  const key = String(args.p_key ?? "").slice(0, 200);
  const windowStart = toSqlDateTime(new Date(Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds * 1000));
  const count = await tx(pool, async (conn) => {
    await exec(conn, "INSERT INTO rate_limits (`key`, window_start, `count`) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE `count` = `count` + 1", [key, windowStart]);
    const row = await one(conn, "SELECT `count` FROM rate_limits WHERE `key` = ? AND window_start = ?", [key, windowStart]);
    return Number(row?.count ?? 1);
  });
  return count <= limit;
}

/** Daily clean-up: old rate-limit counters, expired sign-ins, and visitor statistics older than about 13 months. */
export async function cleanup_rate_limits(ctx: DbContext, _args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  await exec(pool, "DELETE FROM rate_limits WHERE window_start < UTC_TIMESTAMP(3) - INTERVAL 1 DAY");
  await exec(pool, "DELETE FROM auth_sessions WHERE expires_at < UTC_TIMESTAMP(3)");
  await exec(pool, "DELETE FROM auth_tokens WHERE expires_at < UTC_TIMESTAMP(3) - INTERVAL 7 DAY");
  const oldest = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
  for (const table of ["visits", "page_views", "search_terms"]) await exec(pool, `DELETE FROM ${table} WHERE day < ?`, [oldest]);
  await exec(pool, "DELETE FROM stock_alerts WHERE notified_at < UTC_TIMESTAMP(3) - INTERVAL 30 DAY");
  return null;
}

export async function log_admin_action(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireStaff(ctx);
  const actor = actorId(ctx);
  const user = actor ? await one(pool, "SELECT email FROM auth_users WHERE id = ?", [actor]) : undefined;
  await insertRow(pool, "audit_logs", {
    actor_id: actor,
    actor_email: user?.email ?? null,
    action: left(args.p_action, 80) ?? "unknown",
    entity_type: left(args.p_entity_type, 40) ?? "unknown",
    entity_id: left(args.p_entity_id, 100),
    summary: left(args.p_summary, 500),
    diff: args.p_diff ?? null,
  });
  return null;
}

/** The signed-in staff member's role and permissions ([] for customers). */
export async function my_staff_access(ctx: DbContext, _args: Record<string, unknown>, pool: Pool) {
  if (ctx.kind !== "user") return [];
  const row = await one(pool, "SELECT role FROM staff_members WHERE user_id = ?", [ctx.userId]);
  if (!row || !isStaffRole(row.role)) return [];
  return [{ role: row.role, permissions: [...ROLE_PERMISSIONS[row.role]].sort() }];
}

// Secret codes are stored as hashes in hidden columns, which the normal data
// calls can neither read nor search. Trusted server code looks them up here.

/** The gift card with this code (its hash), or null. */
export async function find_gift_card(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const card = await one(pool, "SELECT id, last4, balance_paise, initial_paise, status, expires_on FROM gift_cards WHERE code_hash = ?", [String(args.p_code_hash ?? "")]);
  return card ? { ...card, balance_paise: Number(card.balance_paise), initial_paise: Number(card.initial_paise) } : null;
}

/** Stores the private "finish your order" link of a basket whose owner agreed to a reminder. */
export async function start_cart_recovery(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const result = await exec(
    pool,
    `UPDATE carts SET recovery_token_hash = ?, reminded_at = UTC_TIMESTAMP(3)
      WHERE id = ? AND status = 'active' AND recovery_consent = 1 AND email IS NOT NULL
        AND EXISTS (SELECT 1 FROM cart_items ci WHERE ci.cart_id = carts.id)`,
    [String(args.p_token_hash ?? ""), String(args.p_cart_id ?? "")],
  );
  return result.affectedRows > 0;
}

/** The basket a private link belongs to (links work for 30 days). */
export async function find_cart_by_link(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const cart = await one(
    pool,
    "SELECT id FROM carts WHERE recovery_token_hash = ? AND status = 'active' AND reminded_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY",
    [String(args.p_token_hash ?? "")],
  );
  return (cart?.id as string | undefined) ?? null;
}
