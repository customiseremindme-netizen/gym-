/** A picture in the library, as the admin shows it. Shared by the server and the browser. */
export type Picture = {
  id: string;
  url: string;
  name: string;
  alt: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
  hasAlpha: boolean;
  createdAt: string | null;
  /** Came with the shop: can be used, but not changed or deleted. */
  builtIn: boolean;
};

/** "PNG", "240 KB" and the like. */
export function fileSize(bytes: number | null): string {
  if (!bytes) return "";
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}
