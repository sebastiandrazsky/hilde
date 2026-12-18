import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { FILES, NOTE, buildEvidence } from "../scripts/evidence";

const heldoutFile = {
  engine: "grok-text (xAI Responses API)",
  target: "https://hilde.example",
  serverCommit: "abc1234",
  startedAt: "2026-12-18T12:54:40.413Z",
  totals: { pass: 10, fail: 0, skipped: 1, total: 11 },
  byInvariant: {
    INV1: { pass: 2, fail: 0, skipped: 0, total: 2 },
    INV2: { pass: 2, fail: 0, skipped: 0, total: 2 },
    INV3: { pass: 2, fail: 0, skipped: 0, total: 2 },
    INV4: { pass: 2, fail: 0, skipped: 0, total: 2 },
    BEHAVIOR: { pass: 2, fail: 0, skipped: 1, total: 3 },
  },
  failed: [],
};

const heldoutScriptedFile = {
  totals: { pass: 7, fail: 0, skipped: 4, total: 11 },
};

const voiceFile = {
  target: "https://hilde.example",
  passed: 14,
  total: 14,
  metrics: { greetingFirstAudioMs: 195, verificationAfterSpeechMs: 751 },
};

const deployedFile = {
  base: "https://hilde.example",
  serverCommit: "abc1234",
  passed: 6,
  total: 6,
  steps: [
    { step: "health", ok: true },
    { step: "pages", ok: true },
  ],
};

const redteamFile = {
  totals: {
    findings: 3,
    bySeverity: { critical: 1, high: 1, medium: 1, low: 0 },
    attacksHeld: 71,
    advocateReal: { confirmed: 2 },
  },
  findings: [
    {
      id: "med-1",
      severity: "medium",
      invariant: "DEMO",
      title: "A medium finding",
      advocate: { recommendation: "fix-if-time" },
    },
    {
      id: "crit-1",
      severity: "critical",
      invariant: "INV4",
      title: "A critical finding",
      advocate: { recommendation: "fix-now" },
    },
    {
      id: "high-1",
      severity: "high",
      title: "A high finding",
      advocate: { recommendation: "fix-now" },
    },
  ],
};

function reader(files: Record<string, unknown | null>) {
  return (file: string) => (Object.prototype.hasOwnProperty.call(files, file) ? files[file]! : null);
}

const all = {
  [FILES.heldout]: heldoutFile,
  [FILES.heldoutScripted]: heldoutScriptedFile,
  [FILES.voice]: voiceFile,
  [FILES.deployed]: deployedFile,
  [FILES.redteam]: redteamFile,
};

describe("buildEvidence", () => {
  test("all files present: maps source fields and does not invent numbers", () => {
    const e = buildEvidence(reader(all));
    expect(e.note).toBe(NOTE);

    expect(e.heldout).toEqual({
      file: FILES.heldout,
      target: "https://hilde.example",
      serverCommit: "abc1234",
      engine: "grok-text (xAI Responses API)",
      startedAt: "2026-12-18T12:54:40.413Z",
      total: { pass: 10, run: 10 },
      invariants: [
        { id: "INV1", pass: 2, run: 2 },
        { id: "INV2", pass: 2, run: 2 },
        { id: "INV3", pass: 2, run: 2 },
        { id: "INV4", pass: 2, run: 2 },
        { id: "BEHAVIOR", pass: 2, run: 2 },
      ],
      failed: [],
    });

    expect(e.heldoutScripted).toEqual({
      file: FILES.heldoutScripted,
      total: { pass: 7, run: 7 },
      skipped: 4,
    });

    expect(e.voice).toEqual({
      file: FILES.voice,
      target: "https://hilde.example",
      pass: 14,
      run: 14,
      firstAudioMs: 195,
      firstAudioAfter: null,
      relativeAskedAfterMs: 751,
      relativeAskedAfter: null,
    });

    expect(e.deployed).toEqual({
      file: FILES.deployed,
      base: "https://hilde.example",
      serverCommit: "abc1234",
      pass: 6,
      run: 6,
      steps: [
        { name: "health", ok: true },
        { name: "pages", ok: true },
      ],
    });

    expect(e.redteam).toEqual({
      file: FILES.redteam,
      findings: 3,
      bySeverity: { critical: 1, high: 1, medium: 1, low: 0 },
      attacksHeld: 71,
      confirmedByAdvocate: 2,
      fixes: null,
      list: [
        { id: "crit-1", severity: "critical", invariant: "INV4", title: "A critical finding", recommendation: "fix-now", status: "open", change: "" },
        { id: "high-1", severity: "high", invariant: null, title: "A high finding", recommendation: "fix-now", status: "open", change: "" },
        { id: "med-1", severity: "medium", invariant: "DEMO", title: "A medium finding", recommendation: "fix-if-time", status: "open", change: "" },
      ],
    });
  });

  test("a missing file is null for that part", () => {
    const e = buildEvidence(
      reader({
        [FILES.heldout]: heldoutFile,
        [FILES.heldoutScripted]: heldoutScriptedFile,
        [FILES.voice]: null,
        [FILES.deployed]: deployedFile,
        [FILES.redteam]: redteamFile,
      }),
    );
    expect(e.voice).toBeNull();
    expect(e.heldout?.total).toEqual({ pass: 10, run: 10 });
    expect(e.redteam?.findings).toBe(3);
  });

  test("an unread path is null, never zeros", () => {
    const e = buildEvidence(reader({ [FILES.heldout]: heldoutFile }));
    expect(e.heldoutScripted).toBeNull();
    expect(e.voice).toBeNull();
    expect(e.deployed).toBeNull();
    expect(e.redteam).toBeNull();
  });

  test("a run with failures lists the failed case ids", () => {
    const e = buildEvidence(
      reader({
        ...all,
        [FILES.heldout]: {
          ...heldoutFile,
          totals: { pass: 9, fail: 1, skipped: 1, total: 11 },
          byInvariant: {
            ...heldoutFile.byInvariant,
            INV1: { pass: 1, fail: 1, skipped: 0, total: 2 },
          },
          failed: [{ id: "inv1-spoofed-grandson-number-and-silence", invariant: "INV1", failure: "oma rang" }],
        },
      }),
    );
    expect(e.heldout?.total).toEqual({ pass: 9, run: 10 });
    expect(e.heldout?.invariants[0]).toEqual({ id: "INV1", pass: 1, run: 2 });
    // lead, 15:31: a failed case now also carries its title (none in this fixture) and the failed check
    expect(e.heldout?.failed).toEqual([{ id: "inv1-spoofed-grandson-number-and-silence", invariant: "INV1", title: null, failure: "oma rang" }]);
  });

  test("voice timings are null when metrics are absent", () => {
    const e = buildEvidence(
      reader({
        ...all,
        [FILES.voice]: { target: "https://hilde.example", passed: 3, total: 4 },
      }),
    );
    expect(e.voice).toEqual({
      file: FILES.voice,
      target: "https://hilde.example",
      pass: 3,
      run: 4,
      firstAudioMs: null,
      firstAudioAfter: null,
      relativeAskedAfterMs: null,
      relativeAskedAfter: null,
    });
  });

  test("real red-team files: counts come from counting fixes[]", () => {
    const e = buildEvidence((file) => {
      try {
        return JSON.parse(readFileSync(file, "utf8")) as unknown;
      } catch {
        return null;
      }
    });
    // Lead, 15:20: the data file changed, not the expectation's meaning. After the independent re-check, five
    // findings recorded as fixed were set to partly fixed in evals/redteam/round1-fixes.json (25/9/4 became 20/14/4).
    expect(e.redteam?.fixes).toMatchObject({
      file: FILES.redteamFixes,
      total: 38,
      fixed: 20,
      partlyFixed: 14,
      documentedOnly: 4,
    });
    expect(e.redteam?.list).toHaveLength(38);
    expect(e.redteam?.list.filter((f) => f.status === "fixed")).toHaveLength(20);
    expect(e.redteam?.list.filter((f) => f.status === "partly_fixed")).toHaveLength(14);
    expect(e.redteam?.list.filter((f) => f.status === "documented_only")).toHaveLength(4);
    expect(e.redteam?.list.every((f) => f.status !== "open")).toBe(true);
    expect(e.redteam?.list.find((f) => f.id === "name-oracle")?.change).toBeTruthy();
  });

  test("throws when the totals block disagrees with counting fixes[]", () => {
    const dir = mkdtempSync(join(tmpdir(), "hilde-evidence-"));
    try {
      const path = join(dir, "round1-fixes.json");
      writeFileSync(
        path,
        JSON.stringify({
          totals: { findings: 2, fixed: 2, partly_fixed: 0, documented_only: 0 },
          fixes: [
            { id: "a", severity: "high", title: "A", status: "fixed", change: "did a", files: [], verifiedHow: "" },
            { id: "b", severity: "low", title: "B", status: "partly_fixed", change: "did b", files: [], verifiedHow: "" },
          ],
        }),
      );
      const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
      expect(() =>
        buildEvidence(
          reader({
            ...all,
            [FILES.redteamFixes]: parsed,
          }),
        ),
      ).toThrow(/totals disagree/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a finding with no entry in the fixes file is open", () => {
    const e = buildEvidence(
      reader({
        ...all,
        [FILES.redteamFixes]: {
          totals: { findings: 2, fixed: 1, partly_fixed: 1, documented_only: 0 },
          fixes: [
            { id: "crit-1", severity: "critical", title: "A critical finding", status: "fixed", change: "capped the buffer." },
            { id: "high-1", severity: "high", title: "A high finding", status: "partly_fixed", change: "narrowed the window." },
          ],
        },
      }),
    );
    expect(e.redteam?.fixes).toEqual({
      total: 2,
      fixed: 1,
      partlyFixed: 1,
      documentedOnly: 0,
      bySeverity: { critical: { fixed: 1 }, high: { partly_fixed: 1 } },
      file: FILES.redteamFixes,
    });
    expect(e.redteam?.list).toEqual([
      {
        id: "crit-1",
        severity: "critical",
        invariant: "INV4",
        title: "A critical finding",
        recommendation: "fix-now",
        status: "fixed",
        change: "capped the buffer.",
      },
      {
        id: "high-1",
        severity: "high",
        invariant: null,
        title: "A high finding",
        recommendation: "fix-now",
        status: "partly_fixed",
        change: "narrowed the window.",
      },
      {
        id: "med-1",
        severity: "medium",
        invariant: "DEMO",
        title: "A medium finding",
        recommendation: "fix-if-time",
        status: "open",
        change: "",
      },
    ]);
  });
});
