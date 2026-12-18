import { useEffect, useId, useMemo, useRef, type ReactNode } from "react";
import "./cord.css";

/**
 * The patch cord. The one picture people should remember.
 *
 *   parked   no call: the cord hangs over its peg, both plugs down
 *   loose    Hilde is talking to the caller: plugged in on the caller's side, the far plug dangles and sways
 *   hold     Hilde is asking the family: the far plug sits in the HOLD jack, the cord is taut
 *   plugged  a relative confirmed: the far plug is in Oma's jack
 *   dropped  denied or no answer: the far plug is pulled out and lies on the shelf
 *
 * The cord is one cubic curve between the backs of the two plugs. Each plug has a tip position and a
 * pointing angle; the curve leaves each plug along its axis and sags by a per-state amount. Changes of
 * state are animated with requestAnimationFrame (about 600 ms) by writing straight to the SVG, so React
 * does not re-render sixty times a second. With prefers-reduced-motion, or `still`, the cord jumps.
 */
export type CordMode = "parked" | "loose" | "hold" | "plugged" | "dropped";
export type LampColor = "off" | "paper" | "amber" | "green" | "red";
export type CordSize = "full" | "compact" | "narrow";

interface Geo {
  W: number;
  H: number;
  /** jack centres: caller, Oma, hold */
  cx: number;
  ox: number;
  hx: number;
  jy: number;
  lampY: number;
  lampR: number;
  jackR: number;
  holdR: number;
  tipL: number;
  sleeveL: number;
  sleeveW: number;
  reliefL: number;
  cordW: number;
  /** where the far plug dangles while loose */
  dangleX: number;
  dangleY: number;
  floor: number;
  dropX: number;
  looseH1: number;
  looseSag: number;
  humpH: number;
  tautSag: number;
  longSag: number;
  dropH1: number;
  dropSag: number;
  dropH2: number;
  dip: number;
  pegR: number;
}

const GEO: Record<CordSize, Geo> = {
  full: {
    W: 1840, H: 270, cx: 130, ox: 1710, hx: 920, jy: 140, lampY: 56, lampR: 30, jackR: 30, holdR: 22,
    tipL: 30, sleeveL: 64, sleeveW: 26, reliefL: 8, cordW: 16, dangleX: 812, dangleY: 254, floor: 262,
    dropX: 600, looseH1: 200, looseSag: 250, humpH: 130, tautSag: 12, longSag: 58, dropH1: 60,
    dropSag: 118, dropH2: 150, dip: 44, pegR: 10,
  },
  compact: {
    W: 900, H: 170, cx: 64, ox: 836, hx: 450, jy: 90, lampY: 34, lampR: 19, jackR: 19, holdR: 14,
    tipL: 19, sleeveL: 38, sleeveW: 17, reliefL: 5, cordW: 10, dangleX: 384, dangleY: 161, floor: 166,
    dropX: 300, looseH1: 105, looseSag: 150, humpH: 82, tautSag: 8, longSag: 38, dropH1: 36,
    dropSag: 72, dropH2: 80, dip: 28, pegR: 7,
  },
  narrow: {
    W: 360, H: 150, cx: 34, ox: 326, hx: 180, jy: 84, lampY: 30, lampR: 14, jackR: 15, holdR: 11,
    tipL: 13, sleeveL: 22, sleeveW: 12, reliefL: 3, cordW: 7.5, dangleX: 142, dangleY: 143, floor: 146,
    dropX: 122, looseH1: 42, looseSag: 120, humpH: 64, tautSag: 5, longSag: 28, dropH1: 24,
    dropSag: 58, dropH2: 40, dip: 20, pegR: 5,
  },
};

interface End {
  /** tip position */
  x: number;
  y: number;
  /** pointing angle in degrees, 0 = right, 90 = down */
  a: number;
}

interface Pose {
  e1: End;
  e2: End;
  h1: number;
  h2: number;
  sag1: number;
  sag2: number;
}

interface Model {
  g: Geo;
  /** distance from a plug's tip to where the cord leaves it */
  PL: number;
  peg: { x: number; y: number };
  targets: Record<CordMode, Pose>;
}

const RAD = Math.PI / 180;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const f = (n: number) => n.toFixed(1);

function lerpEnd(a: End, b: End, t: number): End {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), a: lerp(a.a, b.a, t) };
}

function lerpPose(a: Pose, b: Pose, t: number): Pose {
  return {
    e1: lerpEnd(a.e1, b.e1, t),
    e2: lerpEnd(a.e2, b.e2, t),
    h1: lerp(a.h1, b.h1, t),
    h2: lerp(a.h2, b.h2, t),
    sag1: lerp(a.sag1, b.sag1, t),
    sag2: lerp(a.sag2, b.sag2, t),
  };
}

/** The four points of the cord's curve for a pose. */
function curve(p: Pose, PL: number): [number, number, number, number, number, number, number, number] {
  const d1x = Math.cos(p.e1.a * RAD);
  const d1y = Math.sin(p.e1.a * RAD);
  const d2x = Math.cos(p.e2.a * RAD);
  const d2y = Math.sin(p.e2.a * RAD);
  const a1x = p.e1.x - d1x * PL;
  const a1y = p.e1.y - d1y * PL;
  const a2x = p.e2.x - d2x * PL;
  const a2y = p.e2.y - d2y * PL;
  return [
    a1x,
    a1y,
    a1x - d1x * p.h1,
    a1y - d1y * p.h1 + p.sag1,
    a2x - d2x * p.h2,
    a2y - d2y * p.h2 + p.sag2,
    a2x,
    a2y,
  ];
}

function pathOf(p: Pose, PL: number): string {
  const c = curve(p, PL);
  return `M${f(c[0])} ${f(c[1])}C${f(c[2])} ${f(c[3])} ${f(c[4])} ${f(c[5])} ${f(c[6])} ${f(c[7])}`;
}

function plugTransform(e: End): string {
  return `translate(${f(e.x)} ${f(e.y)}) rotate(${f(e.a)})`;
}

function buildModel(g: Geo): Model {
  const PL = g.tipL + g.sleeveL + g.reliefL;
  const callerEnd: End = { x: g.cx, y: g.jy, a: 180 };
  const dangle2: End = { x: g.dangleX, y: g.dangleY, a: 90 };
  const loose: Pose = { e1: callerEnd, e2: dangle2, h1: g.looseH1, sag1: g.looseSag, h2: g.humpH, sag2: 0 };

  // The cord rises over a brass peg before the plug hangs down. Find the top of that rise and put the peg under it.
  const c = curve(loose, PL);
  let top = { x: c[6], y: c[7] };
  for (let t = 0.5; t <= 1; t += 0.004) {
    const u = 1 - t;
    const y = u * u * u * c[1] + 3 * u * u * t * c[3] + 3 * u * t * t * c[5] + t * t * t * c[7];
    if (y < top.y) {
      const x = u * u * u * c[0] + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6];
      top = { x, y };
    }
  }
  const peg = { x: top.x, y: top.y + g.cordW / 2 + g.pegR - 1 };
  const attachY = g.dangleY - PL;
  const parkH = Math.max(6, (attachY - top.y) / 0.75);
  const dangle1: End = { x: 2 * peg.x - g.dangleX, y: g.dangleY, a: 90 };

  const holdEnd: End = { x: g.hx, y: g.jy, a: 0 };
  const omaEnd: End = { x: g.ox, y: g.jy, a: 0 };
  const dropEnd: End = { x: g.dropX, y: g.floor - g.sleeveW / 2 - 1, a: 0 };
  const holdSpan = g.hx - PL - (g.cx + PL);
  const omaSpan = g.ox - PL - (g.cx + PL);

  return {
    g,
    PL,
    peg,
    targets: {
      parked: { e1: dangle1, e2: dangle2, h1: parkH, h2: parkH, sag1: 0, sag2: 0 },
      loose,
      hold: { e1: callerEnd, e2: holdEnd, h1: holdSpan / 3, h2: holdSpan / 3, sag1: g.tautSag, sag2: g.tautSag },
      plugged: { e1: callerEnd, e2: omaEnd, h1: omaSpan / 3, h2: omaSpan / 3, sag1: g.longSag, sag2: g.longSag },
      dropped: { e1: callerEnd, e2: dropEnd, h1: g.dropH1, h2: g.dropH2, sag1: g.dropSag, sag2: g.cordW * 0.2 },
    },
  };
}

type Kind = "plug" | "hold" | "drop" | "answer" | "park" | "plain";

interface Anim {
  from: Pose;
  to: Pose;
  start: number;
  kind: Kind;
}

function kindFor(prev: CordMode, next: CordMode): Kind {
  if (next === "plugged") return "plug";
  if (next === "hold") return "hold";
  if (next === "dropped") return "drop";
  if (next === "parked") return "park";
  if (next === "loose" && prev === "parked") return "answer";
  return "plain";
}

function tween(a: Anim, t: number, dur: number): { pose: Pose; done: boolean } {
  const p = clamp01(t / dur);
  return { pose: lerpPose(a.from, a.to, easeInOutCubic(p)), done: p >= 1 };
}

/** Where everything is `t` ms into a change of state. */
function choreograph(a: Anim, t: number, g: Geo): { pose: Pose; done: boolean } {
  switch (a.kind) {
    case "plug": {
      // pulled back out of the hold jack, carried across in a shallow dip, pushed home
      const p = clamp01(t / 640);
      const e = easeInOutCubic(p);
      const pose = lerpPose(a.from, a.to, e);
      const carry = Math.sin(Math.PI * e);
      const pull = p < 0.28 ? Math.sin((Math.PI * p) / 0.28) : 0;
      pose.e2 = { x: pose.e2.x - g.tipL * 1.3 * pull, y: pose.e2.y + g.dip * carry, a: pose.e2.a + 9 * carry };
      return { pose, done: p >= 1 };
    }
    case "drop": {
      // yanked back toward the caller's side, falls under gravity, bounces twice on the shelf
      const fall = a.to.e2.y - a.from.e2.y;
      if (fall < g.H * 0.08) return tween(a, t, 560);
      const G = 9.2 * g.H;
      const delay = 70;
      const tf = Math.max(0, t - delay) / 1000;
      const t1 = Math.sqrt((2 * fall) / G);
      const bounce = 0.34;
      const v1 = G * t1 * bounce;
      const f1 = (2 * v1) / G;
      const v2 = v1 * bounce;
      const f2 = (2 * v2) / G;
      let y: number;
      if (tf < t1) {
        y = a.from.e2.y + 0.5 * G * tf * tf;
      } else if (tf < t1 + f1) {
        const u = tf - t1;
        y = a.to.e2.y - (v1 * u - 0.5 * G * u * u);
      } else if (tf < t1 + f1 + f2) {
        const u = tf - t1 - f1;
        y = a.to.e2.y - (v2 * u - 0.5 * G * u * u);
      } else {
        y = a.to.e2.y;
      }
      const total = Math.max(620, delay + (t1 + f1 + f2) * 1000);
      const p = clamp01(t / 620);
      const e = easeOutCubic(p);
      const pose = lerpPose(a.from, a.to, e);
      pose.e2 = { x: pose.e2.x, y, a: pose.e2.a + 9 * Math.sin(Math.PI * p) * (1 - p) };
      return { pose, done: t >= total };
    }
    case "answer": {
      // the near plug swings up from the peg into the caller's jack
      const p = clamp01(t / 640);
      const e = easeInOutCubic(p);
      const pose = lerpPose(a.from, a.to, e);
      pose.e1 = { x: pose.e1.x, y: pose.e1.y - g.dip * 0.6 * Math.sin(Math.PI * e), a: pose.e1.a };
      return { pose, done: p >= 1 };
    }
    case "hold":
      return tween(a, t, 560);
    case "park":
      return tween(a, t, 700);
    default:
      return tween(a, t, 600);
  }
}

/** The dangling plug swings like a pendulum under its peg. `tau` is ms since the cord went loose. */
function sway(p: Pose, tau: number, g: Geo, PL: number): Pose {
  const amp = (2.6 + 7 * Math.exp(-tau / 900)) * RAD;
  const phi = amp * Math.sin((2 * Math.PI * tau) / 3200);
  const pivotY = p.e2.y - PL - g.cordW;
  const L = p.e2.y - pivotY;
  return {
    ...p,
    e2: { x: p.e2.x - L * Math.sin(phi), y: pivotY + L * Math.cos(phi), a: p.e2.a + phi / RAD },
    sag1: p.sag1 + g.looseSag * 0.02 * Math.sin((2 * Math.PI * tau) / 4100 + 0.8),
  };
}

function Plug({ g }: { g: Geo }) {
  const w = g.sleeveW;
  const back = -(g.tipL + g.sleeveL);
  return (
    <>
      <rect className="crd-plug-dark" x={back - g.reliefL - 1} y={-w * 0.3} width={g.reliefL + 3} height={w * 0.6} rx={w * 0.12} />
      <rect className="crd-plug-sleeve" x={back} y={-w / 2} width={g.sleeveL} height={w} rx={w * 0.22} />
      <rect className="crd-plug-sheen" x={back + w * 0.2} y={-w * 0.32} width={g.sleeveL - w * 0.4} height={w * 0.14} rx={w * 0.07} />
      <rect className="crd-plug-dark" x={back + g.sleeveL * 0.2} y={-w / 2} width={w * 0.09} height={w} />
      <rect className="crd-plug-dark" x={back + g.sleeveL * 0.36} y={-w / 2} width={w * 0.09} height={w} />
      <rect className="crd-plug-dark" x={back + g.sleeveL * 0.52} y={-w / 2} width={w * 0.09} height={w} />
      <rect className="crd-plug-dark" x={-g.tipL - w * 0.1} y={-w * 0.38} width={w * 0.2} height={w * 0.76} rx={w * 0.05} />
      <rect className="crd-plug-sleeve" x={-g.tipL} y={-w * 0.19} width={g.tipL - w * 0.2} height={w * 0.38} />
      <circle className="crd-plug-sleeve" cx={-w * 0.22} cy={0} r={w * 0.23} />
    </>
  );
}

function Jack({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle className="crd-jack-plate" r={r * 1.28} />
      <circle className="crd-jack-ring" r={r} />
      <circle className="crd-jack-hole" r={r * 0.52} />
      <path
        className="crd-jack-glint"
        d={`M${f(-r * 0.76)} ${f(-r * 0.2)}A${f(r * 0.79)} ${f(r * 0.79)} 0 0 1 ${f(-r * 0.2)} ${f(-r * 0.76)}`}
        strokeWidth={r * 0.09}
      />
    </g>
  );
}

export interface CordProps {
  mode: CordMode;
  lamp: LampColor;
  /** the lamp pulses slowly: something is being waited for */
  pulse?: boolean;
  size?: CordSize;
  /** no animation at all (illustrations) */
  still?: boolean;
  /** draw the brass peg the idle cord hangs over (default true) */
  peg?: boolean;
  /** what the picture shows, for screen readers */
  label: string;
  className?: string;
}

export function Cord({ mode, lamp, pulse = false, size = "full", still = false, peg: showPeg = true, label, className }: CordProps) {
  const model = useMemo(() => buildModel(GEO[size]), [size]);
  const { g, PL, peg } = model;
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");

  // The first paint comes from React. After that the animation loop owns these attributes.
  const first = useRef<{ size: CordSize; d: string; t1: string; t2: string } | null>(null);
  if (!first.current || first.current.size !== size) {
    const p = model.targets[mode];
    first.current = { size, d: pathOf(p, PL), t1: plugTransform(p.e1), t2: plugTransform(p.e2) };
  }

  const paths = useRef<(SVGPathElement | null)[]>([]);
  const plug1 = useRef<SVGGElement | null>(null);
  const plug2 = useRef<SVGGElement | null>(null);
  const st = useRef<{
    mounted: boolean;
    mode: CordMode;
    pose: Pose;
    anim: Anim | null;
    wobble: { start: number; amp: number } | null;
    entered: number;
    raf: number;
  }>({ mounted: false, mode, pose: model.targets[mode], anim: null, wobble: null, entered: -1e7, raf: 0 });

  useEffect(() => {
    const s = st.current;
    const reduced =
      still || (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const target = model.targets[mode];

    const draw = (p: Pose) => {
      const d = pathOf(p, PL);
      for (const el of paths.current) el?.setAttribute("d", d);
      plug1.current?.setAttribute("transform", plugTransform(p.e1));
      plug2.current?.setAttribute("transform", plugTransform(p.e2));
    };

    const step = (now: number) => {
      s.raf = 0;
      const to = model.targets[s.mode];
      let pose = to;
      let busy = false;
      if (s.anim) {
        const r = choreograph(s.anim, now - s.anim.start, g);
        pose = r.pose;
        busy = true;
        if (r.done) {
          const kind = s.anim.kind;
          s.anim = null;
          pose = to;
          // the cord keeps moving for a moment after the plug has stopped
          if (kind === "plug") s.wobble = { start: now, amp: g.longSag * 0.5 };
          else if (kind === "hold") s.wobble = { start: now, amp: g.tautSag * 1.4 };
        }
      }
      if (s.wobble) {
        const tw = now - s.wobble.start;
        if (tw > 900) {
          s.wobble = null;
        } else {
          const k = -s.wobble.amp * Math.exp(-tw / 230) * Math.sin((2 * Math.PI * tw) / 250);
          pose = { ...pose, sag1: pose.sag1 + k, sag2: pose.sag2 + k };
          busy = true;
        }
      }
      if (s.mode === "loose") {
        pose = sway(pose, now - s.entered, g, PL);
        busy = true;
      }
      s.pose = pose;
      draw(pose);
      if (busy) s.raf = requestAnimationFrame(step);
    };

    if (!s.mounted) {
      s.mounted = true;
      s.mode = mode;
      s.pose = target;
      draw(target);
    } else if (s.mode !== mode) {
      const prev = s.mode;
      s.mode = mode;
      s.wobble = null;
      if (reduced) {
        s.anim = null;
        s.pose = target;
        draw(target);
      } else {
        s.anim = { from: s.pose, to: target, start: performance.now(), kind: kindFor(prev, mode) };
        if (mode === "loose") s.entered = performance.now();
      }
    }
    if (!reduced && (s.anim || s.wobble || mode === "loose") && !s.raf) {
      s.raf = requestAnimationFrame(step);
    }
    return () => {
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
    };
  }, [mode, still, model, g, PL]);

  const lit = lamp !== "off";
  const init = first.current;

  return (
    <svg
      className={`crd crd--${mode}${className ? ` ${className}` : ""}`}
      viewBox={`0 0 ${g.W} ${g.H}`}
      role="img"
      aria-label={label}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <filter id={`${uid}-glow`} x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation={g.lampR * 0.42} />
        </filter>
      </defs>

      <line className="crd-shelf" x1={0} x2={g.W} y1={g.floor + g.cordW * 0.35} y2={g.floor + g.cordW * 0.35} strokeWidth={Math.max(1, g.cordW * 0.12)} />

      <Jack x={g.cx} y={g.jy} r={g.jackR} />
      <Jack x={g.ox} y={g.jy} r={g.jackR} />
      <Jack x={g.hx} y={g.jy} r={g.holdR} />

      <g
        className={`crd-lamp crd-lamp--${lamp}${lit ? " crd-lamp--lit" : ""}${pulse && !still ? " crd-lamp--pulse" : ""}`}
        transform={`translate(${g.hx} ${g.lampY})`}
      >
        <circle className="crd-lamp-glow" r={g.lampR * 1.5} filter={`url(#${uid}-glow)`} />
        <circle className="crd-lamp-bezel" r={g.lampR * 1.22} />
        <circle className="crd-lamp-rim" r={g.lampR * 1.08} />
        <circle className="crd-lamp-back" r={g.lampR * 0.92} />
        <circle className="crd-lamp-glass" r={g.lampR * 0.92} />
        <ellipse className="crd-lamp-glint" cx={-g.lampR * 0.3} cy={-g.lampR * 0.36} rx={g.lampR * 0.3} ry={g.lampR * 0.17} transform="rotate(-28)" />
      </g>

      {showPeg && (
        <>
          <circle className="crd-peg-base" cx={peg.x} cy={peg.y} r={g.pegR * 1.45} />
          <circle className="crd-peg" cx={peg.x} cy={peg.y} r={g.pegR} />
        </>
      )}

      <path
        ref={(el) => {
          paths.current[0] = el;
        }}
        className="crd-cord-shadow"
        d={init.d}
        strokeWidth={g.cordW * 1.1}
        transform={`translate(0 ${f(g.cordW * 0.4)})`}
      />
      <path
        ref={(el) => {
          paths.current[1] = el;
        }}
        className="crd-cord"
        d={init.d}
        strokeWidth={g.cordW}
      />
      <path
        ref={(el) => {
          paths.current[2] = el;
        }}
        className="crd-cord-braid"
        d={init.d}
        strokeWidth={g.cordW * 0.62}
        strokeDasharray={`${f(g.cordW * 0.16)} ${f(g.cordW * 0.42)}`}
      />
      <path
        ref={(el) => {
          paths.current[3] = el;
        }}
        className="crd-cord-light"
        d={init.d}
        strokeWidth={Math.max(1, g.cordW * 0.13)}
        transform={`translate(0 ${f(-g.cordW * 0.27)})`}
      />

      <g ref={plug1} transform={init.t1}>
        <Plug g={g} />
      </g>
      <g ref={plug2} transform={init.t2}>
        <Plug g={g} />
      </g>
    </svg>
  );
}

export interface CordRailProps extends CordProps {
  /** label plate over the caller's jack */
  left: ReactNode;
  /** label plate over Oma's jack */
  right: ReactNode;
  /** the word next to Hilde's lamp: state is never colour alone */
  word: string;
  holdLabel?: boolean;
}

/**
 * The jack field: the cord with its three label plates. Text is HTML over the drawing so it stays sharp
 * and takes its size from the surrounding screen (font-size of `.crd-rail`).
 */
export function CordRail({ left, right, word, holdLabel = true, className, ...cord }: CordRailProps) {
  const g = GEO[cord.size ?? "full"];
  const pct = (n: number, of: number) => `${((n / of) * 100).toFixed(3)}%`;
  const lampTop = pct(g.lampY, g.H);
  return (
    <div className={`crd-rail crd-rail--${cord.size ?? "full"}${className ? ` ${className}` : ""}`} style={{ aspectRatio: `${g.W} / ${g.H}` }}>
      <Cord {...cord} />
      <div className="crd-rail-left">{left}</div>
      <div className="crd-rail-right">{right}</div>
      <div className="crd-rail-hilde crd-rail-hilde--name" style={{ right: pct(g.W - g.hx + g.lampR * 1.9, g.W), top: lampTop }} aria-hidden="true">
        Hilde
      </div>
      <div className="crd-rail-hilde crd-rail-hilde--word" style={{ left: pct(g.hx + g.lampR * 1.9, g.W), top: lampTop }}>
        {word}
      </div>
      {holdLabel && (
        <div className="crd-rail-hold" style={{ left: pct(g.hx + g.holdR * 1.9, g.W), top: pct(g.jy - g.holdR * 0.2, g.H) }} aria-hidden="true">
          Hold
        </div>
      )}
    </div>
  );
}
