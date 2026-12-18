/**
 * Past alerts: one group, one row per incident (headline, verdict, time). A row opens its report in place.
 * One report is open at a time.
 */
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { IncidentReport } from "../../../../shared/protocol";
import { when } from "../phone/text";
import { VERDICT, answerSentence, warningSigns } from "./words";

function Report({ report }: { report: IncidentReport }) {
  return (
    <>
      <p>{report.summary}</p>

      {report.tactics.length > 0 ? (
        <>
          <h3 className="fm-report__label">Warning signs</h3>
          <p>{warningSigns(report.tactics)}</p>
        </>
      ) : null}

      {report.verification ? (
        <>
          <h3 className="fm-report__label">What {report.verification.askedMember} answered</h3>
          <p>{answerSentence(report.verification)}</p>
        </>
      ) : null}

      {report.familyActions.length > 0 ? (
        <>
          <h3 className="fm-report__label">What the family can do</h3>
          <ol className="fm-report__steps">
            {report.familyActions.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </>
      ) : null}

      {report.policeDraft ? (
        <>
          <h3 className="fm-report__label">Draft for the police</h3>
          <p className="fm-report__draft">{report.policeDraft}</p>
          <p className="hl-foot hl-dim-2">A draft for you to use. Hilde does not file anything herself.</p>
        </>
      ) : null}

      <p className="hl-foot hl-dim-2 fm-report__source">
        {report.generatedBy === "grok" ? "Report written by Grok." : "Report from a fixed template, no model."} Call ID {report.callId}.
      </p>
    </>
  );
}

export function Alerts({ alerts, now }: { alerts: IncidentReport[]; now: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const base = useId();
  const titleId = `${base}-title`;

  return (
    <section className="fm-past" aria-labelledby={titleId}>
      <h2 className="hl-group-title" id={titleId}>
        Past alerts
      </h2>
      {alerts.length === 0 ? (
        <p className="hl-sub hl-dim">None so far. When Hilde stops a suspicious call, the report appears here.</p>
      ) : (
        <ul className="hl-group fm-past__list">
          {alerts.map((a) => {
            const key = `${a.callId}-${a.createdAt}`;
            const isOpen = open === key;
            const panel = `${base}-${key}`;
            return (
              <li key={key} className="fm-past__item">
                <button type="button" className="fm-past__row" aria-expanded={isOpen} aria-controls={panel} onClick={() => setOpen(isOpen ? null : key)}>
                  <span className="hl-row__main">
                    <span className="hl-row__title fm-past__headline">{a.headline}</span>
                    <span className="hl-row__note fm-past__meta">
                      {VERDICT[a.verdict]} · <time dateTime={new Date(a.createdAt).toISOString()}>{when(a.createdAt, now)}</time>
                    </span>
                  </span>
                  <ChevronDown className="fm-past__chevron" size={20} strokeWidth={2} aria-hidden="true" />
                </button>
                <div className="fm-report" id={panel} hidden={!isOpen}>
                  {isOpen ? <Report report={a} /> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
