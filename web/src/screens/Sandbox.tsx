import { useEffect, useId, useState, type ReactNode } from "react";
import Qr from "../design/Qr";
import { cls } from "../design/useNow";
import "../design/board.css";
import type { SandboxScreenProps } from "./contracts";
import "./Sandbox.css";

type Pane = "stage" | "caller" | "family" | "oma" | "devices";

/**
 * The practice household. One person plays all three parts.
 *
 * Laptop: the small switchboard on top, three phones side by side below it.
 * Phone: one part at a time, switched with a tab bar. All four stay mounted while hidden, so a call
 * keeps running when you look at another phone.
 *
 * Pure layout: the four parts arrive as ready-made nodes.
 */
export default function Sandbox({ household, links, stage, caller, family, oma, attention = null }: SandboxScreenProps) {
  const [pane, setPane] = useState<Pane>("caller");
  // one phone at a time on a narrow screen: bring up the one that is being asked, once per request
  useEffect(() => {
    if (attention) setPane(attention);
  }, [attention]);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const devicesId = useId();

  const first = household.members[0];
  const relation = (first?.relation ?? "relative").trim();
  const omaShort = household.protectedName.trim().split(/\s+/)[0] ?? household.protectedName;

  const phones: { key: Pane; label: string; aside?: string; node: ReactNode }[] = [
    { key: "caller", label: "The scammer", aside: "(you)", node: caller },
    { key: "family", label: `The real ${relation}'s phone`, node: family },
    { key: "oma", label: `${omaShort}'s phone`, node: oma },
  ];

  const tabs: { key: Pane; label: string }[] = [
    { key: "stage", label: "Board" },
    { key: "caller", label: "Scammer" },
    { key: "family", label: relation.charAt(0).toUpperCase() + relation.slice(1) },
    { key: "oma", label: omaShort },
    { key: "devices", label: "Links" },
  ];

  const devices: { key: string; title: string; note: string; url: string }[] = [
    { key: "caller", title: "The scammer", note: "Any phone. Opens the caller page for this line.", url: links.callUrl },
    ...household.members
      .filter((m) => links.familyUrl[m.id])
      .map((m) => ({
        key: `family-${m.id}`,
        title: `${m.name}, the real ${m.relation}`,
        note: `Enrolls that phone as ${m.name}. Only an enrolled phone can confirm a call.`,
        url: links.familyUrl[m.id] ?? "",
      })),
    { key: "oma", title: household.protectedName, note: "Her phone. It rings only after a relative confirmed.", url: links.omaUrl },
    { key: "stage", title: "The switchboard", note: "The big board, for a second screen or a projector.", url: links.stageUrl },
  ];

  return (
    <main className="sbx brd-ground" data-pane={pane} data-devices={devicesOpen ? "open" : "closed"}>
      <header className="sbx-top">
        <a className="sbx-wordmark" href="/">
          Hilde
        </a>
        <span className="brd-label brd-label--brass sbx-topline">
          Practice household · line {household.line}
        </span>
        <button
          type="button"
          className="brd-btn brd-btn--quiet sbx-devices-btn"
          aria-expanded={devicesOpen}
          aria-controls={devicesId}
          onClick={() => setDevicesOpen((v) => !v)}
        >
          {devicesOpen ? "Hide the device links" : "Open on separate devices"}
        </button>
      </header>

      <section className="sbx-devices" id={devicesId} aria-label="Open on separate devices">
        <div className="sbx-devices-head">
          <h2 className="sbx-devices-title">Open on separate devices</h2>
          <p className="sbx-devices-text">
            Scan a code with the phone that should play that part. Everything stays inside this practice household.
          </p>
        </div>
        <ul className="sbx-devices-list">
          {devices.map((d) => (
            <li key={d.key} className="sbx-device">
              <div className="sbx-device-qr">
                <Qr value={d.url} label={`Open as ${d.title}`} />
              </div>
              <a className="brd-link sbx-device-title" href={d.url} target="_blank" rel="noreferrer">
                {d.title}
              </a>
              <p className="sbx-device-note">{d.note}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="sbx-stage" aria-label="The switchboard">
        {stage}
      </section>

      <div className="sbx-phones">
        {phones.map((p) => (
          <section key={p.key} className={cls("sbx-phone", `sbx-phone--${p.key}`)} aria-label={p.aside ? `${p.label} ${p.aside}` : p.label}>
            <h2 className="brd-label brd-label--brass sbx-phone-label">
              {p.label}
              {p.aside && <span className="sbx-phone-aside"> {p.aside}</span>}
            </h2>
            <div className="sbx-phone-frame">
              <div className="sbx-phone-screen">{p.node}</div>
            </div>
          </section>
        ))}
      </div>

      <nav className="sbx-tabs" aria-label="Parts of the practice household">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`sbx-tab${attention === t.key ? " sbx-tab--alert" : ""}`}
            aria-current={pane === t.key ? "page" : undefined}
            onClick={() => setPane(t.key)}
          >
            {t.label}
            {attention === t.key ? <span className="sbx-tab__alert"> answer now</span> : null}
          </button>
        ))}
      </nav>
    </main>
  );
}
