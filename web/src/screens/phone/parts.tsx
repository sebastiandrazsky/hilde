/**
 * Shared pieces of the three phone screens: lamp, top strip, connection banner, level meter, the few glyphs.
 * Pure presentational components. Styles: phone.css (prefix ph-).
 */
import "./phone.css";
import type { ReactNode } from "react";
import type { Connection } from "../contracts";

export type LampTone = "green" | "amber" | "red" | "off";

/** A lamp is never colour alone: it always carries a word. */
export function Lamp(props: { tone: LampTone; word: string; pulse?: boolean; big?: boolean }) {
  const cls = ["ph-lamp", `ph-lamp--${props.tone}`];
  if (props.pulse) cls.push("ph-lamp--pulse");
  if (props.big) cls.push("ph-lamp--big");
  return (
    <span className={cls.join(" ")}>
      <span className="ph-lamp__bulb" aria-hidden="true" />
      <span>{props.word}</span>
    </span>
  );
}

const CONNECTION_WORD: Record<"en" | "de", Record<Connection, string>> = {
  en: { online: "Connected", reconnecting: "Reconnecting", offline: "Offline" },
  de: { online: "Verbunden", reconnecting: "Verbinde neu", offline: "Getrennt" },
};

export function connectionLamp(connection: Connection, lang: "en" | "de" = "en") {
  const tone: LampTone = connection === "online" ? "green" : connection === "reconnecting" ? "amber" : "red";
  return <Lamp tone={tone} word={CONNECTION_WORD[lang][connection]} pulse={connection === "reconnecting"} />;
}

/** The strip at the top of every phone screen: a brass label plate and the line lamp. */
export function TopStrip(props: { plate: string; connection: Connection; lang?: "en" | "de"; right?: ReactNode }) {
  return (
    <div className="ph-top">
      <span className="ph-plate">{props.plate}</span>
      <span role="status">{props.right ?? connectionLamp(props.connection, props.lang ?? "en")}</span>
    </div>
  );
}

/** Shown under the top strip while the line to the server is down. The controls of the screen stay in place. */
export function ConnectionBanner(props: { connection: Connection; lang?: "en" | "de"; note?: string }) {
  if (props.connection === "online") return null;
  const de = props.lang === "de";
  const offline = props.connection === "offline";
  const title = offline
    ? de
      ? "Keine Verbindung."
      : "No connection."
    : de
      ? "Verbindung wird wiederhergestellt …"
      : "Connection lost. Reconnecting …";
  const fallback = offline
    ? de
      ? "Bitte WLAN prüfen."
      : "Check the Wi-Fi. This page reconnects by itself."
    : undefined;
  const note = props.note ?? fallback;
  return (
    <div className={`ph-banner${offline ? " ph-banner--offline" : ""}`} role="status" aria-live="polite">
      {offline ? <IconOffline /> : <span className="ph-spinner" aria-hidden="true" />}
      <span>
        {title}
        {note ? <small>{note}</small> : null}
      </span>
    </div>
  );
}

const SEGMENTS = 16;

/** Loudness as a row of lit segments. `level` is 0..1. */
export function Meter(props: { label: string; level: number; muted?: boolean; brass?: boolean; mutedWord?: string }) {
  const level = Number.isFinite(props.level) ? Math.min(1, Math.max(0, props.level)) : 0;
  // speech sits low in the range: lift it so a normal voice lights more than two segments
  const lit = props.muted ? 0 : Math.round(Math.pow(level, 0.6) * SEGMENTS);
  const cls = ["ph-meter"];
  if (props.brass) cls.push("ph-meter--brass");
  if (props.muted) cls.push("ph-meter--muted");
  return (
    <div className={cls.join(" ")}>
      <span className="ph-meter__label">
        {props.label}
        {props.muted ? <em>{props.mutedWord ?? "muted"}</em> : null}
      </span>
      <span
        className="ph-meter__bars"
        role="meter"
        aria-label={`${props.label}: voice level`}
        aria-valuemin={0}
        aria-valuemax={SEGMENTS}
        aria-valuenow={lit}
      >
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <span key={i} className={`ph-meter__seg${i < lit ? " ph-meter__seg--on" : ""}`} />
        ))}
      </span>
    </div>
  );
}

export function Spinner() {
  return <span className="ph-spinner" aria-hidden="true" />;
}

/* ---- glyphs, drawn here: no icon library ---- */

interface IconProps {
  size?: number;
}

function svgProps(size: number) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 48 48",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 4,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
  };
}

/** A telephone handset. Lifted (pick up, call) or lying down (hang up). */
export function IconHandset({ size = 28, down = false }: IconProps & { down?: boolean }) {
  return (
    <svg {...svgProps(size)}>
      <g transform={down ? "rotate(0 24 24)" : "rotate(-135 24 24)"}>
        <path d="M9 24c0-8 6.5-12 15-12s15 4 15 12" strokeWidth={5} />
        <rect x="3" y="21" width="13" height="10" rx="3.5" fill="currentColor" stroke="none" />
        <rect x="32" y="21" width="13" height="10" rx="3.5" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

export function IconMic({ size = 24, off = false }: IconProps & { off?: boolean }) {
  return (
    <svg {...svgProps(size)}>
      <rect x="18" y="5" width="12" height="22" rx="6" />
      <path d="M11 23c0 7.5 5.5 12 13 12s13-4.500 13-12M24 35v8M17 43h14" />
      {off ? <path d="M7 7l34 34" /> : null}
    </svg>
  );
}

export function IconKeys({ size = 24 }: IconProps) {
  return (
    <svg {...svgProps(size)}>
      <rect x="4" y="11" width="40" height="26" rx="5" />
      <path d="M12 20h.1M20 20h.1M28 20h.1M36 20h.1M14 29h20" />
    </svg>
  );
}

export function IconSpeaker({ size = 24 }: IconProps) {
  return (
    <svg {...svgProps(size)}>
      <path d="M6 19v10h8l10 8V11l-10 8z" />
      <path d="M31 18c2.500 3.500 2.500 8.500 0 12M36 12c5.500 7 5.500 17 0 24" />
    </svg>
  );
}

export function IconCheck({ size = 28 }: IconProps) {
  return (
    <svg {...svgProps(size)} strokeWidth={5}>
      <path d="M8 25l11 11 21-24" />
    </svg>
  );
}

export function IconCross({ size = 28 }: IconProps) {
  return (
    <svg {...svgProps(size)} strokeWidth={5}>
      <path d="M11 11l26 26M37 11L11 37" />
    </svg>
  );
}

export function IconBell({ size = 28 }: IconProps) {
  return (
    <svg {...svgProps(size)}>
      <path d="M10 34c3-3 4-7 4-13 0-6 4-11 10-11s10 5 10 11c0 6 1 10 4 13z" />
      <path d="M20 40c1 2 2.500 3 4 3s3-1 4-3M24 6v4" />
    </svg>
  );
}

export function IconSend({ size = 26 }: IconProps) {
  return (
    <svg {...svgProps(size)} strokeWidth={5}>
      <path d="M24 40V9M11 21L24 8l13 13" />
    </svg>
  );
}

export function IconWarn({ size = 26 }: IconProps) {
  return (
    <svg {...svgProps(size)}>
      <path d="M24 6L4 41h40z" />
      <path d="M24 19v11M24 35.500v.5" />
    </svg>
  );
}

export function IconOffline({ size = 22 }: IconProps) {
  return (
    <svg {...svgProps(size)}>
      <path d="M6 20c10-10 26-10 36 0M13 28c6-6 16-6 22 0M24 37h.1M7 7l34 34" />
    </svg>
  );
}

export function IconChevron({ size = 18, open = false }: IconProps & { open?: boolean }) {
  return (
    <svg {...svgProps(size)} strokeWidth={5}>
      <path d={open ? "M10 30l14-14 14 14" : "M10 18l14 14 14-14"} />
    </svg>
  );
}
