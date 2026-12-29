import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

const VARIANTS = {
  primary: "bg-ad-text text-white shadow-ad-key-dark hover:bg-[#1a1a1a] active:shadow-none disabled:bg-[#b5b5b5] disabled:shadow-none",
  secondary: "bg-white text-ad-text shadow-ad-key hover:bg-[#fafafa] active:bg-[#f0f0f0] active:shadow-[inset_0_2px_1px_rgb(26_26_26/0.2)] disabled:bg-[#f0f0f0] disabled:text-[#999] disabled:shadow-none",
  critical: "bg-ad-danger text-white shadow-ad-key-red hover:bg-[#a51b08] active:shadow-none disabled:bg-[#e0a9a2] disabled:shadow-none",
  quiet: "text-ad-text hover:bg-black/5 active:bg-black/10 disabled:text-[#999]",
  "quiet-critical": "text-ad-bad-ink hover:bg-ad-bad/60 active:bg-ad-bad disabled:text-[#999]",
  link: "text-ad-link underline-offset-2 hover:underline disabled:text-[#999] !h-auto !min-h-0 !p-0 !font-normal",
} as const;

const SIZES = {
  md: "min-h-9 px-3 md:min-h-7",
  lg: "min-h-10 px-4 md:min-h-8",
  icon: "size-9 md:size-7 shrink-0",
} as const;

export type ButtonLook = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES };

export function adButton({ variant = "secondary", size = "md", className }: ButtonLook & { className?: string } = {}) {
  return cn(
    "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-lg py-1 text-center font-semibold transition-colors md:text-xs [&_svg]:size-4 [&_svg]:shrink-0",
    SIZES[size],
    VARIANTS[variant],
    className,
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={cn("inline-block size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent", className)} />;
}

export function Button({
  variant,
  size,
  className,
  busy,
  children,
  type = "button",
  disabled,
  ...props
}: ComponentProps<"button"> & ButtonLook & { busy?: boolean }) {
  return (
    <button type={type} className={adButton({ variant, size, className: cn("relative", className) })} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {busy ? (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner />
        </span>
      ) : null}
      <span className={cn("contents", busy && "[&>*]:invisible")}>{busy && typeof children === "string" ? <span className="invisible">{children}</span> : children}</span>
    </button>
  );
}

export function LinkButton({ variant, size, className, children, ...props }: ComponentProps<typeof Link> & ButtonLook & { children: ReactNode }) {
  return (
    <Link className={adButton({ variant, size, className })} {...props}>
      {children}
    </Link>
  );
}

/** A plain text link in running text. */
export function TextLink({ className, ...props }: ComponentProps<typeof Link>) {
  return <Link className={cn("text-ad-link underline-offset-2 hover:underline", className)} {...props} />;
}
