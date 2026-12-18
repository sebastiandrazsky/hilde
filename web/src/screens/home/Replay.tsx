/**
 * The scam call, replayed as the line. SIMULATED: it steps through fixture snapshots (fixtures/stage.ts), no
 * server and no model are involved, and the label under it says so. The practice household runs on the live server.
 */
import { useEffect, useMemo, useState } from "react";
import type { StageView } from "../../../../shared/protocol";
import { useNow } from "../../design/useNow";
import { buildPlayScam } from "../../fixtures/stage";
import { Scene } from "../stage/Scene";
import { currentVerification, shownCall, splitSentence, stageStatus } from "../stage/status";

/** how long the last picture (the cut line) stays before the call starts again */
const HOLD_MS = 6000;

/**
 * The cut shown on the home page: quiet line, Hilde answers, the claim, the real relative is asked, the line is cut.
 * Indexes into buildPlayScam(), each with how long it stays. A first-time visitor sees the claim after about two
 * seconds, the question to the relative after five and the cut after eight and a half.
 */
const CUT: ReadonlyArray<readonly [index: number, stayMs: number]> = [
  [0, 700],
  [1, 1600],
  [6, 2800],
  [8, 3400],
  [12, HOLD_MS],
];

/**
 * The stage fixtures carry the presenter's household (Sebastian, 10,000 euros). The home page tells the same story
 * with the practice household's cast, so the replay rehearses the line the visitor is about to say there:
 * "Oma, it's Lukas. I need 20,000 euros today."
 */
function recast<T>(frames: T): T {
  const text = JSON.stringify(frames).replaceAll("Sebastian", "Lukas").replaceAll("10,000", "20,000").replaceAll('"amountEur":10000', '"amountEur":20000');
  return JSON.parse(text) as T;
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Replay() {
  const [view, setView] = useState<StageView | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    const frames = recast(buildPlayScam());
    // ?frame=N holds one picture (used by the screenshot checks). Reduced motion: no moving story, show how it ends.
    const held = Number(new URLSearchParams(window.location.search).get("frame") ?? Number.NaN);
    if (Number.isInteger(held) || reducedMotion()) {
      const at = Number.isInteger(held) ? Math.min(Math.max(held, 0), frames.length - 1) : frames.length - 1;
      setView(frames[at]?.view ?? null);
      return;
    }
    let i = 0;
    let timer = 0;
    const show = () => {
      const step = CUT[i];
      const frame = step ? frames[step[0]] : undefined;
      if (!step || !frame) return;
      setView(frame.view);
      i += 1;
      timer = window.setTimeout(i < CUT.length ? show : () => setRound((r) => r + 1), step[1]);
    };
    show();
    return () => window.clearTimeout(timer);
  }, [round]);

  const offset = useMemo(() => (view ? view.serverTime - Date.now() : 0), [view]);
  const now = useNow(250, view?.activeCall != null) + offset;

  if (!view) return <div className="hom-replay__stage" aria-hidden="true" />;
  const status = stageStatus(view);
  const call = shownCall(view);
  const v = call ? currentVerification(call) : null;
  const [first, rest] = splitSentence(status.sentence);

  return (
    <div className="hom-replay__stage">
      {/* the sentence changes every few seconds: screen readers get the section's own description instead */}
      <p className="hom-replay__say" key={status.sentence} aria-hidden="true">
        <span>{first}</span>
        {rest ? <span className="hom-replay__rest">{rest}</span> : null}
      </p>
      <Scene status={status} call={call} household={view.household} verification={v} now={now} />
    </div>
  );
}
