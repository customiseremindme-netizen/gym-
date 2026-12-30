import "server-only";
import { lookup, type LookupAddress, type LookupOptions } from "node:dns";
import { request as httpsRequest } from "node:https";
import type { IncomingMessage } from "node:http";
import { BlockList, isIP } from "node:net";
import { UserFacingError } from "@/lib/admin/action";

/**
 * Copies a picture from another website. The address comes from a spreadsheet, so it must not
 * lead into the network the shop itself runs in: only https, only public addresses, few redirects.
 */

export const MOST_BYTES = 15 * 1024 * 1024;
const PATIENCE = 20_000;

// One list for each kind: an entry for "IPv4 written as IPv6" would match every IPv4 address.
const INSIDE_V4 = new BlockList();
const INSIDE_V6 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) INSIDE_V4.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["::ffff:0:0", 96], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["2001:db8::", 32], ["2002::", 16]] as const) INSIDE_V6.addSubnet(net, bits, "ipv6");

export const isPublicAddress = (address: string): boolean => {
  const family = isIP(address);
  return family === 4 ? !INSIDE_V4.check(address, "ipv4") : family === 6 && !INSIDE_V6.check(address, "ipv6");
};

type Answer = (error: Error | null, address?: string | LookupAddress[], family?: number) => void;

/** Like the usual name lookup, but it doesn't know any address inside the own network. */
function publicLookup(host: string, options: LookupOptions, answer: Answer) {
  lookup(host, { ...options, all: true }, (error, found) => {
    if (error) return answer(error);
    const open = found.filter((a) => isPublicAddress(a.address));
    if (!open.length) return answer(new Error("private address"));
    if (options.all) answer(null, open);
    else answer(null, open[0]!.address, open[0]!.family);
  });
}

function open(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((done, fail) => {
    const request = httpsRequest(url, { lookup: publicLookup as never, signal, headers: { accept: "image/avif,image/webp,image/*;q=0.9", "user-agent": "Mozilla/5.0 (compatible; picture import)" } }, done);
    request.on("error", fail);
    request.end();
  });
}

/** The address if a picture may be fetched from it, otherwise an error for the person importing. */
export function checkedAddress(address: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(address, base);
  } catch {
    throw new UserFacingError("This is not a web address");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:") throw new UserFacingError("The address should start with https://");
  if (isIP(host) || !host.includes(".") || (url.port && url.port !== "443") || url.username) throw new UserFacingError("Pictures can't be copied from this address");
  return url;
}

export async function fetchPicture(address: string): Promise<File> {
  const signal = AbortSignal.timeout(PATIENCE);
  let url = checkedAddress(address);
  try {
    for (let hop = 0; hop < 4; hop++) {
      const response = await open(url, signal);
      const status = response.statusCode ?? 0;
      if (status >= 300 && status < 400 && response.headers.location) {
        response.destroy();
        url = checkedAddress(response.headers.location, url);
        continue;
      }
      if (status !== 200) {
        response.destroy();
        throw new UserFacingError(status === 404 ? "There is no picture at this address" : `The other website refused it (${status})`);
      }
      const type = (response.headers["content-type"] ?? "").split(";")[0]!.trim();
      if (type && !/^(image\/|application\/octet-stream|binary\/)/.test(type)) {
        response.destroy();
        throw new UserFacingError("This address leads to a page, not to a picture");
      }
      const parts: Buffer[] = [];
      let size = 0;
      for await (const part of response as AsyncIterable<Buffer>) {
        size += part.length;
        if (size > MOST_BYTES) {
          response.destroy();
          throw new UserFacingError("This picture is larger than 15 MB");
        }
        parts.push(part);
      }
      const name = decodeName(url.pathname.split("/").at(-1) ?? "");
      return new File([new Uint8Array(Buffer.concat(parts))], name || "picture", { type: type.startsWith("image/") ? type : "" });
    }
    throw new UserFacingError("This address sends on to other addresses too often");
  } catch (error) {
    if (error instanceof UserFacingError) throw error;
    throw new UserFacingError(signal.aborted ? "The other website took too long" : "The other website could not be reached");
  }
}

function decodeName(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
