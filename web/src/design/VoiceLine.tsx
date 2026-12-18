/**
 * The line. Hilde's one recurring picture: a call is a line, and a voice makes it move.
 *
 * A single stroke, held at both ends like a string. It is flat when nobody speaks and vibrates with the
 * real audio level when somebody does (the level comes from the microphone or from Hilde's playback, never
 * from a timer). On hold it rests as a dotted line. When the call is refused it parts in the middle.
 *
 * Draws straight to the SVG path each frame (no React render per frame). With reduced motion it does not
 * travel: it shows a still shape whose height follows the level.
 */
import { useEffect, useRef } from "react";

export type VoiceLineMode = "idle" | "live" | "hold" | "cut" | "through";
export type VoiceLineTone = "ink" | "ask" | "safe" | "danger";

export interface VoiceLineProps {
  /** 0 to 1, the audio level right now */
  level: number;
  mode: VoiceLineMode;
  tone?: VoiceLineTone;
  /** drawing height in CSS px; the width follows the container */
  height?: number;
  strokeWidth?: number;
  /** what the picture shows, for screen readers */
  label?: string;
  className?: string;
}

const W = 600;
const POINTS = 72;

const HUE: Record<VoiceLineTone, string> = {
  ink: "var(--ink)",
  ask: "var(--ask)",
  safe: "var(--safe)",
  danger: "var(--danger)",
};

function shape(t: number, amp: number, h: number): string {
  const mid = h / 2;
  let d = "";
  for (let i = 0; i <= POINTS; i++) {
    const x = i / POINTS;
    // pinned at both ends, widest in the middle
    const env = Math.sin(Math.PI * x) ** 2;
    const wave = Math.sin(2 * Math.PI * (x * 2.1 - t * 0.9)) * 0.62 + Math.sin(2 * Math.PI * (x * 4.7 + t * 1.3)) * 0.38;
    const y = mid + wave * env * amp * (h / 2 - 2);
    d += `${i === 0 ? "M" : "L"}${(x * W).toFixed(1)} ${y.toFixed(2)}`;
  }
  return d;
}

export function VoiceLine({ level, mode, tone = "ink", height = 64, strokeWidth = 3, label, className }: VoiceLineProps) {
  const path = useRef<SVGPathElement | null>(null);
  const target = useRef(0);
  target.current = mode === "live" || mode === "through" ? Math.max(0, Math.min(1, level)) : 0;

  useEffect(() => {
    const el = path.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (mode === "hold" || mode === "cut" || mode === "idle") {
      el.setAttribute("d", `M0 ${height / 2}L${W} ${height / 2}`);
      return;
    }
    let raf = 0;
    let amp = 0;
    const start = performance.now();
    const tick = (now: number) => {
      // rise fast, fall slowly: speech reads as speech, not as flicker
      const want = 0.06 + target.current * 0.94;
      amp += (want - amp) * (want > amp ? 0.35 : 0.08);
      el.setAttribute("d", shape(still ? 0.2 : (now - start) / 1000, amp, height));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode, height]);

  const hue = mode === "cut" ? HUE.danger : HUE[tone];
  return (
    <svg
      className={className}
      viewBox={`0 0 ${W} ${height}`}
      preserveAspectRatio="none"
      width="100%"
      height={height}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ display: "block", overflow: "visible" }}
    >
      <path
        ref={path}
        d={`M0 ${height / 2}L${W} ${height / 2}`}
        fill="none"
        stroke={hue}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        strokeDasharray={mode === "hold" ? "2 10" : mode === "cut" ? `${W * 0.42} ${W * 0.16} ${W}` : undefined}
        opacity={mode === "idle" ? 0.28 : mode === "cut" ? 0.55 : 1}
        style={{ transition: "opacity var(--d-base) var(--ease-out), stroke var(--d-base) var(--ease-out)" }}
      />
    </svg>
  );
}
