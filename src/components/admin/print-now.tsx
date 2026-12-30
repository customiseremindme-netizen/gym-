"use client";

import { Printer } from "lucide-react";
import { useEffect } from "react";
import { Button } from "./ui/button";

/** Opens the print window by itself, with a button to open it again. */
export function PrintNow({ count }: { count: number }) {
  useEffect(() => {
    if (!count) return;
    // Wait for the pictures, but not forever.
    const pictures = [...document.images].filter((i) => !i.complete).map((i) => new Promise((done) => ["load", "error"].forEach((e) => i.addEventListener(e, done, { once: true }))));
    let gone = false;
    void Promise.race([Promise.all(pictures), new Promise((done) => setTimeout(done, 4000))]).then(() => {
      if (!gone) window.print();
    });
    return () => {
      gone = true;
    };
  }, [count]);
  return (
    <div className="no-print mx-auto mb-4 flex max-w-3xl items-center justify-between gap-3 px-4">
      <p>{count === 0 ? "Choose orders in the list first, then print their packing slips." : `${count} ${count === 1 ? "packing slip" : "packing slips"}`}</p>
      {count ? (
        <Button variant="primary" onClick={() => window.print()}>
          <Printer aria-hidden />
          Print
        </Button>
      ) : null}
    </div>
  );
}
