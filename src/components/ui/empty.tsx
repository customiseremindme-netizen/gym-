import type { ReactNode } from "react";

/** An empty place that says what to do next. The bare patch is a field waiting for seed. */
export function Empty({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-14 text-center">
      <svg aria-hidden viewBox="0 0 160 84" className="h-20 w-40 text-line-strong" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <path d="M6 62c10-6 24-6 34 0s24 6 34 0 24-6 34 0 24 6 34 0M6 76c10-6 24-6 34 0s24 6 34 0 24-6 34 0 24 6 34 0" className="text-line" stroke="currentColor" />
        <path d="M80 56V26M80 40c0-9-6-14-16-14 0 9 6 14 16 14ZM80 32c0-9 6-15 17-15 0 10-6 15-17 15Z" />
      </svg>
      <h2 className="display-md mt-5 text-2xl">{title}</h2>
      {text ? <p className="mt-2 text-muted">{text}</p> : null}
      {children ? <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div> : null}
    </div>
  );
}
