"use client";

import { useEffect } from "react";
import { isMissingScript, reloadOnce } from "@/lib/second-try";

/** Shown only when the whole page broke, styles included, so it brings its own. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
    if (isMissingScript(error)) reloadOnce();
  }, [error]);
  return (
    <html lang="en-IN">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "system-ui, sans-serif", color: "#14241B", background: "#fff" }}>
        <div style={{ padding: 24, maxWidth: 440 }}>
          <h1 style={{ fontSize: 40, lineHeight: 1, margin: 0 }}>That didn&apos;t work</h1>
          <p style={{ fontSize: 18, lineHeight: 1.5 }}>Something broke on our side. Please try again in a moment.</p>
          <button onClick={() => location.reload()} style={{ font: "inherit", fontWeight: 600, padding: "14px 22px", border: 0, borderRadius: 3, background: "#FFC52E", color: "#14241B", cursor: "pointer" }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
