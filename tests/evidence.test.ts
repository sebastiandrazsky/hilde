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
      relativeAskedAfterMs: 751,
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
      list: [
        { id: "crit-1", severity: "critical", invariant: "INV4", title: "A critical finding", recommendation: "fix-now" },
        { id: "high-1", severity: "high", invariant: null, title: "A high finding", recommendation: "fix-now" },
        { id: "med-1", severity: "medium", invariant: "DEMO", title: "A medium finding", recommendation: "fix-if-time" },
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
    expect(e.heldout?.failed).toEqual([{ id: "inv1-spoofed-grandson-number-and-silence", invariant: "INV1" }]);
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
      relativeAskedAfterMs: null,
    });
  });
});
