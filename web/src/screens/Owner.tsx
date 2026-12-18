import { useId, useState, type FormEvent } from "react";
import Qr from "../design/Qr";
import { cls, useNow } from "../design/useNow";
import "../design/board.css";
import type { MemberPublic } from "../../../shared/protocol";
import type { OwnerScreenProps } from "./contracts";
import "./Owner.css";

/**
 * Owner console of the stage household: sign in with the admin code, enroll the family phones with
 * one-time invites, open the stage, Oma and caller pages, reset between demos.
 * Pure: the page above it holds the token and talks to the server.
 */
export default function Owner({ loggedIn, error, household, invites, links, actions }: OwnerScreenProps) {
  return (
    <main className="own brd-ground">
      <div className="own-inner">
        <header className="own-top">
          <a className="own-wordmark" href="/">
            Hilde
          </a>
          <span className="brd-label brd-label--brass own-topline">Owner console · stage household</span>
        </header>
        {!loggedIn ? (
          <Login error={error} onLogin={actions.login} />
        ) : !household ? (
          <p className="own-loading" role="status">
            <i className="brd-lamp brd-lamp--amber brd-lamp--pulse" aria-hidden="true" />
            <span>Fetching the household from the switchboard</span>
          </p>
        ) : (
          <Console error={error} household={household} invites={invites} links={links} actions={actions} />
        )}
      </div>
    </main>
  );
}

function Login({ error, onLogin }: { error?: string; onLogin(adminCode: string): void }) {
  const [code, setCode] = useState("");
  const id = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (code.trim()) onLogin(code.trim());
  };
  return (
    <form className="own-login" onSubmit={submit}>
      <h1 className="own-title">Open the stage console</h1>
      <p className="own-text">For whoever runs the demo. Enter the admin code of the stage household.</p>
      <label className="brd-label brd-label--brass own-field-label" htmlFor={id}>
        Admin code
      </label>
      <input
        id={id}
        className="own-input"
        type="password"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        required
      />
      {error && (
        <p className="own-error" id={`${id}-err`} role="alert">
          <i className="brd-lamp brd-lamp--red" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
      <button type="submit" className="brd-btn own-submit" disabled={!code.trim()}>
        Open the console
      </button>
      <a className="brd-link own-back" href="/">
        Back to Hilde
      </a>
    </form>
  );
}

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function Member({
  member,
  invite,
  now,
  onInvite,
}: {
  member: MemberPublic;
  invite: { url: string; expiresAt: number } | undefined;
  now: number;
  onInvite(): void;
}) {
  const expired = invite ? invite.expiresAt <= now : false;
  return (
    <li className={cls("own-member", invite && !expired && "own-member--inviting")}>
      <div className="own-member-row">
        <div className="own-member-who">
          <span className="own-member-name">{member.name}</span>
          <span className="brd-label brd-label--dim own-member-rel">
            {member.relation}
            {member.simulated ? " · SIMULATED" : ""}
          </span>
        </div>
        <div className="own-member-lamps">
          <span className="brd-state">
            <i className={cls("brd-lamp", member.enrolled ? "brd-lamp--green" : "brd-lamp--off")} aria-hidden="true" />
            <span>{member.enrolled ? "Enrolled" : "Not enrolled"}</span>
          </span>
          <span className="brd-state">
            <i className={cls("brd-lamp", member.online ? "brd-lamp--green" : "brd-lamp--off")} aria-hidden="true" />
            <span>{member.online ? "Online" : "Offline"}</span>
          </span>
        </div>
        <button type="button" className="brd-btn brd-btn--quiet own-invite-btn" onClick={onInvite}>
          {invite ? "New invite" : member.enrolled ? "Invite another phone" : "Invite phone"}
        </button>
      </div>
      {invite && (
        <div className="own-invite" role="group" aria-label={`Invite for ${member.name}`}>
          {expired ? (
            <p className="own-invite-expired" role="status">
              <i className="brd-lamp brd-lamp--red" aria-hidden="true" />
              <span>
                This invite expired at {clock(invite.expiresAt)}. Make a new one for {member.name}.
              </span>
            </p>
          ) : (
            <>
              <div className="own-invite-qr">
                <Qr value={invite.url} label={`One-time invite for ${member.name}'s phone`} />
              </div>
              <div className="own-invite-text">
                <p className="own-invite-title">Scan with {member.name}'s phone</p>
                <p className="own-text">
                  This enrolls that phone as {member.name}. It works once. After that only this phone can answer when Hilde asks{" "}
                  {member.name}.
                </p>
                <p className="brd-state own-invite-expiry" role="timer">
                  <i className="brd-lamp brd-lamp--amber" aria-hidden="true" />
                  <span>
                    valid for {countdown(invite.expiresAt - now)}, until {clock(invite.expiresAt)}
                  </span>
                </p>
                <p className="own-url">{invite.url}</p>
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function Console({ error, household, invites, links, actions }: Pick<OwnerScreenProps, "error" | "invites" | "links" | "actions"> & { household: NonNullable<OwnerScreenProps["household"]> }) {
  const [confirming, setConfirming] = useState(false);
  const now = useNow(1000, Object.keys(invites).length > 0);
  const screens = links
    ? [
        { key: "stage", title: "Stage", note: "The switchboard, for the projector. Open it on the stage laptop and go full screen.", url: links.stageUrl },
        { key: "oma", title: `${household.protectedName}'s phone`, note: "It rings only after a relative confirmed.", url: links.omaUrl },
        { key: "caller", title: "Caller page", note: "What the audience opens to call the line. The stage shows the same code.", url: links.callUrl },
      ]
    : [];
  return (
    <div className="own-console">
      <div className="own-head">
        <h1 className="own-title">{household.protectedName}'s household</h1>
        <p className="brd-label brd-label--dim own-line">
          Line {household.line} · {household.kind === "stage" ? "stage household" : "practice household"}
        </p>
        {error && (
          <p className="own-error" role="alert">
            <i className="brd-lamp brd-lamp--red" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}
      </div>

      <section className="own-section own-family" aria-labelledby="own-family-h">
        <h2 className="brd-label brd-label--brass own-h" id="own-family-h">
          Family phones
        </h2>
        {household.members.length === 0 ? (
          <p className="own-text">This household has no family members yet.</p>
        ) : (
          <ul className="own-members">
            {household.members.map((m) => (
              <Member key={m.id} member={m} invite={invites[m.id]} now={now} onInvite={() => actions.invite(m.id)} />
            ))}
          </ul>
        )}
      </section>

      <section className="own-section own-screens" aria-labelledby="own-screens-h">
        <h2 className="brd-label brd-label--brass own-h" id="own-screens-h">
          Screens
        </h2>
        {links ? (
          <ul className="own-links">
            {screens.map((s) => (
              <li key={s.key} className="own-link">
                <div className="own-link-qr">
                  <Qr value={s.url} label={`Open the ${s.title} page`} />
                </div>
                <div className="own-link-text">
                  <a className="brd-link own-link-title" href={s.url} target="_blank" rel="noreferrer">
                    {s.title}
                  </a>
                  <p className="own-text">{s.note}</p>
                  <p className="own-url">{s.url}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="own-loading" role="status">
            <i className="brd-lamp brd-lamp--amber brd-lamp--pulse" aria-hidden="true" />
            <span>Fetching the links for the stage and for Oma's phone</span>
          </p>
        )}
      </section>

      <section className="own-section own-reset" aria-labelledby="own-reset-h">
        <h2 className="brd-label brd-label--brass own-h" id="own-reset-h">
          Between demos
        </h2>
        {confirming ? (
          <div className="own-confirm" role="alertdialog" aria-label="Confirm reset">
            <p className="own-text own-confirm-q">Reset the switchboard now? A call that is running ends. Past calls, messages and family alerts are cleared. Enrolled phones stay enrolled.</p>
            <div className="own-confirm-btns">
              <button
                type="button"
                className="brd-btn brd-btn--danger"
                onClick={() => {
                  setConfirming(false);
                  actions.reset();
                }}
              >
                Yes, reset
              </button>
              <button type="button" className="brd-btn brd-btn--quiet" onClick={() => setConfirming(false)} autoFocus>
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <div className="own-reset-row">
            <p className="own-text">Clears past calls, messages and alerts before the next demo.</p>
            <button type="button" className="brd-btn brd-btn--quiet" onClick={() => setConfirming(true)}>
              Reset the switchboard
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
