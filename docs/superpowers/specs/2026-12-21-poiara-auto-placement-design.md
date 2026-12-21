# Automatic placement, approved parts and USB-C power — design

Date: 2026-12-21. Status: draft for owner approval.
Project 1 of 3. Project 2 adds new parts; project 3 is a live "test your bot" panel. Both build on this one.

## Intent

Today every part has a hand-written spot in each body's layout code (`STYLES[id].layout`):
- the board on the floor;
- the servo by the neck;
- the buzzer front-left;
- the screen in the head;
- the speaker on the right wall.

When parts don't fit, a fit warning appears and the person drags size sliders.

The owner wants the platform to:
- decide where every part sits;
- grow the body by itself, keeping its look and staying as small as that look allows;
- refuse combinations that can't work, and say why.

Power was flagged in the electronics review and then deferred. It belongs here too: today the bot runs on "USB power" with no named supply, and two 5V parts share one board pin.

## Goals

1. **Approved parts list.** Only parts that are fully supported can be in a design: placement rules, wiring, firmware, a guide step, and a power and pin cost.
2. **Automatic placement.** Each body is divided into named zones. Each approved part declares where it may go. The platform places every part with no hand-written per-part layout code.
3. **Even growth.** If the parts don't fit, the whole body grows by one uniform scale: the smallest one that fits everything. It keeps the body's proportions and look.
4. **Budgets checked up front.** A combination is refused, with a plain reason, when it is:
   - **short of pins:** "This needs 3 more pins than the board has free.";
   - **over the power budget:** "This draws more than a 3A adapter can give.";
   - **too big:** it can't fit even at the largest size.
5. **USB-C power, done properly.**
   - The parts list and guide name a 5V 3A USB-C adapter.
   - A small power-sharing part feeds 5V and GND to every part that needs them, so no two parts share one board pin.
   - The guide wires it.
6. **Hand edits still work.** Sliders stay. After a hand edit, the fit checks run as today. Sliders don't shrink the body below what fits.

## Non-goals

- New sensors or other new parts. That is project 2; the temperature sensor is parked.
- Battery power. The bot is USB-C only for now.
- The live test panel. That is project 3.
- A general packing search, or AI-placed geometry.
- New body styles.

## Anti-goals (a failure even if it works)

- **A built bot's parts move.** Built designs (`isBuilt`) keep their existing layout and size, like the legacy neck in the screen work. A reprinted piece must still mate.
- **Growth changes the look.** No stretching one axis only; the body scales evenly.
- **Bodies that need supports to print.** Every zone and mount must still print upright without supports.
- **A combination silently drops a part.** If something can't be done, the person is told why.
- **The AI decides geometry.** The chat can still only turn features on and off; placement is our code.

## Approaches considered

- **A. Zones and rules — chosen by the owner.**
  - Each body has named zones; each approved part has placement rules. A deterministic placer fills the zones, and the body grows evenly when needed.
  - Predictable, testable and printable. Today's hand-written spots become the first rule set.
  - Cost: each part needs its rules written once. The approved list requires that anyway.
- **B. General packing search.** Most flexible, but results are unpredictable, can be hard to wire or print, and are slow in the browser.
- **C. AI placement.** Non-deterministic and costs money. It breaks the principle that the AI writes data, never geometry.

## The design

### Approved parts list

The catalogue (`src/catalog/parts.ts`) gains, for every part that can appear in a new design:

| Field | Meaning |
|---|---|
| `approved: true` | Only approved parts are selectable for new designs. Legacy parts (the OLED, the 1.69") stay for built designs only. |
| `placement` | Zone preferences, in order; facing (out through a wall, up, or inside); minimum clearance; and whether it needs an opening in the wall (screen, speaker, USB-C). |
| `power` | Typical and peak current in mA, and supply rail (5V or 3V3). |
| `pins` | Already implied by the part's pin list. The budget uses `assignPins`. |

Parts with no rules, or not approved, can't be chosen. Feature → part selection (`selectParts`) only returns approved parts.

### Zones

Each body style declares named zones as boxes relative to its size parameters, so they scale with it:
- **Classic and Retro TV:** head front (screen), head inside (button), body floor (board, power-sharing part), body left wall, body right wall, body back wall (USB-C opening), neck channel (wires only).
- **Pod:** front window (screen), floor, left wall, right wall, back.

Each zone records which way out it faces, for parts that need an opening.

### The placer

`placeParts(styleId, parts, params) → { placements, scale, issues }` is a pure function. The UI, the CAD build, the guide and the 3D view all use it.

1. **Budgets.**
   - Pins: from `assignPins`.
   - Power: see call 7 below (typical sum plus the largest peak, within 2400 mA).
   - If either fails, return issues before placing anything.
2. **Place.** Parts are placed in priority order: board first, then screen, servo, power-sharing part, speaker and amp, microphone, button, buzzer. Each goes in the first preferred zone with room, respecting clearance and facing. Placement inside a zone is deterministic: corner-first along the zone's fill direction.
3. **Grow.** If any part can't be placed, find the smallest uniform scale ≥ 1.0 (step 0.02, up to a cap of 1.6) at which all parts fit. The scale applies to width, depth, height and head height together. Corner radius and wall thickness stay fixed.
4. **Fail.** If nothing up to the cap fits, return a "too-big" issue naming the part that didn't fit.

The result feeds the existing `checkFit`. A design built by the placer must give `checkFit === []`.

### How it fits with today's code

- `STYLES[id].layout` becomes a thin call to `placeParts` with that style's zones.
- `minimums` is computed by the placer (the scale at which everything fits), not by per-part formulas.
- `screenWindow`, the neck (`neckFor`) and the Pod corner check stay. The screen zone is the head front, and the window still follows the part's visible area.
- **Built designs:** a design that `isBuilt` keeps the hand-written layout. That code stays as `legacyLayout`, chosen when a built design is loaded, the same way the legacy neck is chosen. New and unbuilt designs use the placer.
- **Default designs:** the defaults for each body should come out at or near today's sizes and positions, so the bodies look the same. The landing meshes are regenerated.

### Power

- **Adapter:**
  - The parts list gains a "USB-C power adapter, 5V 3A" line. It's marked "you may already have one", with a search link like the other parts.
  - The guide's first power step tells people not to use a laptop port.
- **Power-sharing part:**
  - An off-the-shelf, solder-free 5V and GND distribution part. Every 5V part (servo, amp) and every GND wire connects to it.
  - It's fed from the board's 5V pin, or straight from the USB-C input if the board's own 5V pin can't carry the peak current. The builder confirms which from the board's datasheet; see "Left to the builder".
  - It's placed by the placer on the body floor.
- **Wiring and pins:** `assignPins` routes 5V and GND to the power-sharing part instead of individual board pins. The guide gets a "power" wiring step.
- **Budget:** the parts list shows the bot's total typical and peak draw.

### UI

- The Adjust drawer's sliders stay. Their minimum is the placer's fitted size, so people can't shrink the body below what fits.
- When features change, whether from a checkbox or the chat, the body regrows automatically if needed. A change note says so, for example "Body grew 8% to fit the speaker".
- A refused combination shows its reason where the feature was turned on: a checkbox note in Adjust, or the chat reply.

## Calls made after the builder check (designer's calls)

1. **The nod mechanism stays fixed size.** The neck block, hinge post, servo cradle, pivot offset below the head and back-plate bosses keep their millimetre sizes; the head and body grow around them. `neckFor`, the hinge and printed-piece mating are unchanged.
2. **Growth is relative to the design's own sizes, and only ever grows.**
   - Let *s* be the smallest uniform factor ≥ 1.0 at which the design's current width, depth, height and head height fit everything.
   - If the current sizes already fit, nothing changes. Bodies are never shrunk automatically, and a hand-set size below the style default is fine if it fits.
   - Each slider's minimum is the smallest value of that one size that still fits, with the other sizes held as they are.
3. **Sizes stay stored in millimetres.**
   - Growth writes new `shell.params` values in one change, which gets its own change note and Undo. There is no separate scale field.
   - When an unbuilt saved design is loaded, nothing happens to it. If it doesn't fit under the new rules, the fit warning shows a "Grow to fit" button. The design is never silently resized on load.
4. **Layout choice is stored, not guessed.**
   - Each design records `layout: "legacy" | "zones"`. It is set once, on load or creation: "legacy" when the design `isBuilt` at that moment, otherwise "zones".
   - The field never changes afterwards, so ticking or un-ticking guide steps can't move parts.
   - The placer only ever receives approved parts. Legacy parts (OLED, 1.69") only appear in "legacy" designs, because unbuilt old-screen designs are already moved to the 2.4" by the screen upgrade on load.
5. **The power-sharing part covers 5V, 3V3 and GND.** No two parts share any board pin for power or ground. The board's 3V3 pin feeds only the 3V3 rail. Owner decision (2026-12-21): the default bodies may grow, evenly, by whatever it takes to fit the hub (expected around 20–25% on the nodders). The new defaults are the smallest even growth of today's defaults that places every part.
6. **The pin budget counts signal pins only.** `assignPins` gains a non-throwing check that returns how many more signal pins are needed. Power and ground go through the power-sharing part and don't count.
7. **The power budget is realistic, not worst-case.**
   - Budget = sum of each part's typical draw + the single largest peak above typical (peaks don't coincide), counting the board and Wi-Fi.
   - Limit: 80% of the adapter's rating.
   - **Adapter: 5V 3A USB-C** (common and cheap), so the limit is 2400 mA. This changes the earlier "at least 2A"; the owner should confirm.
8. **The screen and style rules are constraints in the fit test.** `headScreenWindow` (window on the flat of the front, recess, rails), the Pod corner check and `checkFit` all run inside the scale search. "Fits" means `checkFit === []`.
9. **Openings belong to zones.** A part that needs an opening (screen, speaker, USB-C) gets it from the wall of the zone it's placed in. The board is pinned to the floor zone, with its USB end against the back wall's opening.
10. **The Pod uses the same uniform growth.** Its corner check is part of the fit test.

## Constraints

- Everything prints upright without supports, as today.
- Deterministic: the same parts and parameters always give the same placement.
- Runs in the browser and stays fast enough for slider drags (target under 50 ms per placement).
- The Worker bundle guard stays. The placer is pure, with no store or UI imports.
- Built designs never change.

## Left to the builder

- Exact zone boxes per body, provided today's default bodies keep their look.
- Each part's `placement` rules, power figures (from datasheets) and clearances.
- The specific power-sharing part. It must be off-the-shelf, solder-free, rated for at least 3A, and have searchable store words.
- The search strategy inside a zone (corner-first is the default), and the growth search (step and cap above, unless measured too slow).
- How the "body grew" note is worded.
