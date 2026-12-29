import type { Metadata } from "next";
import { inter } from "@/lib/fonts";

export const metadata: Metadata = {
  title: { template: "%s | Store admin", default: "Store admin" },
  robots: { index: false, follow: false },
};

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return <div className={`${inter.variable} admin-root min-h-dvh`}>{children}</div>;
}
