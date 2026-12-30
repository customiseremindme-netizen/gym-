import { ToastProvider } from "@/components/ui/toast";
import { requireStaffPage } from "@/lib/auth/session";

/** Full-screen tools: no side menu, so there is room for the preview. */
export default async function EditorLayout({ children }: { children: React.ReactNode }) {
  await requireStaffPage("content.write");
  return <ToastProvider look="admin">{children}</ToastProvider>;
}
