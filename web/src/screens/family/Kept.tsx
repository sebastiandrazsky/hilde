/**
 * A headline in which a short name stays in one piece.
 *
 * The wording helpers join such words with a no-break space ("Oma Erika's", "10,000 euros"). Drawn as plain text
 * that could push a narrow screen wider at large text sizes. Drawn here as one inline block, the words stay
 * together whenever they fit on a line and wrap at their own space when they do not.
 */
import { Fragment } from "react";

const NBSP = "\u00a0";

export function Kept({ text }: { text: string }) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        <Fragment key={i}>
          {i > 0 ? " " : null}
          {word.includes(NBSP) ? <span className="fm-kept">{word.split(NBSP).join(" ")}</span> : word}
        </Fragment>
      ))}
    </>
  );
}
