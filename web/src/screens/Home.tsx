import { CordRail } from "../design/Cord";
import "../design/board.css";
import type { HomeScreenProps } from "./contracts";
import "./Home.css";

/**
 * The front door: the problem, what Hilde is, and one button that opens a private practice household.
 * Pure: it shows the health it is given and calls createSandbox.
 */
export default function Home({ health, creating, error, actions }: HomeScreenProps) {
  const status = !health
    ? { lamp: "off", word: "Checking the switchboard", pulse: true }
    : !health.textReady
      ? { lamp: "amber", word: "No model connected: Hilde's answers are SIMULATED", pulse: false }
      : !health.voiceReady
        ? { lamp: "amber", word: "voice engine offline: text calls only", pulse: false }
        : { lamp: "green", word: "Switchboard online", pulse: false };

  const rail = {
    mode: "hold" as const,
    lamp: "amber" as const,
    still: true,
    peg: false,
    word: "Checking",
    label: "A patch cord runs from the caller's jack to a hold jack at Hilde's lamp. It does not reach Oma's jack.",
    left: <span className="hom-plate">A caller</span>,
    right: <span className="hom-plate">Oma</span>,
  };

  return (
    <main className="hom brd-ground">
      <div className="hom-inner">
        <header className="hom-top">
          <span className="hom-wordmark">Hilde</span>
          <span className="hom-health" role="status">
            <i className={`brd-lamp brd-lamp--${status.lamp}${status.pulse ? " brd-lamp--pulse" : ""}`} aria-hidden="true" />
            <span>{status.word}</span>
          </span>
        </header>

        <div className="hom-rail">
          <CordRail size="compact" className="hom-rail-wide" {...rail} />
          <CordRail size="narrow" className="hom-rail-narrow" holdLabel={false} {...rail} />
        </div>

        <div className="hom-main">
          <section className="hom-pitch">
            <p className="hom-problem">
              <span className="brd-label brd-label--brass hom-kicker">The problem</span>
              In a shock call, a stranger pretends to be a grandchild in trouble and pressures a grandparent into handing over
              money the same day.
            </p>
            <h1 className="hom-title">Hilde answers unknown calls on Oma's phone.</h1>
            <p className="hom-lead">
              When a caller says he is family and needs money, she asks the real relative on their own phone, and only their
              yes lets the call through.
            </p>
          </section>

          <section className="hom-actions" aria-label="Try Hilde">
            <button
              type="button"
              className="brd-btn hom-try"
              onClick={actions.createSandbox}
              disabled={creating}
              aria-busy={creating}
            >
              {creating ? "Setting up your practice household…" : error ? "Try again" : "Try it yourself"}
            </button>
            {error ? (
              <p className="hom-error" role="alert">
                <i className="brd-lamp brd-lamp--red" aria-hidden="true" />
                <span>The practice household did not open. {error}</span>
              </p>
            ) : (
              <p className="hom-note">
                Opens a private practice household. You play the scammer, the real grandson and Oma, side by side on one screen.
              </p>
            )}
            <a className="brd-link hom-owner" href="/owner">
              Running the stage demo
            </a>
          </section>
        </div>

        <footer className="hom-foot">
          <p>
            Built on 18 Dec 2026 at the Grok Build Hackathon Vienna. Hilde says she is an AI on every call. No audio is stored.
          </p>
          {health && (
            <p className="hom-build">
              version {health.version} · {health.commit}
            </p>
          )}
        </footer>
      </div>
    </main>
  );
}
