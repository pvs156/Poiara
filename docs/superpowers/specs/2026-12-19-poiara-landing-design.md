# Poiara landing page: Design

*Date: 2026-12-19. Status: draft for approval.*
*Approved interactive prototype: `2026-12-19-poiara-landing-prototype.html` (open it in a browser). It is the visual reference; this doc says what to keep, what to change, and how it is built.*

## 1. Intent and why

Poiara's first public page. It turns a visitor into someone who types their first sentence.

**Strategy (decided by the owner, with a simulated product-marketing panel):**
- **Headline:** "Print something that does something."
- **First audience:** people who own a home 3D printer and have never wired electronics.
- **Category:** DIY electronics projects for your 3D printer. Not "desk robot" (a fight with StackChan) and not "AI hardware" (Flux, aimed at engineers).
- **Voice:** Poiara is *the studio*. The visitor is always the maker ("I made this"). Copy is plain, specific and calm, with no hype words.
- **Business path:** free design and build now, with a kit waitlist; later a parts pack, parts plus a printed body, and an assembled "made to your design" gift option.

**The hero's job is desire, not explanation.** The interactive 3D does the explaining. Middle sections build belief. The bottom answers practical questions.

## 2. Goals, non-goals, anti-goals

**Goals**
- `/` becomes the landing page. The design tool moves to `/make`.
- The hero is "the seam", as in the prototype:
  - The bot stands in the centre of a split view.
  - Left of a vertical line ("What you print"): the printed body, studio-lit, casting a real shadow.
  - Right of the line ("What we work out"): the same bot on a blueprint background. The shell shows only as a ghost outline. The real parts and colour-coded wires show, each labelled by name, and the actual firmware scrolls faintly behind.
  - The visitor drags the line to look inside and drags the bot to turn it 360° (with a small tilt). The bot blinks, shows the local time and nods every few seconds.
- The 3D uses **the app's real geometry**: the real shell pieces from the CAD worker and real part positions from the style layout, so the page never drifts from the product.
- **One action in the hero:** "Start with a sentence" opens `/make`.
- Below the hero: How it works → Proof → What you need → Kit waitlist → FAQ (§5.4).
- The kit waitlist collects what the panel asked for (§5.5) and stores it locally.
- Works on phones, keyboard and reduced-motion (§5.6).
- Poiara becomes open source under **MIT**: add a `LICENSE` file at the repo root before the page claims it.

**Non-goals**
- Deploying publicly, choosing a host, or a hosted database. That is a separate decision; this work runs locally like the app.
- Online firmware compiling (a hosted compile service).
- The any-shape engine. The body switcher shows the styles the app supports today (Rounded cube, Retro TV) and grows when that engine lands.
- Analytics, accounts, or a makes gallery with real user content.

**Anti-goals (failures even if it works)**
- Any claim the product can't back yet. "About $26" and "No soldering" stay off the page until verified (§5.4 says where they go once true).
- A hero that reads like a feature list: prices, stats strips or proof bullets in the hero.
- A second, competing button in the hero.
- A 3D bot that differs from what the app builds.
- A page that is blank or broken without WebGL, or that janks on a mid-range laptop.

## 3. Constraints

- Next.js 16 app, React 19, react-three-fiber/drei and three are already in the repo. Reuse them; no new 3D stack.
- Shell geometry comes from the existing CAD pipeline (`buildPieces`), prebuilt into static mesh files by a script and guarded by a drift test (§5.2). Part positions come from `STYLES[styleId].layout()`.
- The dev server binds to 127.0.0.1. The compile route rejects non-local callers; the landing page doesn't call it.
- Fonts: Instrument Serif (display) and JetBrains Mono (labels) via `next/font/google`. Body text uses the system UI font.
- Copy rules: no hype words (revolutionary, unleash, seamless, magic, AI-powered, smart, empower). No "from X to Y". No em dashes in headlines.
- Performance budget: hero interactive within 2.5 s on a mid-range laptop over local dev. The CAD build may finish after first paint; show the parts and ghost outline first and fade the shell in.

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| **1** | Landing **inside the app** at `/`, hero in react-three-fiber using the app's real CAD shell and parts; design tool at `/make` | ~1 day; one codebase; the page always matches the product | **Chosen** |
| 2 | Standalone page: polish the prototype as its own small site (vanilla three.js) | Live in hours, but its 3D duplicates and drifts from the product | Rejected |
| 3 | Framer, Webflow or another no-code builder | Fast to edit; can't do the two-pass seam render or real geometry | Rejected |

## 5. The design

### 5.1 Routes

- `/` → `src/app/page.tsx` renders `<Landing />`.
- `/make` → `src/app/make/page.tsx` renders the existing `<Studio />`. Today's `/` behaviour moves here unchanged.
- "Start with a sentence" links to `/make`. It also clears the saved UI step to 0 so the visitor lands on the Describe step. The saved project is kept.
- The Studio's top bar gets a small "Poiara" home link back to `/`.

### 5.2 The hero ("the seam")

**Layout (desktop ≥ 900 px):** full-viewport. Left column: nav, side label, body switcher and copy, bottom-left. The bot sits right of centre. The seam line starts off-screen right, slides in over 1.8 s ("unzips" the bot) to just right of the bot's centre, then drifts ±46 px slowly until touched.

**Copy (final):**
- Nav: wordmark "Poiara" (Instrument Serif); links "How it works", "Makes", "GitHub". "Makes" scrolls to Proof; "GitHub" opens the repo.
- Side labels: "What you print" (left), "What we work out" (right, mint).
- H1: "Print something / that *does* something." ("does" in italic mint)
- Sub: "Tell us what it should do. We work out the parts, the wiring and the code. You print it and put it together."
- Button: "Start with a sentence"
- Bottom hint (small caps, 50 % opacity): "Drag to turn it · drag the line to look inside"
- No prices, no stats, no proof strip, no waitlist in the hero.

**Rendering:** one `<Canvas>`. Each frame renders the scene twice with scissor rectangles:
- **Left pass:** shell pieces visible (body, head, neck, face screen) with a shadow-catching floor. Insides hidden.
- **Right pass:** shell hidden; ghost outline (EdgesGeometry, mint, 40 % opacity) plus a 3.5 %-opacity fill; detailed parts and wires visible; floor hidden.
- Backgrounds are CSS layers clipped at the seam (`--seam` custom property):
  - Left: radial green, `#24483a` to `#10241a`.
  - Right: `#0a1712` with an 80 px / 16 px mint grid and the scrolling firmware text.

**Real geometry:**
- The hero shows one fixed desk-bot project: features clock, reminders, face, alarm sound, dismiss button and nod.
- **One shared set of shell params for every style** keeps the parts and wires still when the body switches. Use the Rounded cube defaults for size, neck gap and corner radius, and color `#e9603f` (the coral the owner approved). The build script asserts `checkFit()` returns no issues for every style with these params. If a style fails, raise the shared params to the smallest values that pass both.
- **Meshes are prebuilt, not built per visit.** `scripts/build-landing-meshes.ts` runs the real CAD pipeline (`buildPieces`) for each style and writes `public/landing/<styleId>.json`. Each file holds the positions and normals per piece, the placements, `pivotZ`, the firmware text and a content hash.
- A vitest test rebuilds the meshes and fails if the hashes differ from the committed files, so the page can't drift from the app. `npm run landing:meshes` regenerates them.
- The page fetches the JSON, so there is no OpenCascade load and no worker on the landing page.
- The left pass shows **body, head, neck, back plate and the face screen**, so turning the bot never reveals a hollow back. The pin stays hidden: it sits inside the hinge.
- Body, head and neck pieces are placed in the scene as the app's Viewer places them.
- The head and neck rotate together on the nod axis (`style.pivotZ(params)`).
- The model is scaled so the bot is about 45 % of viewport height.

**Detailed parts** (new shared module `src/ui/parts3d.tsx`, positioned from `style.layout()` placements):
- ESP32-S3 board: PCB, metal module, 2×20 gold header pins underneath, two USB-C ports at the back end.
- Display: dark PCB, glass showing the live face, four header pins.
- SG90 servo: blue case, mounting tabs, white horn on the shaft.
- Passive buzzer: black disc.
- Button: black base and red cap.
- Wires: tubes in the assigned colours (from `assignPins`), with black plug housings at both ends.

This module replaces the coloured boxes in the app's Viewer later. That swap isn't in this scope, but the API must allow it.

**Face screen:** a canvas texture showing two rounded mint eyes and HH:MM local time. It blinks every ~4.2 s. The face is seated on the head's front surface by raycasting the head geometry in its own local space (the prototype's fix).

**Labels:** right of the seam only. Each label is the part name with a leader line and dot, placed to clear the seam. Labels fade when the part is left of the seam. Collision handling: if two labels are within 18 px vertically, push the lower one down.

**Interaction:**
- Drag on the seam (pointer and touch) moves it, clamped 30 px from each edge.
- Dragging on the bot rotates it: x drag maps to yaw, unbounded for a full 360°; y drag maps to pitch, clamped −0.45 to 0.35 rad. Release keeps inertia; after 3.5 s idle, a slow auto-turn resumes.
- Under the seam handle, a mm readout shows where the cut is, measured from the bot's left edge in real model mm. (The prototype's formula was approximate; compute it from model space.)

**Body switcher:** "Body:" plus one pill per supported style (today "Rounded cube", "Retro TV"). Switching swaps in that style's prebuilt meshes with a 300 ms cross-fade and re-seats the face. Parts and wires don't move, because both styles share one set of params; that is the point.

### 5.3 Fallbacks

- **No WebGL:** show a static PNG of the seam hero (`public/landing/seam-fallback.png`, captured from the real render) with the same copy and button.
- **Mesh JSON still loading** (it should be under 1 s locally): show the parts and wires first, then fade in the shell and its ghost outline.
- **Mesh JSON fails to load:** keep the parts and wires on both sides, with no shell. No error text in the hero.

### 5.4 Below the hero (scroll sections)

Same palette and type. Each section has one heading, one short paragraph and one visual. Copy here can carry specifics, but only verified ones.

1. **How it works** (id `how`). Three columns:
   - "Describe it." / "Say what it should do, in your own words." (visual: the paper tag with a sentence)
   - "Shape it." / "Pick a body and make it yours. Every part still fits." (visual: small turntable of the two styles)
   - "Build it." / "Print the pieces, plug in the parts, follow the guide one step at a time." (visual: the guide's step card)
2. **Proof** (id `makes`). Heading "Made with Poiara".
   - Until real builds exist, it shows one honest card: "The first builds are happening now. Want to be one of them?" linking to the waitlist.
   - It becomes a gallery of filmed builds later. Never placeholder "testimonials".
3. **What you need** (id `need`). Heading "What you need".
   - Items: a 3D printer with a bed of at least 220 × 220 mm; the parts on your list (each with buy links); a USB-C cable that carries data; Chrome or Edge on a computer; an afternoon.
   - Cost line and soldering line are controlled by two flags in `src/landing/claims.ts`:
     - `PRICE_VERIFIED`: false → "Parts cost depends on where you buy them. We list each one with a link." True → "About $X in parts", with X taken from the BOM.
     - `NO_SOLDER_VERIFIED`: false → "Some displays ship with loose pins. We'll flag it on your parts list if yours needs soldering." True → "No soldering."
   - Both flags ship false.
4. **Kit waitlist** (id `kit`). Heading "Rather not print it yourself?" / "We're putting together kits: the parts, or the parts and a printed body. Tell us what you'd want." Form fields in §5.5. Success state: "You're on the list. We'll email you when kits are ready, and nothing else."
5. **FAQ** (id `faq`). Each answer is two sentences at most:
   - Do I need to know electronics?
   - What printer do I need?
   - Is there soldering? (follows the flag)
   - Is it free?
   - Is it open source? "Yes, under the MIT licence." (links to the GitHub repo)
   - Can I make something other than a desk bot? ("Desk bots first. More kinds of makes are coming.")
6. **Footer:** "Poiara · a small studio for small machines", GitHub link (`https://github.com/pvs156/Poiara`), "MIT licence", © year.

### 5.5 Kit waitlist

- `POST /api/waitlist`, JSON only, local Host/Origin only (same guard as the compile route), body ≤ 4 KB, one honeypot field.
- **Fields:**
  - `email` (required, validated)
  - `hasPrinter` (yes/no, required)
  - `kit` ("parts" | "parts-and-body" | "assembled" | "not-sure", required)
  - `sentence` (optional, ≤ 200 chars: "What would you make first?")
  - `price` ("$49" | "$79" | "$129" | "skip", optional: "What would feel fair for a kit?")
  - `consent` (checkbox, required: "Email me when kits are ready.")
- **Storage:** append one JSON line to `data/waitlist.jsonl` (gitignored, created on first write), with an ISO timestamp. Duplicate emails update the existing entry rather than adding a second.
- Never log emails to the console.

### 5.6 Responsive, accessibility, motion

**Phones (< 900 px):**
- The hero stacks: nav, H1, sub and button first; the 3D below at about 60 vh.
- The seam is still a vertical line, at 50 %, with a larger 48 px handle.
- One-finger drag on the bot rotates it. `touch-action: none` applies only on the canvas and the seam.

**Keyboard:**
- The seam is a focusable slider (`role="slider"`, `aria-valuenow` as a percentage of the width). ←/→ move it 4 %.
- The bot canvas has `aria-label` "3D model of a Poiara desk bot" plus a visually hidden text summary listing the parts.

**Reduced motion:** no intro sweep (the seam starts at rest), no drift, no auto-turn, no nod. Blinking stays but slows to every 8 s.

**Contrast:** all text meets 4.5:1. The mint on the dark green (`#a7e3c2` on `#10241a`) passes.

### 5.7 Testing

- **Unit (vitest):**
  - `claims.ts` copy switches with the flags.
  - Waitlist validation: required fields, email format, honeypot, size limit, duplicate update.
  - The waitlist route rejects cross-origin and non-JSON requests.
- **E2E (Playwright):**
  - `/` shows the H1 and exactly one hero button.
  - The button navigates to `/make` and shows the Describe step.
  - Dragging the seam with the mouse changes `--seam`.
  - Keyboard arrows move the seam.
  - Dragging the bot changes its rotation (expose a `data-yaw` attribute for testing).
  - Waitlist submit shows the success state and writes one line.
  - With `prefers-reduced-motion`, the seam starts at rest.
  - The no-WebGL fallback shows the PNG.
- **Visual check:** screenshots at 1440, 1024 and 390 wide.

## 6. What the owner decided

- The landing direction is "the seam" (prototype v5), with 360° drag-rotation and a face on every body.
- The headline and strategy are as in §1.
- The hero copy is minimal: the headline, the one-line sub and one "Start with a sentence" button. Prices, "$26", "no soldering" and stats are out of the hero.
- Build it inside the app, using the app's real geometry.
- Licence: MIT.

## 7. Calls made by the designer (correct any)

- The design tool moves from `/` to `/make`.
- The body switcher shows today's two real styles (not the prototype's Cube/Pebble/Tall) until the any-shape engine exists.
- The claims flags `PRICE_VERIFIED` and `NO_SOLDER_VERIFIED` ship false, with the honest copy in §5.4.
- Waitlist storage is a local JSONL file for now. Hosting and a real store come with deployment.
- The hero uses one shared set of shell params for both styles, so the parts stay still on switch.
- Hero meshes are prebuilt from the real CAD pipeline, with a drift test.
- The hero shell colour is coral `#e9603f` for every style.
- The back plate is included in the printed side.
- The LICENSE copyright line reads "Copyright (c) 2026 The Poiara authors". This keeps personal names out of the repo; change it if you want your name there.
- The waitlist's price question uses $49 / $79 / $129 anchors (from the panel).
- The Proof section shows an honest "first builds are happening now" card instead of a gallery until real builds exist.
- Detailed part models go in a shared module so the app's Viewer can adopt them later.

## 8. Left to the builder

- Exact R3F component structure and state management for the hero.
- Wire routing curves (keep them inside the shell volume and avoid crossings where cheap).
- The firmware backdrop text: use the real generated firmware for the default project (`generateFirmware`), trimmed.
- Section spacing and the exact scroll-reveal motion (subtle, 600–800 ms, honours reduced motion).
- How the fallback PNG is produced (a script or a manual capture), as long as it comes from the real render.

## 9. Addendum: one moving moment (approved 2026-12-19)

An audit against the motion and anti-AI-look skills the owner pointed to (genjutsu, GSAP, Emil Kowalski, Taste, Impeccable, unslop-anything) found too much motion at once, plus a few template habits. The owner picked the **Balanced** variant.

**Motion thesis:** "The seam opens the bot once, the bot wakes up, and then everything rests until you touch it."

**Motion changes:**
- **Intro:** the seam sweeps in over about 1.2 s with `cubic-bezier(0.23, 1, 0.32, 1)`, the eyes open and the bot nods once.
- **After the intro nothing moves on its own:**
  - the seam doesn't drift;
  - the bot doesn't auto-turn (drag still turns it, with a soft inertia settle);
  - the firmware backdrop stops scrolling;
  - the bot doesn't nod on a timer. Blinking stays.
- **Nod on hover:** hovering or focusing "Start with a sentence" makes the bot nod once. Hover only applies under `(hover: hover) and (pointer: fine)`; keyboard focus always triggers it.
- **Timings:** labels fade in 200 ms, ease-out. The button presses to `scale(0.97)` on `:active` in 120 ms.
- **Reduced motion:** no sweep, no nod, and nothing moves.

**Anti-template fixes:**
- **Labels:** uppercase tracking stays only on the two side labels ("What you print" / "What we work out"). The nav, hint, body switcher and section labels use sentence case.
- **How it works:** becomes one continuous strip following one bot (sentence → shell → build), not three equal cards.
- **Hint text:** contrast raised to opacity 0.72 or more.
- **Waitlist errors:** a 400 names the field: the route returns `{ error, field }`, and the form shows "Check your email address." / "Pick what you'd want." / "Tick the box so we can email you." next to that field.

## 10. Redesign: the exploded scroll story (approved 2026-12-19, replaces §9's hero)

The owner found the seam hero too busy and picked direction A after looking at Scrolltide's library: one object in front of one giant word, a warm light colour world, and a scroll story where the object comes apart and goes back together. A throwaway prototype (`spike/exploded`, `/lab/exploded`) was approved with one change: the word must not sit on top of the bot.

### The story

The hero is a sticky stage inside a tall scroll track. Scroll progress `p` (0 to 1) drives five chapters:

| Chapter | Word | What happens | Facts table (real values only) |
|---|---|---|---|
| Hero (0) | NOD | Bot assembled; eyes open and it nods once on load. Headline, body switch and the one CTA. | none |
| 01 Shape | SHAPE | The shell pieces fly apart; the parts float out with name tags. | Printed pieces (4, or 5 with the servo's hinge pin) · Body (style name) · Size W × D × H mm, measured from the real shell |
| 02 Wire | WIRE | The camera moves in, the shell fades to a ghost, the parts settle onto their mounts, the wires appear. | Parts 5 · Wires (count) · Soldering (claims line) |
| 03 Code | CODE | The bot's real firmware types out in a panel beside the lit screen. | Lines of code · Board ESP32-S3 · Install from Chrome or Edge |
| 04 Build | BUILD | The shell closes and the bot nods. CTA. | Guide steps (from `buildGuide`) · Time: an afternoon · Printer bed 220 × 220 mm |

The word sits above the bot (anchored at about 15 % of the viewport height), in pale coral with a shallow 3D edge, and drops to 45 % opacity in Wire and Code, when the camera is close.

### Design flaws found in the prototype, and their fixes

1. **The hero had no call to action in its copy.** Only the nav carried one. Fix: one "Start with a sentence" button under the headline. The Build chapter repeats it. Only one is ever rendered in the stage.
2. **Filler facts.** "Tells the time: Yes / Nods: Yes / Yours: Yes" says nothing. Fix: the Build chapter shows real numbers (guide steps, time, printer bed).
3. **An unverified claim.** "No supports to fight" was never checked. Fix: remove it.
4. **Part name tags used drei `Html`.** That threw React unmount errors and let tags overlap the captions. Fix: project the tags into plain DOM labels each frame (as the seam hero did), and hide them on phones.
5. **The chapter rail was 0.3-opacity text that did nothing.** Fix: it becomes real buttons ("01 Shape" …) that scroll to each chapter's resting point, with readable contrast and the current chapter marked with `aria-current`.
6. **React state updated on every animation frame.** The prototype also rendered while off-screen. Fix: a scroll listener writes progress to a ref; React state changes only when the chapter changes; the 3D stops drawing while the stage is out of view.
7. **No reduced-motion version.** Fix: with reduced motion, progress snaps to each chapter's resting state (no tweens, no camera move, no typing, no nod), and the word appears without an entrance animation.
8. **No fallbacks.** Fix: without WebGL, a still picture plus the captions; without the shell file, the parts and wires still show.
9. **No phone layout.** Fix: below 900 px the word is smaller, the caption sits at the bottom on a paper-coloured fade, and the facts table, code panel and name tags are hidden.
10. **Screen readers only got the current caption.** Fix: a visually hidden ordered list carries all four chapters as `h2` headings with their text. The visible captions are `aria-hidden`.
11. **The body switch was lost.** That undercuts "any shape". Fix: the Rounded cube / Retro TV pills return in the hero chapter.
12. **The page below was still the dark green theme, and "How it works" now repeated the story.** Fix: the sections move to the same light palette (paper `#f2e6d8`, ink `#1f1a15`, coral `#e9603f`). The How it works section is removed, and the nav link points at the story (`#story`).
13. **"Prototype · direction A" label and the floating sentence at the top.** Fix: the label goes. The sentence stays as a small line above the word, because the whole story is about that one sentence.

### Kept from §9

- The page has one moving moment on load (wake and one nod). After that, motion only follows the scroll.
- Hovering or focusing the button makes the bot nod once.
- Labels use sentence case.
- The waitlist names the field to fix.

### Removed

- The seam slider, its millimetre readout and the two-pass render.
- The How it works strip.
- The dark green palette.
- The `/lab/exploded` spike.

### Review fixes (final review of the build)

**Fixed:**
- Pieces count includes the hinge pin.
- Size comes from the real shell (the Retro TV's antennas included).
- The no-WebGL still no longer bakes in the word.
- The stage uses `100svh`, so phone toolbars don't cover the caption.
- The h1 stays on the page through the story.
- The rail meets contrast.
- The environment map is disposed.
- The phone camera uses the CSS breakpoint.
- The code panel hides when there's no firmware to show.

**Deferred (minor):**
- The reduced-motion preference is read once; the shell fade and slow blink still run under it.
- The intro nod is timed from mount, not from when the shell arrives.
- Wire plug boxes appear at full opacity during the fade.
- Waitlist field errors aren't linked with `aria-describedby`.
- A 400 on a field without its own message shows the general retry line.
