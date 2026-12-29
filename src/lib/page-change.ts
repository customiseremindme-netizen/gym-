/** Sent on `window` when the visitor starts moving to another page (see instrumentation-client.ts). */
export const PAGE_CHANGE = "shop:page-change";
export type PageChange = { pathname: string; search: string };
