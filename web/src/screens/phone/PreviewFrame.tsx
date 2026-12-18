/**
 * Frame for the design previews of the phone screens (/preview/caller, /preview/family, /preview/oma).
 *
 *   ?state=<fixtureName>   which fixture to show (default: the first one)
 *   ?chrome=0              hide the state switcher, the screen fills the window
 *   ?frame=340x700         show the screen in a fixed frame of that size, like the practice household embeds it
 *
 * Design review only. No server, no storage.
 */
import "./preview-frame.css";
import { useCallback, useState, type ReactNode } from "react";

export interface PreviewParams<N extends string> {
  state: N;
  setState(next: N): void;
  chrome: boolean;
  frame: { width: number; height: number } | null;
  /** true when the address asks for live motion (?live=1): meters move, countdowns may restart */
  live: boolean;
}

export function usePreviewParams<N extends string>(names: readonly N[]): PreviewParams<N> {
  const first = names[0] as N;
  const read = (): URLSearchParams => new URLSearchParams(window.location.search);
  const [state, setLocal] = useState<N>(() => {
    const wanted = read().get("state");
    const hit = names.find((n) => n.toLowerCase() === (wanted ?? "").toLowerCase());
    return hit ?? first;
  });

  const setState = useCallback((next: N) => {
    const q = new URLSearchParams(window.location.search);
    q.set("state", next);
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
    setLocal(next);
  }, []);

  const q = read();
  const m = /^(\d{2,4})(?:x(\d{2,4}))?$/.exec(q.get("frame") ?? "");
  const frame = m ? { width: Number(m[1]), height: Number(m[2] ?? 700) } : null;
  return { state, setState, chrome: q.get("chrome") !== "0", frame, live: q.get("live") === "1" };
}

export function PreviewFrame<N extends string>(props: {
  title: string;
  names: readonly N[];
  params: PreviewParams<N>;
  children: ReactNode;
}) {
  const { names, params } = props;
  const index = names.indexOf(params.state);
  const step = (by: number) => {
    const next = names[(index + by + names.length) % names.length];
    if (next !== undefined) params.setState(next);
  };
  return (
    <div className="ph-preview">
      {params.chrome ? (
        <div className="ph-preview__bar">
          <span>{props.title}</span>
          <button type="button" onClick={() => step(-1)} aria-label="Previous state">
            ‹
          </button>
          <select
            aria-label="State"
            value={params.state}
            onChange={(e) => {
              const next = names.find((n) => n === e.target.value);
              if (next !== undefined) params.setState(next);
            }}
          >
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => step(1)} aria-label="Next state">
            ›
          </button>
        </div>
      ) : null}
      <div className="ph-preview__stage">
        <div
          className={`ph-preview__screen${params.frame ? " ph-preview__screen--framed hl-frame" : ""}`}
          style={params.frame ? { width: params.frame.width, height: params.frame.height } : undefined}
        >
          {props.children}
        </div>
      </div>
    </div>
  );
}
