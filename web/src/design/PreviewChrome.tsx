import type { ReactNode } from "react";
import "./preview-chrome.css";

/** Query helpers for the /preview pages. */
export function previewParams(): URLSearchParams {
  return new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
}

export function previewHref(changes: Record<string, string | null>): string {
  const q = previewParams();
  for (const [k, v] of Object.entries(changes)) {
    if (v === null) q.delete(k);
    else q.set(k, v);
  }
  const s = q.toString();
  return `${window.location.pathname}${s ? `?${s}` : ""}`;
}

export interface PreviewChromeProps {
  title: string;
  states: readonly string[];
  current: string;
  /** extra switches (links or buttons) after the states */
  extra?: ReactNode;
}

/**
 * The state switcher of a preview page, plus the label every preview carries: the data is SIMULATED.
 * ?chrome=0 hides the switcher for screenshots. The SIMULATED label stays.
 */
export default function PreviewChrome({ title, states, current, extra }: PreviewChromeProps) {
  const hidden = previewParams().get("chrome") === "0";
  if (hidden) {
    return <div className="pvc-mark">SIMULATED · fixture data</div>;
  }
  return (
    <nav className="pvc" aria-label={`${title} preview states`}>
      <span className="pvc-title">{title} · SIMULATED fixture data</span>
      <span className="pvc-links">
        {states.map((s) => (
          <a key={s} className="pvc-link" href={previewHref({ state: s, play: null })} aria-current={s === current ? "page" : undefined}>
            {s}
          </a>
        ))}
        {extra}
      </span>
    </nav>
  );
}
