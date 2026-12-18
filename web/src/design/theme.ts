import { useEffect } from "react";

export type Theme = "light" | "dark" | "system";

/** `?theme=light` or `?theme=dark` on any page wins over the page's own choice (for a bright room or a screenshot). */
export function themeFromAddress(): Theme | null {
  if (typeof window === "undefined") return null;
  const t = new URLSearchParams(window.location.search).get("theme");
  return t === "light" || t === "dark" || t === "system" ? t : null;
}

/**
 * Sets the theme of the whole page while a screen is mounted. "system" follows the device.
 * The stage and the home page ask for "dark"; phone screens ask for "system".
 */
export function usePageTheme(wanted: Theme | null): Theme | null {
  const theme = wanted === null ? null : (themeFromAddress() ?? wanted);
  useEffect(() => {
    if (theme === null) return;
    const root = document.documentElement;
    const before = root.getAttribute("data-theme");
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    const beforeMeta = meta?.getAttribute("content") ?? null;
    const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    meta?.setAttribute("content", dark ? "#000000" : "#f5f5f7");
    return () => {
      if (before === null) root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", before);
      if (beforeMeta !== null) meta?.setAttribute("content", beforeMeta);
    };
  }, [theme]);
  return theme;
}
