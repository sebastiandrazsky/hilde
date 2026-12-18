/**
 * /preview/oma?state=<name>   Oma's phone with fixture data, no server.
 * ?chrome=0 hides the switcher, ?frame=340x700 shows the embed size.
 * ?live=1 also wires the ringer: tap "Klingeln einschalten", then open the ringing state to hear the bell.
 */
import { useEffect, useMemo, useState } from "react";
import { omaFixtures, type OmaFixtureName } from "../fixtures/phones";
import type { OmaScreenProps } from "../screens/contracts";
import Oma from "../screens/Oma";
import { PreviewFrame, usePreviewParams } from "../screens/phone/PreviewFrame";
import { createRinger } from "../screens/phone/ring";

const names = Object.keys(omaFixtures) as OmaFixtureName[];

export default function OmaPreview() {
  const params = usePreviewParams(names);
  const base: OmaScreenProps = omaFixtures[params.state];

  const ringer = useMemo(() => createRinger(), []);
  const [armedHere, setArmedHere] = useState(false);
  const ringing = base.view?.status === "ringing";

  useEffect(() => {
    if (!params.live) return;
    if (ringing) ringer.start("call");
    else ringer.stop();
    return () => ringer.stop();
  }, [ringing, params.live, ringer]);

  const props: OmaScreenProps = params.live
    ? {
        ...base,
        armed: base.armed || armedHere,
        actions: {
          ...base.actions,
          arm: () => {
            base.actions.arm();
            void ringer.arm();
            setArmedHere(true);
          },
          answer: (callId) => {
            base.actions.answer(callId);
            ringer.stop();
          },
        },
      }
    : base;

  return (
    <PreviewFrame title="oma" names={names} params={params}>
      <Oma key={params.state} {...props} />
    </PreviewFrame>
  );
}
