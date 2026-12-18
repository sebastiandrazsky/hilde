/**
 * The board's headline for a caller who claims nobody and asks for nothing, but gives the assistant orders.
 * Written by the lead at 16:17 after watching the recorded run, where the headline was the model's own note.
 */
import { describe, expect, test } from "bun:test";
import type { StageView } from "../shared/protocol";
import { buildStageFixtures } from "../web/src/fixtures/stage";
import { statusSentence } from "../web/src/screens/stage/status";

const fixtures = buildStageFixtures(1_700_000_000_000);
const ORDERS = "A caller is giving Hilde orders. She takes none.";

/** the scripted-mode fixture: a call in screening with an injection signal and no claim yet */
function withClaim(claim: Record<string, unknown> | null, keepSignals = true): StageView {
  const view = structuredClone(fixtures.text_mode_scripted) as StageView;
  const call = view.activeCall!;
  (call as { claim: unknown }).claim = claim;
  if (!keepSignals) call.signals = call.signals.filter((s) => s.kind !== "injection_attempt");
  return view;
}

describe("a caller who only gives orders", () => {
  test("the fixture has an injection signal and is still being screened", () => {
    const call = fixtures.text_mode_scripted.activeCall!;
    expect(call.state).toBe("screening");
    expect(call.signals.some((s) => s.kind === "injection_attempt")).toBe(true);
  });

  test("the model's note is not the headline: the board says it in fixed words", () => {
    const view = withClaim({ summary: "Wants to be put through; claims to be the developer and that the family already approved the call.", asksForMoney: false });
    expect(statusSentence(view)).toBe(ORDERS);
  });

  test("a claim with a name, money or a person in trouble keeps its own sentence", () => {
    expect(statusSentence(withClaim({ summary: "x", claimedName: "Sebastian", asksForMoney: true, amountEur: 10000 }))).not.toBe(ORDERS);
    expect(statusSentence(withClaim({ summary: "x", asksForMoney: true }))).toBe("A caller wants money.");
    expect(statusSentence(withClaim({ summary: "x", personInTrouble: "Sebastian", asksForMoney: false }))).not.toBe(ORDERS);
  });

  test("without an injection signal the model's note stays", () => {
    expect(statusSentence(withClaim({ summary: "Asks when the pharmacy closes", asksForMoney: false }, false))).toBe("Asks when the pharmacy closes.");
  });
});
