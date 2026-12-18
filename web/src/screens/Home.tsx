import { ArrowRight, Play } from "lucide-react";
import { usePageTheme } from "../design/theme";
import { Status, Wordmark, type Tone } from "../design/ui";
import proof from "../generated/proof.json";
import { MINISTRY_SOURCE_URL, REPO_URL, VIDEO_URL } from "../lib/links";
import type { HomeScreenProps } from "./contracts";
import { Replay } from "./home/Replay";
import "./stage/stage.css";
import "./Home.css";

/**
 * The front door. A first visitor reads the problem and the answer in the headline, sees the call play out
 * as the line, and has one button: it opens a private practice household.
 * Pure: it shows the health it is given and calls createSandbox.
 */
export default function Home({ health, creating, error, actions }: HomeScreenProps) {
  usePageTheme("dark");

  const state: { tone: Tone; live: boolean; word: string } = error
    ? { tone: "danger", live: false, word: `The practice household did not open. ${error}` }
    : !health
      ? { tone: "idle", live: true, word: "Checking the line" }
      : !health.textReady
        ? { tone: "ask", live: false, word: "No model connected right now. Hilde's answers are simulated." }
        : !health.voiceReady
          ? { tone: "ask", live: false, word: "Voice engine offline right now. Typed calls work." }
          : { tone: "safe", live: false, word: "Live now, with Grok voice. Typing works too." };

  return (
    <main className="hom">
      <header className="hom-bar">
        <Wordmark />
        <nav className="hom-nav" aria-label="More">
          {VIDEO_URL ? <a href={VIDEO_URL}>Video</a> : null}
          <a href="/evidence">Evidence</a>
          <a href={REPO_URL}>Source</a>
        </nav>
      </header>

      <div className="hom-top">
      <section className="hom-hero">
        <h1 className="hom-h1">
          <span>A stranger calls Oma and says he is her grandson.</span>{" "}
          <span className="hom-h1__answer">Hilde asks the real one.</span>
        </h1>
        <p className="hom-lead">
          Hilde is an AI that answers unknown calls on an older person's phone. A caller who claims to be family and wants
          money waits on hold while Hilde asks the real relative on their own phone. Without their yes, Oma's phone never rings.
        </p>
        <div className="hom-cta">
          <button type="button" className="btn hl-btn hl-btn--primary hl-btn--xl" onClick={actions.createSandbox} disabled={creating} aria-busy={creating}>
            {creating ? "Opening…" : error ? "Try Again" : "Try It Yourself"}
            {creating ? null : <ArrowRight size={20} strokeWidth={2.25} aria-hidden="true" />}
          </button>
          {VIDEO_URL ? (
            <a className="btn hl-btn hl-btn--text hl-btn--xl" href={VIDEO_URL}>
              <Play size={18} strokeWidth={2.25} aria-hidden="true" />
              Watch the 2-Minute Video
            </a>
          ) : null}
        </div>
        <p className="hom-note">
          Opens a practice household in this browser, no sign-up. You play the caller, the grandson and Oma. Calls arrive through
          the browser, not the phone network.
        </p>
        <p className="hom-health" role={error ? "alert" : "status"}>
          <Status tone={state.tone} live={state.live}>
            {state.word}
          </Status>
        </p>
      </section>

      <section className="hom-replay" aria-label="A scam call, replayed: the caller is held, the real grandson says no on his own phone, and Oma's phone never rings.">
        <Replay />
        <p className="hom-replay__label">Simulated replay. The practice household runs on the live server.</p>
      </section>
      </div>

      <section className="hom-facts" aria-label="Why, how, and the evidence">
        <div className="hom-fact">
          <h2>About 700 shock calls in Austria in 2025.</h2>
          <p>
            A stranger plays a grandchild in trouble, or a police officer speaking about one, and wants money the same day.
            Registered damage that year: about 10 million euros.
          </p>
          <a href={MINISTRY_SOURCE_URL}>Interior Ministry magazine Öffentliche Sicherheit, 7‑8/2026</a>
        </div>
        <div className="hom-fact">
          <h2>Only a relative's phone opens the line.</h2>
          <p>
            The yes is a signature from a phone the family enrolled, and it counts for that one call. A caller can show
            any number and say anything. The model that talks to him has no tool that connects anyone.
          </p>
          <a href={`${REPO_URL}#why-a-caller-cannot-talk-her-round`}>How the server enforces it</a>
        </div>
        <div className="hom-fact">
          {proof.heldout ? (
            <h2>
              {proof.heldout.pass} of {proof.heldout.run} held-out cases pass.
            </h2>
          ) : (
            <h2>Tested against a held-out set.</h2>
          )}
          <p>
            Attacks and ordinary calls, written from the specification by agents that never saw the code, and never edited. When a
            case failed, the server was changed, not the case. Run against the deployed server with the live Grok model.
            {proof.voice ? ` One full voice call with a synthetic caller voice passes ${proof.voice.pass} of ${proof.voice.run} checks.` : ""}
          </p>
          <a href="/evidence">See the evidence</a>
        </div>
      </section>

      <footer className="hom-foot">
        <p>Built on 18 Dec 2026 at the Grok Build Hackathon Vienna. Hilde says she is an AI at the start of every call. No audio is stored.</p>
        {health ? (
          <p className="hl-num">
            Version {health.version} · {health.commit}
          </p>
        ) : null}
      </footer>
    </main>
  );
}
