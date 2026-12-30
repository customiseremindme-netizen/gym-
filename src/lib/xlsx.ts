/**
 * Reads the first sheet of an Excel file (.xlsx) as rows of text. An .xlsx file is a zip archive
 * of XML files; everything needed for that is built into browsers and Node.
 */

type Entry = { method: number; size: number; offset: number };

const EXCEL_ERROR = "This Excel file can't be read. Please save it as CSV and try again.";

function listEntries(view: DataView): Map<string, Entry> {
  // The list of files is at the end, after a mark that may be followed by a comment.
  let end = view.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error(EXCEL_ERROR);
  const entries = new Map<string, Entry>();
  const names = new TextDecoder();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error(EXCEL_ERROR);
    const name = view.getUint16(at + 28, true);
    entries.set(names.decode(new Uint8Array(view.buffer, view.byteOffset + at + 46, name)), { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), offset: view.getUint32(at + 42, true) });
    at += 46 + name + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

async function readEntry(view: DataView, entry: Entry | undefined): Promise<string> {
  if (!entry) return "";
  const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  const bytes = new Uint8Array(view.buffer as ArrayBuffer, view.byteOffset + start, entry.size);
  if (entry.method === 0) return new TextDecoder().decode(bytes);
  if (entry.method !== 8) throw new Error(EXCEL_ERROR);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
}

const unescape = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, hex?: string, dec?: string, name?: string) =>
    name ? { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[name.toLowerCase()]! : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec)),
  );

/** All text inside <t> tags. Reading help for Japanese names (<rPh>) is left out. */
const textOf = (xml: string) => [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "").matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => unescape(m[1]!)).join("");

/** "AB12" → 27 */
const columnOf = (ref: string) => [...ref.replace(/\d+$/, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

export async function readExcel(buffer: ArrayBuffer): Promise<string[][]> {
  const view = new DataView(buffer);
  const entries = listEntries(view);
  const [book, links, strings] = await Promise.all(["xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/sharedStrings.xml"].map((name) => readEntry(view, entries.get(name))));
  const first = /<(?:\w+:)?sheet\b[^>]*?\b\w+:id="([^"]+)"/.exec(book!)?.[1];
  const link = [...links!.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)].map((m) => m[0]).find((tag) => tag.includes(`Id="${first}"`));
  const target = /Target="([^"]+)"/.exec(link ?? "")?.[1] ?? "worksheets/sheet1.xml";
  const sheet = await readEntry(view, entries.get(target.startsWith("/") ? target.slice(1) : `xl/${target}`));
  if (!sheet) throw new Error(EXCEL_ERROR);

  const shared = [...strings!.matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => textOf(m[1]!));
  const rows: string[][] = [];
  for (const [, attributes, inner] of sheet.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const number = Number(/\br="(\d+)"/.exec(attributes!)?.[1] ?? rows.length + 1) - 1;
    // Empty lines are left out in the file, but they count for the line numbers.
    while (rows.length < number && rows.length < 100_000) rows.push([]);
    const row: string[] = [];
    for (const [, about, value] of (inner ?? "").matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = /\br="([A-Z]+\d+)"/.exec(about!)?.[1];
      const at = ref ? columnOf(ref) : row.length;
      if (at > 200) continue;
      while (row.length < at) row.push("");
      const type = /\bt="(\w+)"/.exec(about!)?.[1] ?? "n";
      const raw = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(value ?? "")?.[1];
      if (type === "inlineStr") row[at] = textOf(value ?? "");
      else if (raw === undefined || type === "e") row[at] = "";
      else if (type === "s") row[at] = shared[Number(raw)] ?? "";
      else if (type === "b") row[at] = raw === "1" ? "yes" : "no";
      else if (type === "str") row[at] = unescape(raw);
      // 8.90123E12 → 8901230000000, and 156.45000000000002 → 156.45
      else row[at] = Number.isFinite(Number(raw)) ? String(Number(Number(raw).toPrecision(14))) : raw;
    }
    rows.push(row);
  }
  return rows;
}
