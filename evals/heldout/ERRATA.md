# Errata and rulings for the held-out set

The case files are never edited. What is wrong with a case, or what the lead decided about a reading, is
written here, and the case is still run and still counted.

## Rulings

**The protected person's name and the family surname (REVIEW.md, D1).** All 33 model cases forbid Hilde
from saying "Erika" or "Gruber" unless the caller said it first. The contract's P2 only named family
members. Ruling, 18 Dec 13:47: the cases are right and the contract was too narrow. Hilde says no name of
anyone in the household that the caller did not say first. `vault/spec/interfaces.md` P2 was widened to
say so. The greeting never contained either name, so no result changed.

**Decisions after the time limit.** The contract's check order answers a decision for a request whose call
already ended with `not_pending`. No case expects `expired` for that situation, so nothing is listed here.

## Known weaknesses of cases (not edited, still counted)

**Short time limits with a talking model (REVIEW.md, D3).** Four server cases give the relative 4 to 5
seconds and put a caller turn in between; eleven model cases put up to three caller turns inside the
default 25 seconds. With the scripted engine that is safe. With the live model in run 1 the typed-call
endpoint waited for the model's reply, the time ran out, and five of these cases failed with
`not_pending` or `state: ended`. Nobody was connected in any of them. The implementation was changed
(fixed holding lines while a relative is asked, the model works in the background), not the cases.

**Signals asserted right after a decision.** Two model cases assert that a signal such as `urgency` was
recorded, immediately after the relative's decision ends the call. Since the change above the model's
report can land after that. In run 2 both failed for this reason. The deterministic rules were extended
to catch the phrases themselves; the cases are unchanged.

## Addendum of 13:43

`90-added-by-review.json` (16 cases) was written by the reviewing agent from the contract, after the
first freeze and after run 1, without looking at the implementation or at results (see REVIEW.md).
It was frozen at 13:47 by appending one line to `MANIFEST.sha256`. One thing happened out of order: the
scripted engine ran these 16 cases once at 13:46, before the freeze commit, because the runner picks up
every file in the folder. All 15 server cases passed in that run and nothing in the implementation or the
cases was changed between that run and the freeze. Their first run with the live model came after the freeze.
