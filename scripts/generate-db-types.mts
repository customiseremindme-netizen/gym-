/**
 * Generates src/lib/db/database.types.ts (TypeScript types for every table
 * and database function) from src/lib/db/schema.ts.
 *
 *   npm run db:types
 *
 * Run it after adding or changing a column in schema.ts. Function (rpc)
 * signatures are listed in FUNCTIONS below — update them when an rpc in
 * src/lib/db/rpc changes its arguments or result.
 */
import { readFileSync, writeFileSync } from "node:fs";
// @ts-expect-error -- run directly by Node (type stripping), not part of the app build
import { TABLES, type Column } from "../src/lib/db/schema.ts";

const OUT = new URL("../src/lib/db/database.types.ts", import.meta.url);

const FUNCTIONS = `
      "add_stock_batch": { Args: { "p_add_to_stock"?: boolean,"p_batch": Json,"p_variant_id": string }; Returns: string },
      "adjust_gift_card": { Args: { "p_card_id": string,"p_delta_paise": number }; Returns: number },
      "adjust_stock": { Args: { "p_counted"?: number,"p_delta"?: number,"p_note"?: string,"p_reason": string,"p_set_to"?: number,"p_variant_id": string }; Returns: number },
      "admin_cancel_order": { Args: { "p_order_id": string,"p_reason": string,"p_restock": boolean }; Returns: string },
      "admin_customers": { Args: { "p_account"?: string,"p_filter"?: string,"p_limit": number,"p_offset": number,"p_search": string,"p_sort"?: string,"p_tag"?: string }; Returns: { "created_at": string,"email": string,"full_name": string | null,"is_registered": boolean,"is_subscribed": boolean,"last_order_at": string | null,"orders_count": number,"phone": string | null,"tags": string[],"total_count": number,"total_spent_paise": number,"user_id": string | null }[] },
      "attach_provider_order": { Args: { "p_amount_paise": number,"p_order_id": string,"p_provider"?: string,"p_provider_order_id": string }; Returns: undefined },
      "cancel_shipment": { Args: { "p_shipment_id": string }; Returns: undefined },
      "catalog_signals": { Args: Record<PropertyKey, never>; Returns: Json },
      "change_products": { Args: { "p_packs": Json,"p_products": Json }; Returns: number },
      "check_rate_limit": { Args: { "p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean },
      "cleanup_rate_limits": { Args: Record<PropertyKey, never>; Returns: undefined },
      "create_order": { Args: { "p_items": Json,"p_order": Json }; Returns: { "due_paise": number,"order_id": string,"order_number": string,"payment_method": string,"status": string } },
      "create_shipment": { Args: { "p_items": Json,"p_note"?: string,"p_order_id": string,"p_shipment": Json }; Returns: { "fulfillment_status": string,"shipment_id": string } },
      "current_batches": { Args: { "p_product_id": string }; Returns: Json },
      "delete_category": { Args: { "p_id": string,"p_move_to"?: string | null }; Returns: number },
      "discard_cms_page": { Args: { "p_group_id": string }; Returns: undefined },
      "discard_section_drafts": { Args: { "p_page": string }; Returns: undefined },
      "find_cart_by_link": { Args: { "p_token_hash": string }; Returns: string | null },
      "find_gift_card": { Args: { "p_code_hash": string }; Returns: { "balance_paise": number,"expires_on": string | null,"id": string,"initial_paise": number,"last4": string,"status": string } | null },
      "issue_gift_card": { Args: { "p_card": Json }; Returns: string },
      "log_admin_action": { Args: { "p_action": string,"p_diff": Json,"p_entity_id": string,"p_entity_type": string,"p_summary": string }; Returns: undefined },
      "log_search": { Args: { "p_results": number,"p_term": string }; Returns: undefined },
      "mark_cod_collected": { Args: { "p_order_id": string }; Returns: undefined },
      "mark_order_paid": { Args: { "p_amount_paise": number,"p_method": string,"p_order_id": string,"p_payment_status": string,"p_provider"?: string,"p_provider_order_id": string,"p_provider_payment_id": string,"p_raw": Json }; Returns: string },
      "mark_paid_by_staff": { Args: { "p_method": string,"p_order_id": string,"p_reference"?: string }; Returns: undefined },
      "my_staff_access": { Args: Record<PropertyKey, never>; Returns: { "permissions": (string)[],"role": string }[] },
      "publish_cms_page": { Args: { "p_group_id": string }; Returns: undefined },
      "publish_sections": { Args: { "p_base"?: string,"p_page": string }; Returns: undefined },
      "receive_return": { Args: { "p_items": Json,"p_return_id": string }; Returns: string },
      "record_payment_failure": { Args: { "p_error_code": string,"p_error_description": string,"p_order_id": string,"p_provider"?: string,"p_provider_order_id": string,"p_provider_payment_id": string,"p_raw": Json }; Returns: undefined },
      "record_refund": { Args: { "p_amount_paise": number,"p_gift_card"?: Json,"p_order_id": string,"p_provider": string,"p_provider_refund_id"?: string,"p_reason": string,"p_restock"?: boolean,"p_return_id"?: string,"p_status": string }; Returns: string },
      "release_order": { Args: { "p_new_status": string,"p_order_id": string,"p_reason": string }; Returns: boolean },
      "report_breakdown": { Args: { "p_by": string,"p_from": string,"p_to": string }; Returns: { "customers": number,"label": string,"orders": number,"refunded_paise": number,"revenue_paise": number }[] },
      "report_category_sales": { Args: { "p_from": string,"p_to": string }; Returns: { "label": string,"revenue_paise": number,"units": number }[] },
      "report_customer_mix": { Args: { "p_from": string,"p_to": string }; Returns: { "customers": number,"kind": string,"orders": number,"revenue_paise": number }[] },
      "report_daily_sales": { Args: { "p_from": string,"p_to": string }; Returns: { "day": string,"orders": number,"refunds_paise": number,"revenue_paise": number }[] },
      "report_discount_usage": { Args: { "p_from": string,"p_to": string }; Returns: { "code": string,"discount_paise": number,"id": string,"revenue_paise": number,"title": string,"uses": number }[] },
      "report_hours": { Args: { "p_day": string }; Returns: { "hour": number,"orders": number,"ordered": number,"refunds_paise": number,"revenue_paise": number,"sessions": number }[] },
      "report_live": { Args: Record<PropertyKey, never>; Returns: Json },
      "report_product_sales": { Args: { "p_from": string,"p_to": string }; Returns: { "product_id": string,"profit_paise": number | null,"returned": number,"revenue_paise": number,"sku": string,"title": string,"units": number,"variant_title": string }[] },
      "report_stock_value": { Args: Record<PropertyKey, never>; Returns: { "cost_paise": number,"low": number,"retail_paise": number,"sold_out": number,"units": number } },
      "report_summary": { Args: { "p_from": string,"p_to": string }; Returns: Json },
      "report_visits": { Args: { "p_from_day": string,"p_to_day": string }; Returns: Json },
      "save_category": { Args: { "p_category": Json,"p_id"?: string | null }; Returns: string },
      "save_collection": { Args: { "p_collection": Json,"p_id"?: string | null,"p_products": string[] }; Returns: string },
      "save_page": { Args: { "p_id"?: string | null,"p_page": Json,"p_show": string }; Returns: string },
      "save_product": { Args: { "p_collections"?: string[] | null,"p_id"?: string | null,"p_packs": Json,"p_pictures"?: Json,"p_product": Json }; Returns: { "id": string,"slug": string,"status_was": string | null,"stock_added": boolean } },
      "save_sections": { Args: { "p_base"?: string,"p_page": string,"p_sections": Json }; Returns: string },
      "set_fulfillment_status": { Args: { "p_customer_visible": boolean,"p_message": string,"p_order_id": string,"p_status": string }; Returns: undefined },
      "set_order": { Args: { "p_ids": string[],"p_table": string }; Returns: number },
      "start_cart_recovery": { Args: { "p_cart_id": string,"p_token_hash": string }; Returns: boolean },
      "track_visit": { Args: { "p_campaign"?: string,"p_device"?: string,"p_path"?: string,"p_source"?: string,"p_step": string,"p_visitor": string }; Returns: undefined },
      "unpublish_cms_page": { Args: { "p_group_id": string }; Returns: undefined },
      "update_shipment": { Args: { "p_log"?: boolean,"p_note"?: string,"p_shipment": Json,"p_shipment_id": string }; Returns: { "order_after": string,"order_before": string,"order_id": string,"status": string,"was": string } },
      "update_refund_status": { Args: { "p_provider_refund_id": string,"p_status": string }; Returns: undefined }`;

function tsType(col: Column): string {
  if (col.tsType) return col.tsType;
  switch (col.type) {
    case "int":
    case "bigint":
    case "serial":
    case "decimal":
      return "number";
    case "bool":
      return "boolean";
    case "json":
      return "Json";
    default:
      return "string";
  }
}

const optionalOnInsert = (col: Column) =>
  col.nullable === true || col.default !== undefined || col.now !== undefined || col.autoUuid === true || col.appDefault !== undefined;

const tables = Object.keys(TABLES)
  .sort()
  .map((name) => {
    const cols = Object.entries(TABLES[name].columns)
      .filter(([, col]) => !col.hidden)
      .sort(([a], [b]) => a.localeCompare(b));
    const row = cols.map(([c, col]) => `"${c}": ${tsType(col)}${col.nullable ? " | null" : ""}`);
    const insert = cols.map(([c, col]) =>
      col.type === "serial" ? `"${c}"?: never` : `"${c}"${optionalOnInsert(col) ? "?" : ""}: ${tsType(col)}${col.nullable ? " | null" : ""}`,
    );
    const update = cols.map(([c, col]) => (col.type === "serial" ? `"${c}"?: never` : `"${c}"?: ${tsType(col)}${col.nullable ? " | null" : ""}`));
    const table = TABLES[name];
    const relationships = Object.entries(table.columns)
      .filter(([, col]) => col.references)
      .map(([c, col]) => {
        const oneToOne = (table.primaryKey.length === 1 && table.primaryKey[0] === c) || (table.unique ?? []).some((u) => u.length === 1 && u[0] === c);
        return `{ foreignKeyName: "${name}_${c}_fkey"; columns: ["${c}"]; isOneToOne: ${oneToOne}; referencedRelation: "${col.references!.table}"; referencedColumns: ["${col.references!.column}"] }`;
      });
    return `      "${name}": {
        Row: { ${row.join("; ")} }
        ComputedFields: never
        Insert: { ${insert.join("; ")} }
        Update: { ${update.join("; ")} }
        Relationships: [${relationships.length ? `\n          ${relationships.join(",\n          ")},\n        ` : ""}]
      }`;
  })
  .join("\n");

// The helper types at the end of the file (Tables<>, TablesInsert<>, …) stay as they are.
const existing = readFileSync(OUT, "utf8");
const tail = existing.slice(existing.indexOf("type DatabaseWithoutInternals"));

const out = `// GENERATED by scripts/generate-db-types.mts from src/lib/db/schema.ts — do not edit by hand.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
${tables}
    }
    Views: { [_ in never]: never }
    Functions: {${FUNCTIONS}
    }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}

${tail}`;

writeFileSync(OUT, out);
console.log("Wrote src/lib/db/database.types.ts");
