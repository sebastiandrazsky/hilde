/**
 * /preview/caller?state=<name>   Caller phone with fixture data, no server.
 * ?chrome=0 hides the switcher, ?frame=340x700 shows the embed size, ?live=1 makes the meters move.
 */
import { useEffect, useState } from "react";
import { callerFixtures, type CallerFixtureName } from "../fixtures/phones";
import Caller from "../screens/Caller";
import type { CallerScreenProps } from "../screens/contracts";
import { PreviewFrame, usePreviewParams } from "../screens/phone/PreviewFrame";

const names = Object.keys(callerFixtures) as CallerFixtureName[];

export default function CallerPreview() {
  const params = usePreviewParams(names);
  const base: CallerScreenProps = callerFixtures[params.state];

  // ?live=1: wobble both meters and let mute and speaker mode toggle, to judge the screen in motion
  const [tick, setTick] = useState(0);
  const [muted, setMuted] = useState<boolean | null>(null);
  const [speakerMode, setSpeakerMode] = useState<boolean | null>(null);
  useEffect(() => {
    if (!params.live) return;
    const t = window.setInterval(() => setTick((n) => n + 1), 120);
    return () => window.clearInterval(t);
  }, [params.live]);
  useEffect(() => {
    setMuted(null);
    setSpeakerMode(null);
  }, [params.state]);

  const wobble = (seed: number) => Math.abs(Math.sin(tick * 0.9 + seed) * Math.sin(tick * 0.23 + seed * 2));
  const props: CallerScreenProps = params.live
    ? {
        ...base,
        mic: {
          ...base.mic,
          level: base.mic.state === "granted" ? wobble(1) * 0.8 : 0,
          muted: muted ?? base.mic.muted,
          speakerMode: speakerMode ?? base.mic.speakerMode,
        },
        hildeLevel: base.status === "in_call" ? wobble(4) * 0.7 : 0,
        actions: {
          ...base.actions,
          setMuted: (m) => {
            base.actions.setMuted(m);
            setMuted(m);
          },
          setSpeakerMode: (on) => {
            base.actions.setSpeakerMode(on);
            setSpeakerMode(on);
          },
        },
      }
    : base;

  return (
    <PreviewFrame title="caller" names={names} params={params}>
      <Caller key={params.state} {...props} />
    </PreviewFrame>
  );
}
