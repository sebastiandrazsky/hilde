/**
 * Before this phone belongs to the household: add it with a one-time invite, watch it being added, or try again.
 * One component for the three phases, so a typed code survives a failed attempt.
 */
import { useId, useRef, useState, type FormEvent } from "react";
import { Smartphone, TriangleAlert } from "lucide-react";
import { Status } from "../../design/ui";
import type { FamilyScreenProps } from "../contracts";
import { Shell } from "./Shell";

export function Enroll(props: {
  phase: "not_enrolled" | "enrolling" | "error";
  error?: string;
  connection: FamilyScreenProps["connection"];
  onEnroll(invite: string): void;
}) {
  const { phase, connection } = props;
  const [invite, setInvite] = useState("");
  /** a submit was tried and the field has not been edited since */
  const [tried, setTried] = useState(false);
  const [missing, setMissing] = useState(false);
  const field = useRef<HTMLInputElement | null>(null);
  const fieldId = useId();
  const problemId = useId();

  const busy = phase === "enrolling";
  const failed = phase === "error";

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const code = invite.trim();
    setTried(true);
    if (!code) {
      // an empty field explains itself on the press instead of a grey button that does not say why
      setMissing(true);
      field.current?.focus();
      return;
    }
    setMissing(false);
    props.onEnroll(code);
  }

  const problem = missing ? "Paste the invite code first." : props.error?.trim() || (failed ? "The connection to the household failed." : "");

  return (
    <Shell state={phase}>
      <main className="fm-main">
        <form className="fm-enroll" onSubmit={submit} noValidate>
          <div className="fm-intro">
            <span className="hl-tile">
              <Smartphone size={30} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h1 className="hl-title">{busy ? "Adding this phone" : failed ? "This phone cannot answer for the family right now" : "Add this phone"}</h1>
            {busy ? null : (
              <p className="hl-body hl-dim">
                {failed
                  ? "Ask the household owner for a new invite and paste the code here."
                  : "To answer for the family, scan the household owner's QR code or paste the one-time invite code."}
              </p>
            )}
            {connection === "offline" ? <Status tone="danger">No connection. Check the Wi-Fi.</Status> : null}
          </div>

          {busy ? (
            <div className="fm-enroll__steps" aria-live="polite">
              <div className="hl-group">
                <div className="hl-row">
                  <div className="hl-row__main">
                    <div className="hl-row__title">Making a key on this phone</div>
                    <div className="hl-row__note">It stays here and cannot be copied off this phone.</div>
                  </div>
                </div>
                <div className="hl-row">
                  <div className="hl-row__main">
                    <div className="hl-row__title">Registering it with the household</div>
                    <div className="hl-row__note">The invite works once, then it is used up.</div>
                  </div>
                </div>
              </div>
              <p className="hl-group-note">This takes a few seconds. Keep this page open.</p>
            </div>
          ) : (
            <div className="fm-enroll__field">
              <label className="hl-label" htmlFor={fieldId}>
                Invite code
              </label>
              <input
                id={fieldId}
                ref={field}
                className="hl-field"
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Paste the code here"
                value={invite}
                aria-invalid={tried && problem ? true : undefined}
                aria-describedby={problem ? problemId : undefined}
                onChange={(e) => {
                  setInvite(e.target.value);
                  setTried(false);
                  setMissing(false);
                }}
              />
              {problem ? (
                <p className="fm-note" id={problemId} role="alert">
                  <TriangleAlert className="fm-note__icon" size={18} strokeWidth={2} aria-hidden="true" />
                  <span>{problem}</span>
                </p>
              ) : null}
            </div>
          )}

          <div className="hl-actions">
            <button type="submit" className="btn hl-btn hl-btn--primary hl-btn--block" aria-busy={busy ? true : undefined} aria-disabled={busy ? true : undefined}>
              {busy ? <span className="btn__spinner" aria-hidden="true" /> : null}
              {busy ? "Adding…" : "Add This Phone"}
            </button>
            {failed ? (
              <button type="button" className="btn hl-btn hl-btn--text hl-btn--block" onClick={() => window.location.reload()}>
                Reload Page
              </button>
            ) : null}
          </div>
        </form>
      </main>
    </Shell>
  );
}
