/** /stage#t=<token>: the projector screen. The token comes from the owner console and is remembered on this device. */
import { useState } from "react";
import { recall, remember, takeHashParam } from "../lib/api";
import { LiveStage } from "../live/LiveStage";

export default function StagePage() {
  const [token] = useState(() => {
    const fresh = takeHashParam("t");
    if (fresh) remember("hilde.stage.token", fresh);
    return fresh ?? recall("hilde.stage.token");
  });
  if (!token) {
    return (
      <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--board, #2a1b12)", color: "var(--paper, #f3e9d2)", fontFamily: "var(--font-text)", padding: 32, textAlign: "center" }}>
        <div>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: 48, margin: 0 }}>The switchboard needs a key.</h1>
          <p style={{ fontSize: 22 }}>
            Open this screen from the <a href="/owner" style={{ color: "inherit" }}>owner console</a>, or start a <a href="/sandbox" style={{ color: "inherit" }}>practice household</a>.
          </p>
        </div>
      </main>
    );
  }
  return <LiveStage token={token} />;
}
