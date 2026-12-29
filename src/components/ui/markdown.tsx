import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

/** Text the owner typed in the admin. Raw HTML is never rendered. */
export function Markdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("prose-shop", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h2>{children}</h2>,
          a: ({ href = "", children }) =>
            href.startsWith("/") || href.startsWith("#") ? (
              <Link href={href}>{children}</Link>
            ) : (
              <a href={href} rel="noopener noreferrer" target={/^https?:/.test(href) ? "_blank" : undefined}>
                {children}
              </a>
            ),
          table: ({ children }) => (
            <div className="relative overflow-x-auto">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
