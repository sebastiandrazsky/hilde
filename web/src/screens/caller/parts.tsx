/**
 * Pieces of the caller's phone that are not in the design system yet: the segmented control, the round
 * call controls, the status line of a call, and a held state for words that would flicker.
 * Presentational, no call logic. Styles: ../Caller.css (prefix cl-).
 */
import { WifiOff } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Status } from "../../design/ui";
import type { StatusWords } from "./copy";

/**
 * True while `on`, and for `ms` after it went off. Speech has gaps: without this the status line would
 * switch between "speaking" and "listening" inside one sentence.
 */
export function useLinger(on: boolean, ms: number): boolean {
  const [held, setHeld] = useState(on);
  useEffect(() => {
    if (on) {
      setHeld(true);
      return;
    }
    const t = window.setTimeout(() => setHeld(false), ms);
    return () => window.clearTimeout(t);
  }, [on, ms]);
  return on || held;
}

/**
 * iOS segmented control: a grey rail and one thumb that slides to the choice. One choice of a few,
 * so it is a radio group: arrow keys move the choice, Tab leaves the group.
 */
export function Segmented<T extends string>(props: {
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  onChange(value: T): void;
  labelledBy: string;
}) {
  const { value, options, onChange, labelledBy } = props;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const index = options.findIndex((o) => o.value === value);

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const step =
      e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" ? (rtl ? -1 : 1) : e.key === "ArrowLeft" ? (rtl ? 1 : -1) : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    const option = options[next];
    if (!option) return;
    onChange(option.value);
    buttons.current[next]?.focus();
  }

  return (
    <div
      className="cl-rail cl-seg"
      role="radiogroup"
      aria-labelledby={labelledBy}
      style={{ "--cl-seg-n": options.length, "--cl-seg-i": Math.max(0, index) } as CSSProperties}
    >
      {index >= 0 ? <span className="cl-seg__thumb" aria-hidden="true" /> : null}
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            buttons.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={i === index}
          tabIndex={i === index || (index < 0 && i === 0) ? 0 : -1}
          className="cl-seg__opt"
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => onKeyDown(e, i)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * A round call control with its word under it, as on the phone's own call screen. The disc is the button.
 * The word under it is for the eye and the finger (a tap on it works too); a screen reader gets the name
 * from the button and does not hear the word a second time.
 */
export function Control(props: {
  icon: ReactNode;
  /** the word under the disc */
  label: string;
  /** the full name for screen readers and the tooltip, when the word alone is too short */
  name?: string;
  /** a toggle: true while it is on */
  pressed?: boolean;
  /** ends the call: the red disc every phone has taught */
  end?: boolean;
  /** one sentence about what the control is for, read after its name */
  hint?: string;
  onClick(): void;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const name = props.name ?? props.label;
  return (
    <div className="cl-ctl">
      <button
        id={id}
        type="button"
        className={`btn cl-ctl__btn${props.end ? " cl-ctl__btn--end" : ""}`}
        aria-pressed={props.pressed}
        aria-label={name}
        aria-describedby={props.hint ? hintId : undefined}
        title={props.hint ?? name}
        onClick={props.onClick}
      >
        {props.icon}
      </button>
      <label className="cl-ctl__label" htmlFor={id} aria-hidden="true">
        {props.label}
      </label>
      {/* read as the button's description only, not as text of its own */}
      {props.hint ? (
        <span id={hintId} hidden>
          {props.hint}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The status line of a call, as people see it: a dot and a few words, or an icon when the connection is gone.
 *
 * It changes with every turn of the conversation ("Listening", "Hilde is speaking"). Read aloud that would
 * talk over the call, so this picture is hidden from assistive technology; the screen's one quiet live region
 * says the sentence that matters instead (StatusWords.spoken): the phase of the call, or a lost connection.
 */
export function CallStatus({ words, className }: { words: StatusWords | null; className?: string }) {
  if (!words) return null;
  return (
    <p className={className ? `cl-status ${className}` : "cl-status"} aria-hidden="true">
      {words.problem ? (
        <span className="hl-status">
          <WifiOff size={16} strokeWidth={2} />
          <span>{words.text}</span>
        </span>
      ) : (
        <Status tone={words.tone} live={words.live}>
          {words.text}
        </Status>
      )}
    </p>
  );
}
