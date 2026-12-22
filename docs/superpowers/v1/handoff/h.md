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
| 4 | Wires drawn on, Replay works | `operations.test.ts` "one draw-on animation per wire, one after the other"; `wireDraw.test.ts`; `player.test.tsx` "picks out the wire of the operation, and Replay draws that wire" |
| 5 | One list of checks | `checks.test.ts` "holds the person's questions, then what the bot can answer…", "reads an answer saved before this list existed, and leaves it in place" |
| 6 | A failed check never disappears | `checks.test.ts` "%s still reads fail after a save and a load", "%s: changing what it depends on turns it into needs recheck, not into nothing", "a failed check the design no longer has is still listed…"; `h.spec.ts` "a failed person check and a failed device check both read Fail after a reload…" |
| 7 | Invalidation: swap, "I replaced this part", install | `checks.test.ts` "replacing the screen clears its wire step, its checks and the Test tick, and nothing unrelated", "works for a substitution…", "after an install…"; `player.test.tsx` "asks first; then clears the wire step…", "rechecks the design it was for, not the one that happens to be open" |
| 8 | A No or a failed check closes Done, an unanswered one does not | `checks.test.ts` "is closed by a No or a failed check…"; `player.test.tsx` "a No closes Done and lists what to try…" |
| 9 | Device checks over the link | `checks.test.ts` "what the bot answers" (all); `player.test.tsx` "Run checks" (all: filled, different board flagged, no answer, read-only port, picker closed, no Web Serial); `h.spec.ts` "Run checks fills the bot's own checks…", "a port that can only be listened to…" |
| 10 | `check_core.h`, `mod_check.h` | `checkHost.test.ts` "the reply has every field…", "the press counter counts", "the longest values fit, unclipped"; `npm run firmware:build` |
| 11 | Resume by step id, changed-design note | `resume.test.ts` (all); `player.test.tsx` "resumes on Wire the screen after a part was added…"; `h.spec.ts` "adding a part while on Wire the screen resumes there, with the new step listed" |
| 12 | Handoff to a computer | `h.spec.ts` "without Web Serial, the install step hands over to a computer in three ways"; `player.test.tsx` "is shown on the install step when this browser cannot install…" |
| 13 | Offline guide | `operations.test.ts` "one operation per line, and a wiring drawing for every wire step, with no stills" |
| 14 | No fixed host | `operations.test.ts` "the guide, its fixes and the offline copy name no address" |

The pure parts were written test-first. The screens (`src/ui/guide/*`) were written before `player.test.tsx`; to show
those tests can fail, seven behaviours were each broken once and the matching test went red.

## Decisions to know about

- **A cleared tick on a built design stays in `guide.completed`** with the stamp `cleared`, when removing it would make
  the design look unbuilt (`src/commission/ticks.ts`). Otherwise the load-time upgrade could change a built bot's parts.
  The guide shows the step as not done. Code that reads `guide.completed` directly (`src/chat/summary.ts`) still counts it.
- **The Wi-Fi step and two questions were reworded** to name no host. Their old wording is kept (`was`), so ticks and
  answers from before still count. The Wi-Fi step's fallback address 192.168.4.1 was removed too.
- **The board's MAC and its address are shown but never saved** with the design, which is synced and shared.
- **Checks are about one bot:** none of them feeds the design's readiness.
- `CommissionSchema` gained two optional fields: `steps` (step ids at the saved revision) and `checks[].was`.
- `invalidateFor(doc, ids)` can be called before or after the swap, with both parts.

## Depends on other streams

- **Board identity** compares with `deviceForDesign`, which is still stream I's stub and returns null. Until it lands
  the board check says "Not checked" with the reason. The comparison itself is tested with the function replaced.
- The install listener runs when stream I emits `install:succeeded`; the test calls the listener directly.

## Not done

- No header-position table: owner decision 13 leaves it out of V1.
- `h-01` is open: three assertions in `tests/v1/foundation/firmwareHooks.test.ts`.

## Open: needs hardware or the owner

- A real assembly followed from a 412 px phone, best by a second builder.
- `check.run` on a real bot, and whether opening the port restarts the board, on each of its two USB connectors.
- Orientation, wire colours, and what is seen, heard and moved.
- Owner decisions 12 and 13.
