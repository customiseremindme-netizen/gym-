import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

const CONTROL =
  "control block w-full border border-line-strong bg-white px-3.5 text-ink placeholder:text-muted/80 hover:border-ink focus:border-ink focus:outline-3 focus:outline-offset-0 focus:outline-accent/60 disabled:bg-wash disabled:text-muted aria-invalid:border-danger";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(CONTROL, "h-12", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(CONTROL, "min-h-28 py-3 leading-normal", className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        CONTROL,
        "h-12 appearance-none bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2216%22%20height=%2216%22%20fill=%22none%22%20stroke=%22%2314241b%22%20stroke-width=%222%22%3E%3Cpath%20d=%22m4%206%204%204%204-4%22/%3E%3C/svg%3E')] bg-[length:16px] bg-[right_0.9rem_center] bg-no-repeat pr-10",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

/**
 * A label, its control, and what went wrong. The control gets the ids it needs
 * to be read out together with its hint and error.
 */
export function Field({
  label,
  name,
  id = name,
  error,
  hint,
  optional,
  className,
  children,
}: {
  label: ReactNode;
  name: string;
  id?: string;
  error?: string | null;
  hint?: ReactNode;
  optional?: boolean;
  className?: string;
  children: (control: { id: string; name: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}) {
  const described = [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ");
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-[0.95rem] font-semibold text-ink">
        {label}
        {optional ? <span className="font-normal text-muted"> (optional)</span> : null}
      </label>
      {children({ id, name, ...(error ? { "aria-invalid": true as const } : {}), ...(described ? { "aria-describedby": described } : {}) })}
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Checkbox({ label, hint, error, className, id, ...props }: Omit<ComponentProps<"input">, "type"> & { label: ReactNode; hint?: ReactNode; error?: string | null }) {
  const own = id ?? props.name;
  return (
    <div className={className}>
      <label htmlFor={own} className="flex items-start gap-3 text-[0.95rem] text-body">
        <input
          id={own}
          type="checkbox"
          className="mt-0.5 size-5 shrink-0 accent-leaf"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${own}-error` : undefined}
          {...props}
        />
        <span>
          {label}
          {hint ? <span className="block text-sm text-muted">{hint}</span> : null}
        </span>
      </label>
      {error ? (
        <p id={`${own}-error`} className="mt-1 pl-8 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Note({ tone = "info", children, className, ...props }: ComponentProps<"div"> & { tone?: "info" | "good" | "warn" | "bad" }) {
  const look = {
    info: "bg-info-wash text-info",
    good: "bg-good-wash text-good",
    warn: "bg-warn-wash text-warn",
    bad: "bg-danger-wash text-danger",
  }[tone];
  return (
    <div className={cn("box px-4 py-3 text-[0.95rem] font-medium", look, className)} {...props}>
      {children}
    </div>
  );
}

/** The answer to a form: read out when it appears. */
export function FormMessage({ answer }: { answer: { ok: boolean; message: string | null } | null | undefined }) {
  return (
    <div role="status" aria-live="polite" className="empty:my-0">
      {answer?.message ? <Note tone={answer.ok ? "good" : "bad"}>{answer.message}</Note> : null}
    </div>
  );
}

/** Filled in by spam robots only (hidden from people and screen readers). */
export function SpamTrap() {
  return (
    <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
      <label>
        Leave this empty
        <input type="text" name="hp_check" tabIndex={-1} autoComplete="off" />
      </label>
    </div>
  );
}
