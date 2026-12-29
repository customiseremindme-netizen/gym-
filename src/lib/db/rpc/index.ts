import type { RpcHandler } from "../rest/handler";
import * as content from "./content";
import * as fulfilment from "./fulfilment";
import * as misc from "./misc";
import * as orders from "./orders";
import * as reports from "./reports";
import * as statistics from "./statistics";
import * as stock from "./stock";

/** Every function callable with db.rpc("name", args). */
export const RPCS: Record<string, RpcHandler> = {
  ...orders,
  ...fulfilment,
  ...stock,
  ...content,
  ...misc,
  ...reports,
  ...statistics,
};
