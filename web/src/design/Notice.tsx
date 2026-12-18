import type { ReactNode } from "react";
import { Wordmark } from "./ui";

/**
 * A whole-screen message for the moments a page has nothing else to show: no key, still loading, could not
 * start. One statement, one way on. `fill` false makes it a block inside another layout.
 */
export function Notice({ title, children, theme, fill = true, busy = false }: { title: string; children?: ReactNode; theme?: "dark" | "light"; fill?: boolean; busy?: boolean }) {
  return (
    <main className="hl-notice" data-theme={theme} data-fill={fill ? "true" : undefined} aria-busy={busy || undefined}>
      <Wordmark href="/" />
      <h1 className="hl-title">{title}</h1>
      {children ? <div className="hl-notice__body">{children}</div> : null}
    </main>
  );
}
