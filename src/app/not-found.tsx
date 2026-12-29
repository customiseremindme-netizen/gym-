import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Not here", robots: { index: false } };

export default function NotFound() {
  return (
    <main className="wrap-site grid min-h-dvh content-center">
      <h1 className="display text-[3rem] sm:text-7xl">Nothing here</h1>
      <p className="mt-4 text-lg">
        This page has moved or never was.{" "}
        <Link href="/" className="font-semibold text-leaf underline underline-offset-4">
          Go to the front page
        </Link>
      </p>
    </main>
  );
}
