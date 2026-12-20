# Bigger screen on every body: design

**Date:** 2026-12-20 · **Status:** draft for approval (builder check done)

## Why

The face is the bot's personality, and today it is small.

| Body | Screen today | Visible area | Front it sits in |
|---|---|---|---|
| Classic (`rounded-cube`) | 1.3" mono OLED, 128×64, I²C | 30×15 mm | head 80 wide × 52 tall |
| Retro TV (`retro-tv`) | same OLED | 30×15 mm | head 84 × 58 |
| Pod (`pod`) | 1.69" colour IPS, 240×280, SPI | 28×33 mm | front 90 × 92 |

On Classic and Retro TV the screen fills under a quarter of the face. The owner wants a screen that reads as a face from across the desk, on all three bodies.

## Decided by the owner

- **One screen for all three bodies:** a 2.4" colour screen, 320×240, shown landscape.
- **It replaces** the 1.3" OLED on Classic and Retro TV, and the 1.69" screen on the Pod.
- **Built bots keep their screen.** A saved design whose firmware was installed from the app, or whose build guide is finished, keeps its old screen, pins and settings, so reinstalling never breaks a real bot. Every other saved design moves to the 2.4" screen when it loads.
- **Heads grow as much as the screen needs.** Width, height and depth may all grow to fit the board, its pin headers and the plugged-in Dupont wires behind the front wall. Shrink the default corner radius first, then grow. Expect Classic and Retro TV heads around 84–88 mm wide.

## Goals

- Every body Poiara designs uses the 2.4" screen. The parts list, price, wiring, 3D model, printed body, firmware, build guide, build pack and landing page all agree on it.
- The face fills the bigger screen, landscape, in colour, on all three bodies. That includes eyes, glances, blink, the happy squint, cheeks and the clock.
- Bodies grow only as much as the screen needs (see decisions above).

## Non-goals

- Touch input, or the screen's SD-card slot.
- A choice of screens per design. There is one screen.
- New face art beyond re-laying out today's face for 320×240.

## Anti-goals

- **Already-built bots stop working.** Bots in the wild run the universal firmware with `display: "oled-1.3"` or `"ips-1.69"` in their settings. A firmware update must keep driving those screens.
- **A nodding head too heavy for the SG90.** Keep the head's screen mount light: no extra plates or weights.
- **A screen window that doesn't line up with the real module's visible area.**

## Approaches

1. **One shared colour screen, reusing the Pod's colour-screen code (chosen).** Add one part, `ips-2.4-st7789`. Classic and Retro TV switch from the OLED to it; the Pod switches from the 1.69". The firmware's existing colour driver (`mod_tft.h`, LovyanGFX) gains a 320×240 panel setup. The face's colour drawing is laid out for landscape. Least new code, one wiring diagram, one firmware path.
2. **Keep each body's old screen and add the 2.4" as an option.** More choice, but two or three wiring diagrams, guides and face layouts to keep alive. It also contradicts the owner's "on all three".
3. **ILI9341 2.4" module instead of ST7789.** These are cheap and common, but usually come with a touch panel and SD slot that make them longer, around 77 mm. They are also TN panels, which look washed out from the side, where a desk bot is usually seen from. Rejected in favour of an IPS ST7789.

## The screen part

- **Id:** `ips-2.4-st7789`.
- **Name:** `2.4" IPS colour screen (ST7789, 320×240)`.
- **Interface:** SPI, 3.3 V. The same pins as the Pod's screen: VCC, GND, SCL, SDA, RES, DC, CS, BLK.
- **Target module:** a bare 2.4" IPS ST7789 240×320 SPI breakout, without touch or SD. Visible area about 48.96×36.72 mm landscape, board about 70×43 mm.
  - **Builder's job:** confirm the exact board outline, visible-area offset, mounting holes and thickness against a real listing or datasheet before fixing the geometry constants.
  - Keep those numbers in one place in `parts.ts`, with the datasheet note the other parts carry.
- **Price:** set from the chosen listing, labelled "US price" like every other part.
- **Store links:**
  - Amazon search words: "2.4 inch IPS LCD ST7789 240x320 SPI".
  - AliExpress search words: "2.4 inch IPS ST7789 240x320".
- **Pins on the board:** the Pod's current colour-screen GPIOs, SCL 12, SDA 11, CS 10, DC 13, RES 14, BLK 21, used for every body. The OLED's I²C pins are freed.

## What changes, by area

- **Catalog and derivation**
  - `parts.ts`, `ids.ts`, `features.ts` (`needs`), `selectParts.ts` (each style's `display`), `assignPins.ts`.
  - The two old screen parts stay in the catalog, so old saved designs and old bots still describe correctly. No style selects them any more.
- **Old saved designs:** built designs keep their old screen (see decisions). An unbuilt one moves to the 2.4" screen when it loads, and the Parts step shows one line: "Updated to the bigger 2.4-inch screen."
  - The app has no "keep the old screen" option. The old parts exist only for built designs and are never offered.
- **Geometry**
  - Classic and Retro TV heads get a landscape window matching the visible area, plus a recess or ledge holding the board.
  - Head minimums (width, height and depth) grow so the board, its headers and the Dupont plugs fit behind the front wall. Shrink the default corner radius before growing.
  - Defaults move up to at least the new minimums.
  - `faceScale` keeps its meaning as the size of the frame around the window, but it can't shrink the window below the visible area.
  - The Pod window becomes landscape, still centred at 58% of the height. The Pod's minimums are recomputed from the new board.
- **Firmware**
  - A new settings value `display: "ips-2.4"`, still settings version 1. `mod_tft.h` sets up a 320×240 landscape panel for it.
  - The `"oled-1.3"` and `"ips-1.69"` paths stay as they are.
  - `mod_face.h` and the clock lay out for 320×240 landscape, and still draw correctly at 240×280 and 128×64 for old bots.
  - The start-up log line names the new screen.
  - **Glances** (my call, from the builder check): colour-screen faces gain the landing page's glance, the eyes looking aside for a moment every few seconds. The OLED face is unchanged. The smile stays as it is today, shown on bodies without a neck.
- **App 3D model:** `parts3d.tsx` and `Viewer.tsx` draw the new board and window.
- **Build guide and build pack:** the wiring steps move from I²C to SPI wiring for Classic and Retro TV, and the troubleshooting text covers the new screen. The pack's settings image carries `display: "ips-2.4"`.
- **Landing page:** the story's face plate and meshes show the bigger landscape screen on all bodies, regenerated with `npm run landing:meshes`.

## From the electronics review (folded in)

These four findings from the electronics and IoT review touch the screen change directly, so they ship with it:

- **Slower screen bus over jumpers.** The SPI write clock for the 2.4" screen is 20–27 MHz, not the 40 MHz `mod_tft.h` uses today. Twenty-centimetre Dupont wires that flex at every nod give screen garbage at 40 MHz.
- **Backlight current.** Choose, and describe in `parts.ts`, a module whose BLK pin switches the backlight through a transistor. If a module drives the LEDs straight from BLK, the guide says to tie BLK to 3V3 and the firmware treats brightness as fixed.
- **Wires through the neck.** Classic and Retro TV now run about 10 wires through the neck: 8 screen wires plus the button.
  - The neck channel widens to fit them.
  - The guide adds a strain-relief step: a cable tie anchoring the bundle on each side of the neck, with a slack loop so the wires aren't pulled tight when the head nods.
- **Pins are named, not positioned.** The wiring step warns that 2.4" screens from different sellers put their pins in different orders. Match the printed labels; BL, BLK and LED all mean backlight.

## Constraints

- The universal firmware still fits its 3 MB app slot and still compiles with the pinned toolchain.
- Pod speaker, mic, button and buzzer placement keeps working with the larger board.
- Repo hygiene as before: no person or client names, no attribution lines.

## Left to the builder

- Exact module dimensions, once confirmed against a datasheet.
- The face layout at 320×240: proportions and font sizes.
- Exact head-minimum numbers.
- How the board is held: a ledge, clips or screws, whichever prints without supports.
- Test structure.
