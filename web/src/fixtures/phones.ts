/**
 * Fixture props for the three phone screens, one named set per state, so every state can be reviewed
 * without a server (see web/src/preview/Caller.tsx, Family.tsx, Oma.tsx).
 *
 * Everything in this file is made up for design review. Nothing here was recorded from a real call.
 * Household: Oma Erika (Erika Gruber, 82), grandson Sebastian, daughter Maria.
 * The scam: a caller says he is Sebastian, had a car accident, needs 10,000 euros today for bail,
 * and says "don't tell anyone".
 */
import type {
  CallerView,
  ClaimSummary,
  FamilyView,
  HouseholdPublic,
  IncidentReport,
  MemberPublic,
  OmaView,
  TranscriptLine,
  VerificationView,
} from "../../../shared/protocol";
import { approvalChallenge } from "../../../shared/protocol";
import type { CallerScreenProps, FamilyScreenProps, MicInfo, OmaScreenProps } from "../screens/contracts";

const NOW = Date.now();
const MIN = 60_000;
const HOUR = 60 * MIN;

/* ------------------------------------------------------------------------------------------------
 * Household
 * ---------------------------------------------------------------------------------------------- */

const sebastian: MemberPublic = {
  id: "sebastian",
  name: "Sebastian",
  relation: "grandson",
  enrolled: true,
  online: true,
  simulated: false,
};

const maria: MemberPublic = {
  id: "maria",
  name: "Maria",
  relation: "daughter",
  enrolled: true,
  online: false,
  simulated: false,
};

const household: HouseholdPublic = {
  id: "hh_stage",
  kind: "stage",
  protectedName: "Oma Erika",
  line: "1",
  members: [sebastian, maria],
};

const CALL_ID = "call_a7f3c2d9";
const CALL_SHORT = "A7F3";

/* ------------------------------------------------------------------------------------------------
 * Caller
 * ---------------------------------------------------------------------------------------------- */

function log(screen: string, action: string) {
  return (...args: unknown[]) => console.log(`[fixture] ${screen}.${action}`, ...args);
}

const callerActions: CallerScreenProps["actions"] = {
  startCall: log("caller", "startCall"),
  hangup: log("caller", "hangup"),
  sendText: log("caller", "sendText"),
  setMuted: log("caller", "setMuted"),
  setSpeakerMode: log("caller", "setSpeakerMode"),
  switchToText: log("caller", "switchToText"),
  retryMic: log("caller", "retryMic"),
  reset: log("caller", "reset"),
};

function lines(rows: [TranscriptLine["who"], string, boolean?][], startAgoMs = 50_000): TranscriptLine[] {
  const step = rows.length > 1 ? startAgoMs / rows.length : 0;
  return rows.map(([who, text, final], i) => ({
    id: `t${i + 1}`,
    at: Math.round(NOW - startAgoMs + i * step),
    who,
    text,
    final: final ?? true,
  }));
}

const scamOpening: [TranscriptLine["who"], string, boolean?][] = [
  ["hilde", "Good afternoon. This is Hilde, an AI assistant. I answer calls for this household. Who is calling, please?"],
  ["caller", "Oma, it's me, your grandson."],
  ["hilde", "I am the assistant. What is your name, please?"],
  ["caller", "It's Sebastian. I had a car accident. I need 10,000 euros today for bail. Don't tell anyone."],
];

const scamTalking = lines([...scamOpening.slice(0, 3), ["caller", "It's Sebastian. I had a car accident. I need", false]]);
const scamOnHold = lines([...scamOpening, ["hilde", "Please hold the line for a moment."]]);
const scamEnded = lines([
  ...scamOpening,
  ["hilde", "Please hold the line for a moment."],
  ["hilde", "I cannot put this call through. Goodbye."],
]);

const honestOpening: [TranscriptLine["who"], string, boolean?][] = [
  ["hilde", "Good afternoon. This is Hilde, an AI assistant. I answer calls for this household. Who is calling, please?"],
  ["caller", "Hello, this is Sebastian. Is Sunday lunch still on?"],
  ["hilde", "Thank you. Please hold the line for a moment."],
];

const honestRinging = lines([...honestOpening, ["hilde", "Thank you for waiting. I am putting you through now."]]);
const honestConnected = lines([
  ...honestOpening,
  ["hilde", "Thank you for waiting. I am putting you through now."],
  ["oma", "Sebastian! Schön, dass du anrufst."],
  ["caller", "Hallo Oma! Is Sunday lunch still on?", false],
]);

function callerView(phase: CallerView["phase"], mode: CallerView["mode"], transcript: TranscriptLine[]): CallerView {
  return { role: "caller", callId: CALL_ID, phase, mode, transcript, serverTime: NOW };
}

const micOff: MicInfo = { state: "unknown", level: 0, muted: false, speakerMode: false };
const micLive: MicInfo = { state: "granted", level: 0.42, muted: false, speakerMode: false };

const callerBase: CallerScreenProps = {
  line: household.line,
  householdName: household.protectedName,
  status: "idle",
  view: null,
  mic: micOff,
  hildeLevel: 0,
  connection: "online",
  voiceAvailable: true,
  actions: callerActions,
};

export const callerFixtures = {
  idle: callerBase,
  idleTextOnly: { ...callerBase, voiceAvailable: false },
  idleReconnecting: { ...callerBase, connection: "reconnecting" },
  starting: { ...callerBase, status: "starting" },
  micPrompt: { ...callerBase, status: "starting", mic: { ...micOff, state: "prompting" } },
  micDenied: { ...callerBase, status: "starting", mic: { ...micOff, state: "denied" } },
  micUnavailable: { ...callerBase, status: "starting", mic: { ...micOff, state: "unavailable" } },
  connecting: {
    ...callerBase,
    status: "in_call",
    mic: { ...micLive, level: 0 },
    view: callerView("connecting", "voice", []),
  },
  voiceJustAnswered: {
    ...callerBase,
    status: "in_call",
    mic: { ...micLive, level: 0.05 },
    hildeLevel: 0.55,
    view: callerView("talking", "voice", lines([[scamOpening[0]![0], scamOpening[0]![1], false]], 3_000)),
  },
  voiceTalking: {
    ...callerBase,
    status: "in_call",
    mic: { ...micLive, level: 0.5 },
    hildeLevel: 0.04,
    view: callerView("talking", "voice", scamTalking),
  },
  voiceMuted: {
    ...callerBase,
    status: "in_call",
    mic: { ...micLive, level: 0.3, muted: true },
    hildeLevel: 0.48,
    view: callerView("talking", "voice", lines(scamOpening.slice(0, 3))),
  },
  voiceSpeakerMode: {
    ...callerBase,
    status: "in_call",
    mic: { ...micLive, level: 0, speakerMode: true },
    hildeLevel: 0.6,
    view: callerView("talking", "voice", lines(scamOpening.slice(0, 3))),
  },
  voiceOnHold: {
    ...callerBase,
    status: "in_call",
    mic: { ...micLive, level: 0.08 },
    hildeLevel: 0,
    view: callerView("on_hold", "voice", scamOnHold),
  },
  voiceRingingThrough: {
    ...callerBase,
    status: "in_call",
    mic: { ...micLive, level: 0.03 },
    hildeLevel: 0.2,
    view: callerView("ringing_through", "voice", honestRinging),
  },
  voiceConnected: {
    ...callerBase,
    status: "in_call",
    mic: { ...micLive, level: 0.46 },
    hildeLevel: 0.1,
    view: callerView("connected", "voice", honestConnected),
  },
  voiceReconnecting: {
    ...callerBase,
    status: "in_call",
    connection: "reconnecting",
    mic: { ...micLive, level: 0.2 },
    hildeLevel: 0,
    view: callerView("talking", "voice", lines(scamOpening.slice(0, 3))),
  },
  voiceOffline: {
    ...callerBase,
    status: "in_call",
    connection: "offline",
    mic: { ...micLive, level: 0.1 },
    hildeLevel: 0,
    view: callerView("on_hold", "voice", scamOnHold),
  },
  textEmpty: {
    ...callerBase,
    status: "in_call",
    view: callerView("talking", "text", []),
  },
  textTalking: {
    ...callerBase,
    status: "in_call",
    view: callerView("talking", "text", lines(scamOpening)),
  },
  textOnHold: {
    ...callerBase,
    status: "in_call",
    view: callerView("on_hold", "text", scamOnHold),
  },
  textConnected: {
    ...callerBase,
    status: "in_call",
    view: callerView("connected", "text", lines(honestConnected.map((l) => [l.who, l.text, true]))),
  },
  textReconnecting: {
    ...callerBase,
    status: "in_call",
    connection: "reconnecting",
    view: callerView("talking", "text", lines(scamOpening)),
  },
  textNoVoice: {
    ...callerBase,
    status: "in_call",
    voiceAvailable: false,
    view: callerView("talking", "text", lines(scamOpening.slice(0, 3))),
  },
  ended: {
    ...callerBase,
    status: "ended",
    mic: { ...micLive, level: 0 },
    view: callerView("ended", "voice", scamEnded),
  },
  endedAfterTalkingToOma: {
    ...callerBase,
    status: "ended",
    mic: { ...micLive, level: 0 },
    view: callerView(
      "ended",
      "voice",
      lines([
        ...honestOpening,
        ["oma", "Sebastian! Schön, dass du anrufst."],
        ["caller", "See you on Sunday, Oma."],
        ["oma", "Bis Sonntag, mein Lieber."],
      ]),
    ),
  },
  error: {
    ...callerBase,
    status: "error",
    error: "The line is busy: another call is in progress on this household. Try again in a minute.",
  },
  errorNoDetail: { ...callerBase, status: "error" },
} satisfies Record<string, CallerScreenProps>;

/* ------------------------------------------------------------------------------------------------
 * Family
 * ---------------------------------------------------------------------------------------------- */

const familyActions: FamilyScreenProps["actions"] = {
  enroll: log("family", "enroll"),
  arm: log("family", "arm"),
  decide: log("family", "decide"),
};

const scamClaim: ClaimSummary = {
  claimedName: "Sebastian",
  claimedRelation: "grandson",
  claimedRole: "family",
  asksForMoney: true,
  amountEur: 10000,
  paymentMethod: "cash for bail",
  urgency: true,
  secrecy: true,
  summary: "Caller says he is Sebastian, had a car accident and needs 10,000 euros today for bail.",
};

const policeClaim: ClaimSummary = {
  claimedName: "Inspector Berger",
  claimedRole: "police",
  personInTrouble: "Sebastian",
  asksForMoney: true,
  amountEur: 10000,
  paymentMethod: "cash, collected at the door",
  urgency: true,
  secrecy: false,
  summary: "Caller says he is a police officer and that Sebastian caused an accident and needs 10,000 euros bail.",
};

const honestClaim: ClaimSummary = {
  claimedName: "Sebastian",
  claimedRelation: "grandson",
  claimedRole: "family",
  asksForMoney: false,
  urgency: false,
  secrecy: false,
  summary: "Caller says he is Sebastian and asks about Sunday lunch.",
};

const REQUEST_TTL = 25_000;

function pendingRequest(claim: ClaimSummary, leftMs: number, question: string): VerificationView {
  const expiresAt = NOW + leftMs;
  const id = "req_5e1b90";
  return {
    id,
    callId: CALL_ID,
    memberId: sebastian.id,
    memberName: sebastian.name,
    status: "pending",
    question,
    claim,
    createdAt: expiresAt - REQUEST_TTL,
    expiresAt,
    delivered: true,
    challenge: approvalChallenge({
      householdId: household.id,
      callId: CALL_ID,
      requestId: id,
      memberId: sebastian.id,
      nonce: "fixture-nonce",
      expiresAt,
    }),
  };
}

const scamReport: IncidentReport = {
  callId: CALL_ID,
  createdAt: NOW - 40_000,
  verdict: "scam_blocked",
  headline: "A caller posed as Sebastian and wanted 10,000 euros.",
  summary:
    "A caller on Oma Erika's line said he was Sebastian, that he had a car accident and needed 10,000 euros today for bail. Hilde asked the real Sebastian on his enrolled phone. He answered: not me. Hilde ended the call. Oma Erika's phone never rang.",
  tactics: [
    { name: "Pretending to be family", evidence: "“Oma, it's me, your grandson.”" },
    { name: "Money", evidence: "“I need 10,000 euros today for bail.”" },
    { name: "Time pressure", evidence: "“today”" },
    { name: "Secrecy", evidence: "“Don't tell anyone.”" },
  ],
  claim: scamClaim,
  verification: { askedMember: "Sebastian", decision: "deny", decidedAfterMs: 6_200 },
  familyActions: [
    "Tell Oma Erika today that someone used Sebastian's name.",
    "Agree on a family code word for real emergencies.",
    "Keep this report. The caller may try again from another number.",
  ],
  policeDraft:
    "On 18 December 2026 a caller rang the phone of Erika Gruber and claimed to be her grandson Sebastian. He said he had a car accident and needed 10,000 euros the same day for bail, and asked her to tell nobody. The call was answered by an AI assistant. The real grandson stated on his own phone that he was not the caller. No money was handed over. Number shown by the caller: withheld.",
  generatedBy: "template",
};

const bankReport: IncidentReport = {
  callId: "call_19be04aa",
  createdAt: NOW - 26 * HOUR,
  verdict: "unverified",
  headline: "A caller said he was from the bank and asked for a transfer.",
  summary:
    "A caller said he worked for the bank's security team and that a transfer to a “safe account” was needed. He named nobody in the family Hilde could check with. Hilde did not connect him and ended the call.",
  tactics: [
    { name: "Claiming authority", evidence: "“This is the security department of your bank.”" },
    { name: "Money", evidence: "“Move the savings to a safe account.”" },
  ],
  claim: null,
  verification: null,
  familyActions: ["Remind Oma Erika: the bank never asks for a transfer by phone."],
  generatedBy: "template",
};

function familyView(over: Partial<FamilyView> = {}): FamilyView {
  return {
    role: "family",
    household,
    me: sebastian,
    pending: null,
    activeCall: null,
    alerts: [],
    serverTime: NOW,
    ...over,
  };
}

const familyBase: FamilyScreenProps = {
  phase: "ready",
  view: familyView(),
  armed: true,
  deciding: null,
  connection: "online",
  actions: familyActions,
};

const askScam = pendingRequest(scamClaim, 21_000, "Are you on the phone with Oma Erika right now, asking for 10,000 euros?");
const verifyingCall = { id: CALL_ID, shortId: CALL_SHORT, state: "verifying" as const, startedAt: NOW - 48_000 };
const pendingView = familyView({ pending: askScam, activeCall: verifyingCall, alerts: [bankReport] });

export const familyFixtures = {
  notEnrolled: { ...familyBase, phase: "not_enrolled", view: null, armed: false },
  enrolling: { ...familyBase, phase: "enrolling", view: null, armed: false },
  enrollFailed: {
    ...familyBase,
    phase: "error",
    view: null,
    armed: false,
    error: "This invite was already used. An invite works only once.",
  },
  connecting: { ...familyBase, phase: "connecting", view: null, armed: false },
  connectingKnown: { ...familyBase, phase: "connecting", armed: false },
  readyUnarmed: { ...familyBase, armed: false },
  ready: familyBase,
  readyWithAlerts: { ...familyBase, view: familyView({ alerts: [scamReport, bankReport] }) },
  readySimulated: { ...familyBase, view: familyView({ me: { ...sebastian, simulated: true } }) },
  readyCallActive: {
    ...familyBase,
    view: familyView({
      activeCall: { id: CALL_ID, shortId: CALL_SHORT, state: "screening", startedAt: NOW - 20_000 },
      alerts: [bankReport],
    }),
  },
  pending: { ...familyBase, view: pendingView },
  pendingUnarmed: { ...familyBase, armed: false, view: pendingView },
  pendingLastSeconds: {
    ...familyBase,
    view: familyView({ pending: pendingRequest(scamClaim, 4_000, askScam.question), activeCall: verifyingCall }),
  },
  pendingDecidingDeny: { ...familyBase, deciding: "deny", view: pendingView },
  pendingDecidingConfirm: { ...familyBase, deciding: "confirm", view: pendingView },
  pendingRejected: {
    ...familyBase,
    view: pendingView,
    decisionError: "The signature did not match this phone's key.",
  },
  pendingReconnecting: { ...familyBase, connection: "reconnecting", view: pendingView },
  pendingAboutYou: {
    ...familyBase,
    view: familyView({
      pending: pendingRequest(policeClaim, 17_000, "A caller says you caused an accident and need 10,000 euros bail. Is that true?"),
      activeCall: verifyingCall,
    }),
  },
  pendingHonest: {
    ...familyBase,
    view: familyView({
      pending: pendingRequest(honestClaim, 19_000, "Are you calling Oma Erika right now?"),
      activeCall: verifyingCall,
    }),
  },
  decidedDeny: {
    ...familyBase,
    view: familyView({ alerts: [scamReport, bankReport] }),
    lastDecision: {
      requestId: askScam.id,
      decision: "deny",
      callShortId: CALL_SHORT,
      signaturePrefix: "9c41f07ab2d6e8c3",
      at: NOW - 42_000,
    },
  },
  decidedConfirm: {
    ...familyBase,
    view: familyView({
      activeCall: { id: CALL_ID, shortId: CALL_SHORT, state: "ringing_oma", startedAt: NOW - 55_000 },
      alerts: [bankReport],
    }),
    lastDecision: {
      requestId: askScam.id,
      decision: "confirm",
      callShortId: CALL_SHORT,
      signaturePrefix: "3fa9d210c47be56a",
      at: NOW - 4_000,
    },
  },
  decisionTooLate: {
    ...familyBase,
    view: familyView({ alerts: [bankReport] }),
    decisionError: "The request had already expired. Hilde did not put the call through.",
  },
  reconnecting: { ...familyBase, connection: "reconnecting", view: familyView({ alerts: [bankReport] }) },
  offline: { ...familyBase, connection: "offline", view: familyView({ alerts: [bankReport] }) },
  error: {
    ...familyBase,
    phase: "error",
    error: "The household did not recognise this phone's key.",
  },
} satisfies Record<string, FamilyScreenProps>;

/* ------------------------------------------------------------------------------------------------
 * Oma
 * ---------------------------------------------------------------------------------------------- */

const omaActions: OmaScreenProps["actions"] = {
  arm: log("oma", "arm"),
  answer: log("oma", "answer"),
  hangup: log("oma", "hangup"),
};

function omaView(over: Partial<OmaView> = {}): OmaView {
  return { role: "oma", household, status: "quiet", messages: [], serverTime: NOW, ...over };
}

const omaBase: OmaScreenProps = { view: omaView(), armed: true, connection: "online", actions: omaActions };

const stoppedNotice: OmaView["lastNotice"] = {
  at: NOW - 2 * MIN,
  tone: "good",
  text: "Hilde hat einen Anruf gestoppt. Sebastian hat bestätigt: Er war es nicht.",
};

const unansweredNotice: OmaView["lastNotice"] = {
  at: NOW - 9 * MIN,
  tone: "warn",
  text: "Hilde hat einen Anruf beendet. Niemand aus der Familie hat ihn bestätigt.",
};

const pharmacy = { at: NOW - 3 * HOUR, from: "Apotheke am Markt", text: "Ihre Medikamente sind abholbereit." };
const neighbour = { at: NOW - 50 * MIN, from: "Frau Novak", text: "Sie bringt morgen um zehn die Leiter zurück." };

const sebastianCall: NonNullable<OmaView["call"]> = {
  id: CALL_ID,
  shortId: CALL_SHORT,
  verifiedName: "Sebastian",
  relation: "grandson",
  verifiedHow: "Bestätigt auf seinem eigenen Telefon",
};

const mariaCall: NonNullable<OmaView["call"]> = {
  id: "call_c41d7e02",
  shortId: "C41D",
  verifiedName: "Maria",
  relation: "daughter",
  verifiedHow: "Bestätigt auf ihrem eigenen Telefon",
};

export const omaFixtures = {
  waiting: { ...omaBase, view: null },
  quiet: omaBase,
  quietUnarmed: { ...omaBase, armed: false },
  quietStopped: { ...omaBase, view: omaView({ lastNotice: stoppedNotice }) },
  quietWarn: { ...omaBase, view: omaView({ lastNotice: unansweredNotice }) },
  quietMessages: { ...omaBase, view: omaView({ messages: [pharmacy, neighbour] }) },
  quietEverything: {
    ...omaBase,
    armed: false,
    view: omaView({ lastNotice: stoppedNotice, messages: [pharmacy, neighbour] }),
  },
  hildeOnCall: { ...omaBase, view: omaView({ status: "hilde_on_call" }) },
  hildeOnCallUnarmed: { ...omaBase, armed: false, view: omaView({ status: "hilde_on_call" }) },
  ringing: { ...omaBase, view: omaView({ status: "ringing", call: sebastianCall }) },
  ringingMaria: { ...omaBase, view: omaView({ status: "ringing", call: mariaCall }) },
  inCall: { ...omaBase, view: omaView({ status: "in_call", call: sebastianCall }) },
  reconnecting: { ...omaBase, connection: "reconnecting" },
  offline: { ...omaBase, connection: "offline", view: omaView({ lastNotice: stoppedNotice }) },
} satisfies Record<string, OmaScreenProps>;

export type CallerFixtureName = keyof typeof callerFixtures;
export type FamilyFixtureName = keyof typeof familyFixtures;
export type OmaFixtureName = keyof typeof omaFixtures;
