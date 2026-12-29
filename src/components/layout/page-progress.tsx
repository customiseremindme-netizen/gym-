"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { PAGE_CHANGE, type PageChange } from "@/lib/page-change";

/** A thin line along the top while the next page is on its way (only when it takes a moment). */
function Line() {
  const here = `${usePathname()}?${useSearchParams().toString()}`;
  const [leaving, setLeaving] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const start = (e: Event) => {
      const { pathname, search } = (e as CustomEvent<PageChange>).detail;
      if (`${pathname}?${search.replace(/^\?/, "")}` === here) return;
      clearTimeout(timer);
      timer = setTimeout(() => setLeaving(here), 150);
    };
    window.addEventListener(PAGE_CHANGE, start);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(PAGE_CHANGE, start);
    };
  }, [here]);
  if (leaving !== here) return null;
  return (
    <div aria-hidden className="fixed inset-x-0 top-0 z-[80] h-[3px] overflow-hidden">
      <div className="h-full w-full origin-left animate-[grow_8s_cubic-bezier(0.1,0.7,0.2,1)_forwards] bg-leaf" />
    </div>
  );
}

export function PageProgress() {
  return (
    <Suspense>
      <Line />
    </Suspense>
  );
}
