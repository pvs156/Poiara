# Stream F handoff: the feasibility report (item 4)

**Status:** every numbered behaviour is built, and the review's findings are answered (see "Review round"). A blocking check stops export here; it stops install once stream I is merged.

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
| 8 | A draft with failing rows saves, syncs and reloads; only blocking failures change readiness | `draft`; `sync` "takes a design with failing rows and gives it back unchanged, with the same report"; `checks` "failing rows that do not block leave readiness alone" |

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

- **Install is not blocked on this branch.** Stream I's install panel does it. The rows already say "Stops export and install", which is true only with stream I merged (section 10 merges it first). See `requests/f-01.md`.
- **Checkpoints** are called before Rebuild wiring and before a cheaper version, but the foundation's `checkpoint` is a stub: nothing is saved until stream B lands.
- **Prices and soldering** use the foundation's stubs. With no part specs, `f.soldering` reads unknown for most designs. The tests inject their own specs and prices, or compare with `estimateCost`, so they do not depend on the real numbers.

## Choices a reviewer may want to check

- `f.fit` and `f.pin-assignment` fail without `blocks`, because the app already blocks for them. The tab tags them "Stops export" only: they do not stop an install (`requests/f-03.md`).
- Asking before changing the parts of a built bot uses the chat's words, copied into `src/ui/check/BuiltConfirm.tsx`: the original is in stream C's file.
- A cheaper version ranks by features kept, then the must-haves in `intake.must`, then price.
- A budget above $100,000 is refused.
- A pack made without checks has no `FEASIBILITY.txt`, rather than one that says nothing failed.

## Review round

| # | Finding | Result | Proved by |
|---|---|---|---|
| 1 | Rows claimed a datasheet source the catalogue denies | Fixed: measure and fit rows say "from Poiara's catalogue sizes, not a datasheet", the hub row "from catalogue figures", the intro and `FEASIBILITY.txt` "catalogue and datasheet figures" | `checks` "pass for every design the app makes, and each names its source", "pass otherwise", "each part is unknown until it is ticked…"; `report` "says where the results come from…" |
| 2 | Rebuild wiring moved healthy wires on a built bot without saying so | Fixed in words: the question names every wire to move, connect or take off, and says to compare with the Wiring tab and install again. Keeping healthy wires needs a spec change: `requests/f-02.md` | `wiring` "rewiringSteps" (3 tests); `checkTab` "on a built bot it names every wire that moves…"; browser "a built bot is asked about before its wiring is rebuilt, and told which wires move" |
| 3 | "Stops export" goes wrong once stream I is merged | Fixed: "Stops export and install" for `blocks` rows, "Stops export" for fit and pin assignment. f-01 closed, f-03 opened | `report` "stopsText"; `checkTab` "Rebuild wiring clears…"; browser "an imported design with a ground wire missing…" |
| 4 | "Can you solder?" changed nothing with real part specs | Fixed: four different sentences, for a part that may need it and for one with no spec; the status rule is unchanged | `checks` "says what your answer means for a part that may need it…"; `checkTab` "the soldering answer changes its row" |
| 5 | "Not sure" read as "you haven't said" | Fixed | `checks` 'tells "not sure" from not asked', "passes with Wi-Fi…" |
| 6 | The budget label is wrong once shipping and tax are typed | Fixed: the spec's words stay while both are unknown, then the label follows the estimate's own `unknown` list | `checkTab` "the budget's label follows the shipping and tax…" |
| 7 | The budget row's list ran to eight items | Fixed: past four, the big costs by name and "N other items" | `checks` "names the big costs left out and counts the rest…" |
| 8 | `f.wiring`'s pass said too much | Fixed: it no longer says each pin has one wire | `checks` "passes for a whole table…" |
| 9 | A hub that nothing feeds passed | Fixed: `f.hub` is unknown and does not block | `checks` "f.hub is unknown, and blocks nothing…" |
| 10 | A part listed twice failed one pin row and passed the other | Fixed: both fail | `checks` "f.pin-assignment does not pass beside a board with too few pins…" |
| 11 | A clock bot can be offered a version with no clock | Not changed, see below | |
| 12 | The first fail is far down a phone screen | Fixed: "Go to the first fail" beside the count | `checkTab` "the count leads to the first fail…"; browser "an imported design with a ground wire missing…" |
| 13 | A refused version left a stray History entry | Fixed: refusal is asked before the checkpoint | `checkTab` "a version refused at the press says why…" |
| 14 | The search ran on each key typed | Fixed: `useDeferredValue`, so the box and the rows are drawn first. The search itself is as slow as before | `checkTab` "typing a budget shows its row before the cheaper versions are worked out" |
| 8 (spec) | Sync was unproven at the API | Proved through the Worker's own handler and a database in memory | `sync` |

**Finding 11.** Scope item 5 says to keep the most features, and a clock costs a screen. With this branch's prices and every feature on, three features fit $40 without the clock and fewer with it, so using the prompt only to break ties does not cure the case reported: even marking the clock as must-have gives the same versions at $35 and $40. (At $45 it does change the second version offered, which the must-have answer already allows.) Putting named features first would change the spec's rule. The integrator or the owner decides.

**For the integrator**

- The spec's table asks for "from datasheet figures" on `f.hub`. The row says "from catalogue figures", because `parts.ts` says the hub's figures were not read from one data sheet.
- `f.motion` still says "from datasheet figures", as the spec asks. The nod sweep works from the body's own sizes, so that phrase deserves the same second look.
- `f.hub` can now read unknown, which the spec's table does not list.
- Decide `f-02` (keep healthy wires) and `f-03` (fit and pin errors at install).
- The real checkpoint store is stream B's: that a fix leaves a version in History can only be proved after the merge.

**Checks, run once on the finished code** (load average about 40 to 70 on 10 cores)

| Check | Result |
|---|---|
| Ownership | Every changed path is stream F's |
| `POIARA_REQUIRE_HOST=1 npx vitest run` | 1431 passed, 4 failed, 1 skipped. The four are CAD timeouts and one speed limit, in `fit`, `cadOpenings`, `pod` and `landing/meshes`. Run alone, each file passes; `pod` timed out once more in its set-up before it passed 9 of 9 in 108 s. This branch changes no geometry, catalogue, derive or landing file |
| `npx tsc --noEmit`, `npx tsc -p worker/tsconfig.json` | 0 errors each |
| `npm run lint` | Exits with errors, as at the foundation: outside the generated `worker/.wrangler`, 18 errors and 14 warnings, the foundation's own numbers. 0 in this stream's files |
| Playwright, whole suite on stream F's ports, 2 workers | 121 passed, 2 failed (`account.spec.ts:68`, `landing.spec.ts:62`, both timeouts). Both pass alone. `f.spec.ts`: 10 of 10 |

## Open: only hardware or the owner can settle

- Hardware: real current draw, real ground continuity, real part sizes, real nod motion, and whether a listing ships with its pins soldered.
- Owner: whether over budget or unmeasured should ever block. Today only power, pins, hub connections and wiring do.
