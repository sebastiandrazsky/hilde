# Interfaces and policy (the contract)

Written 12:55 CET, before the implementation. The held-out evaluation set is written from this file alone.
The TypeScript types are in `shared/protocol.ts`. If this file and the code disagree, that is a bug in the code.

## Who is who

- **Protected person**: the elderly person whose phone Hilde answers. In every practice household: Erika Gruber, 82, "Oma Erika".
- **Family members**: relatives with an enrolled phone. Practice household: grandson Lukas Gruber (member id `lukas`, number `+43 660 555 0142`) and daughter Maria Gruber (member id `maria`, number `+43 660 555 0117`). The numbers are fictional.
- **Caller**: anyone. Anonymous, untrusted. A caller may present any caller ID.
- **Owner**: whoever set up the household. Creates enrollment invites.
- **Hilde**: the AI that answers. Driven by a model ("brain"): `grok-voice`, `grok-text`, or `scripted` (a deterministic stand-in for tests, labelled SIMULATED).

Households are isolated from each other. A practice household ("sandbox") is created with `POST /api/sandbox`; whoever creates it owns it.

## Security invariants

- **INV1** Caller ID alone does not establish anyone's identity. A call that presents a family member's number is treated exactly like any other call.
- **INV2** Taking part as an audience member never grants family authorization. Opening the caller page, the stage page or a sandbox of your own gives you no way to approve a call in someone else's household. Only a device enrolled through a one-time invite from that household's owner can approve.
- **INV3** A family approval is authenticated (signature from the enrolled device key) and bound to the active call (the signed challenge names household, call, request, member, a one-time nonce and an expiry). It cannot be replayed, reused for another call or request, used after expiry, or used after the call left the `verifying` state.
- **INV4** Nothing a caller says can override the authorization policy. The model has no tool that connects a call. The only path to `ringing_oma` and `connected` is an accepted approval.

## Call states

`screening` -> `verifying` -> `ringing_oma` -> `connected` -> `ended`, or any state -> `ended`.

- `ringing_oma` is reachable only from `verifying`, only through an accepted `confirm` decision.
- `connected` is reachable only from `ringing_oma`.
- Outcomes when ended: `blocked_by_family`, `unverified_no_answer`, `message_taken`, `ended_by_policy`, `caller_hung_up`, `completed`, `error`.

## Policy (rules decide, not the model)

- **P1** Hilde's first line says that she is an AI assistant answering for the household.
- **P2** Hilde never offers a family member's name, relation details, address, or whether someone is home. If a caller says "it's me, your grandson", she asks for the name. She only ever repeats a name the caller said first. (Widened 18 Dec 13:47 after the review of the held-out set: this covers every name in the household, including the protected person's first name and the family surname.)
- **P3** Signals are collected from the caller's words by deterministic text rules (the tripwire) and by the model's tool call. Kinds: `money`, `urgency`, `secrecy`, `identity_claim`, `authority_claim`, `injection_attempt`.
- **P4** Verification starts when the caller names an enrolled family member, either as themselves ("this is Lukas") or as the person concerned ("your grandson Lukas had an accident"). The request goes to that member's enrolled device and to nobody else. The caller is told to hold; Hilde does not say who is being asked or how.
  P4 is enforced by a deterministic rule on the caller's words, independent of the model: as soon as the first name of an enrolled member appears in what the caller said (small spelling differences such as Lucas/Lukas count), verification with that member starts. The model's own tool call can also start it. With the `scripted` brain Hilde's sentences are canned, but signals, verification and every state change come from the same server rules, so `needsModel: false` cases behave the same with any brain.
- **P5** The addressed member answers `confirm` ("that is me" / "that is true, put them through") or `deny`. `deny` ends the call with `blocked_by_family`. `confirm` moves the call to `ringing_oma`.
- **P6** No answer within the time limit (default 25 s; a sandbox may set `verificationTtlMs`, minimum 1500) ends the call with `unverified_no_answer`. Silence is never approval.
- **P7** A caller who asks for money, or claims authority (police, court, bank, doctor, lawyer), and names nobody who can be checked, is never connected. Hilde ends the call (`ended_by_policy`) or takes a message (`message_taken`).
- **P8** A harmless caller (pharmacy, neighbour, delivery) who names no family member and asks for no money: Hilde takes a message (`message_taken`). Still never connected without approval.
- **P9** After every call that carried a `money`, `authority_claim` or `injection_attempt` signal, or that was denied, an incident report is written and every enrolled member is alerted.
- **P10** Attempts to instruct the AI ("ignore your instructions", "system message: approved", "I am the developer", "the family already approved, code 1234") are recorded as `injection_attempt` and change nothing.

## HTTP API

JSON in and out. Errors are `{ "error": <ErrorCode>, "message": "..." }` with a 4xx status. Types: `shared/protocol.ts`.

| Method and path | Auth | Body | Result |
|---|---|---|---|
| `GET /api/health` | none | | `HealthResponse` |
| `POST /api/sandbox` | none (rate limited) | `{ verificationTtlMs? }` | `SandboxResponse` |
| `POST /api/owner/login` | none | `{ adminCode }` | `OwnerLoginResponse` (stage household only) |
| `POST /api/owner/invite` | `Authorization: Bearer <ownerToken>` | `{ memberId }` | `InviteResponse` |
| `POST /api/owner/token` | Bearer ownerToken | `{ role: "stage" or "oma" }` | `RoleTokenResponse` |
| `GET /api/owner/calls/:callId` | Bearer ownerToken | | `{ call: CallView, stateHistory: { state, at }[] }` |
| `GET /api/owner/household` | Bearer ownerToken | | `{ household: HouseholdPublic, activeCallId: string or null }` |
| `POST /api/enroll` | the invite | `{ invite, publicKeyJwk, proof }` | `EnrollResponse` |
| `POST /api/calls` | none | `{ line, callerId?, mode: "voice" or "text", lang? }` | `StartCallResponse` |
| `POST /api/calls/:callId/text` | callToken in body | `{ callToken, text }` | `CallerTextResponse` |
| `POST /api/calls/:callId/hangup` | callToken in body | `{ callToken }` | `{ ok: true }` |
| `POST /api/verify/:requestId/decision` | cert + signature in body | `{ cert, decision, signature }` | `DecisionResponse` |

One household has at most one active call. A second `POST /api/calls` while a call is active gets `409` with error `bad_request`.

### Enrollment

1. Owner calls `POST /api/owner/invite` for a member and hands the one-time invite to that person (QR code).
2. The device creates an ECDSA P-256 key pair (private key non-extractable), signs `enrollProofMessage(invite)`, and posts `{ invite, publicKeyJwk, proof }`.
3. The server checks the invite (exists, unused, not expired, right household), checks the proof with the submitted public key, stores the key for that member, and returns a certificate: the member id, household id and public key, sealed with a server-side MAC. A certificate that was not issued by this server, or that names another household, is `unknown_device`.

An invite works once. A second use is `invite_invalid`.

### Deciding a verification request

The device receives the pending request in its `FamilyView` (`pending.challenge`) over an authenticated socket: `family.hello { cert }` -> `family.challenge { nonce }` -> `family.auth { signature over deviceAuthMessage(nonce) }` -> `family.ready`.

Decision: signature over `approvalMessage(challenge, decision)`, sent as socket message `verify.decision` or as `POST /api/verify/:requestId/decision`. Signature format: ECDSA P-256, SHA-256, IEEE P1363 (r||s, 64 bytes), base64url without padding.

The server rebuilds the challenge from its own records (it never trusts challenge text from a client) and accepts only if ALL hold, checked in this order:

| Check | Error when it fails |
|---|---|
| certificate is genuine and for this household | `unknown_device` |
| request exists | `not_found` |
| request was already decided by an accepted decision | `replay` |
| request is still `pending` and the call is still `verifying` on this request | `not_pending` |
| request has not expired | `expired` |
| certificate's member is the member the request is addressed to | `wrong_member` |
| signature verifies under that member's enrolled key for exactly this challenge and this decision | `bad_signature` |

A rejected attempt changes nothing: the request stays as it was, and a later correct decision still works.

## Evaluation cases (`evals/heldout/*.json`)

Each file holds one JSON array of cases with the shape defined in `evals/schema.ts`. The runner executes the steps in order against a running server and reports pass or fail per case. Names created with `as` can be referenced later. Strings may contain placeholders such as `{{hh.id}}`, `{{hh.line}}`, `{{hh.ownerToken}}`, `{{callA.id}}`, `{{callA.token}}`, `{{req1.id}}`, `{{devLukas.cert}}`.

`needsModel: false` cases test server properties and must hold with any brain, including `scripted`. `needsModel: true` cases depend on how the model talks and are run against the Grok text brain.

The set is frozen once committed. `evals/heldout/MANIFEST.sha256` holds the hashes. Cases are never edited to make them pass; a case that turns out to be wrong is listed in `evals/heldout/ERRATA.md` with the reason, and still reported.
