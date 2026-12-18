/**
 * Hilde primitives in React. Small on purpose: the mark, the wordmark, a status line and the countdown ring.
 * Icons come from lucide-react (one family, stroke 2; 1.75 for sizes of 28 px and more).
 */
import type { ReactNode } from "react";

export type Tone = "idle" | "safe" | "ask" | "danger";

/**
 * The mark: a call comes in on a line, reaches Hilde (the ring), and the way on is not open yet.
 */
export function Mark({ size = 22, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <path d="M1.5 12h5" />
      <circle cx="12" cy="12" r="5" />
      <path d="M17.6 12h.01M21.4 12h.01" opacity="0.45" />
    </svg>
  );
}

export function Wordmark({ href, size = 22 }: { href?: string; size?: number }) {
  const inner = (
    <>
      <Mark size={size} />
      <span>Hilde</span>
    </>
  );
  return href ? (
    <a className="hl-wordmark" href={href} aria-label="Hilde, home">
      {inner}
    </a>
  ) : (
    <span className="hl-wordmark">{inner}</span>
  );
}

/** A dot and a word. The word carries the meaning, the dot adds the hue. `live` lets the dot breathe while something is going on. */
export function Status({ tone = "idle", live = false, children, className }: { tone?: Tone; live?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={`hl-status${className ? ` ${className}` : ""}`} data-tone={tone} data-live={live ? "true" : undefined} role="status">
      <span className="hl-status__dot" aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

/**
 * The time a relative has left to answer, as a ring that empties. Driven by the server's timestamps, so every
 * screen that shows the same request shows the same ring.
 */
export function Countdown({
  createdAt,
  expiresAt,
  now,
  size = 72,
  stroke = 7,
  tone = "ask",
  children,
}: {
  createdAt: number;
  expiresAt: number;
  now: number;
  /** px, or "fill" to take the size of the parent */
  size?: number | "fill";
  /** ring thickness, in hundredths of the diameter */
  stroke?: number;
  tone?: Tone;
  children?: ReactNode;
}) {
  const total = Math.max(1, expiresAt - createdAt);
  const left = Math.max(0, expiresAt - now);
  const frac = Math.min(1, left / total);
  const seconds = Math.ceil(left / 1000);
  const r = (100 - stroke) / 2;
  const c = 2 * Math.PI * r;
  const hue = tone === "safe" ? "var(--safe)" : tone === "danger" ? "var(--danger)" : tone === "ask" ? "var(--ask)" : "var(--ink-2)";
  const box = size === "fill" ? "100%" : size;
  return (
    <span
      className="hl-countdown hl-num"
      role="timer"
      aria-label={`${seconds} seconds left`}
      style={{ position: "relative", display: "inline-grid", placeItems: "center", inlineSize: box, blockSize: box, flex: "none", containerType: "inline-size" }}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true" style={{ position: "absolute", inset: 0, inlineSize: "100%", blockSize: "100%", transform: "rotate(-90deg)" }}>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--fill-strong)" strokeWidth={stroke} />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={hue}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          style={{ transition: "stroke-dashoffset 250ms linear, stroke var(--d-base) var(--ease-out)" }}
        />
      </svg>
      <span style={{ position: "relative", fontWeight: 600, fontSize: "38cqi", lineHeight: 1, letterSpacing: "-0.03em" }}>{children ?? seconds}</span>
    </span>
  );
}
