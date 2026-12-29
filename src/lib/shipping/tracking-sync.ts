import "server-only";
import { requireServiceDb } from "@/lib/db/client";
import { notifyOrder, trackingExtra } from "@/lib/notifications/order-notifications";
import { revalidateStorefront } from "@/lib/cache";
import { logError } from "@/lib/monitoring";
import { trackShiprocketShipment } from "./shiprocket";

export type TrackingStatus = "in_transit" | "out_for_delivery" | "delivered" | null;

/** Turns Shiprocket's status text into ours (null = nothing to change yet). */
export function shiprocketStatus(currentStatus: string | null | undefined): TrackingStatus {
  const s = (currentStatus ?? "").toLowerCase();
  if (s.includes("deliver") && !s.includes("out") && !s.includes("undeliver") && !s.includes("rto")) return "delivered";
  if (s.includes("out for")) return "out_for_delivery";
  if (s.includes("transit") || s.includes("shipped") || s.includes("picked") || s.includes("dispatch")) return "in_transit";
  return null;
}

/**
 * Fetches a Shiprocket shipment's tracking (the courier's answer is always
 * fetched from Shiprocket itself), stores it, and moves the order along. The
 * customer gets an email when the parcel leaves and when everything has arrived.
 * Used by the dashboard button, the courier webhook and the scheduled job.
 */
export async function syncShiprocketShipment(shipmentId: string): Promise<{ status: TrackingStatus; orderId: string }> {
  const db = requireServiceDb();
  const { data: shipment } = await db.from("shipments").select("id, order_id, provider_shipment_id, status").eq("id", shipmentId).maybeSingle();
  if (!shipment?.provider_shipment_id) throw new Error("This shipment isn't linked to Shiprocket.");
  const tracking = await trackShiprocketShipment(shipment.provider_shipment_id);
  const t = tracking.tracking_data;
  const track = t?.shipment_track?.[0];
  const status = shiprocketStatus(track?.current_status);
  const trackingUrl = t?.track_url && /^https:\/\//.test(t.track_url) ? t.track_url : undefined;
  const details: Record<string, string> = {};
  if (track?.awb_code) Object.assign(details, { awb_code: track.awb_code, tracking_number: track.awb_code });
  if (track?.courier_name) details.carrier = track.courier_name;
  if (trackingUrl) details.tracking_url = trackingUrl;
  // Never backwards: what has been delivered stays delivered.
  if (status && shipment.status !== "delivered") details.status = status;
  const { data: moved, error } = await db.rpc("update_shipment", { p_shipment_id: shipment.id, p_shipment: details, p_log: false });
  if (error || !moved) throw error ?? new Error("The parcel could not be updated.");
  const activities = (t?.shipment_track_activities ?? []).slice(0, 20);
  if (activities.length > 0) {
    await db.from("shipment_events").delete().eq("shipment_id", shipment.id).eq("source", "shiprocket");
    await db.from("shipment_events").insert(
      activities.map((a) => ({
        shipment_id: shipment.id,
        status: (a["sr-status-label"] ?? "update").slice(0, 60),
        description: a.activity?.slice(0, 300) ?? null,
        location: a.location?.slice(0, 120) ?? null,
        occurred_at: new Date(a.date).toString() === "Invalid Date" ? new Date().toISOString() : new Date(a.date).toISOString(),
        source: "shiprocket" as const,
      })),
    );
  }

  // Tell the customer when this parcel left, and when everything has arrived.
  const extra = trackingExtra({ carrier: track?.courier_name, trackingNumber: track?.awb_code, trackingUrl: trackingUrl ?? null });
  if (["pending", "packed"].includes(moved.was) && ["in_transit", "out_for_delivery", "delivered"].includes(moved.status)) await notifyOrder(shipment.order_id, "order_shipped", extra);
  if (moved.order_after === "delivered" && moved.order_before !== "delivered") await notifyOrder(shipment.order_id, "order_delivered", extra);
  if (moved.order_after !== moved.order_before) revalidateStorefront();
  return { status, orderId: shipment.order_id };
}

/** Scheduled job: refresh Shiprocket shipments that aren't delivered yet (newest first). */
export async function syncOpenShiprocketShipments(limit = 30): Promise<number> {
  const db = requireServiceDb();
  const since = new Date(Date.now() - 45 * 86_400_000).toISOString();
  const { data } = await db
    .from("shipments")
    .select("id")
    .eq("provider", "shiprocket")
    .not("provider_shipment_id", "is", null)
    .not("status", "in", "(delivered,cancelled,returned)")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(limit);
  let synced = 0;
  for (const s of data ?? []) {
    try {
      await syncShiprocketShipment(s.id);
      synced++;
    } catch (error) {
      logError("tracking.sync", error, { shipmentId: s.id });
    }
  }
  return synced;
}
