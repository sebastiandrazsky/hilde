import { useEffect, useMemo, useState } from "react";
import type { StageView } from "../../../shared/protocol";
import PreviewChrome, { previewHref, previewParams } from "../design/PreviewChrome";
import { buildPlayScam, buildStageFixtures, type StageFixtureName } from "../fixtures/stage";
import Stage from "../screens/Stage";
import type { Connection } from "../screens/contracts";

/**
 * /preview/stage
 *   ?state=<fixture>          one of the names below (default: idle)
 *   ?play=1                   run the whole scam call, from the quiet line to the blocked call
 *   ?conn=reconnecting        or offline: the connection banner
 *   ?compact=1&w=900&h=600    compact mode in a box of that size (as inside the practice household)
 *   ?chrome=0                 hide the switcher (for screenshots)
 */
const NAMES: StageFixtureName[] = [
  "idle",
  "screening_early",
  "screening_claim",
  "verifying",
  "blocked",
  "ringing_oma",
  "connected",
  "no_answer",
  "message_taken",
  "text_mode_scripted",
];

function isName(s: string | null): s is StageFixtureName {
  return !!s && (NAMES as string[]).includes(s);
}

export default function StagePreview() {
  const q = previewParams();
  const stateParam = q.get("state");
  const name: StageFixtureName = isName(stateParam) ? stateParam : "idle";
  const playing = q.get("play") === "1";
  const compact = q.get("compact") === "1";
  const connParam = q.get("conn");
  const connection: Connection = connParam === "reconnecting" || connParam === "offline" ? connParam : "online";
  const w = Number(q.get("w")) || 900;
  const h = Number(q.get("h")) || 600;

  const fixtures = useMemo(() => buildStageFixtures(), []);
  const [played, setPlayed] = useState<StageView | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const frames = buildPlayScam();
    let i = 0;
    let timer = 0;
    const show = () => {
      const frame = frames[i];
      if (!frame) return;
      setPlayed(frame.view);
      i += 1;
      const next = frames[i];
      if (next) timer = window.setTimeout(show, next.afterMs);
    };
    show();
    return () => window.clearTimeout(timer);
  }, [playing, round]);

  const view = playing && played ? played : fixtures[name];

  const stage = <Stage view={view} connection={connection} compact={compact} />;

  return (
    <>
      {compact ? (
        <div style={{ minHeight: "100%", display: "grid", placeItems: "center", background: "var(--ink)", padding: 16 }}>
          <div style={{ width: w, height: h, maxWidth: "100%", borderRadius: "var(--radius-m)", overflow: "hidden" }}>{stage}</div>
        </div>
      ) : (
        stage
      )}
      <PreviewChrome
        title="Stage"
        states={NAMES}
        current={playing ? "" : name}
        extra={
          <>
            {playing ? (
              <button type="button" className="pvc-link" aria-pressed="true" onClick={() => setRound((r) => r + 1)}>
                replay scam
              </button>
            ) : (
              <a className="pvc-link" href={previewHref({ play: "1" })}>
                play scam
              </a>
            )}
            <a className="pvc-link" href={previewHref({ conn: connection === "online" ? "reconnecting" : null })} aria-current={connection !== "online" ? "page" : undefined}>
              reconnecting
            </a>
            <a className="pvc-link" href={previewHref({ compact: compact ? null : "1" })} aria-current={compact ? "page" : undefined}>
              compact
            </a>
          </>
        }
      />
    </>
  );
}
