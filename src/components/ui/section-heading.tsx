import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";

export function SectionHeading({ children, text }: { children: ReactNode; text?: string }) {
  return (
    <>
      <h2 className="display text-[2.1rem] sm:text-[2.6rem]">{children}</h2>
      {text ? <p className="mt-1.5 max-w-prose text-muted">{text}</p> : null}
    </>
  );
}

export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="group/more inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap font-semibold text-leaf">
      <span className="underline-offset-4 group-hover/more:underline">{children}</span>
      <ArrowRight aria-hidden className="size-4 transition-transform group-hover/more:translate-x-0.5" />
    </Link>
  );
}
