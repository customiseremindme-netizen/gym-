import type { ReactNode } from "react";

export function PageTitle({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <header className="wrap-site pt-8 lg:pt-12">
      {children}
      <h1 className="display max-w-4xl text-[2.6rem] sm:text-6xl">{title}</h1>
      {text ? <p className="mt-4 max-w-2xl text-lg">{text}</p> : null}
    </header>
  );
}
