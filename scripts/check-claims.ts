/**
 * Checks that every N-of-M (and named red-team) claim in hand-written docs
 * matches Evidence from scripts/evidence.ts.
 *
 *   bun scripts/check-claims.ts
 */
import { readFileSync } from "node:fs";
import { buildEvidence, type Evidence, type InvariantId } from "./evidence";

export interface Claim {
  file: string;
  line: number;
  text: string;
  rule: string;
  found: string;
  expected: string | null;
  ok: boolean;
}

const RED_TEAM = /red(?:\s|-)?team/i;

function minDist(hay: string, at: number, pattern: RegExp): number {
  const re = new RegExp(pattern.source, pattern.flags);
  let best = Infinity;
  let m: RegExpExecArray | null;
  while ((m = re.exec(hay))) {
    const d = Math.abs(m.index - at);
    if (d < best) best = d;
    if (m[0].length === 0) re.lastIndex++;
  }
  return best;
}

function nearestInv(line: string, at: number, end: number): InvariantId | null {
  let best: { id: InvariantId; dist: number } | null = null;
  const re = /INV([1-4])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    const n = m[1];
    if (n !== "1" && n !== "2" && n !== "3" && n !== "4") continue;
    const id = `INV${n}` as InvariantId;
    const mid = (at + end) / 2;
    const invMid = m.index + m[0].length / 2;
    const dist = Math.abs(invMid - mid);
    if (!best || dist < best.dist) best = { id, dist };
  }
  return best ? best.id : null;
}

function followedBy(line: string, end: number, word: string): boolean {
  return line.slice(end, end + 20).toLowerCase().includes(word);
}

function ofRule(line: string, at: number, end: number): "heldout" | "voice" | "deployed" | "unverified" {
  const candidates: { rule: "heldout" | "voice" | "deployed"; dist: number }[] = [];
  if (/held-out/i.test(line)) candidates.push({ rule: "heldout", dist: minDist(line, at, /held-out/gi) });
  if (/voice/i.test(line) && followedBy(line, end, "check")) {
    candidates.push({ rule: "voice", dist: minDist(line, at, /voice/gi) });
  }
  if (/deployed check|deployed app/i.test(line) && followedBy(line, end, "step")) {
    candidates.push({ rule: "deployed", dist: minDist(line, at, /deployed check|deployed app/gi) });
  }
  if (!candidates.length) return "unverified";
  candidates.sort((a, b) => a.dist - b.dist);
  return candidates[0]?.rule ?? "unverified";
}

function countClaim(
  file: string,
  line: number,
  text: string,
  rule: "heldout" | "voice" | "deployed" | "unverified",
  found: string,
  n: number,
  m: number,
  evidence: Evidence,
  at: number,
  end: number,
): Claim {
  if (rule === "unverified") {
    return { file, line, text, rule, found, expected: null, ok: false };
  }
  if (rule === "voice") {
    if (!evidence.voice) return { file, line, text, rule, found, expected: "no result file", ok: false };
    const expected = `${evidence.voice.pass} of ${evidence.voice.run}`;
    return { file, line, text, rule, found, expected, ok: n === evidence.voice.pass && m === evidence.voice.run };
  }
  if (rule === "deployed") {
    if (!evidence.deployed) return { file, line, text, rule, found, expected: "no result file", ok: false };
    const expected = `${evidence.deployed.pass} of ${evidence.deployed.run}`;
    return { file, line, text, rule, found, expected, ok: n === evidence.deployed.pass && m === evidence.deployed.run };
  }
  if (!evidence.heldout) return { file, line, text, rule, found, expected: "no result file", ok: false };
  const invId = nearestInv(text, at, end);
  const inv = invId ? evidence.heldout.invariants.find((i) => i.id === invId) : undefined;
  if (invId && !inv) return { file, line, text, rule, found, expected: "no result file", ok: false };
  const pass = inv ? inv.pass : evidence.heldout.total.pass;
  const run = inv ? inv.run : evidence.heldout.total.run;
  const expected = `${pass} of ${run}`;
  return { file, line, text, rule, found, expected, ok: n === pass && m === run };
}

function redteamClaim(
  file: string,
  line: number,
  text: string,
  rule: "redteam-findings" | "redteam-held",
  found: string,
  n: number,
  evidence: Evidence,
): Claim {
  if (!evidence.redteam) return { file, line, text, rule, found, expected: "no result file", ok: false };
  const want = rule === "redteam-findings" ? evidence.redteam.findings : evidence.redteam.attacksHeld;
  const expected = String(want);
  return { file, line, text, rule, found, expected, ok: n === want };
}

type FixedKind = "fixed" | "partly" | "documented";

function redteamContext(line: string, prev: string): boolean {
  const blob = `${prev} ${line}`;
  return /red(?:\s|-)?team/i.test(blob) || /\bfindings\b/i.test(blob);
}

function redteamFixedClaim(
  file: string,
  line: number,
  text: string,
  found: string,
  n: number,
  kind: FixedKind,
  evidence: Evidence,
): Claim {
  const rule = "redteam-fixed";
  if (!evidence.redteam?.fixes) return { file, line, text, rule, found, expected: "no result file", ok: false };
  const want =
    kind === "fixed"
      ? evidence.redteam.fixes.fixed
      : kind === "partly"
        ? evidence.redteam.fixes.partlyFixed
        : evidence.redteam.fixes.documentedOnly;
  const expected = String(want);
  return { file, line, text, rule, found, expected, ok: n === want };
}

export function checkText(file: string, text: string, evidence: Evidence): Claim[] {
  const claims: { at: number; claim: Claim }[] = [];
  const lines = text.split("\n");
  let fence = false;
  let prevLine = "";
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? "";
    const textLine = raw.replace(/\r$/, "");
    if (textLine.startsWith("```")) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const lineNo = i + 1;

    const ofRe = /(\d+)\s+of\s+(\d+)/gi;
    let m: RegExpExecArray | null;
    while ((m = ofRe.exec(textLine))) {
      const nStr = m[1];
      const mStr = m[2];
      if (nStr === undefined || mStr === undefined) continue;
      const at = m.index;
      const end = at + m[0].length;
      const rule = ofRule(textLine, at, end);
      const found = `${nStr} of ${mStr}`;
      claims.push({
        at,
        claim: countClaim(file, lineNo, textLine, rule, found, Number(nStr), Number(mStr), evidence, at, end),
      });
    }

    if (RED_TEAM.test(textLine)) {
      const findingsRe = /(\d+)\s+(issues|findings)/gi;
      while ((m = findingsRe.exec(textLine))) {
        const nStr = m[1];
        if (nStr === undefined) continue;
        claims.push({
          at: m.index,
          claim: redteamClaim(file, lineNo, textLine, "redteam-findings", nStr, Number(nStr), evidence),
        });
      }
    }

    const heldRe = /(\d+)\s+attacks(?:\s+that)?\s+held/gi;
    while ((m = heldRe.exec(textLine))) {
      const nStr = m[1];
      if (nStr === undefined) continue;
      claims.push({
        at: m.index,
        claim: redteamClaim(file, lineNo, textLine, "redteam-held", nStr, Number(nStr), evidence),
      });
    }

    if (redteamContext(textLine, prevLine)) {
      const kinds: { kind: FixedKind; re: RegExp }[] = [
        { kind: "partly", re: /(\d+)\s+partly\s+fixed\b/gi },
        { kind: "documented", re: /(\d+)\s+(?:stated as (?:a limit|limits)|documented)\b/gi },
        { kind: "fixed", re: /(\d+)\s+(?:are\s+|were\s+)?fixed\b/gi },
      ];
      for (const { kind, re } of kinds) {
        while ((m = re.exec(textLine))) {
          const nStr = m[1];
          if (nStr === undefined) continue;
          claims.push({
            at: m.index,
            claim: redteamFixedClaim(file, lineNo, textLine, m[0], Number(nStr), kind, evidence),
          });
        }
      }
    }

    prevLine = textLine;
  }
  claims.sort((a, b) => a.claim.line - b.claim.line || a.at - b.at);
  return claims.map((c) => c.claim);
}

export function stripGenerated(readme: string): string {
  const lines = readme.split("\n");
  let hiding = false;
  return lines
    .map((line) => {
      if (!hiding && line.includes("<!-- RESULTS:START")) hiding = true;
      const out = hiding ? "" : line;
      if (hiding && line.includes("<!-- RESULTS:END")) hiding = false;
      return out;
    })
    .join("\n");
}

function readJson(file: string): unknown | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as unknown;
  } catch {
    return null;
  }
}

function tag(c: Claim): string {
  if (c.ok) return "OK";
  if (c.rule === "unverified") return "UNVERIFIED";
  return "MISMATCH";
}

function format(c: Claim): string {
  const filesSay = c.expected === null ? "untraced" : c.expected;
  return `${tag(c)} ${c.file}:${c.line}  found ${c.found}  files say ${filesSay}`;
}

if (import.meta.main) {
  const evidence = buildEvidence(readJson);
  const files: { path: string; body: string }[] = [
    { path: "README.md", body: stripGenerated(readFileSync("README.md", "utf8")) },
    { path: "vault/Submission.md", body: readFileSync("vault/Submission.md", "utf8") },
    { path: "web/src/screens/Home.tsx", body: readFileSync("web/src/screens/Home.tsx", "utf8") },
  ];
  const claims: Claim[] = [];
  for (const f of files) claims.push(...checkText(f.path, f.body, evidence));
  for (const c of claims) console.log(format(c));
  const wrong = claims.filter((c) => !c.ok).length;
  console.log(`CLAIMS: ${claims.length} checked, ${wrong} wrong`);
  process.exit(wrong ? 1 : 0);
}
