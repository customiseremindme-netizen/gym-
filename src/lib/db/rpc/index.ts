import type { RpcHandler } from "../rest/handler";
import * as content from "./content";
import * as fulfilment from "./fulfilment";
import * as misc from "./misc";
import * as orders from "./orders";
import { change_products, save_product } from "./products";
import * as reports from "./reports";
import * as shelves from "./shelves";
import * as statistics from "./statistics";
import * as stock from "./stock";

/** Every function callable with db.rpc("name", args). */
export const RPCS: Record<string, RpcHandler> = {
  ...orders,
  ...fulfilment,
  ...stock,
  save_product,
  change_products,
  ...shelves,
  ...content,
  ...misc,
  ...reports,
  ...statistics,
};
