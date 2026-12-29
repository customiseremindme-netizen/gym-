/** Where a visitor came from, in words the owner knows. Pure functions. */

const HOSTS: [RegExp, string][] = [
  [/(^|\.)google\./, "Google"],
  [/(^|\.)bing\.com$|(^|\.)duckduckgo\.com$|(^|\.)yahoo\./, "Other search"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)facebook\.com$|(^|\.)fb\.(com|me)$/, "Facebook"],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "YouTube"],
  [/(^|\.)whatsapp\.com$|(^|\.)wa\.me$/, "WhatsApp"],
  [/(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/, "AI assistants"],
  [/(^|\.)(t\.co|twitter\.com|x\.com|linkedin\.com|lnkd\.in|pinterest\.[a-z.]+)$/, "Other social"],
];

const CAMPAIGN_SOURCES: Record<string, string> = {
  ig: "Instagram",
  instagram: "Instagram",
  fb: "Facebook",
  facebook: "Facebook",
  google: "Google",
  youtube: "YouTube",
  whatsapp: "WhatsApp",
  wa: "WhatsApp",
  email: "Email",
  newsletter: "Email",
};

export function visitSource(input: { referrer?: string | null; utmSource?: string | null; ownHost?: string | null }): string {
  const utm = input.utmSource?.trim().toLowerCase();
  if (utm) return CAMPAIGN_SOURCES[utm] ?? utm.slice(0, 40);
  if (!input.referrer) return "Direct";
  let host: string;
  try {
    host = new URL(input.referrer).hostname.toLowerCase();
  } catch {
    return "Direct";
  }
  if (input.ownHost && host === input.ownHost.toLowerCase().split(":")[0]) return "Direct";
  // The AI list has an address under google.com, so it is checked first.
  if (/^gemini\.google\.com$/.test(host)) return "AI assistants";
  return HOSTS.find(([pattern]) => pattern.test(host))?.[1] ?? "Other websites";
}

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|axios|node-fetch/i;

export const looksLikeBot = (userAgent: string) => !userAgent || BOT.test(userAgent);

export function deviceOf(userAgent: string): "mobile" | "tablet" | "desktop" {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(userAgent)) return "tablet";
  return /mobi|iphone|android/i.test(userAgent) ? "mobile" : "desktop";
}
