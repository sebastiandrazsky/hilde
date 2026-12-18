# Design direction: Hilde, the switchboard operator

## The one idea

Before direct dialling, a human operator sat at a switchboard and decided whether to put a call through. Hilde is that operator, brought back for one household. Every screen is a piece of her switchboard.

The stage screen shows one patch cord. The caller's jack is on the left, Oma's jack is on the right. The cord is plugged in on the caller's side and hangs loose. It reaches Oma's jack only when an enrolled relative confirms. When a relative says "not me", the cord is pulled and drops. A juror who has seen thirty dashboards will remember the cord.

A judge must understand the problem in 5 seconds and the solution in 15. So the stage screen says, in words, at the top, what is happening right now, in one short sentence: "A caller says he is Sebastian and wants 10,000 euros." then "Hilde is asking the real Sebastian." then "Sebastian says: not me. Call ended. Oma's phone never rang."

## Look

Warm, physical, mid-century telephone exchange. Not a SaaS dashboard, no cards-in-a-grid, no purple gradients, no glassmorphism, no emoji as icons.

- Stage (projector): dark walnut board, cream lettering, brass details, three lamp colours. Dark ground with light type survives a washed-out projector.
- Phones (caller, family, Oma): cream paper ground, ink type, one accent per state. Oma's screen is the calmest thing in the product: one sentence, very large.

Palette (CSS variables are in `web/src/design/tokens.css`, use only those):

| Token | Hex | Use |
|---|---|---|
| `--board` | `#1A1411` | stage background (walnut) |
| `--board-raised` | `#261D18` | panels on the board |
| `--ink` | `#17120F` | text on paper |
| `--paper` | `#F4ECDD` | phone background, text on board |
| `--paper-dim` | `#CFC3AE` | secondary text on board |
| `--brass` | `#C9A24A` | jacks, rules, the cord's plugs, small labels |
| `--cord` | `#B5382B` | the patch cord (oxblood red) |
| `--lamp-green` | `#3FBF7F` | verified, safe, connected |
| `--lamp-amber` | `#F2A93B` | checking, waiting, on hold |
| `--lamp-red` | `#E5483A` | blocked, scam, denied |

Type (self-hosted through @fontsource, never a font CDN: venue Wi-Fi):
- Display: **Fraunces** (variable serif, soft, a little old-fashioned). Headlines, the status sentence, Oma's screen.
- Text: **IBM Plex Sans**. Body and buttons.
- Labels and data: **IBM Plex Mono**, uppercase with letter-spacing for switchboard labels ("LINE 1", "CALL A7F3"), call ids, signatures.

## Readable from 10 metres (stage screen, 1920x1080 projector)

- The status sentence: at least 64 px.
- Transcript lines: at least 34 px. Show the last 4 to 5 lines only; older lines scroll away.
- Timeline steps: at least 26 px titles, at most 7 visible, newest highlighted.
- Nothing under 20 px on the stage screen. Contrast at least 7:1 for text.
- State is never colour alone: every lamp has a word next to it (CHECKING, BLOCKED, VERIFIED).

## Screens

1. **Stage** (`/stage`): the switchboard. Status sentence on top. Left: caller jack, the presented number with the note "caller ID: not proof", live transcript. Centre: the cord and Hilde's lamp. Right: Oma's jack and the family panel (who is enrolled, who is being asked, the signed answer with the call code). Bottom strip: what Hilde did, step by step, and a QR code "Be the scammer: call Oma".
2. **Caller** (`/call/:line`): a phone. Big green call button, then an in-call screen with Hilde's captions, a mute button, a "type instead" switch, hang up. Works one-handed on a juror's phone. Shows a headphones hint and a "speaker mode" toggle against echo.
3. **Family** (`/family`): quiet when nothing happens ("On duty for Oma Erika"). When Hilde asks: the whole screen turns amber, rings and vibrates, shows the claim in one sentence ("Someone on Oma's line says he is YOU and needs 10,000 euros.") with the call code, and two very large buttons: "That is me" and "Not me. Block it." After the tap: what was signed and that it was bound to call A7F3.
4. **Oma** (`/oma`): one sentence, huge. "Everything is quiet." / "Hilde is taking a call for you. You do not need to do anything." / "Hilde stopped a call. Sebastian confirmed it was not him." / ringing: "Sebastian is calling. Verified on his own phone." with one large Answer button. German first with English underneath.
5. **Home** (`/`): what Hilde is in two sentences, then "Try it yourself" which opens a private practice household (sandbox) with the three phones side by side on one screen, and links or QR codes to open each on a separate device.

## Words

- Hilde says "logged and family alerted". Never "reported to the police".
- Anything scripted or simulated carries the visible word SIMULATED.
- Caller ID is always shown with "not proof".
- Short sentences. No jargon on Oma's or the family's screen.

## Motion

Few, meaningful: the cord sways while hanging, stretches and plugs in on approval, snaps back and drops on denial. Lamps pulse slowly while waiting. Respect `prefers-reduced-motion`. No decorative animation anywhere else.
