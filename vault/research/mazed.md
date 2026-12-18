# Mazed track: feasibility check for a second Hilde entry

Researched 18 Dec 2026, 12:33 to 12:45 CET. No Mazed API call made, no account created.

## Verdict

**NO-GO as things stand. Latest time for a GO decision: 15:00 CET.** After 15:00 it stays NO-GO.

Reason in one line: there is no public documentation and no public package for Percept-1 or its LiveKit plugin, so nothing Mazed-specific below could be verified. The build can only start from material the Mazed team hands out on site.

A GO at or before 15:00 needs all four:
1. Main demo is tagged (Decisions.md, 12:40 entry).
2. Someone has the private install source and docs for the plugin in hand (see "Ask Mazed staff").
3. The LiveKit question is settled: local `livekit-server --dev` works, or the team lead has approved a LiveKit Cloud account.
4. One person is free for about 2.5 hours without touching the main call flow.

Kill switch after a GO: no working "I can see X" spoken round trip 75 minutes in, stop and drop the entry.

## What is confirmed and what is not

| Claim (from the brief) | Status | Evidence |
|---|---|---|
| Package `livekit-plugins-mazed` exists | **NOT CONFIRMED** | `https://pypi.org/pypi/livekit-plugins-mazed/json` returns 404 (12:35 CET). Same on test.pypi.org. Also 404: `mazed`, `mazed-ai`, `mazed-sdk`, `livekit-mazed`, `mazed-livekit` |
| GitHub repo for the plugin | **NOT CONFIRMED** | GitHub org `mazedlabs` ("Mazed AI") has exactly 1 public repo, `mazedlabs/docs`. GitHub repo search for `livekit-plugins-mazed` and `mazed percept`: 0 results. Not among the 94 folders in `livekit/agents/livekit-plugins`. 0 issues or PRs mentioning "mazed" in `livekit/agents` |
| Mazed developer docs | Placeholder only | `https://www.mazed.ai/docs` and `https://www.mazed.ai/docs/quickstart`: both say the documentation is coming soon. Docs repo `mazedlabs/docs` holds only `index.mdx` and `quickstart.mdx`, last commit 2026-10-01. No mention of Percept, LiveKit, an SDK or an API key |
| Model name "Percept-1", version 0.1.0 | **NOT CONFIRMED** | Not found on mazed.ai (home, /labs, /blog, /docs), GitHub, PyPI, LiveKit docs or web search |
| Full-duplex, audio + vision | Confirmed at press level only | Opening ceremony notes: first "full-duplex, real-time audio vision model". Press: agents "see a screen and camera during phone and video calls", "proprietary duplex model for speech and image" (https://www.startupresearcher.com/news/mazed-ai-launches-live-agents-at-grok-build-hackathon) |
| Private beta | Consistent | Same article: access opens to everyone right after the event |
| Tool calling supported | **NOT CONFIRMED** | No source |
| English only | **NOT CONFIRMED** | No source. Mazed home page lists "Language detection" for the platform, which says nothing about this model |
| Env var `MAZED_API_KEY` | **NOT CONFIRMED** | Name comes from the brief, not from any document found |
| LiveKit docs page for Mazed | Does not exist | `https://docs.livekit.io/agents/models/realtime/mazed.md` returns 404. Mazed is not in the realtime plugin table at https://docs.livekit.io/agents/models/realtime.md |

Everything below about LiveKit is confirmed from LiveKit's own docs. Everything about Mazed is marked.

## 1. Install and minimal agent code

Confirmed (LiveKit side):
- `livekit-agents` current version 1.9.5, `requires_python` is `<3.16,>=3.10` (https://pypi.org/pypi/livekit-agents/json).
- Package manager in the quickstart: `uv` (https://docs.livekit.io/agents/start/voice-ai.md).
- CLI install on macOS: `brew install livekit-cli` (same page).
- Plugins from the LiveKit repo install as extras, pattern `uv add "livekit-agents[openai]~=1.8"` (https://docs.livekit.io/llms-full.txt, Plugins). Mazed is not one of these extras.
- Env vars: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (https://docs.livekit.io/agents/server/startup-modes.md). Quickstart loads them from `.env.local`.
- Run locally: `lk agent dev`. Join one named room: `uv run src/agent.py connect --room my-test-room` (same page).
- `lk agent console` is terminal audio/text only and does not connect to LiveKit, so it cannot test vision (same page).

NOT CONFIRMED (Mazed side): the install command, the import path, the model class name, its constructor arguments, the env var name. `pip install livekit-plugins-mazed` cannot work from public PyPI today. The package must come from a private wheel, git URL or index that Mazed hands out.

Skeleton, assembled from the LiveKit quickstart and video pages. The one Mazed line is a placeholder, not real API:

```python
from dotenv import load_dotenv
from livekit import agents
from livekit.agents import AgentServer, AgentSession, Agent, RunContext, function_tool, room_io

load_dotenv(".env.local")

class Doorstep(Agent):
    def __init__(self) -> None:
        super().__init__(instructions="...")

server = AgentServer()

@server.rtc_session(agent_name="hilde-eyes")
async def entry(ctx: agents.JobContext):
    session = AgentSession(
        llm=...,  # NOT CONFIRMED: Mazed Percept-1 model object from the private plugin
    )
    await session.start(
        room=ctx.room,
        agent=Doorstep(),
        room_options=room_io.RoomOptions(video_input=True),
    )

if __name__ == "__main__":
    agents.cli.run_app(server)
```

Sources: https://docs.livekit.io/agents/start/voice-ai.md (appendix), https://docs.livekit.io/agents/multimodality/vision/video.md (`video_input`). Whether the Mazed plugin takes video through `video_input` at all is NOT CONFIRMED (section 4).

## 2. What else is required

| Piece | Needed? | Detail |
|---|---|---|
| LiveKit server | Yes | Two routes, below |
| LiveKit Cloud account | Only on route A | `lk cloud auth` opens a browser sign-in or sign-up (https://docs.livekit.io/agents/start/voice-ai.md). New account, so team lead approval first |
| Browser client | Yes | Something must publish camera and microphone into the room |
| Deployed worker | No | `lk agent dev` runs the worker on the laptop. `lk agent create` deploys to LiveKit Cloud and is optional (same quickstart page) |
| Second runtime | Yes | Python >=3.10 next to the Bun/TypeScript main stack |

LiveKit server routes:
- **A. LiveKit Cloud.** Needs the account. Gives a public `wss://` URL, so jurors' phones can join.
- **B. Local, no account.** `brew update && brew install livekit`, then `livekit-server --dev`. Binds `127.0.0.1:7880`; `--bind 0.0.0.0` opens it to the LAN. The page prints a fixed dev key pair (https://docs.livekit.io/transport/self-hosting/local.md). Demo then runs on the laptop only. (Browsers allow camera and microphone without HTTPS only on localhost: general web platform rule, not from these docs.)
- **Open question that decides between A and B: NOT CONFIRMED** whether Percept-1 runs inside our worker process (route B works) or as a Mazed-hosted participant that dials into our room (route B cannot work, a localhost server is unreachable from Mazed).

Browser client options:
- `agent-starter-react` (Next.js): `git clone https://github.com/livekit-examples/agent-starter-react.git`, `pnpm install`, `cp .env.example .env.local`, `pnpm dev`. README lists "Camera video streaming support" and "Screen sharing capabilities". Video controls follow the connected agent; override `isVideoInputSupported` in `app/page.tsx` to force them on (https://github.com/livekit-examples/agent-starter-react, https://docs.livekit.io/frontends/start/starter-apps/react.md).
- Agent Console in the LiveKit Cloud dashboard works with local agents (https://docs.livekit.io/testing/agent-console.md). Route A only. Whether it can publish a camera track: NOT CONFIRMED.

## 3. Tool calling

Confirmed (LiveKit framework, https://docs.livekit.io/agents/logic/tools/definition.md):
- A tool is an `async` method on the `Agent` class with the `@function_tool()` decorator. First argument after `self` is a `RunContext`. The docstring is the description sent to the model, with an `Args:` block per parameter.
- Decorator parameters: `name`, `description`, `raw_schema`, `flags`.
- Failures: raise `ToolError` (`from livekit.agents.llm import ToolError`).
- Writes that must not be cut off: call `context.disallow_interruptions()` first.

Can a tool block for several seconds? In the framework, yes, at a cost (https://docs.livekit.io/agents/logic/tools/async.md):
- A tool that takes more than a few seconds blocks the conversation until it returns: the agent stops talking and the user hears silence.
- Non-blocking pattern: call `await ctx.update("...")` inside the tool. The agent waits for the first `ctx.update()`, speaks, and the tool keeps running.
- `ctx.with_filler("...", delay=5)` plays filler through `session.say()`.
- No hard tool timeout is stated on the pages read. NOT CONFIRMED either way.

Full-duplex caveats (https://docs.livekit.io/agents/models/realtime.md, "Full-duplex models"):
- `session.say()` works only if a TTS is added to the `AgentSession`, so `ctx.with_filler` is not available with a duplex model alone.
- `generate_reply()` works only if the provider supports it; otherwise it fails with `RealtimeError` after 10 seconds.
- The agent cannot speak a script word for word.
- On interruption, the framework can stop the audio but the model keeps speaking until it stops by itself.
- Provider-specific features go through `Agent.duplex_session`.

NOT CONFIRMED for Percept-1: that it supports tools at all, whether it keeps talking during a tool call, any timeout, whether `ctx.update()` works with it. The one documented duplex precedent (OpenAI GPT-Live) runs tools in a separate backend model and does not block speech (https://docs.livekit.io/agents/models/realtime/gpt-live.md); that tells us nothing certain about Mazed.

Design rule if we build: never wait for a human inside a tool. Return "pending" at once and deliver the family answer as a later event.

## 4. Vision

Confirmed (LiveKit framework, https://docs.livekit.io/agents/multimodality/vision/video.md, "Live video input"):
- Python only. Set `video_input` to `True` in `RoomOptions`.
- Source: the user's camera or screen-share track. Only the single most recently published video track is used, so camera and screen share at the same time is not possible on this path.
- Default rate: one frame per second while the user speaks, one frame every three seconds otherwise.
- Each frame is resized to 1024x1024 and encoded to JPEG.
- Change the rate with `video_sampler` on the `AgentSession`.
- Video is passive and does not affect turn detection.
- LiveKit lists only Gemini Live API and OpenAI Realtime API as live-video realtime models. Warning on that page: `video_input` with an audio-only model silently drops the frames, with no error.

NOT CONFIRMED for Percept-1: whether it uses this path or its own stream, the real frame rate and resolution, whether screen share is accepted, how well it reads small text or digits. Press says "screen and camera" (startupresearcher.com link above); that is not a spec.

Consequence: at about 1 frame per second, anything that needs motion or fast reading of a code is fragile. A failure here can be silent.

## 5. Time estimate and risks

One person, from zero, at the venue:

| Step | Minutes |
|---|---|
| Get key, private install source and a sample from Mazed staff | 10 to 20 |
| Python env with `uv`, install `livekit-agents` and the plugin | 10 |
| LiveKit server (route B) or Cloud sign-up after approval (route A) | 5 to 15 |
| Browser client from the React starter | 10 to 15 |
| First spoken round trip | 15 to 30 |
| Vision proven ("what am I holding?") | 10 to 20 |
| **First working see-and-talk demo** | **60 to 100** |
| Hilde feature on top | 45 to 60 |
| Record and rehearse | 15 |
| **Total to a judgeable entry** | **about 2.5 hours**, more if the 0.1.0 plugin misbehaves |

Main risks, worst first:
1. No public docs. Every blocker needs a Mazed person, and the whole room is asking them.
2. Private-beta plugin against `livekit-agents` 1.9.5: version pinning unknown.
3. Silent vision failure (frames dropped without an error).
4. LiveKit Cloud approval, if route B turns out not to work.
5. English only (if true): the entry cannot show the German shock call, so it is a side feature, not Hilde's core.
6. It pulls a person off the main demo in the last three hours. First place is EUR 1,500, this track EUR 1,000 + EUR 500 credits.
7. Provenance scan: a cloned starter app inside the repo can look pre-built. Keep third-party starter code out of the repo or commit it with clear attribution. (Our inference from the rules in the opening notes.)
8. NOT CONFIRMED whether one repo may enter two tracks, and how a Mazed entry is submitted.

## 6. Feature ideas (English, under 60 minutes, main call flow untouched)

All three are the same build: one standalone Python worker, one standalone page, one tool. Only the prompt and the prop differ. Build one, keep a second as fallback.

| Rank | Idea | Demo value | Risk | Why |
|---|---|---|---|---|
| 1 | **Doorstep mode.** A tablet at the door. Hilde sees and speaks to a visitor who says he is collecting money for the grandson. She asks him to hold his ID to the camera, says what she sees, refuses to open, and calls one tool that sends the family the same kind of alert as the phone flow | High. It is the second act of the same scam (shock calls typically end with a courier at the door: general knowledge, not sourced here). Seeing is essential, not decoration | Medium. Needs the model to describe a person and read large print on a badge. Works with a big printed prop | Best story fit. Degrades cleanly to idea 2 |
| 2 | **"Show Hilde."** The owner holds a letter, a text message or a gift card to the camera and asks whether it is real. Hilde looks, explains, and can call one tool to notify the family | Medium to high. Very clear see-and-talk, easy for a juror to try with any object | Low. No reading of small codes needed, no timing, tool optional | Safest. Use as the fallback script for the same build |
| 3 | **Code on video.** The real relative holds up a code shown on the enrolled phone and Hilde reads it | Medium | High. Digits from a glossy screen at about 1 frame per second. It also sits next to the approval path, and a camera-read code is weaker than the device-bound signature (Decisions.md, 12:39). Only ever as an extra step, never in place of the signature | Do not build |

## Ask Mazed staff (5 minutes, no code, can be done now)

1. Where is the plugin and its docs? Exact install command, Python version, import path, model class, env var name.
2. Does the model run inside our worker, or does Mazed join our room? Does a local `livekit-server --dev` work, or does Mazed provide a LiveKit project?
3. Tools: supported? Does the model keep talking while a tool runs? Any timeout?
4. Vision: camera and screen share both? Frame rate and resolution? Does it use `video_input` in `RoomOptions`?
5. English only?
6. Can the same repo enter both tracks, and how is a Mazed entry submitted?

## Sources

- https://www.mazed.ai/docs and https://www.mazed.ai/docs/quickstart (placeholders)
- https://github.com/mazedlabs/docs (only public Mazed repo)
- https://pypi.org/pypi/livekit-plugins-mazed/json (404)
- https://www.startupresearcher.com/news/mazed-ai-launches-live-agents-at-grok-build-hackathon
- `OPENING-CEREMONY-NOTES.md` in the hackathon folder (track brief, prize, "every participant gets API keys")
- https://docs.livekit.io/agents/start/voice-ai.md
- https://docs.livekit.io/agents/server/startup-modes.md
- https://docs.livekit.io/agents/models/realtime.md
- https://docs.livekit.io/agents/models/realtime/gpt-live.md
- https://docs.livekit.io/agents/multimodality/vision/video.md
- https://docs.livekit.io/agents/logic/tools/definition.md
- https://docs.livekit.io/agents/logic/tools/async.md
- https://docs.livekit.io/transport/self-hosting/local.md
- https://docs.livekit.io/testing/agent-console.md
- https://docs.livekit.io/frontends/start/starter-apps/react.md and https://github.com/livekit-examples/agent-starter-react
- https://pypi.org/pypi/livekit-agents/json
