import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const VARIANTS = {
  primary: "bg-accent text-on-accent hover:brightness-95 active:brightness-90",
  ink: "bg-ink text-on-ink hover:opacity-90 active:opacity-80",
  outline: "border border-ink bg-white text-ink hover:bg-wash",
  quiet: "bg-wash text-ink hover:bg-line",
  danger: "bg-danger text-white hover:opacity-90",
  link: "h-auto px-0 text-leaf underline underline-offset-4 hover:no-underline",
} as const;

const SIZES = {
  sm: "h-9 px-3.5 text-[0.95rem]",
  md: "h-11 px-5 text-base",
  lg: "h-13 px-7 text-lg",
} as const;

type Look = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES };

export function buttonClass({ variant = "primary", size = "md" }: Look = {}, className?: string) {
  return cn(
    "control narrow inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap font-semibold transition-[background-color,filter,opacity] duration-150 disabled:pointer-events-none disabled:opacity-50",
    SIZES[size],
    VARIANTS[variant],
    className,
  );
}

export function Button({ variant, size, className, type = "button", ...props }: ComponentProps<"button"> & Look) {
  return <button type={type} className={buttonClass({ variant, size }, className)} {...props} />;
}

export function LinkButton({ variant, size, className, ...props }: ComponentProps<typeof Link> & Look) {
  return <Link className={buttonClass({ variant, size }, className)} {...props} />;
}
