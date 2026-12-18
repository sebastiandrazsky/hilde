# Hilde design direction: "Hilde holds the line"

Decided 18 Dec 2026, 14:05, after Sebastian rejected the first look ("looks like an AI-generated hackathon prototype").
Rejected: the brass switchboard (dark wood, patch cord, serif display type, mono uppercase labels, chips and lamps).
It was a costume. It explained the idea with decoration, and every screen was busy.

## The idea

A call is a line. Hilde holds the line. Only a relative's own phone can open it.

One picture carries this on every screen: a single stroke. It moves with a real voice, rests as a dotted line while a
relative is being asked, parts when the relative says no, and runs through to the grandmother's phone when the
relative says yes. Nothing else on a screen is allowed to compete with it.

Benchmark: a first-party iOS app. Restraint first, one idea per screen, depth from light and tone, every number chosen
on purpose. We translate Apple's Human Interface Guidelines; we do not copy an Apple app.

## The system

Tokens: `web/src/design/tokens.css`. Primitives: `web/src/design/ui.css`, `web/src/design/ui.tsx`, `web/src/design/VoiceLine.tsx`.
Third-party token files (Apple's published values, unchanged): `web/src/design/apple/`. Use the variables. Never type a colour, a font or a radius by hand.

Canvas. Binary: `--canvas` is `#F5F5F7` in light and black in dark. No mid-tones, no tinted page grounds, no gradients.
Phones follow the system appearance. The stage and the home page are dark. Phones drawn inside the practice household are light (`data-theme="light"`), so they stand off the dark page.

Colour means one of three things, and nothing else is coloured:
- `--danger` red: an unconfirmed caller is asking for money, or was refused
- `--ask` orange: a relative is being asked right now
- `--safe` green: a relative confirmed on their own phone, or the phone is protected and quiet

The hue lives on an icon, a dot, the line or the countdown ring. Running text stays `--ink`. If small text must be tinted, use `--danger-text`, `--ask-text`, `--safe-text`. Never a coloured banner, never a flooded screen, never colour as the only signal: every state also has a word and a shape.

Type. System face (`--font`), no serif, no mono. Sizes jump: one large semibold headline with negative tracking against calm 17 px body text. Classes: `hl-hero`, `hl-display`, `hl-title`, `hl-title-2`, `hl-headline`, `hl-body`, `hl-sub`, `hl-foot`. Emphasis is tone: `hl-dim` and `hl-dim-2`. A two-tone headline (first line `--ink`, second line `hl-dim`) is the house style for a result: "Blocked." / "Oma Erika's phone never rang."
Smallest text is 13 px (`hl-foot`). Numbers that change use `hl-num` (tabular).

Banned, because each one is what made the first version look generated: uppercase labels with wide tracking, mono type, chips and badges, bordered cards, a box inside a box, lamps and glows, coloured shadows, emoji, more than one filled button, dashed frames, decorative dividers, redundant captions that repeat a control.

Shape and depth. Groups are one soft block (`hl-group`, radius 20) with hairlines between rows that start at the text. Buttons are pills. Depth is a wide soft shadow in light and a one pixel inner edge in dark (`--shadow-group`, `--edge`). No borders.

Buttons. A real `<button>`, classes `btn hl-btn` plus one of: `hl-btn--primary` (the one filled button of a state: black on light, white on dark), nothing (quiet grey pill), `hl-btn--text` (a text action), `hl-btn--danger` (red label on grey). `hl-btn--xl` for the two moments that matter (answer, decide). Labels are verbs in Title Case: "Start Call", "Not Me", "Turn On Ringing". Targets are at least 44 px. Two exceptions to "the filled button is neutral", both because every phone has taught them: ending a call is a red round button, answering a call is a green one (black glyph and label on green; white on green fails contrast).

Status. `<Status tone live>` from `ui.tsx`: a dot and a word. That is the only status component. Connection state, "ringing is on", "simulated conversation": all of them are status lines.

Icons. `lucide-react`, one family. Stroke 2 below 28 px, 1.75 from 28 px. Standard metaphors only (phone, phone-off, mic, mic-off, volume-2, keyboard, check, x, shield-check, bell, qr-code, chevron-right). Icon-only buttons have an `aria-label`.

Materials. Glass (`.glass`) only on a floating bar over content: the tab bar of the practice household on a phone, the call controls if they float. Never on a card, a row or a page.

Motion. Every animation reports something that happened in the call. Nothing loops for decoration, nothing delays a tap, nothing is the only signal. Arrivals use `hl-enter` (rise, 520 ms) or `hl-pop` (spring). Presses scale (built into `.btn`). Interface transitions stay under 300 ms with `--ease-apple`; the three moments of a call (asked, refused, confirmed) may take up to 900 ms. `prefers-reduced-motion` shows the final frame. The live audio picture is `VoiceLine` and nothing else.

Feedback. Every message is text plus an icon or shape and is announced (`role="status"`, `aria-live`, or `role="alert"` for something that stops the user). A disabled button says why next to it. Failure states offer the next step as a button.

Copy. One sentence says what is happening; the controls say what to do. Sentence case everywhere except button labels. No "we". No exclamation marks. State facts calmly: "No answer in time means no connection."

## Truth and law (these outrank taste)

- The caller's screen says that Hilde is an AI assistant, in the first view and during the call.
- Whatever is simulated says so on the screen where it appears: a scripted conversation, a stand-in relative, fixture data in a preview. A quiet status line is enough, but it must be there.
- The call code (four characters, for example A7F3) stays visible wherever a decision is shown: it is how a person sees that an approval belongs to this call.
- No screen shows the protected person's name to a caller who did not say it.

## Each screen: one idea, one filled action, where the colour lives

| Screen | One idea | The filled action | Colour |
|---|---|---|---|
| Home | Hilde answers unknown calls for your grandmother and asks the real relative first | Try It Yourself | the line in the replay |
| Stage | what Hilde is doing right now, in one sentence, and the line | none (display only) | the line and the station that is active |
| Practice household | three phones and the board on one screen | none; the phones carry their own | inside the phones |
| Caller | you are talking to Hilde, an AI | Start Call, then End Call | the voice line |
| Family | is this you? | Not Me (It Is Me sits above it, same size, quiet) | the countdown ring |
| Oma | all quiet | Abheben, only when a confirmed relative rings | the dot, the answer button |
| Owner | who may answer for this household | Sign In, then one invite at a time | status dots |

## Checks before a screen is called done

1. Screenshots of every state at phone width (390), and for wide screens at 1440 and 1920, light and dark: `bun scripts/shots.ts <dir> http://localhost:5199 --only=<group> [--dark]`. Look at them. Fix what is wrong. Repeat.
2. The apple-ui checkers on the changed files report 0 errors: `check-colors`, `check-typography`, `check-layout`, `check-buttons`, `check-feedback`, `check-materials`.
3. The apple-ui probes on the key states pass: layout (no overflow, 200% text, 44 px targets), buttons, feedback.
4. Reduced motion shows final frames. Keyboard reaches every control with a visible focus ring.
