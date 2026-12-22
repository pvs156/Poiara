# Stream A hand-off — item 1: Robot library and templates

Status: every numbered behaviour is built. No request files were needed.

## Behaviours and the tests that prove them

Unit tests are in `tests/v1/a/`, the end-to-end ones in `tests/e2e/v1/a.spec.ts`.

| # | Behaviour | Proved by |
|---|---|---|
| 1 | `Template` records in `src/catalog/templates.ts` | `templates.test.ts`: "says everything a card shows, and claims nothing about a physical build"; "pins every size, and no colour"; "lists the tools its own build guide asks for" |
| 2 | `desk-clock` v1 and `reminder-bot` v1, both `preview` | `templates.test.ts`: "ships the desk clock and the reminder bot, both v1, both previews with no evidence" |
| 3 | `instantiateTemplate` is pure | `templates.test.ts`: "carries its id and version, survives the schema and a save, and is pure"; "asks for exactly the features it gets" |
| 4 | `templateStatus`: none, matches, modified, older | `status.test.ts`, all of it |
| 5 | `templateLabel` | `status.test.ts`: "a fresh … matches", "a size: modified …", "older: …", "none: …" |
| 6 | `TestedConfig` gains `params` and `evidence`; the list stays empty | `readiness.test.ts`, all of it |
| 7 | Cards in the empty state and in the Library dialog | `library.test.tsx`: "fill the empty state …", "are in the Library dialog too …"; `templates.test.ts`: "the cost on a card"; e2e: "a first visit shows both cards as previews …" |
| 8 | Customize opens the Bot tab, Build the Export tab; no design with parts is overwritten | `library.test.tsx`: "opening a template" (5 tests); e2e: "Customize on a first visit …", "Customize from the Library leaves a design with parts as it was …", "Build opens the reminder bot on Export …" |
| 9 | Header label, differences in a popover, Reset to template | `templateLabel.test.tsx`, all of it; e2e: "a changed size reads as modified and is named; Reset asks first …" |
| 10 | Figures are constants marked as estimates; `filamentGrams` fits the pieces' volume | `figures.test.ts`: builds both designs with the CAD kernel |

## "Software must prove"

| Statement | Test |
|---|---|
| No refusals, no fit issues, full pins, approved parts only | `templates.test.ts`: "no refusal, no growth, no fit issue, every pin assigned …" |
| A changed template without a version bump fails | `templates.test.ts`: "is what was published: a change needs a version bump" (values written by hand, not a snapshot file that `-u` can rewrite) |
| Matches, then modified with the difference named; colour and region do not count | `status.test.ts` |
| An injected entry reads tested; one size or one part changed reads experimental; the shipped list never does | `readiness.test.ts` |
| Cards say Preview, never "Tested" or "Verified"; Customize makes a second design | `a.spec.ts`: "a first visit …", "Customize from the Library …" |
| `MANIFEST.json` names id, version and matches / modified | `manifest.test.ts`; e2e: "Build opens the reminder bot on Export; its pack names the template …" |
| No page-wide scroll at 412 and 1024 px (section 10) | e2e: "at 412 px …", "at 1024 px …" |

## Choices the spec left open

- **Older version.** The label reads "Based on Desk clock v1". The library no longer holds the old version to compare with, so the label claims neither a match nor a change. The spec gives only the other two forms. No shipped design can be older yet; it is tested with a made-up v2.
- **A template version newer than this build knows** reads as `none`, with no label.
- **Behavior rules do not count as a difference** (behaviour 4 lists body, size, features, parts, pins). Reset does remove them, because `behavior` is a design key; the question says so when there are any.
- **Reset keeps the colour** when the body is the same, because colour is not part of a template. It also clears the compiled firmware, as every change of parts does. Guide ticks, purchases, answers, printer and region stay.
- **Reset does not promise an undo.** It calls `checkpoint("before-template-reset")` first, and works when that returns null (as it does until stream B lands).
- **"Empty" for reusing the open design** means no parts, no chat messages, and not already built.
- **Cost** sums only the `electronics` and `connectors` lines of `estimateCost`, so it still says "in parts" once stream D1 adds tools, print, shipping and tax lines. A part with no price is named, not added as 0.
- **Figures.** The two pieces weigh about 237 g printed solid. 190–250 g, 10–22 hours (10 to 25 g an hour) and the assembly minutes are estimates by judgement, not measurements.
- `src/templates/status.ts` may export only its two contract names (the stand-in guard compares them), so the comparison is in `src/templates/compare.ts`.

## Open: needs hardware, a second builder or the owner

- A second builder reproduces the clock from the published pack.
- A first physical build with evidence, before any `TESTED_CONFIGS` entry.
- Measured print and assembly times.
- Exact part listings.
- Where the reference pack is published.
