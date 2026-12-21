# Automatic Placement, Approved Parts and USB-C Power Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The platform places every part inside each body by zones and rules, grows the body evenly only when needed, refuses combinations that break pin, power or space limits with a plain reason, and powers the bot properly from a 5V 3A USB-C adapter through a power-sharing part.

**Architecture:**
- **Data:** the catalogue gains placement, power and approval data per part, and each body style declares named zones.
- **Placer:** a pure placer (`src/geometry/placer.ts`) and a pure growth search (`src/geometry/fit.ts`) replace the hand-written `layout` and `minimums` for new designs.
- **Built designs:** they keep the old layout through a stored `layout: "legacy"` field.
- **App:** the UI, the chat edits, the guide and the CAD build all go through the new functions.

**Tech Stack:** Next 16 static export, React 19, TypeScript, zod 4, replicad, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-poiara-auto-placement-design.md`, including its section "Calls made after the builder check".

## Global Constraints

**Branch and repo rules:**
- Branch `feat/auto-placement`, from `feat/chat-workspace`.
- Never push or merge.
- No person or client names, and no Co-Authored-By or "Generated with Claude" lines.
- Never run `npm install` with scripts.

**The adapter:** 5V 3A USB-C.
- Power limit: 2400 mA, which is 80% of 3000.
- Budget = sum of typical draw of all parts (board and Wi-Fi included) + the single largest (peak − typical).

**Growth:**
- One uniform factor *s* on width, depth, height and headHeight. *s* ≥ 1.0, in steps of 0.02, capped at 1.6.
- Fixed in mm: cornerRadius, wall thickness, neck, hinge, servo cradle, pivot offset below the head, back-plate bosses.
- Never shrink automatically.

**"Fits"** means `checkFit(...) === []`, including the screen window, the Pod corner check and the nod sweep.

**Built designs never change:**
- `layout: "legacy"` designs use the old hand-written layout and minimums, untouched.
- `layout` is set once and never changes.

**Placement:**
- Deterministic: the same input gives the same output.
- Every mount prints upright without supports.
- The placer only receives approved parts.

**Copy (verbatim; `{…}` are filled in):**
- Pin refusal: "This needs {n} more pins than the board has free."
- Power refusal: "This draws more than a 3A adapter can give."
- Too-big refusal: "{part name} doesn't fit, even at the largest size."
- Growth note: "Body grew {pct}% to fit {part name}" (pct is a whole number, ≥ 1)
- Fit-warning button: "Grow to fit"
- Adapter line on the parts list: "USB-C power adapter, 5V 3A — you may already have one"

**Performance:** under 50 ms per `fitScale` call on the default Classic with every allowed feature.

**Worker bundle guard:** `tests/worker/bundle.test.ts` stays green. The geometry, catalog and derive code never import the store or `src/ui`.

## Review Focus

1. **A built design is reopened and edited by hand.** Parts, placements and size stay exactly as they were, with layout "legacy" kept. Pinned in Task 4.
2. **Each default body with every feature it allows fits** (`checkFit === []`), and its size is within 10% of today's defaults. Pinned in Task 4.
3. **Turning on a feature that runs out of pins or power is refused** with the exact copy, and the design is unchanged. Pinned in Task 5.
4. **A hand-set body smaller than the default that still fits is left alone.** No automatic grow or shrink on load or on an unrelated edit. Pinned in Task 4.
5. **A slider drag stays fast:** `fitScale` takes under 50 ms on the full Classic. Pinned in Task 4.

---

### Task 1: Approved parts — placement and power data

**Files:**
- Modify:
  - `src/catalog/parts.ts`: the `Part` type and every part.
  - `src/derive/selectParts.ts`: only approved parts.
- Test: `tests/catalog/parts.test.ts`, `tests/derive/selectParts.test.ts`

**Interfaces:**
- Produces:
  - `type ZoneName = "head-front" | "head-inside" | "floor" | "left-wall" | "right-wall" | "back-wall" | "front-window"`
  - `type PlacementRule = { zones: ZoneName[]; facing: "out" | "up" | "inside"; clearance: number; opening: boolean; priority: number }`
    - Priority: lower is placed first. Board 0, screen 10, servo 20, power hub 30, amp and speaker 40, mic 50, button 60, buzzer 70.
  - `type PowerSpec = { rail: "5V" | "3V3"; typicalMa: number; peakMa: number }`
  - `Part` gains `approved: boolean`, `placement?: PlacementRule` and `power?: PowerSpec`.
    - Approved parts must have both `placement` and `power`, except the consumable adapter (Task 2).
    - Figures come from datasheets; each one is cited in the part's doc comment.
  - `oled-1.3-sh1106` and `ips-1.69-st7789` have `approved: false`.

- [ ] **Step 1: Write the failing tests.**
  - Every part `selectParts` can return, for every feature on every style, has `approved === true`, a `placement` with at least one zone, and `power` with `peakMa >= typicalMa > 0`.
  - The two legacy screens have `approved === false`.
  - The board's `placement.zones` is `["floor"]` and its priority is 0.
  - The 2.4" screen uses `head-front` on nodders and `front-window` on the Pod. Use two zones in its list; the style's zones decide which exists.
  - `selectParts` never returns an unapproved part.
- [ ] **Step 2: Run** `npx vitest run tests/catalog tests/derive`. Expected: FAIL.
- [ ] **Step 3: Implement** the fields and the data, and filter `selectParts` to approved parts. Keep current selection results identical, since all current picks are approved.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(parts): approved parts carry placement and power data`.

### Task 2: Power hub, the adapter, and pin and power budgets

**Files:**
- Create: `src/derive/budgets.ts`
- Modify:
  - `src/model/ids.ts`, `src/catalog/parts.ts`: two new parts.
  - `src/derive/selectParts.ts`: always add the hub and the adapter.
  - `src/derive/assignPins.ts`: power and ground go to the hub; add a non-throwing check.
- Test: `tests/derive/budgets.test.ts`, `tests/derive/assignPins.test.ts`

**Interfaces:**
- Consumes: `PowerSpec` (Task 1).
- Produces:
  - **New part `power-hub`:** an off-the-shelf, solder-free 5V, 3V3 and GND distribution part rated at least 3A. The implementer picks it.
    - Doc comment: datasheet, rating, store words, and whether its 5V input comes from the board's 5V pin or straight from the USB-C input, decided from the board's datasheet current limit.
    - `approved: true`; placement floor, priority 30; power typical 0, peak 0.
    - Its pins: `5V_IN`, `3V3_IN`, `GND_IN`.
  - **New part `adapter-usbc-5v3a`:** category `"consumable"`, `approved: true`, no `placement`.
    - Name "USB-C power adapter, 5V 3A".
    - The parts list shows the adapter copy from Global Constraints.
  - **`assignPins` routing:**
    - Every part's VCC and GND go to boardPin `"HUB-5V"`, `"HUB-3V3"` or `"HUB-GND"`.
    - The hub's own inputs go to board `"5V"`, `"3V3"` and `"GND"`.
    - No board power or ground pin is used by more than one wire.
  - `pinBudget(parts): { needed: number; free: number; short: number }`: signal pins only. `short = max(0, needed - free)`.
  - `powerBudget(parts): { typicalMa: number; peakMa: number; budgetMa: 2400; ok: boolean }`
    - `peakMa = sum(typical) + max(peak - typical)`.
    - `ok = peakMa <= 2400`.
  - `budgetIssues(parts): string[]`: zero or more refusal strings, verbatim from Global Constraints.

- [ ] **Step 1: Write the failing tests.**
  - A default Classic with every allowed feature has `powerBudget(...).ok === true`, and `pinBudget(...).short === 0`.
  - A synthetic parts list with three extra 650 mA-peak servos gives `ok === false`. `budgetIssues` contains "This draws more than a 3A adapter can give."
  - A synthetic list needing 4 more signal pins than the pool gives `short === 4`, and the message "This needs 4 more pins than the board has free."
  - `assignPins` on the full Classic: each of board `5V`, `3V3` and `GND` appears exactly once, and every other part's power pins go to `HUB-*`.
  - `selectParts` includes `power-hub` and `adapter-usbc-5v3a` for any non-empty feature set.
- [ ] **Step 2: Run** `npx vitest run tests/derive`. Expected: FAIL.
- [ ] **Step 3: Implement.** Update any existing assertions about `5V`, `3V3` and `GND` board pins in the wiring, settings and guide tests that change only because of the hub; keep everything else live. The firmware settings don't involve power pins, so check they're unchanged.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(power): a power hub, a 5V 3A adapter, and pin and power budgets`.

### Task 3: Zones and the placer

**Files:**
- Create: `src/geometry/placer.ts`
- Modify:
  - `src/geometry/styles/common.ts`: `StyleDef` gains `zones(p: ShellParams): Zone[]`.
  - `src/geometry/styles/index.ts`, `src/geometry/styles/pod.ts`: zone definitions.
- Test: `tests/geometry/placer.test.ts`

**Interfaces:**
- Consumes: `PlacementRule` and `ZoneName` (Task 1); `screenWindow` and `headScreenWindow` (existing).
- Produces:
  - `type Zone = { name: ZoneName; piece: PieceName; box: AABB; outward: "front" | "back" | "left" | "right" | "up" | "down" | null; fill: "x+" | "x-" | "y+" | "y-" | "z+" }`
  - `placeParts(styleId, parts, params): { placements: Placement[]; unplaced: PartId[] }`. It is pure and deterministic.
    - Parts are placed in rule priority order, each in its first listed zone that the style has and that has room.
    - Placement is corner-first along the zone's `fill` direction, keeping `clearance` from walls and from other parts.
    - The screen part is placed exactly where `headScreenWindow`/`screenWindow` puts its board, not by fill.
    - The servo is placed at today's nod-axis position, which is fixed by the mechanism, not by fill.
    - The board is pinned with its USB end against the back wall.
    - Parts with `opening: true` get `faceCutouts` on their zone's `outward` face.
    - Parts with no `placement` (the adapter) are skipped and not reported as unplaced.

- [ ] **Step 1: Write the failing tests.**
  - For each style's defaults and every allowed feature:
    - `unplaced` is empty;
    - no two placements in the same piece overlap, keeping clearance;
    - every box lies inside its zone box and inside the piece box.
  - Same input twice gives `toEqual` outputs (determinism).
  - The board box touches the back wall, within 1 mm of `hd - W - C`.
  - The screen board's centre equals today's `headScreenWindow` board centre.
  - The speaker is placed in a zone with `outward !== null`, and its cutout face equals that zone's `outward`.
  - Shrinking width to 40 on a Classic with voice leaves the voice parts in `unplaced`.
- [ ] **Step 2: Run** `npx vitest run tests/geometry/placer.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Write zone boxes as functions of `ShellParams` so they scale. Each zone keeps today's hand-written spot inside it, so the default results land near today's.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS. `STYLES[id].layout` is not yet switched.
- [ ] **Step 5: Commit** `feat(geometry): zones and a placer that puts every part`.

### Task 4: Fitting, even growth, and the legacy layout

**Files:**
- Create: `src/geometry/fit.ts`
- Modify:
  - `src/model/project.ts`: optional `layout`.
  - `src/geometry/styles/index.ts`, `src/geometry/styles/pod.ts`: rename today's `layout` and `minimums` to `legacyLayout` and `legacyMinimums`, used for legacy designs.
  - `src/geometry/checks.ts`, `src/geometry/build.ts`, `src/geometry/buildPod.ts`: choose the layout by `layout`.
  - `src/model/store.ts`: set `layout` once where designs load and are created.
- Test: `tests/geometry/fit.test.ts`, `tests/model/layoutField.test.ts`, existing geometry tests

**Interfaces:**
- Consumes: `placeParts` (Task 3), `budgetIssues` (Task 2), `isBuilt`.
- Produces:
  - `ProjectDoc.layout?: "legacy" | "zones"`. A missing value is read as "zones" for unbuilt designs.
  - `layoutOf(doc): "legacy" | "zones"`.
  - `fits(styleId, parts, params, layout): boolean`, meaning `checkFit === []` for that layout.
  - `fitScale(styleId, parts, params): { scale: number; params: ShellParams; grownFor: PartId | null; issues: FitIssue[] }`
    - The smallest *s* ≥ 1.0 (step 0.02, cap 1.6) at which `params` scaled on width, depth, height and headHeight fits.
    - `scale` is 1 when it already fits.
    - `grownFor` is the first part unplaced at *s* = 1.
    - `issues` holds the too-big issue (copy from Global Constraints) when nothing fits by 1.6.
  - `sliderMin(styleId, parts, params, key): number`: the smallest value of that one size that still fits, others held, to 0.5 mm.
  - `checkFit` and the CAD builds use `placeParts` for "zones" designs and `legacyLayout`/`legacyMinimums` for "legacy" ones.
  - **Store:** when a design is loaded or created without `layout`, set `layout = isBuilt(doc) ? "legacy" : "zones"` once. That happens in `prepare` for loads and in `newDesign`/`reset`. Never change it afterwards.

- [ ] **Step 1: Write the failing tests.**
  - **Review Focus 2:**
    - Each style's defaults with every allowed feature: `fitScale(...).scale` between 1.0 and 1.10, and the result fits.
    - Each default size is within 10% of today's `STYLES[id].defaults`.
    - If a default needs more than 1.10, update that style's `defaults` to the fitted values and record it in the report.
  - Growth is uniform: `params.width / old.width` equals `params.height / old.height` within 0.001. cornerRadius is unchanged. Neck and hinge boxes are unchanged in mm.
  - **Review Focus 4:**
    - A Classic at width 70 that fits (fewest features) has `scale === 1` and identical params.
    - Loading such a design leaves params untouched.
  - **Review Focus 1:**
    - A built OLED design (`guide.completed` includes "flash") loads with `layout: "legacy"`.
    - After `set({ shell: ...same params })` and un-ticking "flash", `layout` is still "legacy", and its placements equal `legacyLayout`'s.
  - Too big: a synthetic part list that can't fit at 1.6 gives one issue with the too-big copy naming the part.
  - **Review Focus 5:** `fitScale` on the full Classic runs in under 50 ms (median of 5 runs).
  - `sliderMin(width)` for the full Classic is ≤ the fitted width, and the design fits at it.
- [ ] **Step 2: Run** `npx vitest run tests/geometry tests/model`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep `minimums` exported for legacy callers, routing by layout. Update geometry tests that asserted hand-written positions for unbuilt designs to the placer's results, keeping their intent: no overlaps, window position, neck clearances.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS. The bundle guard is green.
- [ ] **Step 5: Commit** `feat(geometry): bodies grow evenly to fit; built designs keep their layout`.

### Task 5: Growth and refusals in the app and the chat

**Files:**
- Modify:
  - `src/derive/design.ts`, `src/ui/steps/apply.ts`, `src/chat/edits.ts`: grow after feature or body changes, and refuse over-budget changes.
  - `src/ui/steps/Shape.tsx` and `src/ui/workspace/AdjustDrawer.tsx`: slider minimums from `sliderMin`, and the "Grow to fit" button on the fit warning.
  - `src/ui/steps/Features.tsx`: show the refusal next to the feature.
- Test: `tests/chat/edits.test.ts`, `tests/ui/apply.test.ts`, `tests/e2e/workspace.spec.ts`

**Interfaces:**
- Consumes: `fitScale`, `sliderMin` (Task 4); `budgetIssues` (Task 2).
- Produces:
  - **`deriveFor` and `restyle`:** run `budgetIssues` on the new parts.
    - If there are any, return the design unchanged plus the issues.
    - Otherwise, for a "zones" design, apply `fitScale`. When `scale > 1`, return the new params and a note "Body grew {pct}% to fit {part name}".
  - **`applyEdits`:**
    - A refused `set_features` adds the refusal string as a note and changes nothing.
    - A growth adds the growth note.
    - Both count in `needsConfirm`/no-op logic as before.
  - **Manual checkbox in Features/Adjust:** a refusal shows inline under the checkbox and the box doesn't tick. A growth shows the growth note under the body picker for 5 s.
  - **Fit warning:** for "zones" designs, a "Grow to fit" button applies `fitScale` as one undoable change.

- [ ] **Step 1: Write the failing tests.**
  - **Review Focus 3:**
    - Unit: a synthetic over-budget `set_features` leaves the doc deep-equal and returns the power refusal note.
    - e2e: seed a design one pin short, tick the feature; the refusal copy is shown and the checkbox stays unticked.
  - Unit: adding voice to a small Classic grows it uniformly, and the note matches `/^Body grew \d+% to fit /`.
  - e2e: chat "add a speaker" on a small Classic shows a growth note and Undo. Undo restores the old size.
  - e2e: a fit warning on a "zones" design shows "Grow to fit"; clicking it clears the warning.
  - Built ("legacy") designs never auto-grow: a unit test.
- [ ] **Step 2: Run** the unit tests, then `npm run build && npx playwright test -c .superpowers/pw.config.ts tests/e2e/workspace.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and the full static e2e. Expected: PASS.
- [ ] **Step 5: Commit** `feat(make): bodies grow to fit new features; impossible combinations are refused`.

### Task 6: Parts list, wiring and guide for power

**Files:**
- Modify: `src/ui/steps/Parts.tsx`, `src/ui/steps/Wire.tsx` (and its wiring SVG source), `src/guide/steps.ts`, `src/guide/troubleshoot.ts`
- Test: `tests/guide/steps.test.ts`, `tests/ui/*` as present, `tests/e2e/flow.spec.ts`

**Interfaces:**
- Consumes: `powerBudget` (Task 2); the hub routing (`HUB-*` board pins).

- [ ] **Step 1: Write the failing tests.**
  - The Parts step lists the adapter line (copy from Global Constraints) and a line "Draws about {typical} mA, up to {peak} mA" from `powerBudget`.
  - The guide has a step `id: "power"` before the first wire step: mount the hub and connect its inputs to the board's 5V, 3V3 and GND.
  - Every later wire step routes power and ground to the hub.
  - Troubleshooting has: "The bot restarts when it nods or speaks: use the 5V 3A adapter, not a laptop port."
  - The wiring diagram draws the hub and has no two wires on one board power pin.
- [ ] **Step 2: Run** `npx vitest run tests/guide tests/ui`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and the full static e2e. Expected: PASS.
- [ ] **Step 5: Commit** `feat(guide): power through the hub from a 5V 3A adapter`.

### Task 7: Landing meshes and the whole-branch check

- [ ] **Step 1:** Run `npm run landing:meshes` and regenerate the fallback still. The mesh drift test must pass.
- [ ] **Step 2:** Run `npx vitest run`, `npx tsc --noEmit`, `cd worker && npx tsc --noEmit`, `npm run firmware:build`, `npm run build`, `npx tsx scripts/check-asset-sizes.ts` and the full static e2e. Expected: all green.
- [ ] **Step 3:** In the browser pane, check:
  - each body with every feature;
  - a small Classic gaining a speaker by chat (it grows, and Undo restores it);
  - a refused combination;
  - a built design opened untouched.

  Take a screenshot of each body.
- [ ] **Step 4:** Commit any regenerated assets, then hand off to the final review.
