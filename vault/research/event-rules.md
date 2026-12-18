# Event rules: Grok Build Hackathon Vienna (cursoraustria.com)

Fetched 2026-12-18 12:42 CET. Not signed in, nothing submitted.

## How this was read (matters for trust)

- Home page text, FAQ answers, judges: server-rendered HTML / embedded page data of https://cursoraustria.com (FAQ answers sit in collapsed accordions, so plain fetchers miss them).
- Track detail text and the submission form questions: read from the site's public JavaScript bundles, which every visitor downloads without login. Bundle names change on redeploy:
  - tracks: `/_next/static/chunks/2p88grdr-m77j.js`
  - fixed form questions: `/_next/static/chunks/1ghvru1iyfwd8.js`
  - submit flow texts: `/_next/static/chunks/0001bn70bktb5.js`, `/_next/static/chunks/3uf6s7m6cbo0e.js`
- Pages that exist: `/`, `/submit`, `/results` (sitemap.xml). `/faq`, `/rules`, `/tracks`, `/judges`, `/challenges`, `/schedule` all return 404. There is NO rules page.
- Also read (linked from the site): https://luma.com/spacexai-vienna and https://hub.team1.network/events/grok-build-hackathon-vienna-3o0w
- Site says "More on prizes, partners and judges is coming soon" (FAQ, sponsor answer), so content may still change.

## 1. FAQ "Which tools can we use?"

Exact answer (https://cursoraustria.com/#faq):

> "Credits for all Grok models, Grok Build, Grok Bot and Mazed are distributed on-site during the event."

That is the whole answer. Other AI coding tools (Claude Code, Codex, Cursor): **UNSTATED**. Not allowed, not banned, not mentioned anywhere on the site, Luma or the Team1 hub.

Signals that Grok Build use is expected (none says "required" or "only"):
- /submit step 3: "Three or four about how you built it with Grok Build"
- submit flow, repo-reading screen: "We're reading the code to ask a few questions about your agent and how you built it with Grok Build."
- "Use of Grok Build" as a scored criterion: NOT CONFIRMED (see 3).

## 2. One project in several prize tracks?

No explicit sentence. What the site says:
- Home (https://cursoraustria.com/#tracks): "Everyone competes for 1st. Pick a challenge on top."
- 1st place card: "The best AI agent overall. Every project competes for it."
- Form field `track` is type `single` (single choice, no "Other"): "Which challenge are you taking on?" Help: "Every project competes for 1st place. Pick Open if you take on none of the sponsor challenges."
- Options, verbatim: `Open (1st place only)`, `Mazed challenge`, `Imploa: Beyond the Terminal`, `Crypto challenge`
- /submit: "One submission per team"

Reading: every project is in for 1st place automatically, plus AT MOST ONE sponsor challenge. Entering two sponsor challenges is not possible in the form.

## 3. Judging criteria and weights

**NOT PUBLISHED on cursoraustria.com.** Searched the home page, /submit, /results and all 23 JS bundles for "Agent capability", "Use of Grok", "criteria", "rubric", "weight", "Originality", "Technical": zero hits (only a pointer to the Team1 hub for the Crypto challenge). So:
- "Agent capability": NOT CONFIRMED, no definition found.
- "Use of Grok Build": NOT CONFIRMED, no definition found.
- If these names came from an on-site briefing or Discord, ask an organiser for the weights.

Closest public wording on what wins:
- 1st place: "The best AI agent overall." / "Business, science, Web3 or anything else. Something of value has to come out the other end." (home, tracks)
- Luma: "No pitch decks. No slideware. Just agents that work."
- Form help for the one-liner: "The first sentence a judge reads about your project."

Only published criteria with weights are for the Crypto / Onchain track (Team1 hub, https://hub.team1.network/events/grok-build-hackathon-vienna-3o0w):
- Avalanche Integration 20%
- Technical Execution 25%
- AI & Agentic Functionality 20%
- Innovation & Creativity 15%
- Market Need & Problem 20%

## 4. Submission form (https://cursoraustria.com/submit)

Visible before login:
- "Show us what you built." / "About ten short questions, five minutes."
- Steps: 1 "Pick your team's public repo", 2 "Answer seven questions about the project", 3 "Three or four about how you built it with Grok Build"
- Button "Continue with GitHub". "One submission per team, open until 18:00 on Friday, December 18. GitHub asks for your public profile and email, never for access to private code."

Repo step (from bundle): "Which repo are you submitting?" Help: "Public repos only, one submission per team. A teammate's or an org's repo? Paste its GitHub link."

The seven fixed questions (from bundle, in order):

| id | type | prompt | help | max | required |
|---|---|---|---|---|---|
| `name` | text | "What's your project called?" | none | 60 chars | yes |
| `pitch` | text | "Describe it in one line." | "The first sentence a judge reads about your project." | 140 chars | yes |
| `track` | single | "Which challenge are you taking on?" | "Every project competes for 1st place. Pick Open if you take on none of the sponsor challenges." | 4 options | yes |
| `teammates` | handles | "Who built it with you?" | "Your teammates' GitHub usernames, up to 3. Leave it empty if you built it solo." | 3 | no |
| `what` | longtext | "What does it do, and how does it work?" | "A few sentences is plenty." | 1000 chars | yes |
| `demo` | url | "Where can we see it?" | "A 2-minute video (Loom or YouTube) or a live URL. Judges score remotely, so this is what they see of your demo." | 300 chars | no |
| `notes` | longtext | "Anything else the judges should know?" | "Optional." | 1000 chars | no |

Section "About your build" (the "three or four" Grok Build questions):
- Generated per repo by the site after it reads the code. Exact wording: **NOT CONFIRMED** (server-side, only after login).
- Question types the client supports: text, longtext, single, multi (single/multi get an "Other" option), scale (default 1 to 5). Answers can come pre-suggested ("Accept suggestion", "Press Tab to accept.").
- Fallback if the read fails or takes over 20 s: button "Use general questions" / "Taking too long? Use general questions". Wording of the general questions: NOT CONFIRMED.

**Video vs live demo rule, exactly:** "A 2-minute video (Loom or YouTube) or a live URL. Judges score remotely, so this is what they see of your demo." The field is optional in the form, but it is the only demo the judges see while scoring.

After the questions:
- Review screen: "Everything look right?" / "Check your answers before you send them. You can still change them until 18:00." Button "Submit project" (later "Save changes").
- Done screen: "<project> is in." / "You can change your answers until 18:00. Good luck with the demo."
- Deadline constant in code: `2026-12-18T18:00:00+01:00`. After that: "Submissions are closed."
- Once judging has started: "Your project is already with the judges, so the repo can't change. Ask an organiser."
- Changing the repo re-asks the code questions: "Pick another to switch: your answers stay, the questions about your code are asked again."
- Crypto challenge only: extra step, also submit on the Team1 Ecosystem Hub (see 8).

## 5. Pre-built code, repo scan, public repo, team size

- **Pre-built code:** UNSTATED on cursoraustria.com and Luma. The only written rule is on the Team1 hub and covers the Crypto challenge: "Hackathon Development: The core functionality must be developed during the hackathon. Existing libraries, frameworks, and APIs may be used." Whether it applies to 1st place / Mazed: NOT CONFIRMED.
- **Automated repo scan:** confirmed that the submit flow reads the repo's code automatically ("Reading your repo…", "This usually takes under a minute.", client call `POST /api/submission/analyze`) to generate the Grok Build questions. What else it checks (commit timestamps, pre-event code, traces of Grok Build): NOT CONFIRMED, nothing published.
- **Public repo:** required. "Public repos only, one submission per team." / "That repo is private. Make it public to submit it." / "We couldn't find that repo. Check the name and that it's public." Duplicate guard: "@<user> already submitted this repo. Ask them to add you as a teammate."
- **Team size:** "Solo or teams of up to 4" (home, tickets). FAQ: "Solo or up to 4 people. Come with your crew or form one on-site, but teams are locked once the build starts at 12:00." Form allows up to 3 teammate GitHub usernames.

## 6. Judges (https://cursoraustria.com, section "Judges")

"Sixteen judges pick the winners. Founders, engineers and researchers." Name and affiliation are verbatim from the site. The "Background" column is from outside sources (linked), not from the event site.

| Judge | Affiliation on site | Background | Flag |
|---|---|---|---|
| Alex Naumov | Founder in Stealth, ex unreallabs.ai | NOT CONFIRMED | |
| Andrii Horiachko | Softermii / Coordwell | NOT CONFIRMED | |
| Christian Niedermüller | LianLian - LDC EU | NOT CONFIRMED (LianLian is a payments company, from general knowledge) | payments? |
| Dmitry Kuznetsov | Philips / WU | NOT CONFIRMED | |
| Dominik Fluch | TU Wien, Effractor | Pentester (ex KPMG AT), DEF CON CTF finalist, co-founder of Effractor (autonomous agent swarms for offensive security). Spoke at CIO Congress 2023 on an authorized CEO deepfake for a security-awareness campaign about AI social engineering. Sources: dominik.diefluchs.at, effractor.com | **SECURITY + AGENTS** (social-engineering angle) |
| Ersoy Soyer | Nexrone Global | NOT CONFIRMED | |
| Felix Slama | Stealth Cybersecurity Startup (YC W27) | Co-founder/CEO PWND Labs (penetration testing), co-founder Effractor, DEF CON CTF finalist. Sources: fslama.com, linkedin.com/in/felixslama | **SECURITY** |
| Hamza Ali | Olostep | Olostep is an event sponsor (web data API). Personal background NOT CONFIRMED | agent tooling? |
| Julian Fella | Good Fella | NOT CONFIRMED | |
| Lucas Marinus | Parahelp | Customer Acceleration Lead at Parahelp (YC S24), customer-support agents that resolve tickets end to end. Source: linkedin.com/in/lucasmarinus, parahelp.com | **AGENTS** |
| Markus Nissl | datAInsights GmbH | NOT CONFIRMED | |
| Nadir Harouak | Trenon | Co-founder/CEO Trenon (computer vision for manual assembly), ex McKinsey. Source: trenon.ai | none of the three |
| Turker Ince | Al Jazeera Media Network | NOT CONFIRMED | |
| Valentin Schmid | ingenters.com & WU Wien | NOT CONFIRMED | |
| Vsevolod Voropaev | Arcus Labs | Founding engineer, multi-agent systems; talk "Stop Building Agents. Build Sandboxes." (agent safety via allow-listed executors). Sources: llmday.com, arcuslabs.dev | **AGENTS** (agent safety) |
| Will Knottenbelt | Recurrent Research | Co-founder of an AI safety lab (data poisoning, red-teaming); ex ML engineer at Speechmatics on text-to-speech; ex Darktrace intern (malicious URL detection). Source: linkedin.com/in/william-d-knottenbelt, recurrentresearch.ai | **VOICE-AI + SECURITY** |

Which judge scores which track or project: NOT CONFIRMED.

## 7. Schedule and how demos are judged

Website (https://cursoraustria.com/#schedule), "Friday, December 18":
- 10:00 Doors open
- 12:00 Teams lock / 12:00 Build starts
- 18:00 Build ends
- 18:00 Judging and food
- 20:00 Winners and demos
- 20:00 Networking
- 21:30 Event ends

Luma and Team1 hub give different evening times:
- 18:00-19:30 Judging and food
- 19:30-20:30 Winners announced and demos
- 20:30-21:00 Networking
- 21:00 Event end

Judging mode:
- "Judges score remotely, so this is what they see of your demo." (form help for `demo`). Scoring is done from the submission (repo, answers, video or live URL), not at tables.
- Table judging, stage pitches, finals, finalist round: NOT MENTIONED anywhere. Team1 hub shows "round 1" only.
- Demos are listed together with the winners announcement ("Winners and demos"). Who demos then (winners only or everyone), format and length: NOT CONFIRMED.
- /results: "The jury announces the winners at the closing ceremony on Friday, December 18."
- Unlabelled timestamps in the site code: 12:00, 13:00, 18:00, 19:45, 20:00, 21:00, 21:30. Meaning of 13:00 and 19:45: NOT CONFIRMED.
- The site code has an "Ask a mentor" request queue ("You're in the queue", "Waiting for a mentor"). Where it appears in the UI: NOT CONFIRMED.

## 8. Tracks: what a qualifying entry must contain

Source for the quotes: track cards on https://cursoraustria.com/#tracks (text from the tracks bundle), plus Luma.

**1st place, EUR 1,500 (by SpaceXSI)**
- "The best AI agent overall. Every project competes for it."
- "Business, science, Web3 or anything else. Something of value has to come out the other end."

**Mazed, EUR 1,000 + 500 credits** (form option `Mazed challenge`)
- "The best voice or video call agent, powered by Mazed."
- "It picks up the phone or joins the call: answers, books, interviews, sells or supports."
- Luma: "for the best project with a voice or video call agent powered by Mazed"
- Stated requirement: a voice or video call agent that is powered by Mazed. Which Mazed product/API counts, minimum usage, separate Mazed judging criteria: NOT CONFIRMED.

**Beyond the Terminal, EUR 1,000** (sponsor Imploa AI, form option `Imploa: Beyond the Terminal`)
- "The best shared workspace for a team and its AI coding agents."
- "Plan, build and review a client project together, without anyone opening a terminal."
- Luma: "for the best shared workspace where a team and their AI coding agents run a client project together, no terminal needed"

**Onchain agents, EUR 500** (sponsors Crypto Club Vienna, Avalanche Team1, form option `Crypto challenge`)
- "Agents that transact, coordinate and create value on Avalanche."
- "Integrate Avalanche (mainnet or testnet) with a working prototype, and also submit on the Team1 Ecosystem Hub."
- Submit flow: "Projects must meaningfully integrate Avalanche (mainnet or testnet) and include a working prototype or proof of concept." Second submission needed on https://hub.team1.network/events/grok-build-hackathon-vienna-3o0w in the "Onchain Agentic Economy" track; "The rules and judging criteria are on the hub page."
- Hub rules: Avalanche integration (mainnet or testnet), AI agents as a core component, working prototype by the deadline ("Ideas or pitch decks alone are not sufficient."), core functionality built during the hackathon. Hub submissions close 6:00 PM GMT+1.

Prize total: "EUR 4,000 in prizes" / "Plus EUR 500 in Mazed credits: 1st place by SpaceXSI and the Mazed, Imploa and Crypto challenges."

## What this means for Hilde

- Hilde answers phone calls, so the fitting sponsor option is `Mazed challenge`. It only qualifies if the call agent is actually powered by Mazed. 1st place is entered automatically either way.
- A phone call cannot be shown through a live URL to a remote judge. Plan a 2-minute Loom or YouTube video of the full shock-call flow and put it in the `demo` field.
- Repo must be public before submitting. No secrets in it (XAI_API_KEY, MAZED_API_KEY stay in env only).
- The site reads the repo to ask how it was built with Grok Build. Be ready to answer that truthfully in 3 to 4 questions.
- Two judges are offensive-security people (Slama, Fluch; Fluch has presented on CEO-deepfake social engineering) and one has a text-to-speech plus AI-security background (Knottenbelt). Expect "how does a scammer get around this?" questions.
- Submit early; answers stay editable until 18:00.
