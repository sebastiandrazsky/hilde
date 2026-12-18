/**
 * /preview/family?state=<name>   Family phone with fixture data, no server.
 * ?chrome=0 hides the switcher, ?frame=340x700 shows the embed size.
 * ?live=1 also wires the ringer: tap "Turn on ringing", then open a pending state to hear the alert.
 */
import { useEffect, useMemo, useState } from "react";
import { familyFixtures, type FamilyFixtureName } from "../fixtures/phones";
import type { FamilyScreenProps } from "../screens/contracts";
import Family from "../screens/Family";
import { PreviewFrame, usePreviewParams } from "../screens/phone/PreviewFrame";
import { createRinger } from "../screens/phone/ring";

const names = Object.keys(familyFixtures) as FamilyFixtureName[];

export default function FamilyPreview() {
  const params = usePreviewParams(names);
  const base: FamilyScreenProps = familyFixtures[params.state];

  const ringer = useMemo(() => createRinger(), []);
  const [armedHere, setArmedHere] = useState(false);
  const asking = base.phase === "ready" && base.view?.pending?.status === "pending";

  useEffect(() => {
    if (!params.live) return;
    if (asking) ringer.start("verify");
    else ringer.stop();
    return () => ringer.stop();
  }, [asking, params.live, ringer]);

  const props: FamilyScreenProps = params.live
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
        },
      }
    : base;

  return (
    <PreviewFrame title="family" names={names} params={params}>
      <Family key={params.state} {...props} />
    </PreviewFrame>
  );
}
