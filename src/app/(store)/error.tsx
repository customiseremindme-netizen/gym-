"use client";

import { useEffect } from "react";
import { isMissingScript, reloadOnce } from "@/lib/second-try";
import { Button, LinkButton } from "@/components/ui/button";

export default function StoreError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    if (isMissingScript(error)) reloadOnce();
  }, [error]);
  return (
    <div className="wrap-site pt-10 lg:pt-16">
      <h1 className="display max-w-3xl text-[3rem] sm:text-7xl">That didn&apos;t work</h1>
      <p className="mt-4 max-w-xl text-lg">Something broke on our side. Your basket is safe. Please try again.</p>
      {error.digest ? <p className="mt-2 text-sm text-muted">If you write to us, mention {error.digest}.</p> : null}
      <div className="mt-8 flex flex-wrap gap-3">
        <Button size="lg" onClick={() => (isMissingScript(error) ? location.reload() : retry())}>
          Try again
        </Button>
        <LinkButton href="/" size="lg" variant="outline">
          Go to the front page
        </LinkButton>
      </div>
    </div>
  );
}
