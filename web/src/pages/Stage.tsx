/** /stage#t=<token>: the projector screen. The token comes from the owner console and is remembered on this device. */
import { useState } from "react";
import { Notice } from "../design/Notice";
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
      <Notice title="This screen needs a key." theme="dark">
        <p>
          Open the stage from the <a href="/owner">owner console</a>, or start a <a href="/sandbox">practice household</a>.
        </p>
      </Notice>
    );
  }
  return <LiveStage token={token} />;
}
