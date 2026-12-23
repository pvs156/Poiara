# Poiara

Describe a small desk robot in a sentence. Poiara designs a body you can 3D print, picks the parts, plans the wiring, prepares the software, and takes you through building it. The software goes onto the board from your browser, over USB.

**Try it: https://poiara.prashanthpvs862.workers.dev**

![The landing page: a red desk robot under the words "Idea to alive."](docs/images/landing.webp)

![The builder: a chat with the wiring step in hand on the left, and the robot cut open on the right with its wires going in](docs/images/builder.webp)

## Where it stands

**Nobody has physically built one yet.** The shapes, wiring, power figures and firmware are checked by software: the tests build the real CAD models, check that parts and wires fit, compile the firmware, and walk through the build guide in a browser. None of that replaces a real print on a real desk. Part sizes come from Poiara's catalogue, and some are nominal: measure your parts with calipers before you print, and expect to find problems. If you do, [open an issue](https://github.com/pvs156/Poiara/issues).

## What it does

- **Chat.** You say what the robot should be and do, and change it the same way. A language model reads the messages; without one, built-in rules read the common requests.
- **Body.** A few body styles, shaped around the chosen parts, as files for your slicer.
- **Parts and wiring.** A shopping list with links and estimated prices, and a wiring plan with every pin.
- **Try it on screen.** See what the robot will show and when, before you build it.
- **Build guide.** One step at a time, with the robot in 3D beside it.
- **Install.** One firmware for every design, for the ESP32-S3, plus the settings of yours. This needs Chrome or Edge on a computer. In another browser, download the files and follow `FLASH.txt`.
- **Accounts are optional.** Designs live in your browser. Sign in with a passkey to have them on other computers.

## Run it

You need Node 24.

```bash
npm install
npm run dev                    # the site, on http://localhost:3123
```

That is enough to design a robot, with the built-in rules reading your messages. For accounts and everything else that needs the server, run it beside the site:

```bash
npm run worker:migrate:local   # once: creates the local database
npm run worker:dev             # the server, on port 8787; the site sends /api/* to it
```

To install onto a board from your own copy, build the firmware first:

```bash
bash scripts/setup-toolchain.sh   # Arduino tools for the ESP32, a large download
npm run firmware:build
```

[DEPLOY.md](DEPLOY.md) has how to put it online, and the keys the language model needs.

## Test it

```bash
npm test          # logic, CAD, screens and firmware; the compile tests run when arduino-cli is installed
npm run e2e       # the site in a real browser (npx playwright install chromium, once)
npm run lint
```

## How it is laid out

| Folder | What is in it |
| --- | --- |
| `src/app` | The pages. The site is a static Next.js export. |
| `src/landing` | The landing page and its 3D scene |
| `src/ui` | The builder: the chat, the robot, the detail pages and the build guide |
| `src/chat`, `src/intake`, `src/ai` | From words to a design, with the model or with rules |
| `src/model`, `src/stores` | The design document and what the browser keeps |
| `src/catalog`, `src/derive` | Features and parts, and what follows from them: the parts list, pins and power |
| `src/geometry`, `src/print` | The bodies, made with [replicad](https://replicad.xyz) in a web worker, and the print files |
| `src/check`, `src/feasibility` | What can be known to work, and what can't, before building |
| `src/guide`, `src/commission` | The build steps and the checks at the end |
| `src/behavior`, `src/sim` | What the robot does and when, and the preview of it |
| `src/firmware`, `src/flash`, `src/devices` | Installing over USB, and the robots you have installed |
| `src/export` | The build pack: everything for one design in a zip |
| `firmware/poiara` | The robot's own code (Arduino, C++) |
| `worker` | The server: a Cloudflare Worker with a small database |
| `tests` | Unit tests by area, and browser tests in `tests/e2e` |
| `docs/superpowers` | Design notes and plans |

## Licence

Poiara is under the [MIT licence](LICENSE). The software inside it keeps its own licences: the site lists them at `/licences`, and the build pack has the firmware's in `firmware/LICENSES.txt`.

After changing the firmware's library versions, run `npx tsx scripts/build-firmware-licences.ts`. The icons and the shared picture come from `npx tsx scripts/brand-images.ts`.
