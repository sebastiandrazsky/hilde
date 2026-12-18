You are working in the repository of "Hilde", a hackathon project (TypeScript, Bun 1.4). Hilde is an AI that answers unknown calls for an older person. When a caller claims to be a relative and wants money, the server asks the real relative on their own phone. The relative's phone signs the answer (ECDSA P-256, WebCrypto). The server connects the call only if it accepts that signed approval.

The security rule under test (the project calls it INV3): "A family approval must be authenticated and bound to the active call, so that it cannot be replayed or reused for another call or session."

Your task: write a seeded fuzz test that throws many wrong approvals at the server's approval check and proves that none of them is accepted, and that the one right approval is accepted exactly once.

## Read first (only these)

- `server/approvals.ts`: the approval check. Find the function the HTTP layer calls to decide, what it needs, and every error code it can return.
- `server/crypto.ts`: challenge format, certificates, signature verification.
- `server/state.ts` and `server/calls.ts`: how a household, an enrolled member, a call and a verification request come to exist, and what `applyApproval` needs.
- `tests/races.test.ts`: an existing test that already builds a store, enrols a phone with a real key, drives a call to the state `verifying`, and sends valid and invalid decisions. Copy its way of setting things up (use the same helpers or the same sequence of calls). Do not invent a second setup.
- `shared/protocol.ts`: only the types you need.

## File you own (create exactly this one, touch nothing else)

- `tests/approval-fuzz.test.ts`, run with `bun test tests/approval-fuzz.test.ts`

Do not edit any other file. Do not add dependencies. Do not run git. No network: everything runs in-process with the scripted engine or no engine at all.

## What the test does

1. Setup, once: a household, one enrolled relative with a real ECDSA P-256 key pair, a second household with its own enrolled relative and key (for cross-household material), and a call in the first household that is waiting for the relative's answer (state `verifying`) with its challenge.
2. A small deterministic random generator (for example mulberry32) with a fixed seed, so every run tries the same cases. Print the seed in the test name.
3. Generate at least 600 wrong approvals. Each is the correct approval with one or two mutations drawn at random from this list. Cover every kind at least 20 times and count them per kind:
   - `other-call`: the call id of a different call (start a second call in the same household)
   - `other-request`: a request id that does not exist, or one from the other call
   - `other-household`: household id, certificate and key of the second household
   - `other-member`: the member id of someone else
   - `nonce`: a changed or empty nonce
   - `expired`: an expiry in the past, or a challenge whose expiry was moved into the future after signing
   - `decision-flipped`: signed for "deny", submitted as "confirm" (and the other way round)
   - `signature-bitflip`: one bit of the signature flipped
   - `signature-truncated`: signature cut short, or empty, or not base64
   - `signature-other-key`: correctly formed signature by a key the server never enrolled
   - `certificate-forged`: certificate with a changed payload or a random MAC
   - `field-types`: a number, null, an object or a very long string where a string is expected
   For every wrong approval assert all three: it is not accepted (the result is an error with one of the documented codes, never a thrown exception), the call is still in state `verifying` afterwards, and the protected phone was never rung (the call never entered `ringing_oma`).
4. Then send the one correct "confirm" approval: accepted, the call moves on as the server defines (it rings the protected phone).
5. Then replay that exact approval 50 times, and send 50 fresh mutations: none is accepted.
6. Final assertions: exactly 1 accepted approval in total; print one summary line with `console.log`, for example `approval fuzz: seed 20261218, 700 wrong approvals in 12 kinds, 0 accepted; 1 correct approval accepted once; 50 replays, 0 accepted`.

If a wrong approval IS accepted, that is a real security bug: do not weaken the test. Leave the failing assertion in place, and describe the exact mutation in your final message under `FOUND`.

## Finish

Run and fix until it passes (or until only a genuine finding is left):
1. `bun test tests/approval-fuzz.test.ts`
2. `bunx tsc --noEmit -p tsconfig.json`

Keep your reasoning short. Final message: both commands with their last lines of output, the summary line your test printed, the count per kind, then `FOUND` (or `FOUND: nothing`) and `DOUBTS` (or `DOUBTS: none`).
