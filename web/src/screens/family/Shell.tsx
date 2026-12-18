/** The frame every state of the relative's phone shares: a phone screen, one column, a bar on top. */
import type { ReactNode } from "react";
import { Wordmark } from "../../design/ui";

export function Shell({ state, bar, children }: { state: string; bar?: ReactNode; children: ReactNode }) {
  return (
    <div className="hl-phone fm" data-state={state}>
      <div className="hl-phone__body">
        <header className="hl-bar">{bar ?? <Wordmark />}</header>
        {children}
      </div>
    </div>
  );
}
