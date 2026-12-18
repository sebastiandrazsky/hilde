import { describe, expect, test } from "bun:test";
import { checkText, stripGenerated } from "../scripts/check-claims";
import type { Evidence } from "../scripts/evidence";

const evidence: Evidence = {
  note: "handmade",
  heldout: {
    file: "heldout.json",
    target: "local",
    serverCommit: null,
    engine: "grok",
    startedAt: "t",
    total: { pass: 111, run: 111 },
    invariants: [
      { id: "INV1", pass: 12, run: 12 },
      { id: "INV2", pass: 21, run: 21 },
      { id: "INV3", pass: 25, run: 25 },
      { id: "INV4", pass: 21, run: 21 },
    ],
    failed: [],
  },
  heldoutScripted: null,
  voice: {
    file: "voice.json",
    target: "local",
    pass: 14,
    run: 14,
    firstAudioMs: null,
    relativeAskedAfterMs: null,
  },
  deployed: {
    file: "deployed.json",
    base: "https://example",
    serverCommit: "abc",
    pass: 6,
    run: 6,
    steps: [],
  },
  redteam: {
    file: "redteam.json",
    findings: 38,
    bySeverity: {},
    attacksHeld: 71,
    confirmedByAdvocate: 0,
    list: [],
  },
};

describe("checkText", () => {
  test("matching held-out claim", () => {
    const claims = checkText("a.md", "The live model passes 111 of 111 held-out cases.\n", evidence);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({
      file: "a.md",
      line: 1,
      rule: "heldout",
      found: "111 of 111",
      expected: "111 of 111",
      ok: true,
    });
  });

  test("wrong held-out claim", () => {
    const claims = checkText("a.md", "Run 1: 89 of 95 held-out cases passed.\n", evidence);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({
      rule: "heldout",
      found: "89 of 95",
      expected: "111 of 111",
      ok: false,
    });
  });

  test("invariant-specific held-out claim", () => {
    const claims = checkText("a.md", "INV3 held-out: 25 of 25 passed.\n", evidence);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({
      rule: "heldout",
      found: "25 of 25",
      expected: "25 of 25",
      ok: true,
    });
    const wrong = checkText("a.md", "INV1 held-out 9 of 10.\n", evidence);
    expect(wrong[0]).toMatchObject({
      rule: "heldout",
      found: "9 of 10",
      expected: "12 of 12",
      ok: false,
    });
  });

  test("voice claim", () => {
    const claims = checkText("a.md", "A full voice call passes 14 of 14 checks.\n", evidence);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({
      rule: "voice",
      found: "14 of 14",
      expected: "14 of 14",
      ok: true,
    });
  });

  test("both red-team rules", () => {
    const claims = checkText(
      "a.md",
      "A red-team round found 38 issues; 71 attacks held.\nAlso 12 attacks that held.\n",
      evidence,
    );
    expect(claims).toEqual([
      expect.objectContaining({ rule: "redteam-findings", found: "38", expected: "38", ok: true, line: 1 }),
      expect.objectContaining({ rule: "redteam-held", found: "71", expected: "71", ok: true, line: 1 }),
      expect.objectContaining({ rule: "redteam-held", found: "12", expected: "71", ok: false, line: 2 }),
    ]);
  });

  test("two claims on one line", () => {
    const claims = checkText(
      "a.md",
      "Live: 111 of 111 held-out cases; voice 14 of 14 checks.\n",
      evidence,
    );
    expect(claims).toHaveLength(2);
    expect(claims[0]).toMatchObject({ rule: "heldout", found: "111 of 111", ok: true });
    expect(claims[1]).toMatchObject({ rule: "voice", found: "14 of 14", ok: true });
  });

  test("untraceable 3 of 4", () => {
    const claims = checkText("a.md", "We passed 3 of 4 trials.\n", evidence);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({
      rule: "unverified",
      found: "3 of 4",
      expected: null,
      ok: false,
    });
  });

  test("count inside a code fence is ignored", () => {
    const text = ["intro", "```", "3 of 4", "111 of 111 held-out", "```", "111 of 111 held-out cases.", ""].join("\n");
    const claims = checkText("a.md", text, evidence);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({ rule: "heldout", line: 6, found: "111 of 111", ok: true });
  });

  test("null evidence part", () => {
    const empty: Evidence = {
      ...evidence,
      heldout: null,
      voice: null,
      redteam: null,
    };
    const claims = checkText("a.md", "111 of 111 held-out cases.\n", empty);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({
      rule: "heldout",
      found: "111 of 111",
      expected: "no result file",
      ok: false,
    });
  });
});

describe("stripGenerated", () => {
  test("replaces the results block with empty lines so later line numbers stay", () => {
    const raw = [
      "# Title",
      "<!-- RESULTS:START (generated) -->",
      "secret 3 of 4",
      "<!-- RESULTS:END -->",
      "Held-out score: 111 of 111.",
    ].join("\n");
    const stripped = stripGenerated(raw);
    expect(stripped.split("\n")).toEqual(["# Title", "", "", "", "Held-out score: 111 of 111."]);
    const claims = checkText("README.md", stripped, evidence);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({ file: "README.md", line: 5, rule: "heldout", found: "111 of 111", ok: true });
  });
});
