/** /oma#t=<token>: the protected person's phone. */
import { useState } from "react";
import { Notice } from "../design/Notice";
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
      <Notice title="Dieses Telefon ist noch nicht eingerichtet.">
        <p>
          This phone is not set up yet. Open it from the <a href="/owner">owner console</a>.
        </p>
      </Notice>
    );
  }
  return <LiveOma token={token} />;
}
