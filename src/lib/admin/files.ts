import "server-only";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { getReadyPool } from "@/lib/db/install";
import { all, decode, one } from "@/lib/db/rpc/helpers";
import type { Tables } from "@/lib/db/database.types";
import type { Picture } from "./file-types";
import { like } from "./params";

/** The pictures delivered with the shop (public/demo). */
let builtIn: Promise<Picture[]> | null = null;
async function readBuiltIn(): Promise<Picture[]> {
  const root = path.join(process.cwd(), "public", "demo");
  try {
    const names = await readdir(root, { recursive: true });
    return names
      .map((n) => n.split(path.sep).join("/"))
      .filter((n) => /^[a-z0-9-]+(\/[a-z0-9-]+)*\.webp$/.test(n))
      .sort()
      .map((n) => {
        const name = n.split("/").pop()!.replace(".webp", "");
        const words = name.replace(/-/g, " ");
        return { id: `demo/${n}`, url: `/demo/${n}`, name: `${name}.webp`, alt: words.charAt(0).toUpperCase() + words.slice(1), width: null, height: null, bytes: null, hasAlpha: n.startsWith("products/"), createdAt: null, builtIn: true };
      });
  } catch {
    return [];
  }
}

const SELECT = "SELECT id, url, storage_path, mime_type, size_bytes, width, height, alt, has_alpha, file_name, created_at FROM media_assets";

const toPicture = (row: Parameters<typeof decode>[1]): Picture => {
  const m = decode<Pick<Tables<"media_assets">, "id" | "url" | "storage_path" | "size_bytes" | "width" | "height" | "alt" | "has_alpha" | "file_name" | "created_at">>("media_assets", row)!;
  return {
    id: m.id,
    url: m.url,
    name: m.file_name || m.storage_path.split("/").pop() || "picture",
    alt: m.alt,
    width: m.width,
    height: m.height,
    bytes: m.size_bytes,
    hasAlpha: m.has_alpha,
    createdAt: m.created_at,
    builtIn: false,
  };
};

/** Uploaded pictures, newest first; the ones that came with the shop follow on the last page. */
export async function loadPictures({ q = "", limit = 60, offset = 0, withBuiltIn = true }: { q?: string; limit?: number; offset?: number; withBuiltIn?: boolean }): Promise<{ pictures: Picture[]; total: number }> {
  const pool = await getReadyPool();
  const text = like(q.trim());
  const where = `WHERE mime_type LIKE 'image/%'${q.trim() ? " AND (file_name LIKE ? OR alt LIKE ?)" : ""}`;
  const values = q.trim() ? [text, text] : [];
  const [rows, count] = await Promise.all([
    all(pool, `${SELECT} ${where} ORDER BY created_at DESC, id LIMIT ? OFFSET ?`, [...values, limit, offset]),
    one(pool, `SELECT COUNT(*) AS n FROM media_assets ${where}`, values),
  ]);
  const uploaded = Number(count?.n ?? 0);
  const pictures = rows.map(toPicture);
  if (!withBuiltIn) return { pictures, total: uploaded };
  const words = q.trim().toLowerCase();
  const own = (await (builtIn ??= readBuiltIn())).filter((p) => !words || p.alt.toLowerCase().includes(words) || p.name.includes(words));
  const from = Math.max(0, offset - uploaded);
  if (pictures.length < limit) pictures.push(...own.slice(from, from + limit - pictures.length));
  return { pictures, total: uploaded + own.length };
}

export async function loadPicture(id: string): Promise<Picture | null> {
  const pool = await getReadyPool();
  const row = await one(pool, `${SELECT} WHERE id = ?`, [id]);
  return row ? toPicture(row) : null;
}
