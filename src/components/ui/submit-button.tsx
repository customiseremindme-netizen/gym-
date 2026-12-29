"use client";

import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "./button";

/** A form's button: shows that the form is on its way and can't be pressed twice. */
export function SubmitButton({ children, pending: outside, disabled, ...props }: ComponentProps<typeof Button> & { pending?: boolean }) {
  const { pending: inside } = useFormStatus();
  const pending = outside ?? inside;
  return (
    <Button type="submit" variant="primary" disabled={pending || disabled} aria-busy={pending} {...props}>
      {pending ? <LoaderCircle aria-hidden className="size-5 animate-spin" /> : null}
      {children}
    </Button>
  );
}
