# Bigger Screen on Every Body Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every body (Classic, Retro TV, Pod) uses one 2.4" 320×240 IPS colour screen, end to end: parts, pins, body geometry, firmware, face, guide, landing page. Bots already built keep working.

**Architecture:** One new catalog part `ips-2.4-st7789`.
- **Parts:** the body's `display` picks it for all three styles.
- **Firmware:** the existing colour-screen path (`mod_tft.h`, LovyanGFX) gains a 320×240 landscape panel, selected by settings `display: "ips-2.4"`.
- **Saved designs:** loaded through a one-time upgrade. Designs never built are moved to the new screen; built ones are left alone.

**Tech Stack:** Next 16 static export, React 19, TypeScript, zod, replicad, three/R3F, Arduino ESP32 core 4.0.0, LovyanGFX, U8g2, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-20-poiara-big-screen-design.md`

## Global Constraints

**Branch:**
- Branch `feat/big-screen`, from `main` at `76909eb` or later.
- Never push or merge; the owner approves both.
- No person or client names, and no Co-Authored-By or "Generated with Claude" lines.

**The new part:**
- Part id `ips-2.4-st7789`.
- Name `2.4" IPS colour screen (ST7789, 320×240)`.
- Category `display`, voltage 3.3.
- Pins VCC, GND, SCL, SDA, RES, DC, CS, BLK.
- Store search words:
  - `search`: "2.4 inch IPS LCD ST7789 240x320 SPI".
  - `aliSearch`: "2.4 inch IPS ST7789 240x320".
- Board GPIOs (same as the Pod's screen today): SCL GPIO12, SDA GPIO11, CS GPIO10, DC GPIO13, RES GPIO14, BLK GPIO21.

**Settings:**
- The new value is `display: "ips-2.4"`.
- The settings format stays version 1.
- `"oled-1.3"` and `"ips-1.69"` images still parse and still drive their screens.

**SPI speed:** the 2.4" screen's write clock is 24 MHz. The 1.69" path keeps its 40 MHz.

**Copy:**
- Parts step notice: "Updated to the bigger 2.4-inch screen."
- Pin warning: "Screens from different sellers put these pins in a different order. Match the printed labels, not the positions. BL, BLK and LED all mean the backlight."

**Built designs are never changed.** A design counts as built if either:
- it has `installedAt` (new field, set when an install from the app succeeds); or
- its `guide.completed` includes `"test"`.

**Head sizing:** shrink the default corner radius first, then grow width, height and depth to the new minimums.

**Schema:** new `ProjectDoc` fields are optional, so older saved and synced designs still parse.

## Review Focus

1. **A built OLED design is reopened and reinstalled.** Parts, pins and settings stay OLED; nothing is upgraded. Pinned in Task 7.
2. **An unbuilt Classic saved with corner radius 12 and width 80 is upgraded.** It ends with no fit issues (`checkFit` returns `[]`), not an impossible body. Pinned in Task 7.
3. **A settings image from an older bot** (`"oled-1.3"`, `"ips-1.69"`, or no `display` with I²C pins) still parses to the same screen in the firmware host test. Pinned in Task 2.
4. **The neck channel is widened for about 10 wires.** It must stay inside the neck block and clear of the servo horn pocket and the hinge pin hole. Pinned in Task 4.
5. **A module whose visible area isn't centred on its board.** The window follows the visible-area offset, not the board centre. Pinned in Task 4.

---

### Task 1: The 2.4" screen part, chosen by every body

**Files:**
- Modify: `src/model/ids.ts`, `src/catalog/parts.ts`, `src/catalog/features.ts`, `src/derive/selectParts.ts`, `src/derive/assignPins.ts`, `src/geometry/styles/index.ts` (`NODDER.display`), `src/geometry/styles/pod.ts` (`podStyle.display`)
- Test: `tests/catalog/parts.test.ts`, `tests/derive/selectParts.test.ts`, `tests/derive/assignPins.test.ts`

**Interfaces:**
- Produces:
  - `PartId` includes `"ips-2.4-st7789"`.
  - `getPart("ips-2.4-st7789").extra` holds the screen geometry, read by Task 4:
    - `{ visW, visH, visOffX, visOffY, pinSide }`, in mm.
    - `visOffX` and `visOffY` give the visible area's centre relative to the board's centre, in landscape.
    - `pinSide` is -1 when the header is on the left, +1 on the right.
  - Every style's `display` is `"ips-2.4-st7789"`.
  - Features list their screen need as `"ips-2.4-st7789"`; `selectParts` still swaps it for `style.display`.

- [ ] **Step 1: Confirm the module numbers.** Pick one real 2.4" IPS ST7789 240×320 SPI module listing or datasheet, with no touch panel or SD slot. Record:
  - board outline, which goes in `size`;
  - visible area and its offset;
  - header side;
  - thickness including the glass.

  **Nominal values if no datasheet can be read:** board 70 × 43 × 4.6 mm, visible area 48.96 × 36.72 mm centred, header on the left.

  Put the source in the part's doc comment, as the other parts do. **Price:** the listing's US price, or $10 nominal.
- [ ] **Step 2: Write the failing tests.**

```ts
// parts.test.ts
it("has the 2.4-inch screen with SPI pins and a landscape visible area", () => {
  const p = getPart("ips-2.4-st7789");
  expect(p.category).toBe("display");
  expect(p.voltage).toBe(3.3);
  expect(p.pins.map((x) => x.name)).toEqual(["VCC", "GND", "SCL", "SDA", "RES", "DC", "CS", "BLK"]);
  expect(p.extra!.visW).toBeGreaterThanOrEqual(48);
  expect(p.extra!.visH).toBeGreaterThanOrEqual(36);
  expect(p.size[0]).toBeGreaterThan(p.size[1]); // landscape
});
// selectParts.test.ts
it.each(["rounded-cube", "retro-tv", "pod"] as const)("%s gets the 2.4-inch screen for a face", (style) => {
  const ids = selectParts(["face"], style).map((l) => l.partId);
  expect(ids).toContain("ips-2.4-st7789");
  expect(ids).not.toContain("oled-1.3-sh1106");
  expect(ids).not.toContain("ips-1.69-st7789");
});
// assignPins.test.ts
it("wires the 2.4-inch screen to the fixed SPI pins", () => {
  const pins = assignPins(selectParts(["face"], "rounded-cube"));
  const at = (pin: string) => pins.find((p) => p.partId === "ips-2.4-st7789" && p.partPin === pin)?.boardPin;
  expect([at("SCL"), at("SDA"), at("CS"), at("DC"), at("RES"), at("BLK")]).toEqual(["GPIO12", "GPIO11", "GPIO10", "GPIO13", "GPIO14", "GPIO21"]);
  expect(at("VCC")).toBe("3V3");
});
```

Adjust `partPin`/`boardPin` to the real `PinAssignment` field names. Then update existing assertions that expect the OLED or 1.69" in a fresh selection.
- [ ] **Step 3: Run** `npx vitest run tests/catalog tests/derive`. Expected: FAIL, because the part is unknown.
- [ ] **Step 4: Implement.**
  - Add the id and the part.
  - The doc comment says BLK must be a switched backlight input, and if it isn't, BLK goes to 3V3.
  - Change `NODDER.display` and the Pod's `display` to the new id.
  - Features' `needs` name `"ips-2.4-st7789"`, and the `selectParts` swap tests against it.
  - Add the six `PREFERRED` pins.
  - The OLED and 1.69" parts stay in the catalog.
- [ ] **Step 5: Run** `npx vitest run`. Expected: PASS. Geometry and guide tests that assumed the OLED may now fail. Mark exactly those with `it.todo` and a comment naming Task 4 or Task 6, which remove the todos.
- [ ] **Step 6: Commit** `feat(parts): one 2.4-inch colour screen for every body`.

### Task 2: Settings `display: "ips-2.4"` in the app and firmware

**Files:**
- Modify: `src/firmware/settings.ts`, `firmware/poiara/settings_core.h`
- Test: `tests/firmware/settings.test.ts`, `tests/firmware/host/settings_host.cpp`

**Interfaces:**
- Produces:
  - `DisplayKind = "oled-1.3" | "ips-1.69" | "ips-2.4"`.
  - Firmware `Display` enum gains `D_IPS24`.
  - The start-up line for it is `2.4in display on GPIO<sck>/<mosi>/<cs>/<dc>/<rst>/<bl>`, so the log names the new screen. The 1.69" and OLED lines don't change.

- [ ] **Step 1: Write the failing tests.**
  - TS: `settingsFor` on a Classic with a face gives `display: "ips-2.4"` and `pins.tft` equal to `{ sck: 12, mosi: 11, cs: 10, dc: 13, rst: 14, bl: 21 }`.
  - TS: the summary and start-up line say `2.4in display on GPIO12/11/10/13/14/21`, and the firmware's line (host test) matches it byte for byte.
  - TS: decode(encode()) round-trips it.
  - Host C++: parsing `{"display":"ips-2.4",...}` gives `D_IPS24`, and emitting it writes `"ips-2.4"`.
  - Host C++, kept as regression cases: `"ips-1.69"` gives `D_IPS`, `"oled-1.3"` gives `D_OLED`, and no `display` with `sda >= 0` gives `D_OLED`.
- [ ] **Step 2: Run** `npx vitest run tests/firmware/settings.test.ts tests/firmware/universal.test.ts`. Expected: FAIL. The host test runs inside `universal.test.ts`.
- [ ] **Step 3: Implement.**
  - `settingsFor` checks `ips-2.4-st7789` before `ips-1.69-st7789`, and fills `tft` pins from the part it found.
  - `displayOf` handles the three kinds.
  - `settings_core.h` parses, emits and describes `D_IPS24`, using the existing tft pins.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(firmware): settings for the 2.4-inch screen`.

### Task 3: Firmware drives the 2.4" panel; colour faces glance

**Files:**
- Create: `firmware/poiara/face_core.h` (host-compilable: no Arduino includes)
- Modify: `firmware/poiara/mod_tft.h`, `firmware/poiara/mod_display.h`, `firmware/poiara/mod_face.h`
- Test: `tests/firmware/host/settings_host.cpp` (or a sibling `face_host.cpp` compiled the same way), `tests/firmware/universal.test.ts`

**Interfaces:**
- Consumes: `D_IPS24` from Task 2.
- Produces:
  - `TftScreen::begin(const TftPins&, bool big)`. With `big`, the screen is 320×240 landscape: `panel_width` 240, `panel_height` 320, `memory_width` 240, `memory_height` 320, offsets 0, `setRotation(1)`, `freq_write` 24000000. `w()` and `h()` return the active size, and the sprite matches it.
  - `int glance_offset(uint32_t now_ms, int screen_w)` in `face_core.h`. It returns the eye shift in pixels.

- [ ] **Step 1: Write the failing host test** for `glance_offset`:
  - 0 for most of each 7000 ms period.
  - ±`screen_w / 12` for 600 ms once per period, with the sign alternating each period.
  - Always 0 when `screen_w <= 128`, so the OLED never glances.
- [ ] **Step 2: Run** `npx vitest run tests/firmware/universal.test.ts`. Expected: FAIL, because `face_core.h` isn't found.
- [ ] **Step 3: Implement.**
  - `face_core.h`.
  - `mod_face.h` adds `glance_offset(millis(), s.w())` to both eyes' x positions.
  - `mod_tft.h` handles the big panel.
  - `mod_display.h` calls `begin(S.tft, S.display == D_IPS24)` for `D_IPS` and `D_IPS24`.
  - The face and clock already scale from `s.w()`. Check the clock's digits stay inside 240 px of height.
- [ ] **Step 4: Run** the host test plus the arduino-cli compile in `universal.test.ts`, with the toolchain from `scripts/setup-toolchain.sh`. Expected: PASS, and the app stays under its 3 MB slot.
- [ ] **Step 5: Commit** `feat(firmware): 320x240 landscape panel at 24 MHz; colour faces glance`.

### Task 4: Body geometry for the bigger screen

**Files:**
- Modify: `src/geometry/styles/index.ts` (layout, `minimums`, defaults, `NECK`), `src/geometry/build.ts` (head window, rails and ledge for the new part), `src/geometry/styles/pod.ts` (`SCREEN` from the part, window and minimums), `src/geometry/checks.ts` (if messages name the OLED)
- Test: `tests/geometry/layout.test.ts`, plus a build test if one covers the head window

**Interfaces:**
- Consumes: `getPart("ips-2.4-st7789").size` and `.extra`, from Task 1.
- Produces:
  - `minimums(styleId, parts)` includes the screen rule: `width ≥ boardW + 2·C + 2·max(cornerRadius, W)`. `cornerRadius` here is the default that applies when the minimum is computed.
  - `headHeight ≥ boardH + 2·W + 2·C + 6`.
  - Depth is enough for board, headers and a 14 mm Dupont plug behind it.
  - Classic and Retro TV defaults meet these with no fit issues. Classic's default `cornerRadius` drops (6 expected) before width grows.

- [ ] **Step 1: Write the failing tests.**

```ts
it.each(["rounded-cube", "retro-tv", "pod"] as const)("%s defaults fit the 2.4-inch screen with no issues", (id) => {
  const parts = selectParts(["face", "clock", "nod"], id); // nod is dropped for the pod
  expect(checkFit(parts, id, STYLES[id].defaults)).toEqual([]);
});
it("head window matches the screen's visible area and follows its offset", () => {
  // Use the screen placement plus the window rectangle the layout or build exposes; assert the window centre = placement centre + (visOffX, visOffY), size >= (visW, visH)
});
it("neck channel fits ten wires and stays inside the neck, clear of the horn pocket and pin hole", () => {
  expect(NECK.channelR).toBeGreaterThanOrEqual(4);
  // channel circle (channelX, channelY, channelR) inside |x| <= halfX - 1.2, |y| <= halfY - 1.2,
  // and >= 1 mm from the horn pocket (x <= -halfX + hornGap, |y| <= 3.75) and the pin hole (x >= 2, |y| <= holeD/2)
});
it("Classic stays at or under 90 mm wide", () => expect(STYLES["rounded-cube"].defaults.width).toBeLessThanOrEqual(90));
```

Remove Task 1's geometry `it.todo`s. Rewrite "head needs room for the OLED" for the new screen.

To make the window testable, expose it as a pure function, for example `screenWindow(styleId, params): { cx, cz, w, h }`, used by both `build.ts` and the test.
- [ ] **Step 2: Run** `npx vitest run tests/geometry`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Head:** a landscape window at the visible area, a bezel recess scaled by `faceScale` but never smaller than the visible area, and side rails, back stops and a ledge sized from the board.
  - **Supports:** everything prints upright without supports, as today.
  - **Neck:** widen the channel, moving or growing `NECK` as needed.
  - **Pod:** `SCREEN` comes from the part; the window is landscape at `windowAt`.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(geometry): heads, neck and pod sized for the 2.4-inch screen`.

### Task 5: 3D app view and landing page

**Files:**
- Modify: `src/ui/parts3d.tsx`, `src/ui/Viewer.tsx`, `src/landing/StoryHero.tsx` (labels `TAGGED`, explode offset, face plate size), `public/landing/*` (regenerated by `npm run landing:meshes`), `public/landing/story-fallback.png`
- Test: `tests/landing/meshes.test.ts`, `tests/e2e/landing.spec.ts`

**Interfaces:**
- Consumes: the part from Task 1 and the geometry from Task 4.

- [ ] **Step 1: Write the failing tests.**
  - `meshes.test.ts`: the landing mesh data for each body includes an `ips-2.4-st7789` part.
  - `landing.spec.ts`: the face-screen test gets the visible area. For every body, `data-screen-w` is at least 48 and `data-screen-h` at least 36, and the plate still fits its head (width below the head width).
- [ ] **Step 2: Run** `npx vitest run tests/landing`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The new part's mesh: a dark glass face over the visible area on a board.
  - Viewer colour.
  - `StoryHero` label `2.4" colour screen`, and the plate sized from `visW`/`visH`.
  - Regenerate meshes and the fallback still.
- [ ] **Step 4: Run** `npx vitest run`, then the landing e2e on a free port (see `track-a-e2e-in-worktrees.md` in the shared notes for the worktree workaround). Expected: PASS.
- [ ] **Step 5: Commit** `feat(landing): the bigger screen on every body`.

### Task 6: Build guide, troubleshooting, strain relief and pin warning

**Files:**
- Modify: `src/guide/steps.ts`, `src/guide/troubleshoot.ts`
- Test: `tests/guide/steps.test.ts`

**Interfaces:**
- Consumes: the part from Task 1. The guide treats the 2.4" like the 1.69" (SPI wire step), and also has a head mount step on nodders.

- [ ] **Step 1: Write the failing tests.**
  - A Classic with a face has a step `id: "display"`. It mounts `ips-2.4-st7789` in the head, with camera `"front"`.
  - That Classic's wire step for the screen includes the exact pin warning from Global Constraints, plus "VCC goes to 3V3."
  - A Classic gets a step `id: "strain-relief"` after the neck wiring. Its text contains "cable tie" and "slack". A Pod has no such step.
  - Troubleshooting for a Classic with the 2.4" names SCL `GPIO12` and SDA `GPIO11` in the blank-screen line.
  - Troubleshooting also has a backlight line: "Screen stays dark but the bot is running: some screens can't take the backlight from a pin. Move the BLK wire to 3V3."
  - Remove Task 1's guide `it.todo`s.
- [ ] **Step 2: Run** `npx vitest run tests/guide`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The 1.69"/2.4" branches become one `tft` branch, keyed on either part.
  - Wires through the neck include all screen wires.
  - The strain-relief step reads: "Tie the wire bundle with a cable tie on each side of the neck, leaving a little slack so nodding never pulls the wires tight."
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(guide): mount and wire the 2.4-inch screen, strain relief, pin-order warning`.

### Task 7: Upgrading saved designs, never the built ones

**Files:**
- Create: `src/model/upgradeScreen.ts`
- Modify:
  - `src/model/project.ts`: optional `installedAt: string` and `screenUpgradedAt: string`.
  - `src/model/store.ts`: run the upgrade wherever `withRegions` runs on load, and on import.
  - `src/ui/guide/GuidePlayer.tsx`: set `installedAt` on a successful install.
  - `src/ui/steps/Parts.tsx`: show the notice while `screenUpgradedAt` is set.
- Test: `tests/model/upgradeScreen.test.ts`, plus an e2e case in `tests/e2e/flow.spec.ts`

**Interfaces:**
- Consumes: `selectParts`, `assignPins`, `minimums`, `STYLES` and `allowedFeatures` from Tasks 1 and 4.
- Produces:
  - `isBuilt(doc: ProjectDoc): boolean`.
  - `upgradeScreen(doc: ProjectDoc, now: string): ProjectDoc`. It returns `doc` unchanged (same object) when built, or when the design has no old screen part.
  - Otherwise it re-derives parts and pins from the enabled features and the style. It sets `shell.params.cornerRadius` to `min(current, style default)`, raises width, depth, height and headHeight to at least `minimums()`, resets `firmware` to `{ status: "none", files: {} }`, and sets `screenUpgradedAt = now`.

- [ ] **Step 1: Write the failing tests.**

```ts
it("leaves an installed OLED design alone", () => {
  const d = { ...oledClassic, installedAt: "2026-12-01T00:00:00Z" };
  expect(upgradeScreen(d, NOW)).toBe(d);
});
it("leaves a design whose guide is finished alone", () => {
  const d = { ...oledClassic, guide: { completed: ["test"], current: 9 } };
  expect(upgradeScreen(d, NOW)).toBe(d);
});
it("moves an unbuilt OLED Classic (r 12, w 80) to the 2.4-inch screen and a body that fits", () => {
  const u = upgradeScreen({ ...oledClassic, shell: { styleId: "rounded-cube", params: { ...old, width: 80, cornerRadius: 12 } } }, NOW);
  expect(u.parts.map((l) => l.partId)).toContain("ips-2.4-st7789");
  expect(u.parts.map((l) => l.partId)).not.toContain("oled-1.3-sh1106");
  expect(checkFit(u.parts, "rounded-cube", u.shell.params)).toEqual([]);
  expect(u.screenUpgradedAt).toBe(NOW);
  expect(u.firmware.status).toBe("none");
});
it("moves an unbuilt 1.69-inch Pod too", () => { /* same shape for pod */ });
it("doesn't touch a design with no screen", () => { /* features without a display: same object */ });
```

  - e2e: seed localStorage with an unbuilt OLED design, then open `/make`. The Parts step shows "Updated to the bigger 2.4-inch screen."
- [ ] **Step 2: Run** `npx vitest run tests/model`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The upgrade, its load hooks, `installedAt` set after `installFirmware` resolves, and the notice.
  - The design sync from track D carries the new optional fields untouched. Check the Worker doesn't reject unknown fields, and add a test if it validates them.
- [ ] **Step 4: Run** `npx vitest run`, then the flow e2e. Expected: PASS.
- [ ] **Step 5: Commit** `feat(model): saved designs move to the bigger screen unless already built`.

### Task 8: Whole-branch check

- [ ] **Step 1:** Run the full check: `npx vitest run`; `npx tsc --noEmit`; `cd worker && npx tsc --noEmit`; `npm run firmware:build`; `npm run build`; static e2e on a free port.
  - Expected: all green, and `scripts/check-asset-sizes.ts` passes.
- [ ] **Step 2:** Open `/make` and check one design per body in the browser pane, then screenshot the 3D head with the new window.
- [ ] **Step 3:** Commit any snapshot or still regenerations, then hand off to the final review.
