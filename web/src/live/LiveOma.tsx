/**
 * The protected person's phone. It stays quiet for the whole of a screened call
 * and rings only after a relative's signed confirmation.
 */
import { useEffect, useRef, useState } from "react";
import type { OmaView } from "../../../shared/protocol";
import { type AudioEngine, createAudioEngine } from "../audio/engine";
import { useLiveView } from "../lib/socket";
import { type KeepAwake, keepAwake } from "../lib/wake";
import OmaScreen from "../screens/Oma";
import { createRinger } from "../screens/phone/ring";

export function LiveOma({ token, audio = true }: { token: string; audio?: boolean }) {
  const engine = useRef<AudioEngine | null>(null);
  const { view, connection, socket } = useLiveView<OmaView>(token, "oma", (d) => engine.current?.play(d));
  const [armed, setArmed] = useState(false);
  const ringer = useRef(createRinger());
  /** keeps the screen on once the phone is armed: a locked phone cannot ring */
  const awake = useRef<KeepAwake | null>(null);

  const status = view?.status ?? "quiet";
  useEffect(() => {
    if (status === "ringing") ringer.current.start("call");
    else ringer.current.stop();
    if (status !== "in_call" && engine.current) {
      engine.current.stop();
      engine.current = null;
    }
  }, [status]);

  useEffect(
    () => () => {
      ringer.current.stop();
      engine.current?.stop();
      awake.current?.release();
      awake.current = null;
    },
    [],
  );

  return (
    <OmaScreen
      view={view}
      armed={armed}
      connection={connection}
      actions={{
        arm: () => {
          void ringer.current.arm();
          if (awake.current) awake.current.request();
          else awake.current = keepAwake();
          setArmed(true);
        },
        answer: (callId) => {
          ringer.current.stop();
          if (audio && !engine.current) {
            // inside the tap, so the microphone prompt and the audio unlock are allowed
            const e = createAudioEngine({ onChunk: (pcm) => socket.current?.sendBinary(pcm) });
            engine.current = e;
            void e.start();
          }
          socket.current?.send({ type: "oma.answer", callId });
        },
        hangup: (callId) => {
          socket.current?.send({ type: "oma.hangup", callId });
          engine.current?.stop();
          engine.current = null;
        },
      }}
    />
  );
}
