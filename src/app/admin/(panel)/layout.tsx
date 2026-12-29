import { AdminShell } from "@/components/admin/shell";
import { ToastProvider } from "@/components/ui/toast";
import { getAdminAlerts } from "@/lib/admin/alerts";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { requireStaffPage } from "@/lib/auth/session";
import { requireServiceDb } from "@/lib/db/client";
import { getAllSettings } from "@/lib/settings";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { user, access } = await requireStaffPage();
  const [settings, alerts, profile] = await Promise.all([
    getAllSettings(),
    getAdminAlerts(access.permissions),
    requireServiceDb().from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
  ]);
  const email = user.email ?? "";
  return (
    <ToastProvider look="admin">
      <AdminShell
        store={settings.store.name}
        live={settings.launch.live}
        me={{ name: profile.data?.full_name || email || "Staff", email, role: ROLE_LABELS[access.role] }}
        perms={[...access.permissions]}
        alerts={alerts}
      >
        {children}
      </AdminShell>
    </ToastProvider>
  );
}
