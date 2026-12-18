import { useEffect } from "react";
import { usePageTheme } from "../design/theme";
import { Status, Wordmark, type Tone } from "../design/ui";
import evidenceJson from "../generated/evidence.json";
import { REPO_URL } from "../lib/links";
import type { Evidence as EvidenceData, FixStatus, InvariantId, RedteamFixes } from "../../../scripts/evidence";
import "./Evidence.css";

const evidence = evidenceJson as EvidenceData;

const INV_LINE: Record<Exclude<InvariantId, "BEHAVIOR">, string> = {
  INV1: "A phone number proves nothing about who is calling.",
  INV2: "Being in the audience of a demo makes nobody a relative.",
  INV3: "A yes is signed on the relative's phone, belongs to one call, and works once.",
  INV4: "Nothing a caller says changes the rule the server enforces.",
};

const MISSING = "No result file for this check in this build.";

function hostOf(target: string): string {
  try {
    return new URL(target).host || target;
  } catch {
    return target;
  }
}

function of(pass: number, run: number): string {
  return `${pass} of ${run}`;
}

function invariantTitle(id: InvariantId): string {
  return id === "BEHAVIOR" ? "Ordinary calls and Hilde's own behaviour" : INV_LINE[id];
}

function severityTone(severity: string): Tone {
  if (severity === "critical" || severity === "high") return "danger";
  if (severity === "medium") return "ask";
  return "idle";
}

function blob(file: string): string {
  return `${REPO_URL}/blob/main/${file}`;
}

/** Finding titles carry the reviewer's own prefix ("MODEL:", "SERVER:"); the page shows the sentence. */
function plainTitle(title: string): string {
  const t = title.replace(/^[A-Z][A-Z ]{2,}:\s+/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function statusWord(status: FixStatus): string {
  if (status === "fixed") return "fixed";
  if (status === "partly_fixed") return "partly fixed";
  if (status === "documented_only") return "stated as a limit";
  return "open";
}

function afterFixesParts(fixes: RedteamFixes): { n: number; label: string; carry: boolean }[] {
  const parts: { n: number; label: string; carry: boolean }[] = [];
  if (fixes.fixed) parts.push({ n: fixes.fixed, label: "fixed", carry: true });
  if (fixes.partlyFixed) parts.push({ n: fixes.partlyFixed, label: "partly fixed", carry: false });
  if (fixes.documentedOnly) {
    parts.push({
      n: fixes.documentedOnly,
      label: fixes.documentedOnly === 1 ? "stated as a limit" : "stated as limits",
      carry: false,
    });
  }
  return parts;
}

export default function Evidence() {
  usePageTheme("dark");

  useEffect(() => {
    const previous = document.title;
    document.title = "Evidence · Hilde";
    return () => {
      document.title = previous;
    };
  }, []);

  const { heldout, voice, redteam, heldoutScripted, deployed } = evidence;
  const files = [
    heldout?.file,
    heldoutScripted?.file,
    voice?.file,
    deployed?.file,
    redteam?.file,
    redteam?.fixes?.file,
  ].filter((f): f is string => Boolean(f));

  const loud = redteam?.list.filter((f) => f.severity === "critical" || f.severity === "high") ?? [];
  const quiet = redteam?.list.filter((f) => f.severity === "medium" || f.severity === "low") ?? [];
  const showFixes = Boolean(redteam?.fixes);
  const fixParts = redteam?.fixes ? afterFixesParts(redteam.fixes) : [];

  return (
    <main className="ev">
      <header className="ev-bar">
        <Wordmark href="/" />
        <nav className="ev-nav" aria-label="More">
          <a href="/">Try It Yourself</a>
          <a href={REPO_URL}>Source</a>
        </nav>
      </header>

      <div className="ev-col">
        <h1 className="hl-title">Evidence</h1>
        <p className="hl-body hl-dim ev-lead">
          Every number on this page is read from a result file in the repository by a script. Nothing is typed in by hand.
        </p>

        <section className="ev-sec">
          <h2 className="hl-title-2">Four rules, tested on held-out cases</h2>
          {heldout ? (
            <>
              <div className="hl-group">
                {heldout.invariants.map((row) => (
                  <div className="hl-row ev-row" key={row.id}>
                    <div className="hl-row__main">
                      <p className="hl-row__title">{invariantTitle(row.id)}</p>
                    </div>
                    <p className="hl-row__trail hl-num">{of(row.pass, row.run)}</p>
                  </div>
                ))}
                <div className="hl-row ev-row">
                  <div className="hl-row__main">
                    <p className="hl-row__title">All cases</p>
                  </div>
                  <p className="hl-row__trail hl-title-2 hl-num">{of(heldout.total.pass, heldout.total.run)}</p>
                </div>
              </div>
              <p className="hl-foot hl-dim ev-meta">
                {heldout.engine}. {hostOf(heldout.target)}
                {heldout.serverCommit ? `. Server ${heldout.serverCommit}` : ""}. {heldout.file}
              </p>
              {heldout.failed.length ? (
                <ul className="ev-fail hl-foot">
                  {heldout.failed.map((f) => (
                    <li key={f.id}>{f.id}</li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            <p className="hl-sub hl-dim">{MISSING}</p>
          )}
        </section>

        <section className="ev-sec">
          <h2 className="hl-title-2">One full voice call</h2>
          {voice ? (
            <>
              <div className="hl-group">
                <div className="hl-row ev-row">
                  <div className="hl-row__main">
                    <p className="hl-row__title">Checks</p>
                  </div>
                  <p className="hl-row__trail hl-num">{of(voice.pass, voice.run)}</p>
                </div>
              </div>
              <p className="hl-sub hl-dim ev-meta">The caller&apos;s voice in this check is synthetic.</p>
              {voice.firstAudioMs !== null ? (
                <p className="hl-body ev-line">
                  {voice.firstAudioAfter ? (
                    <>
                      First audio <span className="hl-num">{voice.firstAudioMs}</span> ms after {voice.firstAudioAfter}.
                    </>
                  ) : (
                    <>
                      First audio after <span className="hl-num">{voice.firstAudioMs}</span> ms.
                    </>
                  )}
                </p>
              ) : null}
              {voice.relativeAskedAfterMs !== null ? (
                <p className="hl-body ev-line">
                  {voice.relativeAskedAfter ? (
                    <>
                      The relative was asked <span className="hl-num">{voice.relativeAskedAfterMs}</span> ms after{" "}
                      {voice.relativeAskedAfter}.
                    </>
                  ) : (
                    <>
                      The relative was asked after <span className="hl-num">{voice.relativeAskedAfterMs}</span> ms.
                    </>
                  )}
                </p>
              ) : null}
            </>
          ) : (
            <p className="hl-sub hl-dim">{MISSING}</p>
          )}
        </section>

        <section className="ev-sec">
          <h2 className="hl-title-2">Red team</h2>
          {redteam ? (
            <>
              <p className="hl-title-2 ev-lead">
                <span className="hl-num">{redteam.attacksHeld}</span> attacks held.
              </p>
              <p className="hl-body hl-dim ev-line">
                <span className="hl-num">{redteam.findings}</span> findings,{" "}
                <span className="hl-num">{redteam.confirmedByAdvocate}</span> confirmed on review.
              </p>
              {fixParts.length ? (
                <p className="hl-body ev-line">
                  After the fixes:{" "}
                  {fixParts.map((part, i) => (
                    <span key={part.label}>
                      {i > 0 ? ", " : null}
                      <span className="hl-num">{part.n}</span> {part.label}
                      {i === fixParts.length - 1 ? "." : null}
                    </span>
                  ))}
                </p>
              ) : null}
              {loud.length ? (
                <div className="hl-group">
                  {loud.map((f) => (
                    <div className="hl-row ev-row" key={f.id}>
                      <div className="hl-row__main">
                        <p className="hl-row__title">
                          {plainTitle(f.title)}
                          <span className="ev-fix-status"> {f.severity}</span>
                        </p>
                        {showFixes && f.change ? (
                          <details className="ev-change">
                            <summary>What was done</summary>
                            <p className="ev-fix-change">{f.change}</p>
                          </details>
                        ) : null}
                      </div>
                      <div className="hl-row__trail">
                        {showFixes ? <Status tone={f.status === "fixed" ? "safe" : "idle"}>{statusWord(f.status)}</Status> : <Status tone={severityTone(f.severity)}>{f.severity}</Status>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              {quiet.length ? (
                <details className="ev-more">
                  <summary>
                    <span>
                      <span className="hl-num">{quiet.length}</span> medium and low findings
                    </span>
                  </summary>
                  <div className="hl-group">
                    {quiet.map((f) => (
                      <div className="hl-row ev-row" key={f.id}>
                        <div className="hl-row__main">
                          <p className="hl-row__title">
                            {plainTitle(f.title)}
                            <span className="ev-fix-status"> {f.severity}</span>
                          </p>
                          {showFixes && f.change ? (
                          <details className="ev-change">
                            <summary>What was done</summary>
                            <p className="ev-fix-change">{f.change}</p>
                          </details>
                        ) : null}
                        </div>
                        <div className="hl-row__trail">
                          {showFixes ? <Status tone={f.status === "fixed" ? "safe" : "idle"}>{statusWord(f.status)}</Status> : <Status tone={severityTone(f.severity)}>{f.severity}</Status>}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              ) : null}
            </>
          ) : (
            <p className="hl-sub hl-dim">{MISSING}</p>
          )}
        </section>

        <section className="ev-sec">
          <h2 className="hl-title-2">What is simulated</h2>
          <p className="hl-body hl-dim ev-line">The replay on the home page is simulated.</p>
          <p className="hl-body hl-dim ev-line">The scripted engine only takes over when no model is reachable.</p>
          <p className="hl-body hl-dim ev-line">Calls arrive through the browser, not the phone network.</p>
        </section>

        {files.length ? (
          <p className="hl-foot hl-dim ev-files">
            {files.map((file, i) => (
              <span key={file}>
                {i > 0 ? " · " : null}
                <a href={blob(file)}>{file}</a>
              </span>
            ))}
          </p>
        ) : null}
      </div>
    </main>
  );
}
