import PreviewChrome, { previewParams } from "../design/PreviewChrome";
import { callerFixtures, familyFixtures, omaFixtures } from "../fixtures/phones";
import { stageFixtures, type StageFixtureName } from "../fixtures/stage";
import Caller from "../screens/Caller";
import Family from "../screens/Family";
import Oma from "../screens/Oma";
import Sandbox from "../screens/Sandbox";
import Stage from "../screens/Stage";
import type { SandboxScreenProps } from "../screens/contracts";

/**
 * /preview/sandbox?state=idle|screening_claim|verifying|blocked   (&chrome=0 hides the switcher)
 *
 * SIMULATED: the line is the real Stage screen in compact mode and the three phones are the real phone
 * screens, all fed with fixtures. Nothing here talks to a server.
 */
const ORIGIN = typeof window !== "undefined" ? window.location.origin : "https://hilde.example";

const STATES = ["idle", "screening_claim", "verifying", "blocked"] as const satisfies readonly StageFixtureName[];
type Name = (typeof STATES)[number];

/** which fixture each phone shows at each moment of the call */
const phones: Record<Name, { caller: keyof typeof callerFixtures; family: keyof typeof familyFixtures; oma: keyof typeof omaFixtures }> = {
  idle: { caller: "idle", family: "ready", oma: "quiet" },
  screening_claim: { caller: "voiceTalking", family: "ready", oma: "hildeOnCall" },
  verifying: { caller: "voiceOnHold", family: "pending", oma: "hildeOnCall" },
  blocked: { caller: "ended", family: "decidedDeny", oma: "quiet" },
};

export default function SandboxPreview() {
  const wanted = previewParams().get("state") as Name | null;
  const name: Name = wanted && STATES.includes(wanted) ? wanted : "idle";
  const view = stageFixtures[name];
  const household: SandboxScreenProps["household"] = { ...view.household, kind: "sandbox" };
  const shown = phones[name];
  const props: SandboxScreenProps = {
    household,
    links: {
      callUrl: `${ORIGIN}/call/${household.line}`,
      familyUrl: Object.fromEntries(household.members.map((m) => [m.id, `${ORIGIN}/family?invite=SIMULATED-invite-${m.id}`])),
      omaUrl: `${ORIGIN}/oma?token=SIMULATED-oma-token`,
      stageUrl: `${ORIGIN}/stage?token=SIMULATED-stage-token`,
    },
    stage: <Stage view={view} connection="online" compact />,
    caller: <Caller {...callerFixtures[shown.caller]} />,
    family: <Family {...familyFixtures[shown.family]} />,
    oma: <Oma {...omaFixtures[shown.oma]} />,
    attention: name === "verifying" ? "family" : null,
  };
  return (
    <>
      <Sandbox {...props} />
      <PreviewChrome title="Sandbox" states={STATES} current={name} />
    </>
  );
}
