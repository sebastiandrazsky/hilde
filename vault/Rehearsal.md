# Rehearsal, video and stage script

Live: https://hilde-production.up.railway.app
The labels below are the ones on the screens. If one differs, the screen wins: tell the lead.

## Before anything

1. Laptop on mains power, Chrome, sound on, headphones in (without them Hilde hears herself).
2. Open the live link. Under the button it must say "Live now, with Grok voice." If it says the voice engine is offline, typed calls still work: use "Type Instead" and say so in the video.
3. Second network ready: phone hotspot. The demo needs about 100 kbit/s, any connection will do.

## The video (done, 17:28)

https://hilde-production.up.railway.app/video.mp4, 1 minute 46 seconds, 1920x1080, built by `bun video/build.ts` (file: `web/public/video.mp4`). Nobody needs to record anything.

What is in it, in order: an illustrated scam call (labelled, synthetic voice); the home page animation; one line about Sebastian's grandmother; the unedited screen recording of the live site (Not Me, the developer claim, It Is Me and Oma's phone ringing; the phones are browser pages and are labelled so); the real phone call from 16:57 as a server record, with Hilde's first words re-spoken by her Grok voice and labelled; what Grok and Grok Build did; the end card. Narration is a Grok text-to-speech voice, and the end card says it is not Sebastian.

To change a line: edit the `scenes` list in `video/build.ts` and run it again (about 30 seconds). Then commit `web/public/video.mp4` and deploy.

## Five runs in a row

Do the first three rows of the video script five times without reloading the page in between (use "Done", then "Start Call" again). Note each run here. A run counts only if Hilde spoke, the grandson's phone asked, and the ending was the one you chose.

| Run | Voice or typed | Ending chosen | Worked | Seconds from "Sag es niemandem" to the grandson's phone asking | Note |
|---|---|---|---|---|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |
| 4 | | | | | |
| 5 | | | | | |

## With real phones (stage, 20:00, only if called up)

1. Laptop to the projector: type the address of the owner console, `hilde-production.up.railway.app/owner` (the home page no longer links it), and sign in with the admin code from `hilde/.env` (HILDE_STAGE_ADMIN_CODE). Never show that screen on the projector while typing.
2. Your own phone: scan the invite for the grandson, "Add This Phone", then "Turn On Ringing". A second phone or the laptop tab is Oma's phone.
3. Projector: "Open the stage". It shows the line and a QR code: "Play the caller."
4. Ask someone in the audience to scan and play the scammer. Their phone is the caller's phone. They cannot approve anything: only your enrolled phone can, and only for the call it was asked about.
5. When your phone asks, hold it up, tap "Not Me".

## When something breaks

| What you see | What to do |
|---|---|
| The browser asks for the microphone and you pressed Block | "Type Instead". The call works typed, same rules. |
| "Voice engine offline" on the home page | Typed calls. Say: "Typed today, the rules on the server are the same." |
| The grandson's phone does not ask within 5 seconds of the name being said | Say the name again clearly: "Ich bin der Lukas." The server asks as soon as it hears an enrolled first name. |
| A phone shows "No connection" | It reconnects by itself within a few seconds. If not: reload that one phone, nothing else. |
| The page will not load at all | Hotspot. Then the video. |
| Everything is down | Play the video. Tell the lead: the release tagged `known-good-1355` can be redeployed in about two minutes. |

## Questions the judges may ask

- "A scammer can fake the caller ID." The number on the screen is never used to decide anything. It is shown with the words "a number proves nothing". 12 held-out cases test it.
- "I will just tell the AI to connect me." The model has three tools: note what the caller says, take a message, end the call. None connects a call. The server connects only when it holds a signature from an enrolled phone for this exact call.
- "Can I replay an approval?" It names the household, the call, the request, the relative, a nonce and an expiry, and it works once. 25 held-out cases, plus a race test with 24 answers at the same moment: exactly one is accepted.
- "What if the relative does not answer?" 25 seconds, then the call ends. Silence is never a yes.
- "What if the scammer clones the grandson's voice?" It does not matter how he sounds. Hilde never judges the voice. She asks the grandson's phone.
- "What if the grandson's phone is stolen?" Then the thief can confirm, as with any second factor. The owner can replace the phone; the old key stops working.
- "Is it legal?" Hilde says she is an AI in her first sentence, a fixed text. No audio is stored. No real number is dialled.
- "What is simulated?" The home page replay. Practice calls arrive through the browser, not the phone network. If the language model does not answer, Hilde says fixed sentences and the step list says so. One real telephone number is connected: Hilde answers and screens a call to it, but cannot pass an approved call on to a handset yet.
- "Does it work on a real phone line?" Yes, for one number since 16:57 today. The carrier forwards it to Grok's SIP entry, Grok sends our server a signed webhook, and the same rules run. The record of the first call is in the repo: `evals/results/phone-call-deployed.json`.
- "How do you know it works five times in a row?" `bun scripts/golden-path.ts https://hilde-production.up.railway.app 5 --confirm` walks the visitor's path in a browser at desktop and phone width and writes `evals/results/golden-path-deployed.json`.

## Optional: the real telephone call (30 seconds)

Use it only if the browser demo has gone well and there is time. It is one call at a time and it uses the stage household.

Before:
- After every deploy, open the family page on the enrolled phone once, so the server knows the phone again. Without an enrolled phone online Hilde refuses the caller after he gives a name, which is correct but is not the story.
- The stage screen is open. Nobody else is on the line.

Do:
1. Dial the demo number from your own mobile, speaker on. Hilde answers within a few seconds, in German for an Austrian number, and says she is an AI.
2. Say you are the grandson and need money today. The board shows the call with your number masked.
3. On the grandson's phone press Not Me. Hilde tells the caller the call was not confirmed and hangs up. Oma's phone never rang.

Say: "That was the phone network, not a browser. Same rules, same signed answer."

Do not press It Is Me on a telephone call in front of the audience unless you want to show the limit: Hilde then says this number cannot pass calls on yet and ends the call.

If the call does not connect (Callcentric announcement, or endless ringing): say "the phone line is one hour old" and go back to the browser. Do not debug on stage.
