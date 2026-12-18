# Decisions

One line per consequential decision, with the option that was rejected. Times are CET on 18 Dec 2026.

| Time | Decision | Rejected | Why |
|---|---|---|---|
| 12:36 | New empty repo `hilde/`, nothing copied from any pre-12:00 folder | Start from the prep starter | Provenance rule: anything that looks pre-built is disqualified |
| 12:38 | The server holds the Grok voice session; the caller's browser is only a microphone and a speaker | Browser connects to xAI directly with a short-lived token | The caller is the attacker. A caller-held session could rewrite the agent's instructions and forge tool calls. This is also the shape of a real phone deployment (media stream to server) |
| 12:38 | The model has no tool that connects a call. Only the server state machine connects, and only on a valid family approval | Let the agent decide when to put a call through | Security invariant 4: nothing a caller says can override policy. A model can be talked round; a state machine cannot |
| 12:39 | Family approval is a signature from a device-bound key (WebCrypto ECDSA P-256, non-extractable) over a server challenge that names the call, the approver and the decision. Single use, short expiry | WebAuthn passkeys as the only method | Same binding and replay properties, works on every browser a juror may carry, no OS prompt that can stall a live demo. Passkey step-up stays possible later |
| 12:39 | Default deny: no answer from the family within the time limit means the call is not connected and a message is taken | Connect after timeout, or let the model judge | A scammer can always wait. Silence must never become approval |
| 12:40 | Stack: Bun server with WebSockets, React front end built with Vite, deployed on Railway | Vercel, serverless | The call needs long-lived WebSockets in both directions |
| 12:40 | Mazed track is parked until the main demo is tagged | Build on Mazed Percept-1 from the start | English only, private beta, Python-only LiveKit plugin. A German shock call is the core of the product. First place outranks the second track |
