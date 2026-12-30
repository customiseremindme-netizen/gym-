import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Card, Page, Stack } from "@/components/admin/ui/page";
import { mayRead, REPORTS, type ReportType } from "@/lib/admin/reports";
import { requireStaffPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage() {
  const { access } = await requireStaffPage("reports.view");
  const open = (Object.keys(REPORTS) as ReportType[]).filter((type) => mayRead(type, access.permissions));
  const groups = [...new Set(open.map((type) => REPORTS[type].group))];
  return (
    <Page title="Reports" subtitle="For any days you choose, and ready to export">
      <Stack>
        {groups.map((group) => (
          <Card key={group} title={group} flush>
            <ul className="border-t border-ad-line">
              {open
                .filter((type) => REPORTS[type].group === group)
                .map((type) => (
                  <li key={type} className="border-b border-ad-line last:border-0">
                    <Link href={`/admin/analytics/reports/${type}`} className="flex items-center gap-4 px-4 py-2.5 hover:bg-ad-hover">
                      <span className="min-w-0 flex-1 sm:grid sm:grid-cols-[16rem_minmax(0,1fr)] sm:gap-4">
                        <span className="block font-semibold">{REPORTS[type].label}</span>
                        <span className="block text-ad-sub">{REPORTS[type].hint}</span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-ad-sub" />
                    </Link>
                  </li>
                ))}
            </ul>
          </Card>
        ))}
      </Stack>
    </Page>
  );
}
