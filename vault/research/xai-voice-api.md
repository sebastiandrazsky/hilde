# xAI Grok Voice Agent API (realtime WebSocket) - integration cheat sheet

## Verification

Adversarial pass, 18 Dec 2026, against the official docs. Checked every event `type`, JSON field, audio format id, voice id, URL, header and model id in this file.

Sources read for the check:
- [S2S], [REF], [EPH], [PROMPT], [MODEL], [RATE] pages in full (xai-docs MCP `get_doc_page`).
- [WSJSON] fetched raw from https://docs.grok.com/voice-realtime.ws.json: all 9 client and 39 server message schemas plus examples.
- https://docs.grok.com/tts-streaming.ws.json (streaming TTS messages).
- Full docs text dump (xai-docs MCP `get_llms_txt`), grepped for every identifier, including a zero-hit check for names that must NOT exist.
- [COOKBOOK] `xai/src/index.ts` fetched raw from GitHub.

Verdict: **no invented event name, field or format id found.** Safe to code from. In-place changes are tagged `[V]`.

The five high-risk items:

| Item | Status | Exact names | Source |
|---|---|---|---|
| Audio delta | CONFIRMED | `response.output_audio.delta`, base64 in `delta` | [REF][WSJSON][S2S] |
| Function call | CONFIRMED | `response.function_call_arguments.done` with `call_id`, `name`, `arguments` (JSON string). Same call also as `response.output_item.done` with `item.type: "function_call"` | [WSJSON][S2S] |
| Audio formats | CONFIRMED | `audio.input.format.type` / `audio.output.format.type` = `audio/pcm` \| `audio/pcmu` \| `audio/pcma` \| `audio/opus`; `rate` for PCM only, default 24000 | [S2S][WSJSON] |
| Caller transcript | Event and fields CONFIRMED; "on by default" NOT CONFIRMED | `conversation.item.input_audio_transcription.completed` with `item_id`, `transcript`, `content_index` | [REF][WSJSON] |
| Tool result + resume | CONFIRMED | `conversation.item.create` with `item.type: "function_call_output"`, `call_id`, `output` (JSON string), then `response.create` | [S2S][WSJSON] |

Zero hits anywhere in the docs (do not use): `pcm16` as a format id, `g711_ulaw`, `input_audio_format`, `output_audio_format`, `silence_duration_ms`, `prefix_padding_ms`, `semantic_vad`, `create_response`, `interrupt_response`, `response.audio_transcript.delta`, `response.cancelled`, `OpenAI-Beta` header. `tool_choice` exists only on the text APIs, on no voice page. `vad_threshold` exists only on the STT endpoints.

Corrections made:
1. Section 0 item 2: `response.audio.delta` is not "mentioned once". It appears 3 times as a prose alias (2x [S2S], 1x [WSJSON]) and is not a listed server event.
2. Section 1: `conversation_id` query parameter is documented only in [S2S]; the [REF]/[WSJSON] lists hold exactly `call_id`, `model`, `reasoning.effort`.
3. Section 2: realtime default voice `eve` is stated only in [TTS] and the voice overview page, not in [S2S]/[WSJSON]. Set `voice` explicitly.
4. Section 4 table: `arguments` is on `response.output_item.done` only, not on `.added` (`.added` has `call_id`, `name`).
5. Section 4 table: `session.updated` is not the "same shape" as `session.created`: no `reasoning`, and no `audio` echo is documented.
6. Section 4 table: `response.output_audio_transcript.done.transcript` is in the schema but absent from the docs example. Accumulate `.delta` as fallback.
7. Section 4 table: `response.done` documents no `response.output`. Do not read function calls from it.
8. Section 4: `audio_start_ms` / `audio_end_ms` on speech events are in the schema but absent from the examples. Treat as optional.
9. Section 4: added the resumption naming inconsistency (`conversation.item.created` in [S2S] prose vs `conversation.item.added` in [REF]/[WSJSON]) and the MCP/DTMF events that exist but were not listed.
10. Section 5: the flow list was labelled "verbatim" but is abridged.
11. Section 7: X Search is priced "$5 / 1k posts, $10 / 1k profiles", not "$5 / 1k calls". Web Search is $5 / 1k calls.
12. Section 8 code: sends `response.create` after each tool output. Docs require one `response.create` after ALL outputs when calls are parallel. Comment added.
13. Section 10: `text.clear` / `audio.clear` are only in the [TTS] guide, not in [REF] or the streaming TTS schema.
14. Section 0 item 1 and NOT CONFIRMED item 13: added evidence (both hosts are documented; `/v1/chat/completions` path is documented).

Still NOT CONFIRMED after this pass (full list at the end of the file):
- Which host accepts our `XAI_API_KEY` (`api.grok.com` vs `api.x.ai`). Needs one live connect.
- Tool item shape: flat (2x [S2S], voice overview, [COOKBOOK]) vs nested `function: {...}` ([WSJSON] schema). Start flat.
- `conversation.item.input_audio_transcription.completed` emitted without any transcription config.
- Whether `response.audio.delta` is ever actually emitted.
- Whether `transcript` is present on `response.output_audio_transcript.done`.
- `conversation.item.created` vs `conversation.item.added` on session resumption.
- `tool_choice`, VAD tuning, `temperature`, `max_output_tokens` on realtime: undocumented.
- Behaviour while a `function_call_output` is outstanding; tool timeout.
- Whether `session` in the client-secret request is honoured ([EPH] says no, [REF] and the TS SDK page say yes).
- Channel count for `audio/pcm` (mono is only stated for Opus).
- Everything not verifiable from docs: Austrian German quality, latency from Vienna, per-voice tone.

Researched 18 Dec 2026, 12:37-12:50 CET, from the xai-docs MCP server plus the xAI cookbook.
Target: Bun/TypeScript SERVER bridging browser mic audio to xAI and back.

Sources (slug = page on https://docs.grok.com/<slug>; docs.x.ai redirects there):
- `developers/model-capabilities/audio/speech-to-speech` (guide) = **[S2S]**
- `developers/rest-api-reference/inference/voice` (API reference) = **[REF]**
- https://docs.grok.com/voice-realtime.ws.json (full WS schemas, linked from [REF]) = **[WSJSON]**
- `developers/model-capabilities/audio/ephemeral-tokens` = **[EPH]**
- `developers/model-capabilities/audio/speech-to-speech/prompting-guide` = **[PROMPT]**
- `developers/models/speech-to-speech`, `developers/pricing`, `developers/rate-limits` = **[MODEL]**, **[PRICE]**, **[RATE]**
- `developers/model-capabilities/audio/text-to-speech` = **[TTS]**
- `developers/sdk/typescript/voice` = **[SDK voice page]**; `developers/model-capabilities/audio/voice` = voice overview page
- `developers/tools/function-calling`, `developers/model-capabilities/text/structured-outputs`, `developers/model-capabilities/text/reasoning` = **[FC]**, **[SO]**, **[REASON]**
- Cookbook Twilio example: https://github.com/xai-org/xai-cookbook/tree/main/examples/voice-agent-phone (file `xai/src/index.ts`) = **[COOKBOOK]**

Credentials: only by variable name (`XAI_API_KEY`). Nothing secret is in this file.

## 0. Read this first (things that differ from what you might assume)

1. **Host name conflict.** Docs say `wss://api.grok.com/v1/realtime` everywhere [S2S][REF][WSJSON]. The cookbook code says `const API_URL = process.env.API_URL || "wss://api.x.ai/v1/realtime";` [COOKBOOK]. Both hosts answered HTTP 401 to an unauthenticated `GET /v1/models` at 12:43 today, so both are live. Which one accepts our key: **NOT CONFIRMED** (not tested with a key). Make the base URL an env var. [V] Both hosts are documented officially: the API reference overview (`developers/rest-api-reference/inference`) gives `https://api.grok.com` as the inference base URL including voice; `developers/sdk/typescript/configuration` gives the SDK default `baseURL` as `https://api.x.ai/v1`. No docs page says one is an alias of the other.
2. **Event names are OpenAI GA style**: `response.output_audio.delta`, `response.output_audio_transcript.delta`, `conversation.item.added` [REF][WSJSON]. [V] `response.audio.delta` is NOT a listed server event in [REF]/[WSJSON]. It appears only as a prose alias ("base64 in `response.output_audio.delta` / `response.audio.delta`"): twice in [S2S] (session-parameter table, audio-transport table) and once in the [WSJSON] `audio.output.transport` description. Primary name is `response.output_audio.delta`. Handle both for audio to be safe; whether the alias is ever emitted is NOT CONFIRMED. For text, docs say explicitly: `response.text.delta` and `response.output_text.delta` are the same, "Clients should handle both names" [REF].
3. **session.update is GA-shaped**: nested `audio.input.format.type: "audio/pcm"` + `rate`. There is no `input_audio_format: "pcm16"` / `g711_ulaw` identifier in the docs.
4. **`tool_choice` is not documented for realtime.** It is absent from the `session.update` and `response.create` schemas [WSJSON]. Treat as NOT SUPPORTED / NOT CONFIRMED.
5. **VAD tuning is not documented.** `turn_detection` has only `type` and `idle_timeout_ms` [S2S][WSJSON]. `threshold`, `silence_duration_ms`, `prefix_padding_ms`: NOT CONFIRMED.
6. **Region is us-east-1 only** [MODEL]. We are in Vienna, expect transatlantic round trips.
7. **Docs branding**: pages call the vendor "SpaceXSI" / "Grok API" and the SDK `@grok/sdk`. The env var is still `XAI_API_KEY` in every example.

## 1. Connection and auth

WebSocket URL [S2S][REF]:

```
wss://api.grok.com/v1/realtime?model=grok-voice-latest
```

Query parameters [REF][WSJSON]:
- `model` (optional, default `grok-voice-latest`), enum `grok-voice-latest` | `grok-voice-3.0` | `grok-voice-2.0`. `grok-voice-latest` is an alias for `grok-voice-3.0`; `grok-voice-2.0` is deprecated [S2S]. Can also be set as `session.model` in `session.update` [WSJSON].
- `reasoning.effort` (optional, default `high`), enum `high` | `none`.
- `conversation_id` (only for session resumption). [V] Documented only in [S2S] "Session resumption" as `?conversation_id=<id>`; it is not in the [REF]/[WSJSON] query-parameter lists, which hold exactly `call_id`, `model`, `reasoning.effort`.
- `call_id` (SIP only, not for us).

Headers [WSJSON]:
- `Authorization: Bearer $XAI_API_KEY` (required; "server-side only"), or an ephemeral client secret as the bearer.
- `Sec-WebSocket-Protocol: xai-client-secret.<EPHEMERAL_TOKEN>` (alternative for browsers; "When provided, the Authorization header is not required").

Server-side connect, verbatim from [S2S]:

```javascript
import WebSocket from "ws";

const ws = new WebSocket("wss://api.grok.com/v1/realtime?model=grok-voice-latest", {
  headers: { Authorization: `Bearer ${process.env.XAI_API_KEY}` },
});
```

[COOKBOOK] additionally sends `'Content-Type': 'application/json'` on the upgrade, and so does the server-side example in [EPH]; the [S2S] quick start does not. [WSJSON] lists only two headers: `Authorization` (required) and `Sec-WebSocket-Protocol` (optional). [V] Timing: [COOKBOOK] sends `session.update` after it receives `conversation.created`; the [S2S] quick start sends it on `open`. Both are documented.

OpenAI SDK route is documented too [S2S]: `new OpenAI({ apiKey: process.env.XAI_API_KEY, baseURL: "https://api.grok.com/v1" })` then `new OpenAIRealtimeWS({ model: "grok-voice-latest" }, client)` from `openai/realtime/ws`.

First server events after connect [REF]: `session.created`, then `conversation.created`.

```json
{"event_id": "event_001", "type": "session.created", "session": {"id": "sess_001", "type": "realtime", "object": "realtime.session", "model": "grok-voice-latest"}}
{"event_id": "event_9101", "type": "conversation.created", "conversation": {"id": "conv_001", "object": "realtime.conversation"}}
```

### Ephemeral client token (not our plan, for reference) [EPH][REF]

`POST https://api.grok.com/v1/realtime/client_secrets`

```bash
curl -s https://api.grok.com/v1/realtime/client_secrets \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $XAI_API_KEY" \
  -d '{
    "expires_after": {
      "seconds": 300
    }
  }'
```

Response [REF]:

```json
{
  "value": "xai-realtime-client-secret-abc123...",
  "expires_at": 1750000000
}
```

- `expires_after.seconds`: max 3600, default 600 [REF].
- Browser use [EPH]: `new WebSocket("wss://api.grok.com/v1/realtime", [`xai-client-secret.${OBTAINED_EPHEMERAL_TOKEN}`]);`
- Server use: same token as `Authorization: "Bearer " + OBTAINED_EPHEMERAL_TOKEN` [EPH].
- Conflict: [EPH] curl comment says `Does not support "session" or "expires_after.anchor" fields`; [REF] lists an optional `session` object (`model`, `reasoning.effort`); the TS SDK page says `session` can preconfigure `model`, `instructions`, `turn_detection`, `reasoning`. Whether `session` works: NOT CONFIRMED. Do not rely on it.

## 2. session.update (full documented schema)

Verbatim example [WSJSON]:

```json
{"type": "session.update", "session": {"voice": "eve", "instructions": "You are a helpful assistant.", "replace": {"Acme Mobile": "Acme Mobull"}, "turn_detection": {"type": "server_vad"}, "audio": {"input": {"format": {"type": "audio/pcm", "rate": 24000}, "transcription": {"language_hint": "en", "keyterms": ["xAI", "Grok", "Understand The Universe"]}}, "output": {"format": {"type": "audio/pcm", "rate": 24000}}}}}
```

All documented `session.*` fields [S2S][WSJSON]:

| Field | Type / values | Notes |
|---|---|---|
| `model` | `grok-voice-latest` \| `grok-voice-3.0` \| `grok-voice-2.0` | Default `grok-voice-latest`. Also via `?model=`. |
| `instructions` | string | System prompt. Recommended structure in section 6. |
| `reasoning.effort` | `"high"` \| `"none"` | Default `"high"`. |
| `voice` | string | Built-in voice id (lowercase) or custom voice id. Default `eve`: [V] stated only in [TTS] and the voice overview page ("`eve` is the default"); [S2S]/[WSJSON] state no realtime default, so always set `voice` explicitly. |
| `turn_detection.type` | `"server_vad"` \| `null` | `"server_vad"` automatic; `null` = manual turns. [MODEL] calls `server_vad` "the default". |
| `turn_detection.idle_timeout_ms` | number, optional | Default `null`. Server re-engages the user after this much silence following an assistant turn; emits `input_audio_buffer.timeout_triggered`; re-arms after every response. |
| `audio.input.format.type` | `"audio/pcm"` \| `"audio/pcmu"` \| `"audio/pcma"` \| `"audio/opus"` | Default `audio/pcm`. |
| `audio.input.format.rate` | PCM only | [S2S]: 8000, 16000, 22050, 24000, 32000, 44100, 48000. [WSJSON] enum also lists 11025. Default 24000. |
| `audio.input.transport` | `"json"` \| `"binary"` | Default `"json"` (base64 in `input_audio_buffer.append`). `"binary"` = raw codec bytes as WS binary frames. Server accepts both for input. |
| `audio.input.transcription.language_hint` | BCP-47 string | Biases ASR. Updatable mid-session. Unrecognized codes "are silently ignored and fall back to automatic language detection". |
| `audio.input.transcription.keyterms` | string[] | Max 100 terms, each up to 50 chars. Updatable mid-session. |
| `audio.input.transcription.model` | `"grok-transcribe"` | Mentioned only in prose ([S2S] compatibility section, [REF] event description) as the switch that enables interim `...input_audio_transcription.updated` events. Not in the [WSJSON] property list. |
| `audio.output.format.type` | same 4 codecs | Default `audio/pcm`. |
| `audio.output.format.rate` | PCM only, same rates | Default 24000. |
| `audio.output.format.ptime_ms` | `10` \| `20` | Opus output only. Default 10. |
| `audio.output.transport` | `"json"` \| `"binary"` | Default `"json"`. Change applies at next response boundary. |
| `audio.output.speed` | number 0.7-1.5 | Default 1.0. Useful for an elderly listener (slower). |
| `tools` | array | Types: `function`, `web_search`, `x_search`, `file_search`, `mcp`. |
| `replace` | object \| null | Pronunciation map applied before TTS; transcript unchanged. Echoed on `session.updated`. |
| `resumption.enabled` | boolean | Default false. Replays turns on reconnect with `?conversation_id=`; history dropped after 30 min inactivity. |

Not documented on `session.update`: `tool_choice`, `temperature`, `max_output_tokens`, `modalities` (appears only as echoed `session.modalities` and on `response.create`), VAD thresholds. NOT CONFIRMED.

### Audio formats [S2S]

| Format id | Encoding | Sample rate |
|---|---|---|
| `audio/pcm` (default) | Linear16, little-endian | 8000 / 16000 / 22050 / 24000 (default) / 32000 / 44100 / 48000 |
| `audio/pcmu` | G.711 mu-law | 8000 |
| `audio/pcma` | G.711 A-law | 8000 |
| `audio/opus` | raw Opus packets, one packet per payload | 24000 |

Input and output are configured separately and need not match. Docs tips: "Match input/output format (24 kHz PCM) to avoid resampling"; send chunks of about 100 ms; mono is implied (Opus is stated as "24 kHz mono"; channel count for PCM is NOT explicitly stated).

### Voices

Built-in ids from the `GET /v1/tts/voices` response example in [REF] (26 entries; fetch the live list with `curl -s https://api.grok.com/v1/tts/voices -H "Authorization: Bearer $XAI_API_KEY"`):

`carina`, `zagan`, `helix`, `orion`, `luna`, `iris`, `altair`, `zenith`, `perseus`, `helios`, `lux`, `kepler`, `rigel`, `cosmo`, `celeste`, `ursa`, `sirius`, `lumen`, `castor`, `naksh`, `atlas`, `ara`, `eve`, `leo`, `rex`, `sal`

- Default `eve`. Ids are case-insensitive [TTS]. "All voices can speak every supported language" [TTS] (the example lists every voice with `"language": "en"`).
- Tone descriptions / gender per voice: the docs table is an interactive component that the MCP returns empty. NOT CONFIRMED. Audition in the console playground or via `POST /v1/tts` with German text.
- Custom voices: `voice_id` from `POST /v1/custom-voices` works as `voice`; API creation "requires an Enterprise plan", console creation is "free" [TTS][SDK voice page].

### Tools array format

Guide and cookbook use the FLAT shape (use this) [S2S][COOKBOOK]:

```javascript
tools: [
    {
        type: "function",
        name: "generate_random_number",
        description: "Generate a random number between min and max values",
        parameters: {
            type: "object",
            properties: {
                min: {
                    type: "number",
                    description: "Minimum value (inclusive)",
                },
                max: {
                    type: "number",
                    description: "Maximum value (inclusive)",
                },
            },
            required: ["min", "max"],
        },
    },
],
```

Conflict: [WSJSON] describes the tool item with a nested `function: { name, description, parameters }` object. Two sources including running cookbook code use flat, so start flat; if `session.updated` echoes no tools or an `error` arrives, try nested.

Tool rules [PROMPT]: only name tools in `instructions` that are in `tools`; short snake_case names; put a spoken preamble phrase in the tool `description` or in the prompt.

### How we get the CALLER's speech as text

- `conversation.item.input_audio_transcription.completed` carries the final transcript per user turn (payload in section 4). [COOKBOOK] listens for it without setting any transcription config, so it appears to be on by default. Docs do not state "on by default" in words: NOT CONFIRMED until we see it in a live session. [V] Supporting evidence: [REF] puts an explicit condition only on `.updated` ("Only sent when `audio.input.transcription.model` is set to `grok-transcribe`") and none on `.completed`; the [COOKBOOK] `session.update` carries no transcription config and still handles `.completed`. Fallback if it does not arrive: read the transcript from `conversation.item.added` (third bullet).
- Interim captions: `conversation.item.input_audio_transcription.updated` (cumulative text, not a delta), "Only emitted when `audio.input.transcription.model` is set to `"grok-transcribe"`" [S2S].
- `conversation.item.added` for a user turn (`item.role: "user"`, `item.content[0].type: "input_audio"`) also carries `item.content[0].transcript` ([V] "Empty while a spoken user turn is in progress", `null` when there is no transcript) [WSJSON]. Docs example: `{"event_id": "event_1920", "type": "conversation.item.added", "previous_item_id": "msg_002", "item": {"id": "msg_003", "object": "realtime.item", "type": "message", "status": "completed", "role": "user", "content": [{"type": "input_audio", "transcript": "hello how are you"}]}}`
- Not emitted / unsupported: `...input_audio_transcription.failed`, `...input_audio_transcription.segment`, `...input_audio_transcription.delta` (renamed to `.updated`) [S2S].

## 3. Client events (exact `type` strings and payloads) [WSJSON]

```json
{"type": "input_audio_buffer.append", "audio": "<Base64EncodedAudioData>"}
{"type": "input_audio_buffer.commit"}
{"type": "input_audio_buffer.clear"}
{"type": "response.create", "response": {"metadata": {"my_trigger_id": "btn-checkout-42"}}}
{"type": "response.cancel"}
{"type": "conversation.item.create", "item": {"type": "message", "role": "user", "content": [{"type": "input_text", "text": "Hello, how are you?"}]}}
{"type": "conversation.item.truncate", "item_id": "msg_004", "content_index": 0, "audio_end_ms": 1500}
{"type": "conversation.item.delete", "item_id": "msg_003"}
```

Details:
- `input_audio_buffer.append`: required `audio` (base64). "The server does not send a reply." With `server_vad` this is the only audio event needed.
- `input_audio_buffer.commit`: "Only available when `turn_detection` type is `null`." Server confirms with `input_audio_buffer.committed`.
- `response.create`: optional `response.modalities` (array of `"text"` | `"audio"`), `response.instructions` (per-response system prompt override, this response only), `response.metadata` (up to 16 pairs, echoed on `response.created` and `response.done`). "With server-side VAD this happens automatically."
- `response.cancel`: optional `response_id`. "With server-side VAD, interruptions are automatic; use this to cancel manually without VAD."
- `conversation.item.truncate` IS supported: required `item_id`, `content_index`, `audio_end_ms` ("How many milliseconds of audio the client has actually played back before the interruption"). Server confirms with `conversation.item.truncated`.
- `conversation.item.create` optional `previous_item_id`. Item variants:
  - Message: `type: "message"`, `role`: `"user"` | `"assistant"` | `"system"`, `content[]` with `type` in `input_text` | `input_audio` | `text` | `output_text` | `audio`, plus `text` / `audio` (base64) / `transcript`. Optional `id`.
  - Function call (history seeding): `type: "function_call"`, `name`, `arguments` (JSON string), `call_id`.
  - Function call output: `type: "function_call_output"`, `call_id`, `output` (JSON string).
  - Force message (xAI extension): `type: "force_message"`, `role: "assistant"`, `content: [{ "type": "output_text", "text": "..." }]`, `interruptible` (default `true`).

Function call output, verbatim from [S2S]:

```javascript
ws.send(JSON.stringify({
  type: "conversation.item.create",
  item: {
    type: "function_call_output",
    call_id: callId,
    output: JSON.stringify(result)
  }
}));

// Request agent to continue with the result
ws.send(JSON.stringify({
  type: "response.create"
}));
```

Force message, verbatim from [S2S] (speaks a fixed line by TTS, no model involved):

```javascript
ws.send(JSON.stringify({
  type: "conversation.item.create",
  item: {
    type: "force_message",
    role: "assistant",
    interruptible: false,
    content: [{ type: "output_text", text: "This call is being recorded." }],
  },
}));
// Do NOT send response.create — the force_message IS the turn.
```

Unsupported client events [S2S]: `conversation.item.retrieve`, `output_audio_buffer.clear`.

## 4. Server events (exact `type` strings and payload fields) [REF][WSJSON]

Naming: **OpenAI GA naming** (`response.output_audio.delta`), not beta (`response.audio.delta`). See section 0 item 2.

| Event `type` | Payload fields (besides `event_id`, `type`) |
|---|---|
| `session.created` | `session.{id,type,object,model,instructions,reasoning.effort,voice,modalities,turn_detection.type,tools,replace}` |
| `conversation.created` | `conversation.{id,object}` |
| `session.updated` | [V] `session.{id,type,object,model,instructions,voice,modalities,turn_detection.type,tools,replace}`. No `reasoning` and no `audio` echo is documented; the docs example echoes only `model`, `instructions`, `voice`, `replace`, `turn_detection`. Do not assert on an `audio` echo. |
| `input_audio_buffer.speech_started` | `item_id`, `audio_start_ms`. Only with `server_vad`. [V] `audio_start_ms` is in the schema but not in the docs example: treat as optional. |
| `input_audio_buffer.speech_stopped` | `item_id`, `audio_end_ms`. Only with `server_vad`. [V] `audio_end_ms` likewise optional. |
| `input_audio_buffer.committed` | `previous_item_id`, `item_id` |
| `input_audio_buffer.timeout_triggered` | `item_id`, `previous_item_id`, `audio_start_ms`, `audio_end_ms` |
| `input_audio_buffer.cleared` | none |
| `conversation.item.added` | `previous_item_id`, `item.{id,object,type,status,role,content[]}`; also function_call / function_call_output items |
| `conversation.item.truncated` | `item_id`, `content_index`, `audio_end_ms`, `transcript` |
| `conversation.item.deleted` | `item_id` |
| `conversation.item.input_audio_transcription.completed` | `item_id`, `transcript`, `content_index` (always 0) |
| `conversation.item.input_audio_transcription.updated` | `item_id`, `transcript` (cumulative) |
| `response.created` | `response.{id,object,status,output,metadata}` |
| `response.output_item.added` / `response.output_item.done` | `response_id`, `output_index`, `item.{id,object,type,status}` plus: message (`role: "assistant"`, `content[]`) or function_call. [V] function_call item has `call_id`, `name` on `.added`; `arguments` (JSON string) exists only on `.done`. |
| `response.content_part.added` / `.done` | `response_id`, `item_id`, `output_index`, `content_index`, `part.type` |
| `response.output_audio.delta` | `response_id`, `item_id`, `output_index`, `content_index`, **`delta`** = base64 audio |
| `response.output_audio.done` | `response_id`, `item_id`, `output_index`, `content_index` ([V] last two in schema, not in the example) |
| `response.output_audio_transcript.delta` | `response_id`, `item_id`, `output_index`, `content_index`, `delta` (text) |
| `response.output_audio_transcript.done` | same ids, `transcript` (complete text). [V] `transcript` is in the [WSJSON] schema but missing from the docs example: accumulate the `.delta` events as fallback. |
| `response.text.delta` / `response.output_text.delta` | same ids, `delta` (text modality) |
| `response.function_call_arguments.delta` | `response_id`, `item_id`, `output_index`, `call_id`, `delta` |
| `response.function_call_arguments.done` | `response_id`, `item_id`, `output_index`, **`call_id`**, **`name`**, **`arguments`** (JSON string) |
| `response.done` | `response.{id,object,status,metadata}`; `status`: `completed` \| `cancelled` \| `incomplete`. [V] No `response.output` is documented here (only on `response.created`): do not read function calls from `response.done`, use `response.function_call_arguments.done`. `metadata` is `null` for VAD-triggered responses. |
| `error` | `error.{type,code,message,param,event_id}`. "Most errors are recoverable, and the session stays open." |

Verbatim examples [WSJSON]:

```json
{"event_id": "event_123", "type": "session.updated", "session": {"model": "grok-voice-latest", "instructions": "You are a helpful assistant.", "voice": "eve", "replace": {"Acme Mobile": "Acme Mobull"}, "turn_detection": {"type": "server_vad"}}}
{"event_id": "event_1516", "type": "input_audio_buffer.speech_started", "item_id": "msg_003"}
{"event_id": "event_1516", "type": "input_audio_buffer.speech_stopped", "item_id": "msg_003"}
{"event_id": "event_4950", "type": "response.output_audio.delta", "response_id": "resp_001", "item_id": "msg_008", "output_index": 0, "content_index": 0, "delta": "<Base64EncodedAudioDelta>"}
{"event_id": "event_4950", "type": "response.output_audio_transcript.delta", "response_id": "resp_001", "item_id": "msg_008", "delta": "Hello! I'm doing"}
{"event_id": "event_5152", "type": "response.output_audio_transcript.done", "response_id": "resp_001", "item_id": "msg_008"}
{"event_id": "event_2122", "type": "conversation.item.input_audio_transcription.completed", "item_id": "msg_003", "transcript": "Hello, how are you?", "content_index": 0}
{"event_id": "event_2123", "type": "conversation.item.input_audio_transcription.updated", "item_id": "msg_003", "transcript": "Hello, how are"}
{"event_id": "event_fc00", "type": "response.function_call_arguments.delta", "response_id": "resp_001", "item_id": "msg_009", "output_index": 0, "call_id": "call_001", "delta": "{\"location\":"}
{"event_id": "event_fc01", "type": "response.function_call_arguments.done", "response_id": "resp_001", "item_id": "msg_009", "output_index": 0, "call_id": "call_001", "name": "get_weather", "arguments": "{\"location\": \"San Francisco\"}"}
{"event_id": "event_3132", "type": "response.done", "response": {"id": "resp_001", "object": "realtime.response", "status": "completed", "metadata": {"my_trigger_id": "btn-checkout-42"}}}
{"event_id": "event_err01", "type": "error", "error": {"type": "invalid_request_error", "code": "invalid_request_error", "message": "Cancellation failed: no active response found"}}
```

Documented message order for one turn [REF]: `response.created` > `response.output_item.added` > `response.content_part.added` > `response.output_audio.delta` > `response.output_audio_transcript.delta` > `response.output_audio.done` > `response.output_audio_transcript.done` > `response.content_part.done` > `response.output_item.done` > `response.done`.

Not emitted / unsupported server events [S2S]: `conversation.item.done`, `conversation.item.retrieved`, `rate_limits.updated`, transcription `.failed` / `.segment`. `output_audio_buffer.started/stopped/cleared` and DTMF (`input_audio_buffer.dtmf_event_received`) are SIP only.

[V] Also in the [REF]/[WSJSON] server list, not needed by us (only with `mcp` tools): `mcp_list_tools.in_progress`, `mcp_list_tools.completed`, `mcp_list_tools.failed`, `response.mcp_call_arguments.delta`, `response.mcp_call_arguments.done`, `response.mcp_call.in_progress`, `response.mcp_call.completed`. Ignore unknown event types instead of throwing.

[V] Naming inconsistency inside the docs: [S2S] "Session resumption" says replayed turns are "echoed back as `conversation.item.created` events"; [REF]/[WSJSON] list only `conversation.item.added`. Only matters if we use `resumption`; then handle both. Which one is emitted: NOT CONFIRMED.

Interruption (barge-in) for a browser bridge:
- With `server_vad`, "interruptions are automatic" [REF]. The server does not know what the browser has already played. On `input_audio_buffer.speech_started`, tell the browser to drop its queued playback ([COOKBOOK] sends a Twilio `clear` at that point). INFERRED for our browser path.
- Optionally send `conversation.item.truncate` with the played `audio_end_ms` so the model's context matches what the caller heard.
- [COOKBOOK] also checks for a `response.cancelled` event; that type is not in the docs event list. Docs signal cancellation as `response.done` with `response.status: "cancelled"`. Handle both.

## 5. Function calling end to end [S2S]

Flow ([V] abridged from [S2S] "Function call flow"; event names are verbatim):
1. "Agent decides to call a function -> sends `response.function_call_arguments.done` event"
2. "Your code executes the function"
3. "Send result back to agent -> sends `conversation.item.create` with the function output"
4. "Request continuation -> sends `response.create` to let the agent continue"

Rules from the docs:
- Parallel calls: several `response.function_call_arguments.done` can arrive before any audio. Send one `function_call_output` per `call_id`, then exactly one `response.create`. "Do not send `response.create` until all function call outputs have been submitted."
- Ordering: "the server delivers all audio deltas first, then the function call events alongside `response.done`". If you send `response.create` while the browser is still playing the previous turn you get overlapping audio. Recommended: send the `function_call_output` immediately, wait for playback to finish, then send `response.create`.
- The same call also arrives as `response.output_item.done` with `item.type === "function_call"` (this is what [COOKBOOK] handles). Handle ONE of the two events, or dedupe by `call_id`, or the tool runs twice. INFERRED from the two sources.
- Model continues speaking only after `response.create`.
- `function_call_output` items are not billed as text input [MODEL].

### Can a tool call wait several seconds while the model keeps the caller engaged?

- Not documented as a feature. No tool timeout and no async/long-running tool mode is described. NOT CONFIRMED.
- What IS documented and helps:
  - Preamble: the model can speak a line before calling the tool. [PROMPT]: "Before any tool call, say one short line such as "I'm checking that now." then call the tool immediately." and "Use preambles to mask latency." [COOKBOOK] prompt does the same.
  - After the tool call the response is done. Nothing is generated until we send `response.create` (or, with `server_vad`, until the caller speaks again and the server auto-creates a response). Whether the model answers a new caller turn sensibly while a `function_call_output` is still outstanding: NOT CONFIRMED.
- Recommended pattern for Hilde (INFERRED, each event is documented, the combination is not; test it):
  1. Tool `ask_family` fires. Reply at once with `function_call_output` `{"status":"pending"}` and `response.create`, so the model keeps talking ("I am checking, please stay on the line").
  2. Model keeps the caller engaged over normal `server_vad` turns.
  3. When the relative answers on their phone, inject the verdict (next subsection).

### Can we inject a system message mid-session?

Yes, three documented ways:
1. `conversation.item.create` with `role: "system"`. [WSJSON]: role enum is `user` | `assistant` | `system`, "`system` for system-level context". Then send `response.create`. (`developer` role is not listed: NOT CONFIRMED.)

   ```json
   {"type": "conversation.item.create", "item": {"type": "message", "role": "system", "content": [{"type": "input_text", "text": "The family member denied. End the call now."}]}}
   ```
   Shape INFERRED from the documented message schema; the docs example uses `role: "user"`. Content type for a system message (`input_text` vs `text`) is not shown in an example.
2. Per-response override, verbatim [S2S]:

   ```javascript
   ws.send(JSON.stringify({
     type: "response.create",
     response: {
       instructions: "Respond in Spanish for this turn only.",
     },
   }));
   ```
   "The override applies only to this response". Docs name "injecting dynamic context" as the use case. Note [WSJSON]: it "replaces the session-level `instructions` for this response only", so repeat any rules that must still hold.
3. `force_message` with `interruptible: false` for a line that must be spoken verbatim (section 3). Best fit for the safety-critical final sentence, because the model is not involved.

Also possible: `session.update` with new `instructions`. Docs do not say whether a mid-session instructions change takes effect immediately: NOT CONFIRMED.

Ending the call: no "hang up" client event exists for direct WebSocket sessions (hangup/refer endpoints are SIP only). Close the socket after the final audio has played. INFERRED. [PROMPT] lists `end_call` among "common built-in tools", but it is not in the realtime `tools` type enum: NOT CONFIRMED for WebSocket.

Billing note: every client `conversation.item.create` except `function_call_output` and audio items costs $0.004 [MODEL].

## 6. Languages

- German is supported: `de` [S2S] table (20 listed languages, "20+ languages with native-quality accents").
- Language choice is automatic: "The model automatically detects the input language and responds naturally in the same language — no configuration required." [S2S]
- To pin it:
  - Instruction (language lock) [PROMPT]: "Respond only in English." / "If the caller speaks another language, politely state that support is limited to English and continue in English." Adapt to German. "You can specify a preferred language or accent in your system instructions" [S2S].
  - ASR bias: `audio.input.transcription.language_hint: "de"` [S2S].
- Austrian German: not mentioned anywhere. No `de-AT` code in the table. Since unrecognized codes are "silently ignored", `de-AT` would probably fall back to auto detection. Use `de` and ask for Austrian phrasing in `instructions`. Quality with Austrian dialect input: NOT CONFIRMED.
- `keyterms` can bias ASR toward family names and Austrian place names (max 100, 50 chars each).
- Recommended `instructions` structure [PROMPT]: second person, Markdown `##` sections in this order: `## Role & Persona`, `## Objective`, `## Conversation Flow`, `## Guardrails & Escalation`, `## Voice & Communication Style`, optional `## CRITICAL INSTRUCTIONS` last (ALWAYS / NEVER, tool names in backticks). The greeting is not scripted in the prompt.

## 7. Limits, pricing, latency

| Item | Value | Source |
|---|---|---|
| Audio price | $0.08 / min ($4.80 / hr), same for `grok-voice-3.0` and `2.0` | [PRICE] |
| Text input price | $0.004 per client `conversation.item.create` (not `function_call_output`, not audio items); `response.create` is free | [PRICE][MODEL] |
| Billing basis | `server_vad` sessions "are billed for session duration"; push-to-talk "billed only for audio sent and received" | [MODEL] |
| Concurrent sessions | T0: 10, T1: 20, T2: 50, T3: 100, T4: 200 (tier by cumulative spend: $0 / $50 / $250 / $1,000 / $5,000) | [RATE] |
| Other rate limits | "Speech to Speech is limited by concurrent sessions alone" | [RATE] |
| Max session duration | 120 minutes | [MODEL] |
| Region | us-east-1 | [MODEL] |
| Resumption cache | dropped after 30 min inactivity | [S2S] |
| Web/X search tools | [V] Web Search `web_search`: $5 / 1k calls. X Search `x_search`: "$5 / 1k posts, $10 / 1k profiles". Only if we enable them. | [PRICE] |

Latency:
- Only claim in docs: "sub-second latency" (voice overview page). No numbers for time-to-first-audio. NOT CONFIRMED for EU clients.
- `reasoning.effort` defaults to `"high"`; `"none"` disables reasoning [S2S]. Docs do not state the latency effect; expect `"none"` to be faster (INFERRED). Worth an A/B before the demo.
- Docs tips [S2S]: open the WebSocket as early as possible and buffer mic audio until `open`; stream `response.output_audio.delta` to the speaker immediately; 100 ms chunks; keep 24 kHz PCM both ways.
- [TTS] mentions "WebSocket handshake latency (~600ms for distant clients)": keep one socket per call, do not reconnect per turn.

## 8. Minimal Bun/TypeScript server example

Based on [S2S] quick start, "Handling function call responses" and [COOKBOOK]. Lines marked `// INFERRED` are not copied from the docs.

```ts
// bun add ws @types/ws   (docs and cookbook use the "ws" package; it runs under Bun)
import WebSocket from "ws";

const BASE = process.env.XAI_REALTIME_URL ?? "wss://api.grok.com/v1/realtime"; // INFERRED: env override. Cookbook default is wss://api.x.ai/v1/realtime
const MODEL = "grok-voice-latest";

const ws = new WebSocket(`${BASE}?model=${MODEL}`, {
  headers: { Authorization: `Bearer ${process.env.XAI_API_KEY}` },
});
// Bun-native alternative without "ws": new WebSocket(url, { headers: {...} })  // INFERRED: Bun extension, not in xAI docs
// Standards-only alternative: mint a client secret (section 1) and pass [`xai-client-secret.${token}`] as subprotocol.

let sessionReady = false; // cookbook: only forward audio after session.updated
const handledCalls = new Set<string>(); // INFERRED: dedupe, see section 5

ws.on("open", () => {
  ws.send(JSON.stringify({
    type: "session.update",
    session: {
      voice: "eve",
      instructions: "## Role & Persona\nYou are Hilde ...", // German prompt goes here
      turn_detection: { type: "server_vad" },
      audio: {
        input: {
          format: { type: "audio/pcm", rate: 24000 },
          transcription: { language_hint: "de" },
        },
        output: { format: { type: "audio/pcm", rate: 24000 } },
      },
      tools: [
        {
          type: "function",
          name: "ask_family",
          description: "Ask the enrolled relative to confirm or deny the caller's claim.",
          parameters: {
            type: "object",
            properties: {
              claimed_name: { type: "string", description: "Who the caller claims to be" },
              claim: { type: "string", description: "What the caller says they need" },
            },
            required: ["claimed_name", "claim"],
          },
        },
      ],
    },
  }));
});

// Call this with raw PCM16 little-endian mono 24 kHz chunks (~100 ms) from the browser.
export function appendPcm(pcm16: Uint8Array) {
  if (!sessionReady || ws.readyState !== WebSocket.OPEN) return; // INFERRED guard (docs suggest buffering instead of dropping)
  ws.send(JSON.stringify({
    type: "input_audio_buffer.append",
    audio: Buffer.from(pcm16).toString("base64"),
  }));
}

ws.on("message", async (data) => {
  const event = JSON.parse(data.toString());

  switch (event.type) {
    case "session.updated":
      sessionReady = true;
      break;

    case "response.output_audio.delta":
    case "response.audio.delta": { // beta alias, see section 0
      const pcm = Buffer.from(event.delta, "base64"); // PCM16 LE at the configured output rate
      sendAudioToBrowser(pcm); // INFERRED: our own bridge function
      break;
    }

    case "input_audio_buffer.speech_started":
      tellBrowserToFlushPlayback(); // INFERRED: barge-in, mirrors cookbook's Twilio "clear"
      break;

    case "response.output_audio_transcript.delta":
      onAssistantText(event.delta); // INFERRED hook
      break;

    case "conversation.item.input_audio_transcription.completed":
      onCallerText(event.transcript); // INFERRED hook
      break;

    case "response.function_call_arguments.done": {
      if (handledCalls.has(event.call_id)) break; // INFERRED
      handledCalls.add(event.call_id);
      const args = JSON.parse(event.arguments);
      const result = await runTool(event.name, args); // INFERRED: our handler, e.g. { status: "pending" }

      ws.send(JSON.stringify({
        type: "conversation.item.create",
        item: {
          type: "function_call_output",
          call_id: event.call_id,
          output: JSON.stringify(result),
        },
      }));
      // Docs: wait until current audio playback is (nearly) done, then:
      // [V] CAVEAT: this sends response.create once per tool call. Docs [S2S] "Parallel tool calling":
      // if several response.function_call_arguments.done arrive in one response, send ALL
      // function_call_output items first, then exactly ONE response.create (e.g. on response.done).
      ws.send(JSON.stringify({ type: "response.create" }));
      break;
    }

    case "response.done":
      // event.response.status: "completed" | "cancelled" | "incomplete"
      break;

    case "error":
      console.error("xAI error:", event.error?.code, event.error?.message);
      break;
  }
});

// Later, when the relative has answered (section 5):
export function speakVerdictVerbatim(text: string) {
  ws.send(JSON.stringify({
    type: "conversation.item.create",
    item: {
      type: "force_message",
      role: "assistant",
      interruptible: false,
      content: [{ type: "output_text", text }],
    },
  })); // no response.create after force_message
}
```

Browser side (not covered here): capture mic, convert Float32 to PCM16 LE at the session rate, send to our server; play PCM16 at the output rate. The docs give `float32ToBase64PCM16` / `base64PCM16ToFloat32` helpers in [S2S] "Receiving and playing audio". `transport: "binary"` on both directions would let us skip base64 (raw PCM as binary WS frames, lifecycle events stay JSON).

## 9. Text fallback (short)

- Endpoint: `POST https://api.grok.com/v1/responses` (Responses API; Chat Completions is labelled "legacy") [FC].
- Best model id: `grok-4.7` ("For everything else ... use Grok 4.7") [developers/models]. Default `reasoning.effort` is `"high"` and cannot be disabled on 4.7 [REASON].
- Fast model id: no public-API model is named "fast" ("Grok 4.7 Fast" is Grok Build only [PRICE]). Documented low-latency options [REASON]: `grok-4.3` with `"reasoning": {"effort": "none"}` ("Simple prompts where latency and cost matter most"; only 4.3 accepts `"none"`), or `grok-4.7` with `"reasoning": {"effort": "low"}` ("Latency-sensitive agentic use and simple tool calling"). `grok-4.20-0309-non-reasoning` also exists. Which is fastest in practice: NOT CONFIRMED.
- Request shape, verbatim [FC]:

```bash
curl https://api.grok.com/v1/responses \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $XAI_API_KEY" \
  -d '{
  "model": "grok-4.7",
  "input": [
    {"role": "user", "content": "What is the temperature in San Francisco?"}
  ],
  "tools": [
    {
      "type": "function",
      "name": "get_temperature",
      "description": "Get current temperature for a location",
      "parameters": {
        "type": "object",
        "properties": {
          "location": {"type": "string", "description": "City name"},
          "unit": {"type": "string", "enum": ["celsius", "fahrenheit"], "default": "fahrenheit"}
        },
        "required": ["location"]
      }
    }
  ]
}'
```

- Tool result round trip: output items with `type === "function_call"` have `call_id`, `name`, `arguments`; send back `{ type: "function_call_output", call_id, output }` as `input` with `previous_response_id: response.id` [SO].
- `tool_choice`: `"auto"` (default) | `"required"` | `"none"` | `{"type": "function", "name": "..."}`. `parallel_tool_calls: false` disables parallel calls. With streaming, "the function call is returned in whole in a single chunk" [FC].
- Structured outputs: `text: { format: { type: "json_schema", name: "...", schema: {...}, strict: true } }`; also `{"type": "json_object"}`. Tool arguments always conform to the tool schema ("`strict` flag is implicitly always `true`"). `additionalProperties` defaults to `false` when `properties` is declared [SO].
- OpenAI SDK base URL approach IS documented [SO]:

```javascript
const client = new OpenAI({
    apiKey: process.env.XAI_API_KEY,
    baseURL: "https://api.grok.com/v1",
});
```
  with `client.responses.create(...)` and `client.responses.parse({ ..., text: { format: zodTextFormat(Schema, "name") } })` then `response.output_parsed`.
- Text prices [PRICE]: `grok-4.7` $2.00 in / $6.00 out per 1M tokens; `grok-4.3` $1.25 / $2.50.
- For a voice-shaped fallback without realtime: streaming STT `wss://api.grok.com/v1/stt` (query `language=de`, `sample_rate`, `encoding=pcm`, `interim_results=true`; binary audio frames in, `transcript.partial` / `transcript.done` out; wait for `transcript.created` before sending audio; $0.20 / hr) [REF], then the text model, then TTS (section 10).

## 10. Text-to-speech (standalone)

Yes. `POST https://api.grok.com/v1/tts` [TTS][REF]. Text in, raw audio bytes out (default MP3 24 kHz / 128 kbps).

```bash
curl -X POST https://api.grok.com/v1/tts \
  -H "Authorization: Bearer $XAI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Hello! Welcome to the Text to Speech API.",
    "voice_id": "eve",
    "language": "en"
  }' \
  --output hello.mp3
```

- Required: `text` (max 60,000 chars), `language` (BCP-47 or `auto`; `de` is supported). Optional: `voice_id` (default `eve`), `output_format`, `speed` (0.7-1.5), `optimize_streaming_latency`, `text_normalization`, `with_timestamps`, `replace`.
- `output_format`, verbatim example:

```json
{
  "text": "Hello, thank you for calling. How can I help you today?",
  "voice_id": "ara",
  "language": "en",
  "output_format": {
    "codec": "mulaw",
    "sample_rate": 8000
  }
}
```
  `codec`: `mp3` | `wav` | `pcm` | `mulaw` | `alaw`. `sample_rate`: 8000, 16000, 22050, 24000, 44100, 48000. `bit_rate` (MP3 only): 32000, 64000, 96000, 128000, 192000. Browsers cannot play raw `pcm`/`mulaw`/`alaw` through `<audio>`; use `mp3` or `wav`.
- With `with_timestamps: true` the response becomes JSON: `{ "audio": "<base64>", "content_type": "audio/mpeg", "duration": 0.92, "audio_timestamps": {...} }`.
- Speech tags in `text`: inline `[pause]`, `[long-pause]`, `[laugh]`, `[sigh]`, ...; wrapping `<slow>`, `<soft>`, `<whisper>`, `<emphasis>`, ... [REF].
- Streaming TTS: `wss://api.grok.com/v1/tts?language=en&voice=eve&codec=mp3&sample_rate=24000&bit_rate=128000` with `Authorization: Bearer $XAI_API_KEY`. Client: `{"type": "text.delta", "delta": "..."}`, `{"type": "text.done"}`, `{"type": "text.clear"}`. Server: `{"type": "audio.delta", "delta": "<base64-encoded audio bytes>"}`, `{"type": "audio.done", "trace_id": "uuid"}`, `{"type": "audio.clear"}`, `{"type": "error", "message": "description"}`. Connection stays open for more utterances. [V] `text.clear` / `audio.clear` are documented only in the [TTS] guide; [REF] and https://docs.grok.com/tts-streaming.ws.json list only `text.delta`, `text.done` (client) and `audio.delta`, `audio.done`, `error` (server).
- Price: $15.00 / 1M chars [PRICE]. Limits: TTS RPS T0 50; WS concurrent sessions "50 per team" in [TTS] vs T0: 100 in [RATE] (conflict, irrelevant at our scale). Errors: 400 bad request, 401, 404 unknown `voice_id`, 429, 500/503 retry.

## NOT CONFIRMED list (test or ask a mentor)

1. Which host accepts our `XAI_API_KEY`: `api.grok.com` (docs) or `api.x.ai` (cookbook). Both are reachable.
2. Tool item shape if flat fails (nested `function: {...}` per [WSJSON]).
3. `tool_choice` on realtime (not documented).
4. VAD tuning fields other than `type` and `idle_timeout_ms`.
5. Whether `conversation.item.input_audio_transcription.completed` is emitted with no transcription config (cookbook suggests yes).
6. Behaviour while a function call output is outstanding for several seconds; tool timeout.
7. Whether a `role: "system"` item needs `input_text` or `text` content, and whether mid-session `session.update` of `instructions` applies immediately.
8. Austrian German / dialect quality; effect of a `de-AT` hint.
9. Latency from Vienna to us-east-1; effect of `reasoning.effort: "none"`.
10. Per-voice tone, gender and German quality (docs voice table not readable through the MCP).
11. Whether `session` in the client-secret request is honoured.
12. Fastest text model in practice (`grok-4.3` effort none vs `grok-4.7` effort low).
13. [V] RESOLVED: `/v1/chat/completions` is documented (`developers/rest-api-reference/inference/chat-completions`; [FC] calls it "the legacy Chat Completions API"). Its forced-tool shape differs from Responses: `{"type": "function", "function": {"name": "..."}}`; "Each endpoint rejects the other's shape" [FC].
14. Bun's built-in `WebSocket` with a `headers` option: Bun-specific, not in xAI docs. The `ws` package is the documented path.
15. [V] Whether `response.audio.delta` (prose alias) is ever emitted. Only `response.output_audio.delta` is a listed event.
16. [V] Whether `transcript` is present on `response.output_audio_transcript.done` (schema yes, docs example no).
17. [V] `conversation.item.created` ([S2S] resumption prose) vs `conversation.item.added` ([REF]/[WSJSON]) on resumption replay.
18. [V] Realtime default voice when `voice` is omitted (`eve` is stated only in [TTS] and the voice overview page).
19. [V] Channel count for `audio/pcm` (mono is stated only for Opus).
