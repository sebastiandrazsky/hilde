import type { HealthResponse } from "../../../shared/protocol";
import PreviewChrome, { previewParams } from "../design/PreviewChrome";
import Home from "../screens/Home";
import type { HomeScreenProps } from "../screens/contracts";

/**
 * /preview/home?state=ready|text_only|simulated_only|checking|creating|error   (&chrome=0 hides the switcher)
 * SIMULATED: the health values below are typed in by hand, no server is asked.
 */
const health: HealthResponse = { ok: true, version: "0.1.0", commit: "preview", voiceReady: true, textReady: true, now: Date.now() };

const noop = () => {};

const STATES: Record<string, HomeScreenProps> = {
  ready: { health, creating: false, actions: { createSandbox: noop } },
  text_only: { health: { ...health, voiceReady: false }, creating: false, actions: { createSandbox: noop } },
  simulated_only: { health: { ...health, voiceReady: false, textReady: false }, creating: false, actions: { createSandbox: noop } },
  checking: { health: null, creating: false, actions: { createSandbox: noop } },
  creating: { health, creating: true, actions: { createSandbox: noop } },
  error: { health, creating: false, error: "The switchboard did not answer. Check the Wi-Fi and try once more.", actions: { createSandbox: noop } },
};

export default function HomePreview() {
  const wanted = previewParams().get("state") ?? "ready";
  const name = wanted in STATES ? wanted : "ready";
  const props = STATES[name] ?? STATES.ready!;
  return (
    <>
      <Home {...props} />
      <PreviewChrome title="Home" states={Object.keys(STATES)} current={name} />
    </>
  );
}
