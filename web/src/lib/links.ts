/** Addresses the pages link to. One place, so the video link appears everywhere the moment it exists. */
export const REPO_URL = "https://github.com/sebastiandrazsky/hilde";
export const RESULTS_URL = `${REPO_URL}#results`;
/** The ministry's own page for the figure on the home page. Checked on 18 Dec 2026: see vault/research/evidence.md. */
export const MINISTRY_SOURCE_URL = "https://www.bmi.gv.at/magazin/2026_07_08/08_betrugskriminalitaet.html";
export const SOURCES_URL = `${REPO_URL}/blob/main/vault/research/evidence.md`;
/** The narrated 2-minute video. Empty until it is recorded; until then the home page offers the recorded run. */
export const VIDEO_URL = "https://hilde-production.up.railway.app/video.mp4";
/**
 * One run of the live site as a screen recording (99 seconds), made by scripts/record-demo.ts on 18 Dec 2026 at 16:09
 * against the deployed server: typed calls, the live model, no sound. The file is web/public/demo.mp4.
 */
export const RECORDED_RUN_URL = "/demo.mp4";
