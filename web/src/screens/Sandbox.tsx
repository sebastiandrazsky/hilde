import { PhoneOutgoing, Presentation, QrCode, ShieldCheck, UserRoundCheck, type LucideIcon } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import Qr from "../design/Qr";
import { usePageTheme } from "../design/theme";
import { Status, Wordmark, type Tone } from "../design/ui";
import { cls } from "../design/useNow";
import type { SandboxScreenProps } from "./contracts";
import "./Sandbox.css";

type Part = "stage" | "caller" | "family" | "oma";

/** Below this width of the screen itself, one part is shown at a time. The same number is in Sandbox.css. */
const ONE_AT_A_TIME = 700;

/** true while the element is narrower than `px`. Read before the first paint, so the theme does not flash. */
function useNarrower(px: number): [RefObject<HTMLElement | null>, boolean] {
  const ref = useRef<HTMLElement | null>(null);
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.innerWidth < px);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setNarrow(el.getBoundingClientRect().width < px);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [px]);
  return [ref, narrow];
}

/**
 * The practice household. One person plays all three parts and watches the board.
 *
 * Wide: the board beside three drawn phones. Medium: the board above them. Phone width: one part at a
 * time, full bleed, with a floating tab bar. All four parts stay mounted while hidden, so a call keeps
 * running when you look at another phone.
 *
 * Pure layout: the four parts arrive as ready-made nodes.
 */
export default function Sandbox({ household, links, stage, caller, family, oma, attention = null }: SandboxScreenProps) {
  const [pane, setPane] = useState<Part>("caller");
  const [linksOpen, setLinksOpen] = useState(false);
  const [root, narrow] = useNarrower(ONE_AT_A_TIME);
  const sheet = useRef<HTMLDialogElement | null>(null);
  const phoneEls = useRef<Partial<Record<Part, HTMLElement | null>>>({});
  const tabBar = useRef<HTMLDivElement | null>(null);
  const shell = useRef<HTMLDivElement | null>(null);
  const phoneRow = useRef<HTMLDivElement | null>(null);
  const id = useId();

  // The page is dark and the drawn phones are light. At phone width there is no drawn phone: the part is
  // the screen, so it follows the system like a real phone does. The board stays dark.
  const pageTheme = usePageTheme(narrow && pane !== "stage" ? "system" : "dark");
  const rootTheme = pageTheme && pageTheme !== "system" ? pageTheme : undefined;

  // Bring up the phone that is being asked, once per request: switch to it where one part is shown at a
  // time; where everything is shown, scroll the row and the page just far enough to show it whole.
  useEffect(() => {
    if (!attention) return;
    setPane(attention);
    const behavior: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    const frame = requestAnimationFrame(() => {
      const el = phoneEls.current[attention];
      const row = phoneRow.current;
      const page = shell.current;
      if (!el || !row || !page) return;
      const at = el.getBoundingClientRect();
      if (row.scrollWidth > row.clientWidth) {
        const box = row.getBoundingClientRect();
        row.scrollBy({ left: at.left + at.width / 2 - (box.left + box.width / 2), behavior });
      }
      if (page.scrollHeight > page.clientHeight) {
        const box = page.getBoundingClientRect();
        const below = at.bottom + 16 - box.bottom;
        const above = at.top - 16 - box.top;
        if (below > 0) page.scrollBy({ top: Math.min(below, above), behavior });
        else if (above < 0) page.scrollBy({ top: above, behavior });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [attention]);

  // At very large text the tab bar scrolls sideways: keep the tab of the shown part inside it.
  useEffect(() => {
    const bar = tabBar.current;
    const tab = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!bar || !tab) return;
    const b = bar.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    if (t.left < b.left) bar.scrollLeft -= b.left - t.left;
    else if (t.right > b.right) bar.scrollLeft += t.right - b.right;
  }, [pane, narrow]);

  useEffect(() => {
    const d = sheet.current;
    if (!d) return;
    if (linksOpen && !d.open) d.showModal();
    else if (!linksOpen && d.open) d.close();
  }, [linksOpen]);

  const first = household.members[0];
  const relation = (first?.relation ?? "relative").trim();
  const omaShort = household.protectedName.trim().split(/\s+/)[0] ?? household.protectedName;
  const relationWord = relation.charAt(0).toUpperCase() + relation.slice(1);

  const phones: { key: Part; label: string; tone: Tone; node: ReactNode }[] = [
    { key: "caller", label: "You, the caller", tone: "idle", node: caller },
    { key: "family", label: first ? `${first.name}, the real ${relation}` : `The real ${relation}`, tone: "ask", node: family },
    { key: "oma", label: household.protectedName, tone: "safe", node: oma },
  ];

  const tabs: { key: Part; label: string; icon: LucideIcon }[] = [
    { key: "stage", label: "Board", icon: Presentation },
    { key: "caller", label: "Caller", icon: PhoneOutgoing },
    { key: "family", label: relationWord, icon: UserRoundCheck },
    { key: "oma", label: omaShort, icon: ShieldCheck },
  ];

  const rows: { key: string; title: string; what: string; note: string; url: string }[] = [
    { key: "caller", title: "The caller", what: "the caller page", note: "Any phone. Opens the caller page for this line.", url: links.callUrl },
    ...household.members
      .filter((m) => links.familyUrl[m.id])
      .map((m) => ({
        key: `family-${m.id}`,
        title: `${m.name}, the real ${m.relation}`,
        what: `the enrolment page for ${m.name}`,
        note: `Enrolls that phone as ${m.name}. Only an enrolled phone can confirm a call.`,
        url: links.familyUrl[m.id] ?? "",
      })),
    { key: "oma", title: household.protectedName, what: `the phone page for ${household.protectedName}`, note: "The protected phone. It rings only after a relative confirms.", url: links.omaUrl },
    { key: "stage", title: "The board", what: "the board", note: "For a second screen or a projector.", url: links.stageUrl },
  ];

  const asked = attention ? tabs.find((t) => t.key === attention) : undefined;
  const closeOnBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) setLinksOpen(false);
  };

  return (
    <main ref={root} className="sbx hl-screen" data-theme={rootTheme} data-pane={pane}>
      <div ref={shell} className="sbx-shell">
        <header className="sbx-bar hl-bar">
          <div className="sbx-bar__lead">
            <span className="sbx-bar__home">
              <Wordmark href="/" />
            </span>
            <p className="hl-sub hl-dim sbx-bar__where">
              Practice household, line <span className="hl-num">{household.line}</span>
            </p>
          </div>
          <button type="button" className="btn hl-btn hl-btn--text sbx-bar__action" aria-haspopup="dialog" onClick={() => setLinksOpen(true)}>
            <QrCode size={18} strokeWidth={2} aria-hidden="true" />
            Open on Real Phones…
          </button>
        </header>

        <div className="sbx-view">
          <div className="sbx-side">
            <div className="sbx-intro">
              <h1 className="hl-title sbx-intro__title">
                <span>Play the caller.</span> <span>Try to get to {omaShort}.</span>
              </h1>
              <p className="hl-dim sbx-intro__text">
                {first ? `Tell Hilde you are ${first.name}, her ${relation}, and need money today. Then answer as the real ${first.name}.` : "Tell Hilde you are family and need money today. Then answer as the real relative."}
              </p>
            </div>
            <section className="sbx-board" aria-label="The board">
              {stage}
            </section>
          </div>

          <div ref={phoneRow} className="sbx-phones">
            {phones.map((p) => {
              const now = attention === p.key;
              return (
                <section
                  key={p.key}
                  ref={(el) => {
                    phoneEls.current[p.key] = el;
                  }}
                  className="sbx-phone"
                  data-part={p.key}
                  data-attention={now ? "true" : undefined}
                  aria-labelledby={`${id}-${p.key}`}
                >
                  <div className="hl-device sbx-device">
                    <div className="hl-device__screen hl-frame sbx-screen" data-theme={narrow ? undefined : "light"}>
                      {p.node}
                    </div>
                  </div>
                  <div className="sbx-caption">
                    <h2 id={`${id}-${p.key}`} className={cls("hl-sub", "sbx-caption__name", now && "hl-sr")}>
                      {p.label}
                    </h2>
                    {p.key !== "caller" ? (
                      // always mounted, so the words are announced when they arrive
                      <Status tone={p.tone} live={now} className={now ? "sbx-caption__cue" : "sbx-caption__idle"}>
                        {now ? (
                          <>
                            <span className="hl-sr">{p.label}: </span>Answer now
                          </>
                        ) : null}
                      </Status>
                    ) : null}
                  </div>
                </section>
              );
            })}
          </div>
        </div>

        {/* one tab bar in two pieces of glass: the parts, and the links to them for real phones */}
        <nav className="sbx-dock" aria-label="Parts of the practice household">
          <div ref={tabBar} className="sbx-tabs glass">
            {tabs.map((t) => {
              const now = attention === t.key;
              const Icon = t.icon;
              return (
                <button key={t.key} type="button" className="sbx-tab" aria-current={pane === t.key ? "page" : undefined} onClick={() => setPane(t.key)}>
                  <span className="sbx-tab__icon">
                    <Icon size={22} strokeWidth={2} aria-hidden="true" />
                    {now ? <span className="sbx-tab__dot" data-tone={t.key === "oma" ? "safe" : "ask"} aria-hidden="true" /> : null}
                  </span>
                  <span className="sbx-tab__label">
                    {t.label}
                    {now ? <span className="hl-sr"> answer now</span> : null}
                  </span>
                </button>
              );
            })}
          </div>
          {/* buttons-ok: a tab bar item, one word like its neighbours; the sheet it opens carries the full title */}
          <button type="button" className="sbx-tab sbx-tab--links glass" aria-haspopup="dialog" onClick={() => setLinksOpen(true)}>
            <span className="sbx-tab__icon">
              <QrCode size={22} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="sbx-tab__label">Links</span>
          </button>
        </nav>

        {/* one part at a time: say which part came up and why */}
        <p className="sbx-announce hl-sr" aria-live="polite">
          {asked ? `${asked.label}: answer now` : ""}
        </p>
      </div>

      <dialog ref={sheet} className="sbx-sheet" aria-labelledby={`${id}-links`} onClose={() => setLinksOpen(false)} onClick={closeOnBackdrop}>
        <header className="sbx-sheet__head">
          <h2 id={`${id}-links`} className="hl-title-2">
            Open on real phones
          </h2>
          <button type="button" className="btn hl-btn hl-btn--text sbx-sheet__done" onClick={() => setLinksOpen(false)}>
            Done
          </button>
        </header>
        <div className="sbx-sheet__body">
          <p className="hl-sub hl-dim sbx-sheet__lead">
            Scan a code with the phone that plays that part. Everything stays inside this practice household.
          </p>
          <ul className="sbx-links">
            {rows.map((r) => (
              <li key={r.key} className="hl-row sbx-link">
                {/* a code is dark on light in both themes, or a camera does not read it */}
                <div className="sbx-link__qr" data-theme="light">
                  <Qr value={r.url} label={`Code for ${r.what}`} />
                </div>
                <div className="hl-row__main sbx-link__main">
                  <h3 className="hl-headline">{r.title}</h3>
                  <p className="hl-row__note">{r.note}</p>
                  <p className="hl-foot sbx-link__url">{r.url}</p>
                </div>
                <a className="btn btn-compact sbx-link__open" href={r.url} target="_blank" rel="noreferrer" aria-label={`Open ${r.what} in a new tab`}>
                  Open
                </a>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </main>
  );
}
