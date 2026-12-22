# Stream F handoff: the feasibility report (item 4)

**Status:** every numbered behaviour is built. One clause of the shared contract is outside this stream's files: a blocking check stops export but not install (`requests/f-01.md`).

## Behaviours and the tests that prove them

Unit tests are in `tests/v1/f/`, browser tests in `tests/e2e/v1/f.spec.ts`.

| # | Behaviour | Proved by |
|---|---|---|
| 1 | Check tab after Wiring: every registry check, grouped, with a status word, a sentence and a fix | `checkTab` "sits after Wiring, and the readiness badge opens it", "shows every check from the registry, once, each with a status word and its detail"; `report` "puts the groups in one fixed order…"; browser "a bot described in the chat gets a report…" |
| 1 | Header counts, recalculated on every change | `report` "counts the fails and the unknowns"; `checkTab` "counts the fails and unknowns in the header, and recounts on every change"; browser "an answer recounts the report at once and survives a reload" |
| 2 | F's own rows | `checks` (one `describe` per id) |
| 3 | Wiring integrity and Rebuild wiring | `wiring`; `checkTab` "Rebuild wiring clears a missing ground wire and the Not ready badge, after a checkpoint" |
| 4 | Budget, soldering and Wi-Fi answers in `doc.intake` | `answers`; `checkTab` "are written to doc.intake beside what is already there…", "the budget is labelled as the estimate it is compared with…", "an amount that is not a budget is refused in words and not saved" |
| 5 | Cheaper versions, or the cheapest possible total | `cheaper`; `checkTab` "over budget" (4 tests); browser "over budget: a cheaper version says what you lose…" |
| 6 | "I measured mine" | `measure`; `checkTab` "measurements" (2 tests); browser "a part stays unmeasured across a reload until it is ticked…" |
| 7 | `FEASIBILITY.txt` | `report` "holds the same rows as the Check tab, other streams' included"; browser "the build pack carries FEASIBILITY.txt with the tab's rows" |
| 8 | A draft with failing rows saves, syncs and reloads; only blocking failures change readiness | `draft`; `checks` "failing rows that do not block leave readiness alone" |

## "Software must prove"

| Statement | Proved by |
|---|---|
| Over budget: `f.budget` fails, with a cheaper version or the cheapest total | browser "over budget: a cheaper version says what you lose…" |
| Ground row removed: `f.wiring` fails, export blocked, Not ready, Rebuild wiring clears it | browser "an imported design with a ground wire missing can't be exported until Rebuild wiring" |
| Built bots with no hub, and with the 1.69-inch screen, pass `f.wiring` | `wiring` "a built bot with no hub passes…", "a built bot on the 1.69-inch screen passes…"; `checks` "passes for a whole table, legacy bots included…" |
| Imported design over the power budget is blocked | browser "an imported design over the power budget is blocked, and still saves and reloads" |
| Unmeasured stays unknown across a reload until ticked; no row reads "tested" | browser "a part stays unmeasured…"; `checks` "every row is one sentence with a status, and none reads tested" |
| Failing rows still save and reload | `draft`; browser "an imported design over the power budget…" |
| Every row shows a status word | `checkTab` "shows every check from the registry…" |
| Other streams' checks are shown, and a blocking one blocks export | `checkTab` "are shown in their group, and a blocking one stops the export" |

## Not done, or weaker than it could be

- **Install is not blocked.** The row's tag says "Stops export" only, because that is what is true today. See `requests/f-01.md`.
- **Sync** is proved through the two things the account API judges a save by (`ProjectDocSchema` and 256 KB), not through the API itself: Worker types can't be imported into the app's TypeScript project, and `tests/worker` is not this stream's.
- **Checkpoints** are called before Rebuild wiring and before a cheaper version, but the foundation's `checkpoint` is a stub: nothing is saved until stream B lands.
- **Prices and soldering** use the foundation's stubs. With no part specs, `f.soldering` reads unknown for most designs. The tests inject their own specs and prices, or compare with `estimateCost`, so they do not depend on the real numbers.

## Choices a reviewer may want to check

- `f.fit` and `f.pin-assignment` fail without `blocks`, because the app already blocks for them. The tab still tags them "Stops export".
- Asking before changing a built bot uses the chat's words, copied into `src/ui/check/BuiltConfirm.tsx`: the original is in stream C's file.
- A cheaper version ranks by features kept, then the must-haves in `intake.must`, then price.
- A budget above $100,000 is refused.
- A pack made without checks has no `FEASIBILITY.txt`, rather than one that says nothing failed.

## Open: only hardware or the owner can settle

- Hardware: real current draw, real ground continuity, real part sizes, real nod motion, and whether a listing ships with its pins soldered.
- Owner: whether over budget or unmeasured should ever block. Today only power, pins, hub connections and wiring do.
