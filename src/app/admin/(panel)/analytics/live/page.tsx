import type { Metadata } from "next";
import { LiveView } from "@/components/admin/analytics/live";
import type { Live } from "@/lib/admin/overview";
import { requireStaffPage } from "@/lib/auth/session";
import { getUserDb } from "@/lib/db/client";

export const metadata: Metadata = { title: "Live view" };

export default async function LivePage() {
  const { access } = await requireStaffPage("reports.view");
  const { data, error } = await (await getUserDb())!.rpc("report_live");
  if (error) throw new Error(error.message);
  return <LiveView start={data as unknown as Live} openOrders={access.permissions.has("orders.read")} />;
}
