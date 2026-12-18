# Evidence: shock-call scam (Schockanruf) in Austria and Germany

## Verification

Adversarial second pass on 18 Dec 2026. Every cited URL was fetched again. The Ctrl-F keys and every number were searched in the fetched text. Year and country were read from the surrounding sentence.

| Status | Count | Meaning |
|---|---|---|
| VERIFIED | 54 | page fetched today, number and wording found, year and country right |
| CHANGED | 3 | page fetched, the file's wording was wrong or too loose and is corrected (old wording kept as "was:") |
| UNVERIFIED | 5 | the live page did not show the wording today |

- Counting unit: one status tag in sections 1 to 9. A bullet with two tags counts twice. Section 8 repeats values tagged in sections 1 and 2 and is not counted again. OPEN (9 tags, some repeated between sections 4, 6 and 9) marks the first author's own "NOT CONFIRMED" flags: still open, not counted.
- No number in this file was found to be wrong on a page that could be fetched.
- UNVERIFIED (5). Four have one cause: the BMI news link of 4 Dec 2024 (https://www.bmi.gv.at/news.aspx?id=2F33526E345939426B69343D) no longer shows the article. It redirects to `news.html?id=...` and serves the generic "Aktuelles" list (checked by direct request and through Bright Data, both HTTP 200, article text absent). Exa's indexed copy of the same URL (published 2024-12-04, Artikel Nr 27524) does contain `616 Anzeigen`, `47 Millionen` and `4,2 Millionen`. So the numbers are probably right, but a reader who clicks the link cannot confirm them. Affected: 616 reports (2024), EUR 47 million cumulative, EUR 4.2 million Tochter-Sohn-Trick 2024, and the source line itself. The fifth: the EU-SOCTA publication day (18 Mar 2025) is not in the PDF.
- CHANGED (3): LKA Kärnten attribution (section 6), "courier" in the St. Pölten case (section 7), NRW figures now fetched and scoped (section 9).
- Fetch routes. Direct HTTP request with exact string search: bmi.gv.at (magazine, news 5 Jan 2026), polizei.gv.at, bundeskriminalamt.at (2 pages), onlinesicherheit.gv.at, all ORF pages, kleinezeitung.at, n-tv.de, im.baden-wuerttemberg.de, polizei-beratung.de (2 pages). PDFs read as text (pdftotext): PKS 2024 (AT), Landtag BW 18/772, EU-SOCTA 2025, PKS NRW 2025 handout. Exa fetch only, because the direct request was blocked: bka.de (HTTP 403), the Europol news page, polizei-dein-partner.de.
- Two official 2025 counts for Austria are both VERIFIED and do not match: about 700 registered shock calls (BMI magazine) and 90 completed plus 329 attempted offences (police press conference, 16 Feb 2026). See section 8. Always name the source with the number.

Compiled 18 Dec 2026 for the Hilde pitch. Every source was fetched on 18 Dec 2026 and the numbers checked against the fetched page text, unless a line says "search excerpt only".

Per fact: claim in English, year the number refers to, Ctrl-F keys (words or numbers that locate the sentence on the page), publisher, publication date, URL.

**Deviation from the brief:** verbatim source sentences are not reproduced. My output is limited to one short verbatim quote for copyright reasons, so this file has one quote (section 5) and Ctrl-F keys everywhere else. Numbers, names and terms are copied exactly. "About" stands for "rund/etwa" in the source.

## 1. Austria: scale and trend

- **[VERIFIED]** **About 700 shock calls were registered in Austria in 2025, with total damage of about EUR 10 million.** Year: 2025. Keys: `700`, `Schockanrufe`, `zehn Millionen`. Source: BMI (Interior Ministry), magazine "Öffentliche Sicherheit" issue 7-8/2026 (no day given). https://www.bmi.gv.at/magazin/2026_07_08/08_betrugskriminalitaet.html (Check: direct fetch HTTP 200; page shows `Ausgabe 7-8/2026`. Kleine Zeitung, 1 Nov 2026, repeats the same figures and attributes them to the Innenministerium.)
- **[VERIFIED]** **By March 2026 about 200 more cases with EUR 3 million damage were added.** Year: 2026 (to March). Keys: `Bis März 2026`, `200`. Same source and URL. (Check: key `drei Millionen` follows in the same sentence.)
- **[VERIFIED]** **BMI says the real number is probably higher because many victims do not report out of shame.** Keys: `Scham`. Same source and URL.
- **[VERIFIED]** **In 2025, 90 completed shock-call offences and 329 attempts were reported nationwide** (press conference on "Operation Casus"; modus Kautionstrick and Medizintrick). Year: 2025. Keys: `90 vollendete`, `329`. Source: LPD Niederösterreich / BMI, Artikel Nr 457317, 17 Feb 2026. https://www.polizei.gv.at/noe/start46be.html (unusual URL form, open it before citing). Same two numbers in ORF: noe.ORF.at, 16 Feb 2026, https://noe.orf.at/stories/3342118/ (Check: the polizei.gv.at URL opens, HTTP 200, and shows `Artikel Nr: 457317`, 17 Feb 2026. Both pages carry both numbers.)
- **[VERIFIED]** **Operation Casus: 23 suspects identified, 17 arrested, damage EUR 4.8 million.** Keys: `4,8 Millionen`, `17`. Source: noe.ORF.at, 16 Feb 2026, https://noe.orf.at/stories/3342118/ (also in the BMI magazine above). (Check: all three numbers are on ORF, which names "Operation Casus". The BMI magazine has the same three numbers but does not name the operation and dates the success `Ende Februar 2026`; the press conference was on 16 Feb 2026. polizei.gv.at has 23 and 17 but not 4.8 million. Cite ORF for this line.)
- **[VERIFIED]** **Highest single loss so far in this offence group: more than EUR 2 million, in Carinthia.** Keys: `höchste Einzelschaden`. Source: noe.ORF.at, 16 Feb 2026, same URL.

"Falscher Polizist" modus (official category; includes the Kautionstrick, i.e. bail for a relative):

| Year | Reports (Anzeigen) | Damage | Source | Status |
|---|---|---|---|---|
| 2023 | 1,605 | almost EUR 20 million | BMI news 4 Dec 2024; PKS 2024 report; BMI news 5 Jan 2026 | **[VERIFIED]** in the PKS 2024 report (PDF p. 57) and in BMI news 5 Jan 2026. The BMI 4 Dec 2024 leg was not served live. |
| 2024 | 616 (BMI, 4 Dec 2024) vs 684 (PKS 2024 report) | about EUR 7 million | see URLs below | **[VERIFIED]** 684 and about EUR 7 million (PKS 2024, PDF p. 57, keys `684 Anzeigen`, `sieben Millionen`). **[UNVERIFIED]** 616: live page not served, see Verification. Use 684. |
| 2025 | about 740 | about EUR 9 million (BMI, 5 Jan 2026) vs about EUR 10 million (BK director Holzer via ORF, 16 Feb 2026) | see URLs below | **[VERIFIED]** all three values |

- **[VERIFIED]** BMI news "Maßnahmen im Kampf gegen Cyberkriminalität zeigen Wirkung", Artikel Nr 29877, 5 Jan 2026. Keys: `neun Millionen`, `740`. https://www.bmi.gv.at/news086e.html?id=477643386c2b4371304a773d
- **[UNVERIFIED]** BMI news "Erfolgreiche Bekämpfung von Telefonbetrug", Artikel Nr 27524, 4 Dec 2024. Keys: `616`, `sieben Millionen`, `47 Millionen`. https://www.bmi.gv.at/news.aspx?id=2F33526E345939426B69343D (Check: the link redirects to the generic "Aktuelles" list; none of the keys are on the served page. Title, article number, date and all keys are in Exa's indexed copy of this URL. Do not put this link in the README. No working replacement URL found.)
- **[VERIFIED]** Bundeskriminalamt, "Polizeiliche Kriminalstatistik 2024" (Wien, 2025; file name dated 20250919), section Anrufbetrug. Keys: `684 Anzeigen`, `50 Millionen`, `164`. https://www.bundeskriminalamt.at/501/files/pks-24-web3_bf_20250919.pdf (Check: 129-page PDF, all three keys on PDF p. 57; title page shows `Wien, 2025`. 164 is the number of arrests since the EG FaPo was founded.)
- **[VERIFIED]** **[UNVERIFIED]** **Cumulative damage of this modus:** about EUR 47 million since 2021 (BMI, Dec 2024); about EUR 50 million (PKS 2024 report); about EUR 53 million and 189 arrests "2022 to today" (Holzer, polizei.gv.at, 17 Feb 2026). ORF reports 187 arrests for the same press conference. (Check: VERIFIED are EUR 50 million, EUR 53 million, 189 and 187. UNVERIFIED is EUR 47 million, live page not served.)
- **[VERIFIED]** **Trend, stated carefully:** BMI compares 2025 only with 2023 (damage roughly halved). Own comparison across the two official sources: reports fell from 1,605 (2023) to 684 (2024) and were about 740 in 2025, damage about 7 then about 9 to 10 million. So 2025 was not lower than 2024. (Check: every number found. The 2024 to 2025 comparison is the first author's own, not a source statement. Extra support: on polizei.gv.at Holzer says damage and reports were both cut by about half, key `50 Prozent`.)
- **[VERIFIED]** **Do not repeat the "over 60 percent" decline for 2025.** The 5 Jan 2026 release uses it for 1,605 to about 740, which is about 54 percent (own arithmetic). The 60 percent figure fits the 2024 number 616. (Check: the release does use `über 60 Prozent` for 1.605 to rund 740. Arithmetic redone: 53.9 percent. 616 would give 61.6 percent, but 616 is UNVERIFIED.)

"Tochter-Sohn-Trick" (message from a "new number", the "Hallo Mama" type):

- **[VERIFIED]** **[UNVERIFIED]** **About 5,000 cases and EUR 9.3 million damage in 2023; about 1,700 cases in 2024; about 1,100 cases and EUR 3.2 million "so far" in 2025.** Demands are mostly four-digit euro amounts. Keys: `5.000`, `1.100`, `3,2 Millionen`, `vierstelligen`. Source: BMI news, 5 Jan 2026, https://www.bmi.gv.at/news086e.html?id=477643386c2b4371304a773d . 2024 damage as of 4 Dec 2024: EUR 4.2 million (BMI news 4 Dec 2024, URL above). (Check: VERIFIED is everything sourced to 5 Jan 2026. UNVERIFIED is the EUR 4.2 million, live page not served.)
- **[VERIFIED]** The BMI text does not use the words "Hallo Mama". That wording is on polizei-beratung.de (section 6).

## 2. Germany: scale and trend

- **[VERIFIED]** **"Falscher Polizist": about EUR 49.5 million damage in 2025 (2024: EUR 30.1 million); recorded cases rose from 3,946 to 4,646.** Year: 2025 vs 2024. Keys: `49,5 Millionen`, `4646`. Source: BKA figures as reported by n-tv/dpa, 6 Aug 2026. https://www.n-tv.de/panorama/Warum-so-viele-Menschen-auf-Trickbetrueger-reinfallen-id31165026.html (Check: page dated 06.08.2026, source line names dpa; the text attributes the figures to the Bundeskriminalamt.)
- **[VERIFIED]** **Enkeltrick and Schockanrufe: about EUR 49.0 million in 2025 (2024: about EUR 46.4 million); recorded cases fell from 6,658 to 4,798.** Keys: `49,0 Millionen`, `4798`. Same source and URL.
- **[VERIFIED]** Same four figures, attributed to a BKA statement on the PKS 2025, in polizei-dein-partner.de (Verlag Deutsche Polizeiliteratur, not a police authority), 25 Sep 2026. It adds that these categories are specific scam types, not a total of all fraudulent call-centre calls. https://www.polizei-dein-partner.de/themen/diebstahl-betrug/detailansicht-diebstahl-betrug/artikel/betruegerische-callcenter-mafia.html (Check: read through Exa; the direct request returned a block page. Keys there use thousand separators: `4.646`, `4.798`.)
- **[OPEN]** **No primary BKA page with these 2025 numbers was found.** Treat them as "BKA figures reported by dpa". (Check: one more search on 18 Dec 2026 found the BKA's PKS 2025 pages, including a "Betrug" factsheet PDF, but no excerpt with these four figures. The PDFs were not opened. Still open.)
- **[VERIFIED]** **BKA assumes more than 50 percent of "fraud by false identity" goes unreported** (victim survey). Keys: `Dunkelfeld`, `50 Prozent`. Source: n-tv/dpa, 6 Aug 2026, URL above.
- **[VERIFIED]** **Baden-Württemberg 2025 (official):** about 14,600 fraudulent call offences (falscher Polizeibeamter, Enkeltrick, Schockanruf, incl. abroad-recorded cases), up 65.6 percent; over 96 percent stayed attempts; total damage about EUR 23.1 million. Keys: `14.600`, `23,1 Millionen`. Source: Innenministerium BW press release, 19 Feb 2026. https://im.baden-wuerttemberg.de/de/service/presse-und-oeffentlichkeitsarbeit/pressemitteilung/pid/polizeiliche-kriminalstatistik-2025
- **[VERIFIED]** **Same state, later parliamentary answer:** 14,565 cases (up 65.9 percent), damage just under EUR 22 million (up 18.9 percent); domestic 2,536 cases, 391 completed, EUR 18.4 million; abroad-recorded 12,029 cases, 143 completed, EUR 3.5 million; completion rate 3.7 percent. Keys: `14 565`, `knapp 22 Millionen`. Source: Landtag BW Drucksache 18/772, ministry answer dated 26 Nov 2026. https://www.landtag-bw.de/resource/blob/664270/7f0aa4ed07b149b0473e83101a1aa076/18_0772_D.pdf (Check: all values on PDF p. 3; the ministry letter date is on p. 2. The Drucksache header carries 26.10.2026, the date of the question.)
- **[VERIFIED]** **Where callers sit (same Drucksache):** Enkeltrick/Schockanruf structures rooted in eastern Europe, mainly Poland; newer call centres in Spain, Serbia, Hungary, Romania; "falscher Polizeibeamter" calls mainly from Turkey. (Check: PDF p. 3.)
- **[VERIFIED]** **Cross-border (Europol):** action 27 Nov to 8 Dec 2023 by Germany, Poland, Austria, Switzerland, Luxembourg: 27 arrests, 74 shock-call crimes stopped, about EUR 5 million kept from the criminals. Austria's Bundeskriminalamt and all 9 Landeskriminalämter took part. Source: Europol press release, 19 Dec 2023. https://www.europol.europa.eu/media-press/newsroom/news/police-track-down-criminal-network-behind-shock-calls-terrifying-elderly-across-europe (Check: read through Exa; the direct request returned a stub page.)

## 3. How the scam runs

- **[VERIFIED]** **Who calls:** callers pose as police officers, judges, prosecutors or doctors; two story lines, Kautionstrick (relative caused a serious accident, bail keeps them out of custody) and Medizintrick (relative is seriously ill, needs an expensive drug). Source: polizei.gv.at, 17 Feb 2026, https://www.polizei.gv.at/noe/start46be.html
- **[VERIFIED]** **Fake relative first, then "official":** often a supposed family member with a tearful voice opens the call and hands over to a "police officer" or "prosecutor". Keys: `weinerlicher Stimme`. Source: BKA (DE) warning, 24 May 2023. https://www.bka.de/SharedDocs/Kurzmeldungen/DE/Warnhinweise/230524_Schockanrufe.html (Check: read through Exa; bka.de answered the direct request with HTTP 403.)
- **[VERIFIED]** **Time pressure is a core element; callers also demand that nobody is told**, supposedly to protect an investigation. Keys: `Zeitdruck`, `Verschwiegenheit`. Source: Bundeskriminalamt (AT), page "Sicher vor Betrügereien" (page date per fetch metadata 28 Jul 2026). https://www.bundeskriminalamt.at/212/sicher_in_den_besten_jahren/sicher_vor_betruegereien.html (Check: the page itself shows `Letzte Aktualisierung: 28. Juli 2026`.)
- **[VERIFIED]** **The aim is to keep victims on the line as long as possible; calls often last several hours.** Keys: `mehrere Stunden`, `auflegt`. Source: BMI magazine 7-8/2026, https://www.bmi.gv.at/magazin/2026_07_08/08_betrugskriminalitaet.html . The Bundeskriminalamt (AT) page above adds that callers usually instruct victims not to end the call (keys: `Telefonat`, `beenden`). BKA (DE) adds that constant phone contact also blocks the victim from reaching real relatives or the police (keys: `Telefonkontakte`, URL above).
- **[VERIFIED]** **Target selection:** older-sounding names picked from data leaks or phone directories. Keys: `Datenlecks`. Source: BMI magazine 7-8/2026, URL above. (Check: a quote from Daniela Summer, Büro für Kriminalprävention und Opferschutz, Bundeskriminalamt.)
- **[VERIFIED]** **Pickup:** many victims hand cash, gold or jewellery to so-called "Abholer" (couriers). Source: polizei.gv.at, 17 Feb 2026, URL above.
- **[VERIFIED]** **Structure:** internationally organised networks run like call centres. Keys: `Callcenter`. Source: BMI magazine 7-8/2026, URL above.
- **[VERIFIED]** **Caller ID spoofing:** a real authority number often shows on the display. Keys: `Caller ID Spoofing`. Source: Polizeiliche Kriminalprävention (DE), press release 25 Feb 2026. https://www.polizei-beratung.de/presse/detailseite/falsche-enkel-echte-gefahr-telefonbetrug-rechtzeitig-durchschauen/

## 4. Amount demanded and victim age

- **[VERIFIED]** **Germany: amounts of up to EUR 100,000 are demanded in shock calls.** Keys: `100.000 Euro`. Source: BKA (DE), 24 May 2023, https://www.bka.de/SharedDocs/Kurzmeldungen/DE/Warnhinweise/230524_Schockanrufe.html
- **[VERIFIED]** **Europol: in the 2023 network's cases the demands usually exceeded EUR 100,000.** Source: Europol, 19 Dec 2023, URL in section 2.
- **[OPEN]** **Austria: no official "typical amount" found. NOT CONFIRMED.** **[VERIFIED]** Data points: the Bundeskriminalamt's example story uses a bail of EUR 50,000 (keys: `50.000 Euro`, bundeskriminalamt.at URL in section 3); in the bank-withdrawal variant sums are mostly about EUR 9,500 or about EUR 14,950 per withdrawal (keys: `9.500`, same page); ORF cases in section 7 show demands of EUR 100,000, EUR 185,000 and several hundred thousand euros.
- **[OPEN]** **Victim age: no official average or median found. NOT CONFIRMED.** Official wording is only "older people". **[VERIFIED]** ORF cases fetched for this file: victims aged 70, 70, 75, 84, 84, 88 and over 90. (Check: the seven ages match the seven completed ORF cases in sections 6 and 7. The 72-year-old in Völkermarkt was targeted but lost nothing.)

## 5. Official advice (what Hilde automates)

- **[VERIFIED]** **Austria, Bundeskriminalamt:** „Brechen Sie den Anruf ab und kontaktieren Sie die angeblich betroffene Person.“ (Bundeskriminalamt, page "Sicher vor Betrügereien", section Schockanrufe.) https://www.bundeskriminalamt.at/212/sicher_in_den_besten_jahren/sicher_vor_betruegereien.html (Check: found character for character, under the heading "Schockanrufe", sub-heading "Wie kann ich mich schützen?".)
- **[VERIFIED]** **Austria, Bundeskriminalamt, Enkel-/Neffentrick page:** call the supposed relative back on the number you normally use, insist on meeting in person. Keys: `zurückrufen`. Last updated 28 Jul 2026. https://www.bundeskriminalamt.at/212/eigentum/betrug/enkel_oder_neffentrick.html
- **[VERIFIED]** **Austria, BMI:** police recommend ending the contact and reaching relatives via known phone numbers, or contacting the police (133). Keys: `bekannte Telefonnummern`. Source: BMI magazine 7-8/2026, URL in section 1. (Check: the number 133 is in the tips box at the end of the article, not in the same sentence.)
- **[VERIFIED]** **Austria, onlinesicherheit.gv.at:** if a supposed family member calls, hang up and call back the saved number; check unusual requests through a second, independent channel; agree a family password. Keys: `gespeicherte Nummer`, `unabhängigen Weg`, `Familienpasswort`. Content by ÖIAT, 21 Oct 2026. https://www.onlinesicherheit.gv.at/Services/News/ZTGP-KI-gestuetzte-Betrugsversuche-erkennen.html
- **[VERIFIED]** **Germany, Polizeiliche Kriminalprävention:** hang up at once; contact the caller or a trusted person on a number you know; agree a family code word. Keys: `sofort auf`, `Kennwort`. No date on page. https://www.polizei-beratung.de/themen-und-tipps/betrug/schockanrufe/
- **[VERIFIED]** **Germany, BKA:** just hang up; call your real relatives on the number you know; police never ask for cash or valuables by phone. Source: BKA, 24 May 2023, URL in section 3.
- **[VERIFIED]** **Europol:** hang up if in doubt; try to reach the allegedly involved family member by phone. Source: Europol, 19 Dec 2023, URL in section 2.
- **[VERIFIED]** **It works when done during the call:** in Völkermarkt a 72-year-old got a shock call demanding a six-figure bail; while he was on the phone his wife contacted the son-in-law and the attempt was exposed in time. Source: kaernten.ORF.at, 31 Oct 2026. https://kaernten.orf.at/stories/3377523/ (Check: keys `Völkermarkt`, `Schwiegersohn`, `sechsstelligen`. Extra detail on the page: the caller posed as his grandson and claimed the man's daughter had caused a fatal accident.)

## 6. AI voice cloning

- **[VERIFIED]** **German police prevention says AI can imitate relatives' voices deceptively well, which raises the emotional pressure.** Keys: `Künstlicher Intelligenz`, `Stimmen`. The same paragraph gives the "Hallo Mama, new number" message as the typical opener. Source: Polizeiliche Kriminalprävention der Länder und des Bundes, press release 25 Feb 2026. https://www.polizei-beratung.de/presse/detailseite/falsche-enkel-echte-gefahr-telefonbetrug-rechtzeitig-durchschauen/ (Check: the sentence sits in the Enkeltrick paragraph of the release, not in the Schockanruf paragraph.)
- **[VERIFIED]** **Austria's online-safety portal says a familiar voice alone is no longer safe proof of who is calling,** and uses a shock call in a child's voice as its example; voice samples can come from Instagram, TikTok, YouTube, podcasts. Keys: `vertraute Stimme`, `Beweis`. Source: onlinesicherheit.gv.at (content: ÖIAT), 21 Oct 2026, URL in section 5. (Check: the page footer names the Bundeskanzleramt and A-SIT as site owners.)
- **[VERIFIED]** **Europol: AI voice cloning and live video deepfakes enable new forms of fraud, extortion and identity theft; the tools need no special technical skill.** Keys: `voice cloning`. Source: Europol, EU-SOCTA 2025, p. 19-21 (imprint 2025). https://www.europol.europa.eu/cms/sites/default/files/documents/EU-SOCTA-2025.pdf (Check: the sentence is on PDF page 21 of 101, counted by file page. Imprint on PDF p. 2 gives 2025.)
- **[VERIFIED]** **Austrian prosecutors (WKStA deputy head Handler): AI now plays a large role in professional fraud.** Reported speech, about fraud in general, not voice cloning specifically. Keys: `künstliche Intelligenz`. Source: noe.ORF.at, 16 Feb 2026, https://noe.orf.at/stories/3342118/
- **[CHANGED]** **ORF Kärnten reports that fraud of this kind could multiply in the coming years through AI. The LKA Kärnten cybercrime expert Christian Baumgartner gives the example: number, picture and voice of a "son" can all be faked.** A forecast, not a count. Keys: `vervielfachen`, `Baumgartner`. Source: kaernten.ORF.at, 19 Aug 2026. https://kaernten.orf.at/stories/3367537/ (was: "LKA Kärnten cybercrime expert: fraud of this kind could multiply in the coming years through AI; number, picture and voice of a "son" can all be faked." Reason: the "could multiply" sentence is ORF's own text and is not put in the expert's mouth. Only the number, picture and voice example is his quote. Do not attribute the forecast to the LKA.)
- **[VERIFIED]** **BKA (DE) warns that simulating a grandchild's voice is possible without deep technical knowledge using generally available AI systems.** Secondary: n-tv/dpa, 6 Aug 2026, URL in section 2. (Check: n-tv takes the voice example from a journal article and attributes the "no deep technical knowledge" warning to the BKA. Keep it marked as secondary.)
- **[OPEN]** **NOT CONFIRMED: any official count or share of shock calls that used a cloned voice** (none found for Austria, Germany or Europol).
- **[OPEN]** **NOT CONFIRMED: the St. Veit case of 30 Oct 2026 as an AI-voice case.** **[VERIFIED]** Kleine Zeitung (1 Nov 2026) headlines it as an AI voice: https://www.kleinezeitung.at/artikel/41408621/betrug-mit-schockanruf-enkelin-war-ki-stimme . The ORF report on the same case does not mention AI (kaernten.ORF.at, 31 Oct 2026, URL in section 5). The police release (LPD Kärnten, Nr. 468461) was not fetched. Do not present this case as proven AI use. (Check: headline and date found on kleinezeitung.at; the string `KI` does not occur on the ORF page. Kleine Zeitung states the AI voice as fact in its text; the fetched text does not say who established it.)

## 7. Recent Austrian cases reported by ORF

- **[CHANGED]** **St. Pölten, reported 16 Nov 2026:** woman over 90, landline call, callers posed as police and prosecutor, claimed her daughter caused an accident with a death; demanded EUR 100,000 bail; a fraudster came to her while the call was still running; she handed him gold and cash worth EUR 30,000. https://noe.orf.at/stories/3379749/ (was: "a courier arrived during the call". Reason: ORF does not say courier or Abholer. It says a fraudster came to her, key `während des Telefonats`, and later calls him the fake policeman. All numbers, the age, the landline and the date are found. The call itself was in early November.)
- **[VERIFIED]** **Vöcklabruck, reported 25 Mar 2026:** 70-year-old widow got 30 shock calls in one day; claim: her youngest son ran over a child in Vienna; bail of several hundred thousand euros demanded; she took gold bars worth EUR 1 million from her bank safe-deposit box and gave them to a fake policeman. https://ooe.orf.at/stories/3347296/
- **[VERIFIED]** **Klagenfurt and St. Veit, reported 11 Dec 2026:** 84-year-old was asked for EUR 185,000 for her daughter's alleged cancer treatment and handed over about EUR 100,000 in jewellery and cash; an 88-year-old gave a fake policeman gold worth just under EUR 100,000. Carinthian police register new fraud cases almost daily. https://kaernten.orf.at/stories/3383379/
- **[VERIFIED]** **Vienna-Döbling, reported 17 Dec 2026 (yesterday):** 70-year-old, call from a fake detective, a second man came to the flat; damage about EUR 100,000. This is the "valuables are not safe" variant, not a relative-in-need story. https://wien.orf.at/stories/3384168/
- **[VERIFIED]** **Vienna-Floridsdorf, reported 6 Nov 2025:** 75-year-old, fake police officer, EUR 158,000; she was told to speak to nobody at the bank. https://wien.orf.at/stories/3328880/

## 8. Where sources disagree

Status: every value in this table is tagged where it first appears (sections 1 and 2). All are VERIFIED except 616, which is UNVERIFIED. Not counted again.

| Item | Value A | Value B |
|---|---|---|
| AT, "Falscher Polizist" reports 2024 | 616 (BMI news, 4 Dec 2024, year not yet over) UNVERIFIED | 684 (PKS 2024 report) |
| AT, damage 2025 | about EUR 9 million (BMI news, 5 Jan 2026) | about EUR 10 million (Holzer via ORF, 16 Feb 2026; BMI magazine 7-8/2026 for "Schockanrufe") |
| AT, 2025 case count | about 700 shock calls (BMI magazine) | 90 completed + 329 attempts (polizei.gv.at, ORF); about 740 reports "Falscher Polizist" (BMI news). How the three counts relate is not documented. |
| AT, arrests since Sep 2022 | 189 (polizei.gv.at, 17 Feb 2026) | 187 (ORF, 16 Feb 2026) |
| AT, decline to 2025 | "over 60 percent" (BMI news, 5 Jan 2026) | about 54 percent from the same release's own numbers |
| BW, damage 2025 | about EUR 23.1 million, up a quarter (press release, 19 Feb 2026) | just under EUR 22 million, up 18.9 percent (Drucksache 18/772, 26 Nov 2026) |
| BW, cases 2025 | about 14,600, up 65.6 percent | 14,565, up 65.9 percent |

## 9. Not confirmed or not fetched

- **[OPEN]** Typical victim age and typical demanded amount for Austria as statistics: NOT CONFIRMED (section 4).
- **[OPEN]** AI-voice share of cases, and the St. Veit case as AI: NOT CONFIRMED (section 6).
- **[OPEN]** Primary BKA (DE) publication of the 2025 nationwide figures: not found.
- **[CHANGED]** North Rhine-Westphalia 2025: 2,603 domestic cases and EUR 34.1 million damage in the category "Straftaten zum Nachteil älterer Menschen mit überregionaler Tatbegehung" (crimes against older people with supra-regional offenders). Keys: `2 603`, `34,1 Mio`. Source: Polizei NRW, PKS 2025 handout for the press conference of 2 Mar 2026, PDF p. 40 and 41. https://www.im.nrw/system/files/media/document/file/pks-nrw-2025-handout.pdf (was: "search excerpt only, not fetched". Now fetched and found. Scope note from PDF p. 41: the category is wider than shock calls. 13.0 percent of the domestic offences were registered as Enkeltrick/Schockanrufe and 19.5 percent as "Falsche Amtsträger"; a further 11,949 offences were recorded as committed from abroad. Do not present EUR 34.1 million as shock-call damage.)
- **[OPEN]** Austrian "Kriminalitätsbericht 2025" and "Cybercrimereport 2025" (bundeskriminalamt.at PDFs): exist, not checked. Final 2025 and any full-year 2026 figures: NOT CONFIRMED. (Second pass: still not checked, no URL in this file.)
- BMI magazine page: read through one fetch service only; a second direct fetch timed out. Exact publication day not shown (issue 7-8/2026). (Second pass: RESOLVED, a direct request returned HTTP 200 and all keys. The publication day is still not shown.)
- polizei.gv.at page: URL form looks like a static mirror path; check that it opens. (Second pass: RESOLVED, it opens with HTTP 200.)
- **[UNVERIFIED]** Europol EU-SOCTA publication day (18 Mar 2025): from a search result, not from the PDF. (Second pass: `March 2025` does not occur in the PDF text. Say "2025" only.)
- New on the second pass: BMI news of 4 Dec 2024 is not served at its URL any more (see Verification). 616, EUR 47 million and EUR 4.2 million depend on it alone.

## Safe to say on stage

Rewritten after verification. Every line uses only facts tagged VERIFIED. Line 3 uses the corrected wording of the St. Pölten case, whose numbers were all found on the ORF page.

1. Scale in Austria: the Interior Ministry's magazine "Öffentliche Sicherheit" (issue 7-8/2026) reports about 700 registered shock calls in Austria in 2025 with about EUR 10 million in damage, plus about 200 more cases and EUR 3 million by March 2026, and says the real number is probably higher because many victims are too ashamed to report.
2. The check works: ORF reported on 31 Oct 2026 that a 72-year-old in Völkermarkt was asked for a six-figure bail by a caller posing as his grandson. While he was still on the phone, his wife reached the son-in-law and the fraud was exposed in time.
3. What happens without it: ORF reported on 16 Nov 2026 that a woman over 90 in St. Pölten was told on her landline that her daughter had caused a fatal accident. The callers demanded EUR 100,000 bail, a fraudster came to her while the call was still running, and she handed over gold and cash worth EUR 30,000.
4. Official advice: Austria's Bundeskriminalamt says to end the call and contact the person it is supposedly about, and to call relatives back on the number you normally use. German police prevention and the German BKA give the same advice.
5. AI voices: German police prevention says AI can imitate relatives' voices deceptively well. Austria's government online-safety portal says a familiar voice alone is no longer safe proof of who is calling.
6. Germany, only with this attribution: according to BKA figures reported by dpa (n-tv, 6 Aug 2026), Enkeltrick and shock calls caused about EUR 49.0 million in damage in 2025 and the "falscher Polizist" scam about EUR 49.5 million.

Do not say:

- Any count or share of shock calls made with a cloned voice. No source here has one.
- That the St. Veit case of 30 Oct 2026 used an AI voice. Only Kleine Zeitung says so; ORF does not.
- "Over 60 percent decline" for 2025, or that shock calls are rising in Austria. The official comparison is 2025 against 2023, down by about half.
- 616 reports (2024), EUR 47 million, EUR 4.2 million. Their only source link no longer shows the article.
- A typical victim age or a typical demanded amount for Austria as a statistic.
- "Courier" for the St. Pölten case, or the LKA Kärnten as the source of the "could multiply" forecast.
- If the 700 figure is challenged: the police press conference of 16 Feb 2026 counted 90 completed and 329 attempted shock-call offences reported in 2025. Both counts are official and how they relate is not documented. Attribute 700 to the ministry magazine.

Previous version (superseded, kept for the record):

1. Austria's Interior Ministry counts about 700 shock calls and about EUR 10 million in damage for 2025, plus about 200 more cases and EUR 3 million by March 2026, and says the real number is likely higher because victims are ashamed to report.
2. In November 2026 ORF reported a woman over 90 in St. Pölten who was told her daughter had caused a fatal accident: the callers demanded EUR 100,000 bail and she handed EUR 30,000 in gold and cash to a courier who arrived during the call.
3. Austria's Bundeskriminalamt and the German police give the same advice, end the call and reach the relative yourself on the number you know, and both countries' official prevention sites now warn that AI can imitate a relative's voice.

Sebastian must read each source before quoting it.
