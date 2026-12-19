# Poiara Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `/` with the approved "seam" landing page, built from the app's real geometry. Move the design tool to `/make`, and add the sections below the hero and a local kit waitlist.

**Architecture:**
- A build script runs the real CAD pipeline once per style and writes static mesh JSON to `public/landing/`; a drift test guards it.
- The hero is a react-three-fiber canvas. It renders the scene twice per frame with scissor rectangles: the printed shell on the left of the seam, the parts, wires and ghost outline on the right. CSS layers clipped at a `--seam` custom property give each side its background.
- The waitlist is a guarded local API route appending to a JSONL file.

**Tech Stack:** Next.js 16 (App Router), React 19, three 0.187, @react-three/fiber 9, @react-three/drei 10, zod, vitest, Playwright, `next/font/google` (Instrument Serif, JetBrains Mono).

**Spec:** `docs/superpowers/specs/2026-12-19-poiara-landing-design.md`. Visual reference: `docs/superpowers/specs/2026-12-19-poiara-landing-prototype.html`.

## Global Constraints

**Copy**
- Hero copy exactly as written:
  - H1: "Print something / that *does* something."
  - Sub: "Tell us what it should do. We work out the parts, the wiring and the code. You print it and put it together."
  - Button: "Start with a sentence"
  - Hint: "Drag to turn it · drag the line to look inside"
  - Side labels: "What you print" / "What we work out"
- Exactly **one** button in the hero. No prices, stats, proof strip or waitlist in the hero.
- Banned copy words: revolutionary, unleash, seamless, magic, AI-powered, smart, empower. No "from X to Y".

**Claims**
- `PRICE_VERIFIED = false` and `NO_SOLDER_VERIFIED = false` ship as false. The copy must follow the flags.
- MIT `LICENSE` at the repo root, with copyright line "Copyright (c) 2026 The Poiara authors". The repo URL is `https://github.com/pvs156/Poiara`.

**3D**
- Shell colour `#e9603f`. Both styles use one shared param set: the Rounded cube defaults, raised to the smallest values that pass `checkFit()` for both styles.
- The printed (left) pass shows body, head, neck, back and the face screen. The pin is never shown.

**Look**
- Left background: radial `#24483a` → `#10241a`. Right background: `#0a1712` with an 80 px / 16 px grid in `rgba(167,227,194,.18)` / `.07`. Mint `#a7e3c2`, cream `#f3eee4`.

**Interaction**
- Rotation: yaw unbounded; pitch clamped −0.45 to 0.35 rad. Auto-turn resumes after 3.5 s idle.
- Seam: clamped 30 px from each edge. Intro sweep 1.8 s, then ±46 px drift. Arrow keys move it 4 % of the width.
- Reduced motion: no sweep, drift, auto-turn or nod; blink every 8 s.
- Breakpoint 900 px. On phones the hero stacks, and the 3D is about 60 vh.

**Waitlist and repo hygiene**
- Waitlist storage: `data/waitlist.jsonl` (gitignored). Never log emails.
- Commits: conventional messages, no AI attribution, no people's names.

## Review Focus

1. **Rapid body switching during a cross-fade.** The final state shows only the last-clicked style, and no GPU resources leak. Test in Task 6.
2. **Dragging that starts on the seam handle over the bot.** It moves the seam only and never rotates the bot. Test in Task 6.
3. **Resizing or rotating the device.** The seam stays inside the clamp and labels stay beside their parts. Test in Task 6.
4. **Waitlist double-submit or network failure.** The button is disabled while sending, an error shows a plain retry message, and only one line is stored. Test in Task 7.
5. **Clicking "Start with a sentence" with a saved project.** `/make` opens on the Describe step and the project is kept. Test in Task 1.

---

## File Structure

```
LICENSE                                   MIT, "The Poiara authors"
src/app/page.tsx                          renders <Landing/>
src/app/make/page.tsx                     renders <Studio/> (moved)
src/server/localGuard.ts                  shared local-only JSON request guard
src/app/api/waitlist/route.ts             waitlist POST
src/landing/claims.ts                     PRICE_VERIFIED, NO_SOLDER_VERIFIED + copy helpers
src/landing/waitlist.ts                   zod schema + JSONL upsert store
src/landing/meshData.ts                   mesh JSON types, encode/decode, HERO_PARAMS
scripts/build-landing-meshes.ts           writes public/landing/<styleId>.json
public/landing/rounded-cube.json, retro-tv.json, seam-fallback.png
src/ui/parts3d.tsx                        detailed part + wire components (shared with app later)
src/landing/Landing.tsx                   page shell: hero + sections + footer
src/landing/SeamHero.tsx                  canvas, two-pass render, seam, rotation, labels, switcher
src/landing/faceTexture.ts                face canvas texture (eyes + HH:MM)
src/landing/Sections.tsx                  How it works, Proof, What you need, Kit, FAQ, Footer
src/landing/WaitlistForm.tsx              kit form UI
src/landing/landing.css                   landing styles
tests/landing/*.test.ts                   unit
tests/e2e/landing.spec.ts                 e2e
```

---

### Task 1: Routes, LICENSE, Studio home link

**Files:**
- Create: `src/app/make/page.tsx`, `LICENSE`, `tests/e2e/landing.spec.ts`
- Modify: `src/app/page.tsx`; `src/ui/Studio.tsx` (brand becomes a link to `/`)
- Modify: `tests/e2e/flow.spec.ts`, `guide.spec.ts`, `acceptance.spec.ts` (`goto("/")` → `goto("/make")`)

**Interfaces — Produces:**
- `/make` renders `<Studio/>`.
- `/` renders `<Landing/>`. In this task it's a stub with the H1 and a `Link` to `/make`, labelled "Start with a sentence", that calls `useUi.getState().setStep(0)` on click.

- [ ] Step 1: Write failing e2e tests:
  - `landing hero has the headline and one button`: on `/`, the heading is "Print something that does something.", and `page.getByRole("main").getByRole("link").or(page.getByRole("main").getByRole("button"))` within `[data-hero]` has count 1.
  - `start with a sentence opens the Describe step and keeps the project`: seed `localStorage["poiara.ui.v1"]` with step 4 and a project prompt "x". Click the button. Expect URL `/make`, the heading "What do you want to build?", and the textarea value "x".
- [ ] Step 2: Run `npx playwright test landing` and expect FAIL.
- [ ] Step 3: Implement the stub landing, `/make`, the Studio brand link and the MIT `LICENSE`. Update the three old specs to `/make`.
- [ ] Step 4: Run `npx playwright test` and expect all PASS.
- [ ] Step 5: Commit `feat: landing route at /, design tool at /make, MIT licence`.

### Task 2: Claims flags and copy helpers

**Files:** Create `src/landing/claims.ts`, `tests/landing/claims.test.ts`

**Interfaces — Produces:**
- `PRICE_VERIFIED: boolean` and `NO_SOLDER_VERIFIED: boolean`, both `false`.
- `costLine(priceVerified = PRICE_VERIFIED, total?: number): string`
- `solderLine(verified = NO_SOLDER_VERIFIED): string`
- `solderFaq(verified = NO_SOLDER_VERIFIED): string`

- [ ] Step 1: Failing tests:
  - `costLine(false)` returns "Parts cost depends on where you buy them. We list each one with a link."
  - `costLine(true, 26.1)` returns "About $26 in parts".
  - `solderLine(false)` returns "Some displays ship with loose pins. We'll flag it on your parts list if yours needs soldering."
  - `solderLine(true)` returns "No soldering."
  - `PRICE_VERIFIED === false && NO_SOLDER_VERIFIED === false`.
- [ ] Step 2: Implement it. Run `npx vitest run tests/landing/claims.test.ts` and expect PASS. Commit `feat: landing claims flags`.

### Task 3: Shared local guard and kit waitlist API

**Files:**
- Create: `src/server/localGuard.ts`, `src/landing/waitlist.ts`, `src/app/api/waitlist/route.ts`, `tests/landing/waitlist.test.ts`
- Modify: `src/app/api/compile/route.ts` (use the guard)
- Modify: `.gitignore` (add `/data/`)

**Interfaces — Produces:**
- `guardLocalJson(request: Request, maxBytes: number): Promise<{ ok: true, body: unknown } | { ok: false, response: Response }>`. It returns 403 for a non-local Host or Origin, 415 for non-JSON, 413 when too large and 400 for invalid JSON.
- `WaitlistSchema` (zod):
  - `email`: email, required
  - `hasPrinter`: boolean
  - `kit`: `"parts" | "parts-and-body" | "assembled" | "not-sure"`
  - `sentence?`: max 200
  - `price?`: `"$49" | "$79" | "$129" | "skip"`
  - `consent`: literal `true`
  - `website?`: the honeypot
- `upsertWaitlist(entry, file = "data/waitlist.jsonl"): Promise<"added" | "updated">`. It matches on lowercased email and rewrites the file when updating.
- `POST /api/waitlist`: body limit 4096 bytes. A filled honeypot gets 200 `{ok:true}` but nothing is stored. Success returns 200 `{ok:true, result}`, and validation errors return 400 `{error}`.

- [ ] Step 1: Failing tests, using a temp file:
  - Rejects an invalid email and a missing consent.
  - The honeypot stores nothing.
  - The same email twice gives 1 line and the result "updated".
  - The route returns 403 for `origin: https://evil.example` and 415 for `text/plain`.
  - The compile route's existing safety tests still pass.
- [ ] Step 2: Implement it. Run `npx vitest run tests/landing tests/firmware/compile.test.ts -t "safety|waitlist"` and expect PASS. Commit `feat: kit waitlist API with shared local guard`.

### Task 4: Prebuilt hero meshes and the drift test

**Files:** Create `src/landing/meshData.ts`, `scripts/build-landing-meshes.ts`, `public/landing/{rounded-cube,retro-tv}.json`, `tests/landing/meshes.test.ts`. Modify `package.json` (script `landing:meshes`).

**Interfaces — Produces:**
- `HERO_PARAMS: ShellParams`: the Rounded cube defaults with color `#e9603f`, raised as needed so `checkFit` passes for both styles.
- `heroProject(styleId: StyleId): ProjectDoc`: the desk-bot features, `selectParts`, `assignPins` and `HERO_PARAMS`.
- `type LandingMesh = { styleId, params, pivotZ, pieces: Record<"body"|"head"|"neck"|"back", { positions: string; normals: string }>, placements: Placement[], pins: PinAssignment[], firmware: string, hash: string }`. Positions and normals are base64 Float32 data.
- `encodeF32(a: Float32Array): string` and `decodeF32(s: string): Float32Array`.
- `buildLandingMesh(styleId): Promise<LandingMesh>`. It uses `initCad` + `buildPieces` and drops `pin`. The firmware text is `generateFirmware(heroProject(s))["poiara/poiara.ino"]` followed by `["poiara/mod_nod.h"]`. The hash is sha256 over the decoded floats rounded to 1e-4, plus the params.
- `npm run landing:meshes` writes both files.

- [ ] Step 1: Failing tests:
  - `checkFit(heroProject(s).parts, s, HERO_PARAMS)` is empty for both styles.
  - The `placements` for the servo, display and board are identical across the two styles (the parts don't move).
  - `decodeF32(encodeF32(x))` equals `x`.
  - Drift: `(await buildLandingMesh(s)).hash` equals the committed `public/landing/${s}.json` hash, for both styles (60 s timeout).
- [ ] Step 2: Implement it. Run `npm run landing:meshes`, then `npx vitest run tests/landing/meshes.test.ts`, and expect PASS. Each file should be ≤ 3 MB; report the sizes. Commit `feat: prebuilt landing meshes with drift test`.

### Task 5: Detailed parts and wires (shared)

**Files:** Create `src/ui/parts3d.tsx`, `tests/landing/parts3d.test.ts`

**Interfaces — Produces:**
- `<PartModel partId: PartId placement: Placement faceTexture?: THREE.Texture />`. It renders the detail from spec §5.2 inside the placement box, oriented as in the layout (pins down on the board, horn toward +x on the servo, glass toward −y on the display).
- `<Wire from: Vec3 to: Vec3 color: string />`: a tube of radius 0.6 mm (model units mm) with black plug boxes 1.5 × 4 mm at both ends.
- `wireEnds(pins: PinAssignment[], placements: Placement[]): { from: Vec3; to: Vec3; color: string; key: string }[]` (pure). `from` is on the part's box edge nearest the board; `to` is a header-pin position on the board's side for that board pin.

- [ ] Step 1: Failing tests (pure function only):
  - `wireEnds` returns one entry per pin assignment, in the assignment's colour.
  - Every `to` lies within the board box ±2 mm.
  - No two `to` points coincide.
- [ ] Step 2: Implement it. Run the tests and expect PASS. Commit `feat: detailed part and wire models`.

### Task 6: The seam hero

**Files:** Create `src/landing/SeamHero.tsx`, `src/landing/faceTexture.ts`, `src/landing/Landing.tsx`, `src/landing/landing.css`. Modify `src/app/page.tsx`, `src/app/layout.tsx` (fonts). Extend `tests/e2e/landing.spec.ts`.

**Interfaces — Consumes:** `LandingMesh` and `decodeF32` (T4); `PartModel`, `Wire` and `wireEnds` (T5).
**Produces:**
- `<SeamHero/>` exposes these test hooks on its root `[data-hero]` element:
  - `data-seam` (px)
  - `data-yaw` (rad, 2 dp)
  - `data-style`
  - `data-ready="true"` once the meshes are shown
- `makeFaceTexture(): { texture: THREE.CanvasTexture; draw(open: number, time: string): void }`

**Behaviour**
- Rendering, lighting, labels, mm readout and face seating follow spec §5.2. The face is raycast on an unparented copy of the head geometry.
- The canvas uses `frameloop="always"` and a manual two-pass render in `useFrame(…, 1)`:
  - `gl.setScissorTest(true)`; left pass, then right pass.
  - Toggle layers: shell, insides and ghost outline.
- **Seam control:** `role="slider"`, `aria-label="Look inside"`, keyboard ←/→ ±4 %.
  - The pointer handler sits on the seam element, which is above the canvas.
  - Canvas pointer events skip any drag that started on the seam.
- **Switcher:** pills labelled from `STYLES[id].name`, with a 300 ms cross-fade.
  - Each click cancels any fade in progress.
  - Dispose geometries on unmount and on switch.
- **No WebGL:** render an `<img src="/landing/seam-fallback.png" alt="A Poiara desk bot split in two: the printed body on the left, its parts and wires on the right">` in place of the canvas. Detect support with `WebGL2RenderingContext` and a test context.
- **Mesh fetch failure:** show the parts and wires only.

- [ ] Step 1: Failing e2e tests:
  - `seam drags with the mouse`: drag `[role=slider]` from its centre to 80 % of the width, and expect `data-seam` within 3 % of `0.8*innerWidth`.
  - `seam moves with the keyboard`: focus the slider and press ArrowLeft; `data-seam` decreases by about 4 % of the width.
  - `bot rotates on drag but not when dragging the seam`: dragging on the canvas left of the seam changes `data-yaw`. Dragging the seam does not change `data-yaw` beyond the idle auto-turn. Run it with `page.emulateMedia({ reducedMotion: "reduce" })` so there's no auto-turn.
  - `body switch keeps the last click`: click Retro TV, then Rounded cube, then Retro TV within 200 ms. After 1 s, `data-style` is `retro-tv`.
  - `resize keeps the seam in bounds`: set the viewport to 1440 wide, drag the seam to 95 %, resize to 390 × 844. Expect `30 ≤ data-seam ≤ 360`.
  - `reduced motion starts at rest`: `data-seam` doesn't change over 1 s without input.
  - `no webgl shows the fallback`: use an init script that makes `getContext` return null for webgl; expect the img to be visible.
- [ ] Step 2: Run `npx playwright test landing` and expect FAIL.
- [ ] Step 3: Implement the hero to the prototype's look, using the real meshes.
- [ ] Step 4: Run `npx playwright test landing` and expect PASS.
- [ ] Step 5: Check visually in the browser at 1440, 1024 and 390 wide against the prototype screenshot. Commit `feat: seam hero with real geometry`.

### Task 7: Sections below the hero and the waitlist form

**Files:** Create `src/landing/Sections.tsx`, `src/landing/WaitlistForm.tsx`. Modify `src/landing/Landing.tsx` and `landing.css`. Extend `tests/e2e/landing.spec.ts`.

**Interfaces — Consumes:** `costLine`, `solderLine` and `solderFaq` (T2); `POST /api/waitlist` (T3).

**Content:** exact copy from spec §5.4, in sections with ids `how`, `makes`, `need`, `kit` and `faq`. The nav's "How it works", "Makes" and "GitHub" link to `#how`, `#makes` and the repo. The footer is as in the spec.

**Waitlist form:**
- Labelled fields as in spec §5.5. The honeypot `website` field is hidden from people and from screen readers (`aria-hidden`, `tabindex=-1`).
- The submit button reads "Save me a kit". It's disabled while sending and its label becomes "Saving…".
- On failure: "That didn't go through. Try again in a moment."
- On success: "You're on the list. We'll email you when kits are ready, and nothing else."

**Steps**
- [ ] Step 1: Failing e2e tests:
  - `what you need follows the claims flags`: the text contains "Some displays ship with loose pins" and doesn't contain "No soldering."
  - `waitlist submits once`: fill the fields and double-click submit. The success text shows, and `data/waitlist.jsonl` has exactly 1 line for that email. Clean up the file afterwards.
  - `waitlist shows a retry message on failure`: route `/api/waitlist` to 500, submit, and expect the failure text; the button is enabled again.
  - `hero still has one button after the sections render`: count stays 1 inside `[data-hero]`.
- [ ] Step 2: Implement it. Run `npx playwright test landing` and expect PASS. Commit `feat: landing sections and kit waitlist form`.

### Task 8: Fallback image, responsive polish and accessibility

**Files:** Create `scripts/capture-fallback.ts` (Playwright: open `/`, wait for `data-ready`, screenshot the hero → `public/landing/seam-fallback.png`). Modify `landing.css` and `SeamHero.tsx` (phone layout, `aria` summary). Extend `tests/e2e/landing.spec.ts`.

**Behaviour**
- Below 900 px, the copy stacks above the 3D, which takes about 60 vh. The seam handle is 48 px, and the seam starts at 50 %.
- The canvas has `aria-label="3D model of a Poiara desk bot"`, plus a visually hidden list of the parts' names.
- Banned copy words are absent from `/`.

**Steps**
- [ ] Step 1: Failing e2e tests:
  - `phone layout stacks`: at 390 × 844, the H1's bounding box sits above the canvas box.
  - `banned words absent`: the page text matches none of revolutionary, unleash, seamless, magic, AI-powered, smart, empower (case-insensitive, whole word).
  - `canvas is labelled`: an element with `aria-label` "3D model of a Poiara desk bot" exists.
- [ ] Step 2: Implement it. Run `npx tsx scripts/capture-fallback.ts` with the dev server running and check the PNG exists and is under 600 KB.
- [ ] Step 3: Run the whole suite, `npm test && npx playwright test`, and expect all PASS. Commit `feat: landing fallback image, phone layout and a11y`.
