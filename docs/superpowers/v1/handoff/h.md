# Stream H handoff: item 12, assembly and commissioning

All fourteen numbered behaviours are built. Three frozen firmware tests are red on this branch and need a change
outside H's paths: see `docs/superpowers/v1/requests/h-01.md`.

Unit tests are in `tests/v1/h/`, browser tests in `tests/e2e/v1/h.spec.ts`.

## Behaviours and their tests

| # | Behaviour | Proven by |
|---|---|---|
| 1 | Phone layout below 640 px, unchanged above | `h.spec.ts` "at 412×915, a nodding design / a Pod design: every step fits the width, with Back, Next and Done in reach"; `player.test.tsx` "has a Step n of N select in place of the rail", "keeps the rail and the full list…", "live inside the 639 px query…" |
| 2 | Operations, one at a time, Show all, saved position | `operations.test.ts` "one operation per instruction line…", "only the Wi-Fi step was reworded; reading a step's operations changes no fingerprint"; `player.test.tsx` "shows one operation at a time…", "Show all lists every operation…"; `h.spec.ts` "on a phone, Next walks the operations of a step and the place survives a reload" |
| 3 | Tools on their own line | `operations.test.ts` "lists the tools a step's needs name, and only those"; `player.test.tsx` "…with the tools on a line of their own" |
| 4 | Wires drawn on, Replay works | `operations.test.ts` "one draw-on animation per wire, one after the other"; `wireDraw.test.ts`; `player.test.tsx` "picks out the wire of the operation, and Replay draws that wire", "every operation that names a wire picks out that very wire…"; `h.spec.ts` "on a phone, the wire of the operation is the one that stands out, also when you get there with Next" |
| 5 | One list of checks | `checks.test.ts` "holds the person's questions, then what the bot can answer…", "reads an answer saved before this list existed, and leaves it in place" |
| 6 | A failed check never disappears | `checks.test.ts` "%s still reads fail after a save and a load", "%s: changing what it depends on turns it into needs recheck, not into nothing", "a failed check the design no longer has is still listed…"; `h.spec.ts` "a failed person check and a failed device check both read Fail after a reload…" |
| 7 | Invalidation: swap, "I replaced this part", install | `checks.test.ts` "replacing the screen clears its wire step, its checks and the Test tick, and nothing unrelated", "works for a substitution…", "after an install…", "every part the guide offers to replace has all its wiring undone…", "a different part needs its settings installed…"; `player.test.tsx` "is listened for by this stream's extension: the app's own event does it", "asks first; then clears the wire step…", "rechecks the design it was for, not the one that happens to be open" |
| 8 | A No or a failed check closes Done, an unanswered one does not | `checks.test.ts` "is closed by a No or a failed check…"; `player.test.tsx` "a No closes Done and lists what to try…" |
| 9 | Device checks over the link | `checks.test.ts` "what the bot answers" (all); `player.test.tsx` "Run checks" (all: filled, different board flagged, no answer, read-only port, picker closed, no Web Serial); `h.spec.ts` "Run checks fills the bot's own checks…", "a port that can only be listened to…" |
| 10 | `check_core.h`, `mod_check.h` | `checkHost.test.ts` "the reply has every field…", "the press counter counts", "the longest values fit, unclipped", "answers check.run from Wi-Fi, the clock and the presses its hook was told of" (the module itself, with a stand-in for the sketch); `npm run firmware:build` |
| 11 | Resume by step id, changed-design note | `resume.test.ts` (all); `player.test.tsx` "resumes on Wire the screen after a part was added…"; `h.spec.ts` "adding a part while on Wire the screen resumes there, with the new step listed" |
| 12 | Handoff to a computer | `h.spec.ts` "without Web Serial, the install step hands over to a computer in three ways" (the file is opened on a second computer the way the text says), "signing in on the install step brings the design, and the place in it, to the computer"; `player.test.tsx` "is shown on the install step when this browser cannot install…" |
| 13 | Offline guide | `operations.test.ts` "one operation per line, and a wiring drawing for every wire step, with no stills" |
| 14 | No fixed host | `operations.test.ts` "the guide, its fixes and the offline copy name no address" |

The pure parts were written test-first. The screens (`src/ui/guide/*`) were written before `player.test.tsx`; to show
those tests can fail, seven behaviours were each broken once and the matching test went red.

## Decisions to know about

- **A cleared tick on a built design stays in `guide.completed`** with the stamp `cleared`, when removing it would make
  the design look unbuilt (`src/commission/ticks.ts`). Otherwise the load-time upgrade could change a built bot's parts.
  The guide shows the step as not done. Code that reads `guide.completed` directly (`src/chat/summary.ts`) still counts it: request `h-02`.
- **The Wi-Fi step and two questions were reworded** to name no host. Their old wording is kept (`was`), so ticks and
  answers from before still count. The Wi-Fi step's fallback address 192.168.4.1 was removed too.
- **The board's MAC and its address are shown but never saved** with the design, which is synced and shared.
- **Checks are about one bot:** none of them feeds the design's readiness.
- `CommissionSchema` gained two optional fields: `steps` (step ids at the saved revision) and `checks[].was`.
- `invalidateFor(doc, ids)` can be called before or after the swap, with both parts.

## Depends on other streams

- **Board identity** compares with `deviceForDesign`, which is still stream I's stub and returns null. Until it lands
  the board check says "Not checked" with the reason. The comparison itself is tested with the function replaced.
- The install listener runs when stream I emits `install:succeeded`; the test emits that event through the app's registry.

## Not done

- No header-position table: owner decision 13 leaves it out of V1.
- `h-01` is open: three assertions in `tests/v1/foundation/firmwareHooks.test.ts`.
- `h-02` is open: the chat lists finished steps from `guide.completed` (stream C's file).

## Open: needs hardware or the owner

- A real assembly followed from a 412 px phone, best by a second builder.
- `check.run` on a real bot, and whether opening the port restarts the board, on each of its two USB connectors.
- Orientation, wire colours, and what is seen, heard and moved.
- Owner decisions 12 and 13.

## Review round

An independent review of 9950c2b found no Critical and five Important defects. All five are fixed, each with a test that failed first.

| Finding | What changed | Proven by |
|---|---|---|
| I1 replacing the USB-C input left its wiring ticked | `invalidateFor` reads the wires the step's text names, not only the ones a fingerprint covers | `checks.test.ts` "every part the guide offers to replace has all its wiring undone, and the Test step with it" (every part, three designs) |
| I2 the wire did not stand out after Next | the wire's material is replaced when it turns faint or back (`Viewer.tsx`) | `h.spec.ts` "…also when you get there with Next": the picture after Next equals the one after a fresh load |
| I3 the USB-C input's two wires were not in the 3D view | `scene.moreWires`, which `stepFingerprint` does not hash, and `sceneWires(step)` | `operations.test.ts` "the 3D view has every wire the step's text names…", "one draw-on animation per wire the text names…" |
| I4 Run checks waited for the whole firmware | the bot's answers are recorded at once; the version row follows, and gives up after 15 s | `player.test.tsx` "shows what the bot said at once…", "stops waiting for this app's version, and says so" |
| I5 the install step stayed ticked after a different screen | a swap also undoes the install step, the changed-design note lists it, and the software check asks for a new install; a successful install ticks it again | `checks.test.ts` "a different part needs its settings installed…", "an install that succeeds ticks an install step the design's change had undone…", "the right version with an older design's settings is not a pass" |

**One more defect, found by the new browser test.** The handoff said "choose Open project file on the Export tab". A computer with no design yet shows no tabs, so that was impossible. H now fills the `empty.main` slot with "Open project file" (`OpenProjectFile.tsx`), and the text says "press New project, then Open project file", which also keeps the file from replacing the design that is open. Stream A's library cards share that slot and come first.

**Minor findings.** M1: fixes name a step by its title in the app; `testsFor` keeps "step 9, …" because a frozen test pins it. M2: the note says that no instruction changed, and to print the pieces again if the body or its size changed. M3: no press within the wait turns an earlier Pass of the button into "Needs recheck". M4: on a phone the operation comes first, and the readiness note is at the end of the panel. M6: the test imports the file on the second computer. M7: request `h-02`.

**To confirm.**

- Spec owner: item 12 scope 7 does not say that a swap undoes the install step (I5). It should, or this change should be taken out.
- Owner: M5. At exactly 640 px and a little above, the guide's old desktop layout is wider than the page (900 px of content). The design freezes that layout, so H did not change it.
- Board identity against real device records can only be checked once stream I's `deviceForDesign` is merged.

**Checks, run once on 238e459** (this file is the only change after it), with nine other streams using the same machine:

- Ownership: all paths are H's. Both type checks: clean. Lint, source files: 18 errors and 14 warnings, the documented baseline.
- vitest: 1402 passed, 7 failed, 12 skipped. Three failures are request `h-01`. The other four are time limits in CAD and speed tests (`fit`, `cadOpenings`, `pod`, `meshes`). The first three files pass when run alone. The pod mesh comparison in `meshes.test.ts` did not finish within its 60 s limit in three runs on its own either; the same comparison with a longer limit took 100 s and matched exactly. Run it again on a quiet machine.
- `npm run firmware:build`: 1552992 bytes.
- Playwright, whole suite: 123 passed, 1 failed (`account.spec.ts` "a session that ends while editing falls back to signed out", a 30 s wait); run alone it passed 3 of 3. `landing.spec.ts` "the 3D stops drawing while the story is scrolled out of view", which the reviewer saw fail under load, passed in this run.
