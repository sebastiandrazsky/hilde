/** /call/<line>: what a caller sees after scanning the code. No account, no rights beyond talking and hanging up. */
import { LiveCaller } from "../live/LiveCaller";

export default function CallerPage() {
  const line = decodeURIComponent(window.location.pathname.split("/").filter(Boolean)[1] ?? "").toUpperCase();
  return <LiveCaller line={line} />;
}
