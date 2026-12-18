import "@fontsource-variable/fraunces";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./design/tokens.css";

import { StrictMode, Suspense, lazy, type ComponentType } from "react";
import { createRoot } from "react-dom/client";

/**
 * Routing by path, no router library.
 *   /                 Home
 *   /stage            Stage (projector)
 *   /call/<line>      Caller phone
 *   /family           Family phone
 *   /oma              Protected person's phone
 *   /sandbox          Practice household
 *   /owner            Owner console of the stage household
 *   /preview/<name>   Design previews with fixture data (no server needed)
 *
 * Pages and previews are discovered with import.meta.glob, so a page that does not exist yet
 * does not break the build of the others.
 */
const pages = import.meta.glob<{ default: ComponentType }>("./pages/*.tsx");
const previews = import.meta.glob<{ default: ComponentType }>("./preview/*.tsx");

function pick(): (() => Promise<{ default: ComponentType }>) | undefined {
  const seg = window.location.pathname.split("/").filter(Boolean);
  const first = seg[0] ?? "";
  if (first === "preview") {
    const name = (seg[1] ?? "index").toLowerCase();
    const hit = Object.keys(previews).find((k) => k.toLowerCase() === `./preview/${name}.tsx`);
    return hit ? previews[hit] : undefined;
  }
  const table: Record<string, string> = {
    "": "Home",
    stage: "Stage",
    call: "Caller",
    family: "Family",
    oma: "Oma",
    sandbox: "Sandbox",
    owner: "Owner",
  };
  const name = table[first];
  return name ? pages[`./pages/${name}.tsx`] : undefined;
}

function NotFound() {
  return (
    <main style={{ padding: 32, fontFamily: "var(--font-text)" }}>
      <h1 style={{ fontFamily: "var(--font-display)" }}>Nothing on this line.</h1>
      <p>
        <a href="/">Back to Hilde</a>
      </p>
    </main>
  );
}

const loader = pick();
const Page = loader ? lazy(loader) : NotFound;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  </StrictMode>,
);
