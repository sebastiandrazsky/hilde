/** /oma#t=<token>: the protected person's phone. */
import { useState } from "react";
import { recall, remember, takeHashParam } from "../lib/api";
import { LiveOma } from "../live/LiveOma";

export default function OmaPage() {
  const [token] = useState(() => {
    const fresh = takeHashParam("t");
    if (fresh) remember("hilde.oma.token", fresh);
    return fresh ?? recall("hilde.oma.token");
  });
  if (!token) {
    return (
      <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 32, textAlign: "center", fontFamily: "var(--font-text)" }}>
        <p style={{ fontSize: 22 }}>
          Dieses Telefon ist noch nicht eingerichtet. · This phone is not set up yet. Open it from the <a href="/owner">owner console</a>.
        </p>
      </main>
    );
  }
  return <LiveOma token={token} />;
}
