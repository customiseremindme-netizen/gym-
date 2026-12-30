import type { Metadata } from "next";
import { ChevronRight, CornerDownRight, FileText, LayoutList, Package, Palette, Shapes, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { discardHomeDraftAction, publishHomeAction } from "@/app/admin/_actions/store";
import { ShopFrame } from "@/components/admin/store/shop-frame";
import { ShopStatus } from "@/components/admin/store/shop-status";
import { ActionButton } from "@/components/admin/ui/action-button";
import { adButton, LinkButton } from "@/components/admin/ui/button";
import { Card, Columns, Page } from "@/components/admin/ui/page";
import { getLaunchChecklist } from "@/lib/admin/checklist";
import { whenInText } from "@/lib/admin/format";
import { loadHomepage } from "@/lib/admin/storefront";
import type { Permission } from "@/lib/auth/permissions";
import { requireStaffPage } from "@/lib/auth/session";
import { getAllSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Online store" };

const MORE: { href: string; label: string; hint: string; icon: LucideIcon; permission: Permission }[] = [
  { href: "/admin/store/navigation", label: "Menus", hint: "Announcements, main menu, footer", icon: LayoutList, permission: "content.write" },
  { href: "/admin/store/product-page", label: "Product page", hint: "What stands beside every price", icon: Package, permission: "content.write" },
  { href: "/admin/products/categories", label: "Categories", hint: "Their order, colours and patterns", icon: Shapes, permission: "products.write" },
  { href: "/admin/settings/brand", label: "Brand and look", hint: "Logo, colours, corners", icon: Palette, permission: "settings.write" },
  { href: "/admin/content/pages", label: "Pages and policies", hint: "About, returns, privacy", icon: FileText, permission: "content.write" },
  { href: "/admin/store/redirects", label: "Redirects", hint: "Old links that lead to new pages", icon: CornerDownRight, permission: "content.write" },
];

export default async function OnlineStorePage() {
  const { access } = await requireStaffPage("content.write");
  const may = (p: Permission) => access.permissions.has(p);
  const [home, settings, steps] = await Promise.all([loadHomepage(), getAllSettings(), may("settings.write") ? getLaunchChecklist() : []]);
  return (
    <Page
      title="Online store"
      actions={
        <a href="/" target="_blank" rel="noreferrer" className={adButton()}>
          View shop
        </a>
      }
    >
      <Columns
        aside={
          <>
            {may("settings.write") ? <ShopStatus live={settings.launch.live} maintenance={settings.maintenance} open={steps.filter((s) => s.required && !s.done).length} /> : null}
            <Card title="More of your shop" flush>
              <ul className="pb-1">
                {MORE.filter((m) => may(m.permission)).map(({ icon: Icon, ...m }) => (
                  <li key={m.href} className="border-t border-ad-line">
                    <Link href={m.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-ad-hover">
                      <Icon aria-hidden className="size-4.5 shrink-0 text-ad-sub" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{m.label}</span>
                        <span className="block text-ad-sub">{m.hint}</span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-ad-sub" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        }
      >
        <Card flush className="overflow-hidden">
          <div className="relative bg-[#dfe5dd] p-4 sm:p-6 sm:pb-0">
            <ShopFrame still src="/preview/home?show=live" title="Your homepage on a computer" device="desktop" className="aspect-[16/11] w-full rounded-lg shadow-ad-pop sm:w-[86%] sm:rounded-b-none" />
            <ShopFrame still src="/preview/home?show=live" title="Your homepage on a phone" device="phone" className="absolute! bottom-0 right-6 hidden aspect-[9/17] w-[22%] rounded-t-xl shadow-[0_0_0_4px_#1a1a1a,0_12px_30px_rgb(0_0_0/0.25)] sm:block" />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
            <div className="min-w-0 flex-1 basis-56">
              <h2 className="text-sm/5 font-semibold">Homepage</h2>
              <p className="text-ad-sub">
                {home.publishedAt ? `Published ${whenInText(home.publishedAt)}${home.publishedBy ? ` by ${home.publishedBy}` : ""}` : "The version that came with the shop"}
              </p>
            </div>
            <LinkButton href="/admin/store/editor" variant="primary">
              Edit homepage
            </LinkButton>
          </div>
          {home.changed ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-ad-line bg-ad-wait/50 px-4 py-3">
              <p className="min-w-0 flex-1 basis-56">There are changes that visitors don&apos;t see yet.</p>
              <ActionButton action={discardHomeDraftAction} confirm={{ title: "Discard the changes?", text: "The homepage goes back to what visitors see now.", button: "Discard changes", tone: "critical" }}>
                Discard
              </ActionButton>
              <ActionButton action={publishHomeAction.bind(null, home.mark)}>Publish</ActionButton>
            </div>
          ) : null}
        </Card>
      </Columns>
    </Page>
  );
}
