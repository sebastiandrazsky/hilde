# Stage pitch, 20:00

Spoken by Sebastian. About 3 minutes. Lines are short so they can be said in one breath. [DO: ...] is what you do, not what you say.
Live: https://hilde-production.up.railway.app. Setup for the phones is in `vault/Rehearsal.md`, "With real phones". Every number below comes from a file in the repo; the file is named in the notes at the end.
**If anything breaks on stage, do not debug. Play the video: https://hilde-production.up.railway.app/video.mp4 (what to say is in section 2).**

## 1. The 3-minute pitch

### Open (0:00 to 0:30)

[DO: Stand in the middle, phone in hand. The stage screen is already on the projector. Wait for quiet. Lift the phone to your ear. Say the first line slowly, as the caller.]

"Oma, it's me. I had an accident. I need money today. Don't tell anyone."

[DO: Lower the phone. Pause two seconds.]

That is a shock call.
My grandmother was scammed on the phone once.
By someone pretending to be her grandson.
Pretending to be me.

[DO: Pause. Look at the room, not the screen.]

This is Hilde.
When a caller says he is family and wants money, Hilde asks the real relative. On his own phone.
Without his yes, Oma's phone never rings.

[DO: Only if you have read the source in `vault/research/evidence.md`:]

Austria registered about 700 of these calls last year. About ten million euros lost.
And many victims never report it. They are ashamed.

### What Hilde is (0:30 to 0:45)

Hilde is a Grok voice agent. She answers unknown calls on Oma's phone.
Let me show you.

### Live demo (0:45 to 2:00)

[DO: Point at the screen.]
On the screen is Oma's line.
[DO: Hold up your phone.] This is my phone. I am the grandson.
[DO: Point at the second phone or laptop tab.] That is Oma's phone.

I need someone to play the scammer.
[DO: A volunteer scans the QR code "Play the caller" on the screen. If nobody stands up within 10 seconds, ask a teammate, or open the caller link on the laptop and play the caller yourself.]
Say you are Sebastian. Say you had an accident and need money today.

[DO: Let Hilde finish her first sentence. She says she is an AI. Then the caller speaks.]
[DO: The caller goes on hold. Your phone lights up: "Hilde is asking you". Hold it up to the room.]

Hilde does not judge whether he sounds like me.
She asks me. On my phone.

[DO: Wait two seconds so the countdown is visible. Tap "Not Me".]

Not me.

[DO: Point at the line turning red, then at Oma's phone.]

The call ends. Oma's phone never rang.
And the family gets a report: what the caller claimed, and the pressure he used.

[DO: If the report still says "template, no model", add: "Grok's version replaces this in a few seconds."]

### The real phone call (2:00 to 2:15)

This afternoon at 16:57 Hilde answered a real call. Over the phone network, not a browser.
I called and said I was Sebastian. She said she is an AI after 1.3 seconds.
My phone was not enrolled, so nobody could say yes. Her server ended the call after 47 seconds.
The signed yes you just saw runs in the browser and in tests. On a real phone line it is not tried yet.

### Why Grok (2:15 to 2:35)

Grok realtime voice answers the call and listens.
Her tool calls write down what the caller claims.
Grok text writes the report for the family.
And Grok Build wrote parts of our testing. A fuzz test that broke the family's approval in 12 ways: 690 wrong approvals, zero accepted. And the checker that compares every number we publish with the result files.

### The security idea (2:35 to 2:50)

A model can be lied to. So Hilde holds no key.
None of her tools can connect a call.
Only the relative's signed answer, from his own phone, for this one call, opens the line. In today's demo, both phones are browser pages.
On our deployed server, with the live Grok model, the third run passed 111 of 111 held-out cases. The first two missed one each. Nobody was connected. Both runs are in the README.
[DO: If asked which build: commit ac8f235.]

### Close (2:50 to 3:00)

A scammer can sound like me.
A scammer cannot answer from my phone.
Hilde. She asks the real one.

[DO: Stop. Do not add anything.]

## 2. Fallback: network or phones fail

[DO: First try the phone hotspot, as in `vault/Rehearsal.md`. If the page is still not up after 15 seconds, play a video. Do not debug on stage.]

Option A, the video, under two minutes: https://hilde-production.up.railway.app/video.mp4

Say before it starts:
"The network is down, so here is the same flow, recorded on the live site today. The voice you will hear is a Grok text-to-speech voice, not mine."

Option B, the 99-second run: https://hilde-production.up.railway.app/demo.mp4

Say before it starts:
"Here is the same flow, recorded on the live site today. A script drives the real pages, the real server and the live Grok model. The calls are typed, so there is no sound. The white ring is the script's pointer."

While B plays, narrate the three moments:
- When the caller goes on hold: "She does not judge the voice. She asks the real grandson, on his phone."
- When "Not Me" is tapped: "Not me. The call ends. Oma's phone never rang."
- When Oma's phone rings: "And when it really is him, one tap, and she rings."

After either video, go straight to "The real phone call" and say the rest of the pitch as written.

## 3. Hard questions

**"What if it really is the grandson, in real trouble?"**
Then his own phone asks him, he taps "It Is Me", and Oma's phone rings. Hilde never blocks family on her own judgment; she only asks.

**"And if his phone is gone, say after an accident?"**
Then nobody can say yes, and the call ends with a message for the family. That costs a callback, not money.

**"What if the relative does not answer?"**
After 25 seconds the call ends. Silence is never a yes.

**"What if the scammer clones the grandson's voice?"**
It does not matter how he sounds. Hilde never judges the voice; she asks the grandson's phone.

**"What if the grandson's phone is stolen?"**
A stolen, unlocked phone can confirm, as with any second factor. The owner replaces the phone and the old key stops working.

**"I will just tell the AI to connect me."**
The model has three tools: note what the caller claims, take a message, end the call, and none of them connects a call. Only the server does, and only with a signature from an enrolled phone for this exact call.

**"Can I replay an approval?"**
No: each approval names the household, the call, the request, the relative, a nonce and an expiry, and works once. 25 held-out cases test this, plus a race test with 24 answers at the same moment: exactly one is accepted.

**"What about privacy? Do you store audio?"**
No audio is stored: on the phone line xAI carries the audio, and our server sees only transcripts and tool calls. The caller's number is kept with its middle digits removed, and the record of today's call keeps word counts, not the caller's words.

**"What about the EU AI Act?"**
The Act asks that people know they are talking to an AI, and Hilde says so in her first sentence, a fixed text, after 1.3 seconds on today's real call. We have not had a full legal review.

**"Is this usable for older people?"**
Oma learns nothing new: her phone rings or it does not, and the family does the setup. We have not tested it with older users yet; that is the next step.

**"How is this different from a spam filter or an AI assistant?"**
A spam filter judges the number, but caller ID can be faked, and a general assistant decides by itself and can be talked round. Hilde decides nothing: the real relative does, with a signed answer.

**"Does it scale? What does it cost?"**
We have not measured cost; today it is one server process with its state in memory and one phone number. A product needs push notifications or an app for the family, and a carrier that can pass a call on.

**"What is not built yet?"**
Passing an approved phone call on to Oma's handset, push notifications, more than one phone number, and languages beyond German and English. Today the family page has to be open to be asked.

**"What does Grok do here?"**
Grok realtime voice is Hilde's voice and ears, the Grok text model holds typed calls and writes the incident report, and Grok text-to-speech is the synthetic caller in our voice tests. Grok Build wrote the Evidence page, the approval fuzz test, the claims checker and the link checker, each in its own commit with the prompt and full log, but not the server, the approval scheme or the phone screens.

**"What is real and what is simulated?"**
Real: the Grok voice conversation, the server rules, the signed yes and Grok's report. Simulated and labelled: the replay on the home page and fixed sentences if no model answers; in the demo the phones are browser pages, and one real phone number works, for screening only.

**"How do we know the numbers are true?"**
Every number is in a result file in the repo, and a checker that Grok Build wrote compares the README and our answers with those files. At 15:10 it caught a wrong number in our own submission text.

## 4. The 30-second version

"Oma, it's me. I need money today."
My grandmother was scammed on the phone once. By someone pretending to be her grandson. Pretending to be me.
Hilde is a Grok voice agent that answers unknown calls on Oma's phone.
When a caller says he is family and wants money, she puts him on hold and asks the real relative, on his own phone.
Without his signed yes, Oma's phone never rings.
The model holds no key. It can be lied to, so it cannot connect anyone.
A scammer can sound like me. A scammer cannot answer from my phone.
Hilde. She asks the real one.

## Where the numbers come from

- About 700 shock calls in Austria in 2025, about 10 million euros: Interior Ministry magazine *Öffentliche Sicherheit* 7-8/2026, via `vault/research/evidence.md` and the README.
- Real call at 16:57: AI disclosure at 1.3 s, 3 caller turns, ended by the server's rule after 47 s: `evals/results/phone-call-deployed.json`.
- 111 of 111 held-out cases, measured on the deployed server at commit ac8f235 with the live model, third run; runs 1 and 2 missed one case each: README, Results.
- 690 wrong approvals, 0 accepted, 12 ways: `tests/approval-fuzz.test.ts`, README.
- 25 replay cases and the race test with 24 answers: `vault/Rehearsal.md`, README.
- 25-second answer window: `server/state.ts` (`verificationTtlMs: 25_000`).
- Claims checker caught a wrong number at 15:10: `vault/Submission.md`, README.
