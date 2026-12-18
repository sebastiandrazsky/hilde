/**
 * Owner console of the stage household (/owner). One idea: who may answer for this household.
 *
 * Sign in with the admin code, enroll the family phones with one-time invites, open the stage, the
 * grandmother's phone and the caller's line, reset between demos.
 * Pure: the page above it holds the token and talks to the server. Styles: Owner.css (prefix own-),
 * arranged from the primitives in design/ui.css.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowUpRight, CircleAlert, Clock, LoaderCircle, QrCode } from "lucide-react";
import type { MemberPublic } from "../../../shared/protocol";
import Qr from "../design/Qr";
import { usePageTheme } from "../design/theme";
import { Status, Wordmark, type Tone } from "../design/ui";
import { useNow } from "../design/useNow";
import type { OwnerScreenProps } from "./contracts";
import { clock, countdown, possessive } from "./phone/text";
import "./Owner.css";

type Invite = OwnerScreenProps["invites"][string];

/** "Oma Erika" -> "Oma Erika’s", with a typographic apostrophe */
function poss(name: string): string {
  return possessive(name).replace(/'/g, "’");
}

export default function Owner({ loggedIn, error, household, invites, links, actions }: OwnerScreenProps) {
  usePageTheme("system");
  return (
    <main className={`hl-screen own${loggedIn ? "" : " own--signin"}`}>
      <div className="own__col">
        <header className="hl-bar">
          <Wordmark href="/" />
          {loggedIn && household ? (
            <span className="hl-sub hl-dim">{household.kind === "stage" ? "Stage household" : "Practice household"}</span>
          ) : null}
        </header>
        {!loggedIn ? (
          <SignIn error={error} onLogin={actions.login} />
        ) : !household ? (
          <p className="own-loading" role="status">
            <LoaderCircle className="own-spin" size={20} strokeWidth={2} aria-hidden="true" />
            <span>Loading the household</span>
          </p>
        ) : (
          <Console error={error} household={household} invites={invites} links={links} actions={actions} />
        )}
      </div>
    </main>
  );
}

/** A message that stops the user: an icon, a sentence, announced at once. */
function Alert({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p className="own-alert" id={id} role="alert">
      <CircleAlert size={18} strokeWidth={2} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function SignIn({ error, onLogin }: { error?: string; onLogin(adminCode: string): void }) {
  const [code, setCode] = useState("");
  const [missing, setMissing] = useState(false);
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const message = missing ? "Enter the admin code." : error;

  // a refused code puts the cursor back in the field (not on first paint)
  const lastError = useRef(error);
  useEffect(() => {
    if (error && error !== lastError.current) field.current?.select();
    lastError.current = error;
  }, [error]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = code.trim();
    if (!value) {
      setMissing(true);
      field.current?.focus();
      return;
    }
    onLogin(value);
  };

  return (
    <form className="own-signin" onSubmit={submit} noValidate>
      <h1 className="own-title">Owner console</h1>
      <p className="hl-body hl-dim own-lede">Enter the admin code of the stage household to set up the demo.</p>
      <div className="own-signin__field">
        <label className="hl-label" htmlFor={id}>
          Admin code
        </label>
        <input
          ref={field}
          id={id}
          className="hl-field"
          type="password"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setMissing(false);
          }}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${id}-msg` : undefined}
        />
        {message ? <Alert id={`${id}-msg`}>{message}</Alert> : null}
      </div>
      <button type="submit" className="btn hl-btn hl-btn--primary hl-btn--block own-signin__go">
        Sign In
      </button>
    </form>
  );
}

/** A QR code with what to do with it and the same address as text. */
function CodePanel({
  id,
  label,
  qrLabel,
  url,
  title,
  arrive,
  children,
}: {
  id?: string;
  label: string;
  qrLabel: string;
  url: string;
  title: string;
  /** true when the panel appears because something just happened, not on first paint */
  arrive: boolean;
  children?: ReactNode;
}) {
  const [arrived] = useState(arrive);
  return (
    <div className="own-code" id={id} role="group" aria-label={label} data-arrive={arrived ? "" : undefined}>
      <div className="own-code__text">
        <p className="hl-headline" role="status">
          {title}
        </p>
        {children}
        <p className="own-url">{url}</p>
      </div>
      <div className="own-qr">
        <Qr value={url} label={qrLabel} />
      </div>
    </div>
  );
}

/** The one status line of a relative: the phone, and an invite that ran out. Changes are announced by the line itself. */
function memberStatus(member: MemberPublic, expiredAt: number | null): { tone: Tone; words: string } {
  const phone = !member.enrolled ? "Not enrolled" : member.online ? "Enrolled, online" : "Enrolled, offline";
  return {
    tone: member.enrolled && member.online ? "safe" : "idle",
    words: expiredAt === null ? phone : `${phone}. The invite expired at ${clock(expiredAt)}.`,
  };
}

function Member({
  member,
  invite,
  now,
  arrive,
  onInvite,
}: {
  member: MemberPublic;
  /** only set while this member's invite is the one in focus */
  invite: Invite | undefined;
  now: number;
  arrive: boolean;
  onInvite(): void;
}) {
  const expired = invite ? invite.expiresAt <= now : false;
  const status = memberStatus(member, invite && expired ? invite.expiresAt : null);
  const label = invite ? "New Invite" : member.enrolled ? "Replace Phone…" : "Invite Phone…";
  // the one filled button of the console: a relative still has no phone and the invite ran out
  const filled = expired && !member.enrolled;
  return (
    <li className="hl-row own-row">
      <div className="hl-row__main">
        <p className="hl-row__title">
          {member.name} <span className="hl-dim-2">{member.simulated ? `${member.relation}, simulated` : member.relation}</span>
        </p>
        <Status tone={status.tone}>{status.words}</Status>
      </div>
      <button type="button" className={`btn hl-btn own-pill${filled ? " hl-btn--primary" : ""}`} onClick={onInvite}>
        {label}
      </button>
      {invite && !expired ? (
        <CodePanel
          key={invite.url}
          label={`Invite for ${member.name}`}
          qrLabel={`One-time invite for ${poss(member.name)} phone`}
          url={invite.url}
          title={`Scan with ${poss(member.name)} phone`}
          arrive={arrive}
        >
          <p className="hl-sub hl-dim">
            {member.enrolled
              ? `The code works once. The new phone then replaces the one enrolled for ${member.name} now.`
              : `The code works once. After that, only that phone can answer when Hilde asks ${member.name}.`}
          </p>
          <p className="own-meta" role="timer">
            <Clock size={16} strokeWidth={2} aria-hidden="true" />
            <span className="hl-num">
              Valid for {countdown(invite.expiresAt - now)}, until {clock(invite.expiresAt)}
            </span>
          </p>
        </CodePanel>
      ) : null}
    </li>
  );
}

/** The member whose invite runs longest: the one made last. */
function newest(invites: OwnerScreenProps["invites"], ids: string[]): string | null {
  let best: string | null = null;
  for (const id of ids) {
    const a = invites[id];
    const b = best === null ? undefined : invites[best];
    if (a && (!b || a.expiresAt > b.expiresAt)) best = id;
  }
  return best;
}

function Console({
  error,
  household,
  invites,
  links,
  actions,
}: Pick<OwnerScreenProps, "error" | "invites" | "links" | "actions"> & { household: NonNullable<OwnerScreenProps["household"]> }) {
  const name = household.protectedName;
  const now = useNow(1000, Object.keys(invites).length > 0);
  const uid = useId();

  // panels that appear after the first paint report an event and may arrive with motion
  const settled = useRef(false);
  useEffect(() => {
    settled.current = true;
  }, []);

  // Only one invite is in focus. A new or renewed invite takes it.
  const [focus, setFocus] = useState<string | null>(() => newest(invites, Object.keys(invites)));
  const seenInvites = useRef(invites);
  useEffect(() => {
    const before = seenInvites.current;
    seenInvites.current = invites;
    if (before === invites) return;
    const changed = Object.keys(invites).filter((id) => invites[id]?.url !== before[id]?.url || invites[id]?.expiresAt !== before[id]?.expiresAt);
    const next = newest(invites, changed);
    if (next) setFocus(next);
  }, [invites]);

  // The phone enrolled while its invite was on screen: the code is used up, so it leaves.
  const enrolledBefore = useRef<Record<string, boolean>>({});
  useEffect(() => {
    const before = enrolledBefore.current;
    const after: Record<string, boolean> = {};
    for (const m of household.members) after[m.id] = m.enrolled;
    enrolledBefore.current = after;
    if (focus && before[focus] === false && after[focus] === true) setFocus(null);
  }, [household.members, focus]);

  const [openCode, setOpenCode] = useState<string | null>(null);
  const screens = links
    ? [
        { key: "stage", title: "Stage", note: "For the projector. Open it on the stage laptop and go full screen.", scan: "Scan to open the stage", url: links.stageUrl },
        { key: "oma", title: `${poss(name)} phone`, note: "It rings only after a relative confirmed.", scan: `Scan with ${poss(name)} phone`, url: links.omaUrl },
        {
          key: "caller",
          title: "Caller’s line",
          note: "What the audience opens to call. The stage shows the same code.",
          scan: `Scan to call line ${household.line}`,
          url: links.callUrl,
        },
      ]
    : [];

  return (
    <div className="own-console">
      <header className="own-head">
        <h1 className="own-title">
          {poss(name)} household <span className="own-title__second">Line {household.line}</span>
        </h1>
        {error ? <Alert>{error}</Alert> : null}
      </header>

      <section className="own-section" aria-labelledby={`${uid}-family`}>
        <h2 className="hl-group-title" id={`${uid}-family`}>
          Family phones
        </h2>
        {household.members.length === 0 ? (
          <div className="hl-group">
            <p className="hl-row hl-dim">This household has no family members yet.</p>
          </div>
        ) : (
          <ul className="hl-group own-list">
            {household.members.map((m) => (
              <Member
                key={m.id}
                member={m}
                invite={focus === m.id ? invites[m.id] : undefined}
                now={now}
                arrive={settled.current}
                onInvite={() => actions.invite(m.id)}
              />
            ))}
          </ul>
        )}
        <p className="hl-group-note">When a caller claims to be one of them, Hilde asks that relative on the phone enrolled here.</p>
      </section>

      <section className="own-section" aria-labelledby={`${uid}-screens`}>
        <h2 className="hl-group-title" id={`${uid}-screens`}>
          Screens for the demo
        </h2>
        {links ? (
          <ul className="hl-group own-list">
            {screens.map((s) => {
              const open = openCode === s.key;
              const panel = `${uid}-code-${s.key}`;
              return (
                <li key={s.key} className="hl-row own-row own-row--screen">
                  <div className="hl-row__main">
                    <p className="hl-row__title">{s.title}</p>
                    <p className="hl-row__note">{s.note}</p>
                  </div>
                  <div className="own-row__actions">
                    <button
                      type="button"
                      className="btn hl-btn own-pill own-pill--icon"
                      aria-label={`QR code for ${s.title}`}
                      title={open ? "Hide QR code" : "Show QR code"}
                      aria-expanded={open}
                      aria-controls={open ? panel : undefined}
                      onClick={() => setOpenCode(open ? null : s.key)}
                    >
                      <QrCode size={20} strokeWidth={2} aria-hidden="true" />
                    </button>
                    <a className="btn hl-btn own-pill" href={s.url} target="_blank" rel="noreferrer" aria-label={`Open ${s.title} in a new tab`}>
                      Open
                      <ArrowUpRight size={16} strokeWidth={2} aria-hidden="true" />
                    </a>
                  </div>
                  {open ? <CodePanel id={panel} label={`QR code for ${s.title}`} qrLabel={`Open the ${s.title} page`} url={s.url} title={s.scan} arrive /> : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="hl-group">
            <p className="hl-row own-wait" role="status">
              <LoaderCircle className="own-spin" size={20} strokeWidth={2} aria-hidden="true" />
              <span>Loading the links for the stage and for {poss(name)} phone</span>
            </p>
          </div>
        )}
      </section>

      <Reset onReset={actions.reset} />
    </div>
  );
}

/** Reset between demos. Asks in place before it clears anything; the safe answer has the focus. */
function Reset({ onReset }: { onReset(): void }) {
  const [confirming, setConfirming] = useState(false);
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (confirming) {
      asked.current = true;
      cancel.current?.focus();
    } else if (asked.current) {
      asked.current = false;
      start.current?.focus();
    }
  }, [confirming]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") setConfirming(false);
  };

  return (
    <section className="own-section" aria-label="Reset">
      <div className="hl-group">
        {confirming ? (
          <div className="own-confirm" role="alertdialog" aria-modal="false" aria-labelledby={`${id}-q`} aria-describedby={`${id}-d`} onKeyDown={onKeyDown}>
            <p className="hl-headline" id={`${id}-q`}>
              Reset the household now?
            </p>
            <p className="hl-sub hl-dim" id={`${id}-d`}>
              A call that is running ends. Past calls, messages and family alerts are cleared. Enrolled phones stay enrolled.
            </p>
            <div className="own-confirm__actions">
              <button ref={cancel} type="button" className="btn hl-btn" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn hl-btn hl-btn--danger own-confirm__reset"
                onClick={() => {
                  setConfirming(false);
                  onReset();
                }}
              >
                Reset
              </button>
            </div>
          </div>
        ) : (
          <button ref={start} type="button" className="own-rowbtn" onClick={() => setConfirming(true)}>
            Reset Household
          </button>
        )}
      </div>
      {confirming ? null : <p className="hl-group-note">Clears past calls, messages and family alerts before the next demo.</p>}
    </section>
  );
}
