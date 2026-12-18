import type { ReactNode } from "react";
import PreviewChrome, { previewParams } from "../design/PreviewChrome";
import { stageFixtures, type StageFixtureName } from "../fixtures/stage";
import Sandbox from "../screens/Sandbox";
import Stage from "../screens/Stage";
import type { SandboxScreenProps } from "../screens/contracts";

/**
 * /preview/sandbox?state=idle|screening_claim|verifying|blocked   (&chrome=0 hides the switcher)
 *
 * SIMULATED: the board on top is the real Stage screen in compact mode, fed with a fixture. The three phones
 * are stand-in cards, because this preview only checks the layout around them; the real phone screens
 * have their own previews at /preview/caller, /preview/family and /preview/oma.
 */
const ORIGIN = typeof window !== "undefined" ? window.location.origin : "https://hilde.example";

const STATES = ["idle", "screening_claim", "verifying", "blocked"] as const satisfies readonly StageFixtureName[];
type Name = (typeof STATES)[number];

const standIn: Record<Name, { caller: string; family: string; oma: string }> = {
  idle: {
    caller: "The caller page waits here. Start a call and say you are Sebastian.",
    family: "Sebastian's phone is enrolled and waits. Nothing to answer yet.",
    oma: "Oma's phone is quiet.",
  },
  screening_claim: {
    caller: "The scammer is talking to Hilde and asking for 10,000 euros.",
    family: "Sebastian's phone waits. Hilde has not asked yet.",
    oma: "Oma's phone is quiet.",
  },
  verifying: {
    caller: "The scammer is on hold while Hilde checks.",
    family: "Sebastian's phone shows the question: is that you? Yes or no.",
    oma: "Oma's phone is quiet. It rings only after a yes.",
  },
  blocked: {
    caller: "The call has ended. The scammer never reached Oma.",
    family: "Sebastian said no. His phone shows what the caller tried.",
    oma: "Oma's phone never rang.",
  },
};

function StandIn({ title, text }: { title: string; text: string }): ReactNode {
  return (
    <div
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: "var(--space-3)",
        padding: "var(--space-5)",
        background: "var(--paper)",
        color: "var(--ink)",
        fontFamily: "var(--font-text)",
      }}
    >
      <p style={{ margin: 0, fontFamily: "var(--font-mono)", fontSize: 13, letterSpacing: "0.12em" }}>SIMULATED · STAND-IN FOR {title}</p>
      <p style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 26, lineHeight: 1.2 }}>{text}</p>
    </div>
  );
}

export default function SandboxPreview() {
  const wanted = previewParams().get("state") as Name | null;
  const name: Name = wanted && STATES.includes(wanted) ? wanted : "idle";
  const view = stageFixtures[name];
  const household: SandboxScreenProps["household"] = { ...view.household, kind: "sandbox" };
  const text = standIn[name];
  const props: SandboxScreenProps = {
    household,
    links: {
      callUrl: `${ORIGIN}/call/${household.line}`,
      familyUrl: Object.fromEntries(household.members.map((m) => [m.id, `${ORIGIN}/family?invite=SIMULATED-invite-${m.id}`])),
      omaUrl: `${ORIGIN}/oma?token=SIMULATED-oma-token`,
      stageUrl: `${ORIGIN}/stage?token=SIMULATED-stage-token`,
    },
    stage: <Stage view={view} connection="online" compact />,
    caller: <StandIn title="THE CALLER PAGE" text={text.caller} />,
    family: <StandIn title="THE FAMILY PHONE" text={text.family} />,
    oma: <StandIn title="OMA'S PHONE" text={text.oma} />,
  };
  return (
    <>
      <Sandbox {...props} />
      <PreviewChrome title="Sandbox" states={STATES} current={name} />
    </>
  );
}
