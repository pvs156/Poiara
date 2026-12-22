# Poiara

Describe a small desk gadget in plain words, shape its 3D-printable body, and get everything you need to build it: printable pieces, a parts list, wiring, compiled firmware, and an interactive visual build guide that installs the software from the browser.

v1 builds one kind of thing well: a **desk bot** with a clock, reminders, an animated face, an alarm sound, a dismiss button and a nodding head, in two styles (Rounded cube, Retro TV).

## Run it

```bash
npm install
./scripts/setup-toolchain.sh   # arduino-cli + ESP32 core + libraries (~500 MB), needed to compile firmware
npm run dev                    # http://localhost:3000
```

Optional: Poiara uses Claude to read your description when credentials are available (`ant auth login`, or `ANTHROPIC_API_KEY` in `.env.local`). Without them, a built-in keyword matcher does the same job for the supported features.

Flashing from the browser needs **Chrome or Edge** on a computer (Web Serial). In other browsers, download the firmware files instead and follow the `FLASH.txt` that comes with them.

## Tests

```bash
npm test          # unit + geometry + firmware (firmware compile tests run when arduino-cli is installed)
npm run e2e       # Playwright: design flow, build guide, full acceptance
```

## What is and isn't verified

Verified by tests: feature mapping, part selection, pin assignment (no strapping/USB/flash pins), shell fit and ±20° nod clearance checks, real CAD geometry for both styles, firmware that compiles for the ESP32-S3 (full desk bot and a no-screen build), the build pack contents, and the guide.

Not verified yet: a real print and assembly. Part sizes are from Poiara's catalogue, not a datasheet — measure your parts with calipers before printing. Firmware behaviour on real hardware (display, servo, Wi-Fi setup, reminders) has not been bench-tested.

## Layout

- `src/model` – the project document (single source of truth) and its store
- `src/catalog` – parts library and feature catalog
- `src/ai` – description → features (Claude or rules)
- `src/derive` – parts list, pin assignment, wiring diagram
- `src/geometry` – parametric shell (replicad/OpenCascade in a Web Worker), fit and nod checks
- `src/firmware` – hand-written firmware modules, generator, compile client; `src/app/api/compile` runs arduino-cli
- `src/guide` – build guide steps, troubleshooting, printable guide
- `src/flash` – Web Serial flashing (esptool-js)
- `src/export` – build pack (STL, 3MF, BOM, wiring, firmware, guide)
- `docs/superpowers` – design doc and implementation plan
