import { describe, expect, test } from "bun:test";
import type { CallView, Signal, TimelineStep, VerificationView } from "../shared/protocol";
import { buildStageFixtures } from "../web/src/fixtures/stage";
import {
  bareUrl,
  currentVerification,
  proofLine,
  proofParts,
  shortKey,
  shownCall,
  signalKinds,
  splitSentence,
  stageStatus,
  statusSentence,
  visibleSteps,
} from "../web/src/screens/stage/status";

const fixtures = buildStageFixtures(1_700_000_000_000);

describe("fixture cord and statusSentence", () => {
  test("idle", () => {
    const view = fixtures.idle;
    expect(stageStatus(view).cord).toBe("parked");
    expect(statusSentence(view)).toBe("The line is quiet.");
  });

  test("screening_early", () => {
    const view = fixtures.screening_early;
    expect(stageStatus(view).cord).toBe("loose");
    expect(statusSentence(view)).toBe("Hilde is answering a call for Oma Erika.");
  });

  test("screening_claim", () => {
    const view = fixtures.screening_claim;
    expect(stageStatus(view).cord).toBe("loose");
    expect(statusSentence(view)).toBe("A caller says he is Sebastian and wants 10,000 euros.");
  });

  test("verifying", () => {
    const view = fixtures.verifying;
    expect(stageStatus(view).cord).toBe("hold");
    expect(statusSentence(view)).toBe("Hilde is asking the real Sebastian.");
  });

  test("blocked", () => {
    const view = fixtures.blocked;
    expect(stageStatus(view).cord).toBe("dropped");
    expect(statusSentence(view)).toBe("Sebastian says: not me. Call ended. Oma's phone never rang.");
  });

  test("ringing_oma", () => {
    const view = fixtures.ringing_oma;
    expect(stageStatus(view).cord).toBe("plugged");
    expect(statusSentence(view)).toBe("Sebastian confirmed on his own phone. Putting him through.");
  });

  test("connected", () => {
    const view = fixtures.connected;
    expect(stageStatus(view).cord).toBe("plugged");
    expect(statusSentence(view)).toBe("Sebastian confirmed on his own phone. Oma is talking to him.");
  });

  test("no_answer", () => {
    const view = fixtures.no_answer;
    expect(stageStatus(view).cord).toBe("dropped");
    expect(statusSentence(view)).toBe("Nobody confirmed. Call ended. Silence is never a yes.");
  });

  test("message_taken", () => {
    const view = fixtures.message_taken;
    expect(stageStatus(view).cord).toBe("parked");
    // Wording changed by the lead after red-team round 1: a caller who leaves a message is unverified,
    // not "harmless". The sentence now says only what happened.
    expect(statusSentence(view)).toBe("Hilde took a message. Oma's phone never rang.");
  });

  test("text_mode_scripted", () => {
    const view = fixtures.text_mode_scripted;
    expect(stageStatus(view).cord).toBe("loose");
    expect(statusSentence(view)).toBe("Hilde is answering a call for Oma Erika.");
  });
});

describe("security picture", () => {
  test("verifying holds the caller off the protected phone", () => {
    expect(stageStatus(fixtures.verifying).cord).toBe("hold");
  });

  test("blocked: dropped, phone never rang", () => {
    expect(stageStatus(fixtures.blocked).cord).toBe("dropped");
    expect(statusSentence(fixtures.blocked)).toBe("Sebastian says: not me. Call ended. Oma's phone never rang.");
  });

  test("no_answer: dropped, silence is never a yes", () => {
    expect(stageStatus(fixtures.no_answer).cord).toBe("dropped");
    expect(statusSentence(fixtures.no_answer)).toBe("Nobody confirmed. Call ended. Silence is never a yes.");
  });

  test("only ringing_oma and connected are plugged", () => {
    const plugged = (Object.keys(fixtures) as Array<keyof typeof fixtures>).filter(
      (name) => stageStatus(fixtures[name]).cord === "plugged",
    );
    expect(plugged).toEqual(["ringing_oma", "connected"]);
  });
});

describe("shownCall", () => {
  test("active call wins over last call", () => {
    const view = {
      ...fixtures.idle,
      activeCall: fixtures.verifying.activeCall,
      lastCall: fixtures.blocked.lastCall,
    };
    expect(shownCall(view)?.id).toBe(fixtures.verifying.activeCall!.id);
    expect(shownCall(view)).toBe(view.activeCall);
  });

  test("last call when there is no active call", () => {
    expect(shownCall(fixtures.blocked)).toBe(fixtures.blocked.lastCall);
  });

  test("null with neither", () => {
    expect(shownCall(fixtures.idle)).toBe(null);
  });
});

function baseCall(): CallView {
  return fixtures.verifying.activeCall!;
}

function verification(p: Partial<VerificationView>): VerificationView {
  return { ...baseCall().verifications[0]!, ...p };
}

describe("currentVerification", () => {
  test("newest that is not superseded", () => {
    const older = verification({ id: "req_old", status: "denied" });
    const newer = verification({ id: "req_new", status: "pending" });
    const call: CallView = { ...baseCall(), verifications: [older, newer] };
    expect(currentVerification(call)?.id).toBe("req_new");
  });

  test("skips superseded then returns pending", () => {
    const superseded = verification({ id: "req_super", status: "superseded" });
    const pending = verification({ id: "req_pending", status: "pending" });
    const call: CallView = { ...baseCall(), verifications: [superseded, pending] };
    expect(currentVerification(call)?.id).toBe("req_pending");
  });

  test("skips a later superseded and returns an earlier non-superseded", () => {
    const pending = verification({ id: "req_keep", status: "pending" });
    const superseded = verification({ id: "req_later", status: "superseded" });
    const call: CallView = { ...baseCall(), verifications: [pending, superseded] };
    expect(currentVerification(call)?.id).toBe("req_keep");
  });

  // Changed by the lead after Grok Build's doubt: a request that was replaced is never the current one.
  test("all superseded: null", () => {
    const a = verification({ id: "req_a", status: "superseded" });
    const b = verification({ id: "req_b", status: "superseded" });
    const call: CallView = { ...baseCall(), verifications: [a, b] };
    expect(currentVerification(call)).toBeNull();
  });

  test("empty list: null", () => {
    const call: CallView = { ...baseCall(), verifications: [] };
    expect(currentVerification(call)).toBe(null);
  });
});

describe("proofParts and proofLine", () => {
  test("with proof: short key and bound short id", () => {
    const call = fixtures.blocked.lastCall!;
    const v = call.verifications[0]!;
    expect(proofParts(v, call)).toEqual([
      "signed by Sebastian's phone,",
      "key 3f9a…,",
      "bound to call A7F3",
    ]);
    expect(proofLine(v, call)).toBe("signed by Sebastian's phone, key 3f9a…, bound to call A7F3");
  });

  test("without proof", () => {
    const call = fixtures.verifying.activeCall!;
    const v = call.verifications[0]!;
    expect(v.proof).toBeUndefined();
    expect(proofParts(v, call)).toEqual(["answer recorded for call A7F3"]);
    expect(proofLine(v, call)).toBe("answer recorded for call A7F3");
  });
});

function step(id: string): TimelineStep {
  return { id, at: 0, kind: "answer", actor: "hilde", title: id, tone: "neutral" };
}

describe("visibleSteps", () => {
  test("fewer than max: all steps, earlier 0", () => {
    const call: CallView = { ...baseCall(), timeline: [step("a"), step("b"), step("c")] };
    expect(visibleSteps(call, 7)).toEqual({ steps: call.timeline, earlier: 0 });
  });

  test("exactly max: all steps, earlier 0", () => {
    const timeline = [step("1"), step("2"), step("3")];
    const call: CallView = { ...baseCall(), timeline };
    expect(visibleSteps(call, 3)).toEqual({ steps: timeline, earlier: 0 });
  });

  test("more than max: newest stay, earlier counts the rest", () => {
    const timeline = [step("1"), step("2"), step("3"), step("4"), step("5")];
    const call: CallView = { ...baseCall(), timeline };
    expect(visibleSteps(call, 3)).toEqual({ steps: [step("3"), step("4"), step("5")], earlier: 2 });
  });
});

describe("signalKinds", () => {
  test("each kind once, in order of first appearance", () => {
    const mk = (kind: Signal["kind"], at: number): Signal => ({
      kind,
      source: "tripwire",
      evidence: kind,
      at,
    });
    const call: CallView = {
      ...baseCall(),
      signals: [
        mk("money", 1),
        mk("urgency", 2),
        mk("money", 3),
        mk("secrecy", 4),
        mk("urgency", 5),
        mk("identity_claim", 6),
      ],
    };
    expect(signalKinds(call)).toEqual(["money", "urgency", "secrecy", "identity_claim"]);
  });
});

describe("splitSentence", () => {
  test("one sentence", () => {
    expect(splitSentence("The line is quiet.")).toEqual(["The line is quiet.", ""]);
  });

  test("two sentences", () => {
    expect(splitSentence("Harmless call. Hilde took a message.")).toEqual([
      "Harmless call.",
      "Hilde took a message.",
    ]);
  });

  test("three sentences", () => {
    expect(splitSentence("Nobody confirmed. Call ended. Silence is never a yes.")).toEqual([
      "Nobody confirmed.",
      "Call ended. Silence is never a yes.",
    ]);
  });

  test("string without a full stop", () => {
    expect(splitSentence("still talking")).toEqual(["still talking", ""]);
  });
});

describe("bareUrl", () => {
  test("strips https and trailing slash", () => {
    expect(bareUrl("https://hilde.example/call/4471")).toBe("hilde.example/call/4471");
  });

  test("strips http", () => {
    expect(bareUrl("http://hilde.example/call/4471")).toBe("hilde.example/call/4471");
  });
});

describe("shortKey", () => {
  test("longer than 4 characters is shortened", () => {
    expect(shortKey("3f9a51c27be08d14")).toBe("3f9a…");
  });

  test("4 characters or fewer is unchanged", () => {
    expect(shortKey("3f9a")).toBe("3f9a");
    expect(shortKey("ab")).toBe("ab");
  });
});
