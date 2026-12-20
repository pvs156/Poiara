# Poiara feedback round: Design

*Date: 2026-12-20. Status: draft for approval.*

## 1. Intent and why

The owner reviewed Poiara with a tester and came away with five changes:

- **Live bot logs:** connect the bot and see what it prints.
- **Location-aware parts links:** links that match the buyer's country.
- **Three standard bodies, including a single-body big-screen bot:** people pick a body; customisation happens in features.
- **Add-on speaker and microphone:** for spoken reminders and voice commands.
- **Individual login:** so designs follow a person across devices.

Uploading your own body is explicitly later.

**What success looks like:**
- A first-time builder picks one of three bodies and ticks the features they want, including a voice.
- They buy parts from their own country's Amazon store.
- After installing, they see on screen what the bot is doing.
- Signed in with a passkey, they find their design on their other computer.

## 2. Goals, non-goals, anti-goals

**Goals (all five, built in parallel tracks; see §6):**
- **A. Logs + region:** a live bot log in the guide; a country picker that drives every buy link.
- **B. Three bodies:** Rounded cube (two-piece, nods), Retro TV (two-piece, nods) and the new **Pod** (one piece, big colour screen, no nod).
- **C. Voice:** add-on speaker and microphone parts for any body, spoken reminders, and push-to-talk voice commands.
- **D. Login:** passkey sign-in; designs, waitlist entry and installed bots saved to the account.

**Non-goals:**
- Uploading your own body.
- Local (non-US) prices or currency conversion.
- Wake words or always-listening.
- Password, email or Google sign-in.
- Sharing designs with other people.
- More voice commands than the five in §5.3.

**Anti-goals:**
- **No listening without asking:** audio never leaves the home unless the talk button is held.
- **No forced sign-in:** the app keeps working signed out, with designs saved in that browser, exactly as today.
- **No shared voice access:** one bot's key can't use another's voice quota or see another account's data.
- **No firmware split:** still one universal firmware. The pod's colour screen and the voice parts are switched on by the settings file, never by a separate build.
- **No reinstall wipe:** a reinstall doesn't wipe Wi-Fi, reminders or the cached reminder audio (nvs and the audio file storage are never written by Install).
- **No secrets in the repo or browser code:** this is unchanged.

## 3. Constraints

**Hosting stays as deployed** (see `2026-12-19-poiara-deploy-design.md`):
- Cloudflare free plan: static Next export plus one Worker, with D1 `poiara`.
- The settings image is 4 KB at 0x310000; nvs is never written.

**New Cloudflare pieces (free tier):**
- **Workers AI binding `AI`:** speech-to-text (a Whisper model) and text-to-speech. Free allowance about 10,000 "neurons" a day; past it, voice answers with a short "I can't talk right now" and the chime-only reminder path.
- **Claude:** reads the command from the transcript (same model and fallbacks as `/api/map`), with a rules fallback.

**Board pins:** the ESP32-S3 DevKitC-1 has enough pins for:
- the OLED (I²C, 2 pins) or the colour screen (SPI: SCK, MOSI, CS, DC, RST, backlight);
- the amplifier (I²S: BCLK, LRC, DIN);
- the microphone (I²S: SCK, WS, SD);
- the talk button, buzzer, servo and button.

`assignPins` must keep I²S and SPI off the strapping pins and away from the USB pins (GPIO19 and 20).

**Browser:** logs use Web Serial (Chrome or Edge on a computer), the same as Install. Passkeys need a current browser; Safari, Chrome, Edge and Firefox all support them.

## 4. Approaches considered

**Parallel or sequential:** chosen to build in parallel. Track A, track B+C and track D each go in their own session, on their own branch, test-first. B and C are one track, because both change the parts list, the shapes, the settings format and the firmware.

**Pod screen:**

| | Option | Trade-off | Decision |
|---|---|---|---|
| **1** | **1.69" 240×280 colour IPS (ST7789, SPI)** | Fills the near-square rounded window in the owner's sketch, and allows a colour face; needs a colour graphics library and 6 pins | **Chosen** |
| 2 | 2.42" 128×64 OLED (SSD1309) | Same library as today, but wide and short (2:1): wrong shape for the window | Rejected |

**Colour graphics library:** use **LovyanGFX**, because it's configured at run time, so one firmware can drive whichever screen the settings name. TFT_eSPI is rejected because it's configured at compile time, which breaks the universal firmware.

**Login:**

| | Option | Trade-off | Decision |
|---|---|---|---|
| **1** | **Passkeys (WebAuthn)** | No passwords or emails stored, no owner setup; crossing phone ecosystems needs a QR scan | **Chosen by the owner** |
| 2 | Sign in with Google | One click; owner sets up an OAuth app; Google learns who uses Poiara | Later, if testers ask |
| 3 | Email link | Needs an email service and a custom domain | Blocked for now |

**Voice:** server-side speech is chosen: the bot records, the Worker transcribes, interprets and speaks. On-device recognition on an ESP32-S3 is rejected, because it's too limited for free-form "remind me at 3 to stretch".

## 5. The design

### 5.1 Track A: live logs and regional links

**Logs:**
- **Component:** `BotLog`. It opens the USB serial port at 115200 baud after Install finishes, reusing the port the flasher released, and shows the bot's lines live under the heading "Your bot says".
- **Controls:** the last 200 lines, auto-scroll, a "Copy" and a "Clear" button.
- **Connecting later:** the button "See what my bot is saying" on the Install and Test-it guide steps connects at any time.
- **On disconnect:** it shows "The bot disconnected. Plug it back in and press See what my bot is saying."
- **Without Web Serial:** the same "Chrome or Edge" note as Install.
- **The start-up line** is printed at boot by the firmware: track B+C adds it, since that track owns the firmware. It reads: `Poiara <version> · body <style> · features: <list> · display on <pins>` or `Poiara <version> · Not set up yet: install again from Poiara`.

**Region:**
- **Data:** each part gets `search: string` (store search words) and `aliSearch: string` instead of fixed `buyLinks`. Links come from `buyLinks(part, country)`.
- **Amazon stores:** US `.com`, India `.in`, UK `.co.uk`, Germany `.de`, France `.fr`, Italy `.it`, Spain `.es`, Netherlands `.nl`, Sweden `.se`, Poland `.pl`, Canada `.ca`, Mexico `.com.mx`, Brazil `.com.br`, Australia `.com.au`, Japan `.co.jp`, Singapore `.sg`, UAE `.ae`.
- **Any other country:** amazon.com plus AliExpress, with the note "No Amazon store for your country yet; these links ship internationally."
- **Country picker:**
  - shown on the Parts step as "Buying in: [country ▾]";
  - defaults from `navigator.language`'s region, falling back to US;
  - saved in the project (`project.region`, ISO country code; older saved projects default on load).
- **Every place that shows links uses the chosen country:**
  - the parts list;
  - the build pack's `parts/bom.csv`;
  - the guide's "Check your kit" step;
  - the printable guide.
- **Prices:** still the catalog's US numbers, labelled "US price".

### 5.2 Track B: three bodies

**Body lineup:**
- **Rounded cube and Retro TV** stay as they are: two pieces, nodding head, 1.3" OLED.
- **Pod** (style id `pod`, shown as "Pod") is the owner's sketch:
  - a pillowy rounded cube with softly bulged panels and visible panel seams;
  - a large rounded-rectangle screen window in a recessed bezel;
  - two stubby round feet;
  - a short round stub on top that holds the talk button;
  - two round holes on one side, for the microphone and the speaker grille;
  - a small embossed logo mark in the lower front corner.
- **Pod print pieces:** a front shell (`body`) and a back plate (`back`), screwed together, no supports. No `head`, `neck` or `pin`; a project on the pod has no servo, and the nod feature is unavailable there.
- **Pod size (designer's call; the sketch is described here, not committed):** body 90 mm wide × 80 mm deep × 92 mm tall, plus 6 mm feet.
  - **Screen window:** the screen's visible area plus a 2 mm bezel lip, centred left to right, with its centre at 58% of the body height.
  - **Feet:** two 22 mm discs, 30 mm apart.
  - **Top stub:** 16 mm across, 8 mm tall, centred.
  - **Side holes:** a 6 mm microphone hole and a 24 mm speaker grille, on the right side.
  - **Logo:** a 7 mm embossed mark, front lower-left.
  - **Inside:** the board lies flat on the floor, the amplifier and speaker sit against the right wall, and the microphone sits behind its hole.
  - **Override:** the builder may grow the body if the fit checks need it, and says so.

**Pod display:**
- **Part:** `ips-1.69-st7789`, 240×280, SPI, 3.3 V.
- **Pin wiring:** wires and pins are assigned by `assignPins` like every other part.

**Where it shows up:**
- **Parts step:** the body choice changes the default display; the pod gets the colour screen.
- **Features step:** a feature the body can't do (nod on the pod) shows as unavailable, with "The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod."
- **Landing page:** the body switch gains "Pod". The pod gets its own prebuilt landing mesh, and in the story it smiles instead of nodding.
- **Guide:** `buildGuide` produces the pod's own steps: no neck or servo steps, and the screen goes in before the back plate.

**Printability:** the existing printability, fit and layout checks cover the pod:
- every piece fits a 220 × 220 × 220 mm bed;
- the screen and parts don't collide;
- the window matches the screen's visible area plus the bezel lip.

### 5.3 Track C: speaker, microphone, voice

**New parts:**
- `amp-max98357a`: an I²S amplifier board, with a 28 mm 8 Ω speaker as a separate catalog part `speaker-28mm`.
- `mic-inmp441`: an I²S microphone board.
- **No separate talk button:** the existing button (`button-tact-12mm`) does both jobs. A quick press dismisses a reminder or nods/smiles; holding it for 0.4 s or longer starts talking. The cube and TV keep it on the head; the pod has it in the top stub. Voice needs the button, so ticking voice adds it.
- **No buzzer with a speaker:** when the speaker is fitted, chimes and the alarm sound play through it and the buzzer is dropped from the parts list.

**New features:**
- **"Speaks out loud"** (`speech`): needs the amplifier and speaker.
- **"Voice commands"** (`voice`): needs speech, the microphone, the button and Wi-Fi.

Both are available on all three bodies. On the cube and the TV, the speaker and microphone go in the body piece's side wall, which needs new cutouts; the talk button goes on top of the head. On the pod they use the side holes and the top stub.

**Pins:** a fully loaded pod needs about 15 signal pins. `assignPins` grows its safe-pin pool beyond today's 12 `DEFAULT_SIGNAL_PINS`, still never using strapping pins, the USB pins (GPIO19 and 20), or the board's flash and PSRAM pins (GPIO26–37 on N8R8).

**Settings file (still version 1; missing fields mean "not fitted"):**
- `display` (`"oled-1.3"` or `"ips-1.69"`).
- New pins: `pins.tft` (`{sck, mosi, cs, dc, rst, bl}`), `pins.amp` (`{bclk, lrc, din}`), `pins.mic` (`{sck, ws, sd}`). The talk button is the existing `pins.button`.
- `server` (the site's origin).
- `device` (the bot's key, see below).

Older firmware ignores fields it doesn't know.

**Firmware:**
- **Colour screen:** LovyanGFX drives the ST7789 when `display` is `ips-1.69`. The face is drawn by one `face` module onto either screen; on the colour screen it gets coral cheeks, matching the landing page.
- **Talk button:** while held, the bot records 16 kHz mono 16-bit audio (up to 8 s) and posts it to `/api/voice` with its device key, then plays the reply.
- **Spoken reminders:** when a reminder is added on the bot's page, the bot fetches its speech from `/api/tts` and stores it in the SPIFFS partition (the spiffs entry in `partitions.csv`), which Install never writes. At reminder time it plays a chime and then the stored speech, with no network needed. If the speech isn't cached, it plays the chime only.

**Device keys:**
- The key lives on the bot only: in its settings partition. The browser never saves it in the project, localStorage, the exported project file or synced designs.
- **First install:** before writing, Install reads the bot's current settings partition (esptool can read flash).
  - If the partition holds a device key, that key is reused.
  - Only a bot with none gets a new one from `POST /api/bots`: 32 random bytes, base64url. The Worker stores only its hash, in the `bots` table.
- **Reinstall:** keeps the same key, the same `bots` row, the same daily limits and the same account link.
- **Limits:** `POST /api/bots` allows 5 new bots per visitor per day and 100 per day site-wide. The site-wide voice cap (300 a day) still bounds the total spend whatever the number of keys.
- The key goes into the settings file.
- If the person is signed in (track D), the bot is linked to their account. Signed out, it's an anonymous bot with the same limits.

**Worker routes:**
- **`POST /api/voice`** takes `audio/wav` and the `Authorization: Bot <key>` header. It:
  1. transcribes with Workers AI;
  2. asks Claude for one of five intents with structured output: `remind {time, text}`, `time`, `next_reminder`, `cancel_last`, `say_hi`, or `unknown`;
  3. answers with JSON `{intent, args, say}` plus speech audio for `say`.

  The bot performs the intent itself: it adds or cancels reminders and reads its own clock, because reminders live on the bot.
- **`POST /api/tts`** takes `{text}` (200 characters or fewer) with the device key and returns speech audio.
- **Limits:** voice 30 requests a day per bot and 300 a day site-wide (Claude plus Workers AI); TTS 50 a day per bot. Past a limit, the reply is a canned "I can't talk right now, try again tomorrow" clip served as a static file.
- **Privacy:** audio is never stored or logged. The transcript is used for the one request and not kept.

**Voice commands (the owner approved these five):**
- "Remind me at 3 to stretch"
- "What time is it?"
- "What's my next reminder?"
- "Cancel that"
- "Say hi": the bot nods, or smiles on the pod.

### 5.4 Track D: passkey login

**Worker:**
- **Library:** `@simplewebauthn/server` on the Worker.
- **Routes:**
  - `POST /api/auth/register/options` and `/register/verify`
  - `POST /api/auth/login/options` and `/login/verify`
  - `POST /api/auth/logout`
  - `GET /api/me`
- **Relying party:** the site's own host. Credentials are scoped to `poiara.<subdomain>.workers.dev` today; a later custom domain means re-registering, and the design says so in DEPLOY.md.
- **Sessions:** a random session id in an `HttpOnly; Secure; SameSite=Lax` cookie, with only its hash stored. Sessions expire after 30 days, extended on use.

**D1 tables (new migration):**
- `users(id, created_at)`. No email, no name.
- `passkeys(credential_id PK, user_id, public_key, counter, transports, created_at)`
- `sessions(id_hash PK, user_id, expires)`
- `designs(id PK, user_id, name, doc JSON, updated_at)`
- `bots.user_id` (nullable; the `bots` table comes from track C's migration, so D adds the column)
- `waitlist.user_id` (nullable)

**Designs:**
- `GET/PUT/DELETE /api/designs[/:id]`, owner-only, with docs validated by the existing project schema and at most 256 KB each.
- **Several designs for everyone, signed in or not:**
  - The browser store goes from one project to a list plus an "open design" pointer. The existing single project migrates in as the first entry.
  - "My bots" lists them, with New, Open, Rename and Delete.
- **Signing in on a device:**
  - Local designs the account doesn't have yet are uploaded as extra designs, never overwriting.
  - The account's designs are then downloaded.
  - The design that was open stays open.
- **Saves:** each design carries `updated_at`.
  - Opening a design takes the newer of the local and account copies.
  - Saving sends the local copy with the `updated_at` it was based on.
  - If the account copy has moved on since, the save keeps both: the other copy is stored as "<name> (from another device)". Nothing is lost silently.

**App:**
- **Header button:** "Sign in" in the `/make` header. The first time, it offers "Create a passkey".
- **Signed in:**
  - **My bots:** a list of saved designs.
  - **Saving:** the current design saves to the account (debounced) as well as to the browser.
  - **First sign-in:** the browser's current design is uploaded.
- **Account panel:**
  - "Add another passkey", with a warning while there's only one: "If you lose this device, you'll lose this account. Add a second passkey."
  - "Sign out".
  - "Delete my account", which removes the user, passkeys, sessions and designs, and unlinks bots.
- **Signed out:** exactly as today.

**Limits:** auth endpoints are limited to 10 a minute per visitor, with the same D1 counter as today.

## 6. How the work is split

| Track | Branch | Owns | Touches others' files? |
|---|---|---|---|
| A | `feat/logs-region` | `src/ui/guide/BotLog.tsx`, the Parts step's region picker, `buyLinks()`, region data | `src/catalog/parts.ts` (adds `search`/`aliSearch` to every part) |
| B+C | `feat/pod-voice` | `firmware/poiara/*`, `src/geometry/styles/*`, `src/firmware/settings.ts`, new parts and features, `worker/src/voice.ts`, `tts.ts`, `bots.ts`, migration `0004` | `src/catalog/parts.ts` (adds parts); the landing page (pod body) |
| D | `feat/passkeys` | `worker/src/auth*.ts`, `designs.ts`, migration `0005`, the `/make` header and account UI, `src/model/store.ts` sync | `worker/src/index.ts` (routes) |

**Merge order:** A, then B+C, then D. Each later branch rebases on `main` before merging. The shared files (`parts.ts`, `worker/src/index.ts`, `package.json`) only gain entries, so conflicts are small.

**The contracts between tracks, fixed here:**
- `Part.search` and `Part.aliSearch` (A defines them; B+C's new parts use them).
- `bots(id TEXT PK, key_hash TEXT UNIQUE, name TEXT, created_at TEXT, last_seen TEXT)` (C creates it; D adds `user_id`).
- `POST /api/bots` returns `{ id, key }` (C), and D's session cookie, when present, links the bot.

## 7. Testing

**Every track:**
- Tests are written first and fail first.
- The full suite passes in dev mode and against the static build (`E2E_STATIC=1`).
- The firmware compiles in CI.

**A:**
- `buyLinks(part, country)` covers every store, plus the fallback.
- The region default comes from the browser language.
- The parts list, BOM CSV and guide kit step all show the chosen store.
- `BotLog` is tested with a fake serial port: lines appear, the list caps at 200, and unplugging shows the disconnect message.

**B+C:**
- **Pod geometry:** fits the bed; screen window size; no collisions; no supports.
- **Settings:** encode and decode with the new fields, and old settings without them still decode.
- **Host parser test:** extended to the new fields.
- **Pins:** `assignPins` puts I²S and SPI on safe pins.
- **Worker:** voice and TTS are tested with fake AI and Claude bindings: the five intents, an unknown command, over-limit, a bad key, and audio that's too long.
- **e2e:** the pod body is selectable, and the nod feature shows as unavailable on it.

**D:**
- **WebAuthn ceremonies:** register and log in with a simulated authenticator (Playwright's virtual authenticator via Chrome DevTools).
- **Sessions:** a session cookie is required for designs, and cross-account access is refused.
- **Account deletion:** removes everything.
- **Signed-out flow:** unchanged.

**Hardware (owner, manual):**
- Build the pod with the colour screen.
- Install it, and watch the log.
- Add a reminder and hear it.
- Ask "What time is it?".

## 8. What the owner decided

- Build A, B, C and D; leave out "upload your own body".
- Build them in parallel.
- The third body is the owner's pod sketch: one piece, big screen. The lineup is Rounded cube, Retro TV and Pod.
- Speaker and microphone for spoken reminders and voice commands.
- The five voice commands in §5.3.
- Login is for saving designs across devices, with passkeys.

## 9. Calls made by the designer (correct any)

- The pod's screen is a 1.69" 240×280 colour IPS (ST7789), driven by LovyanGFX; the cube and the TV keep the 1.3" OLED.
- The pod doesn't nod; on it, "Say hi" smiles.
- On the cube and the TV, the speaker and microphone go in the body's side wall and the talk button on the head's top.
- Server-side speech through Workers AI, with Claude for the command; the bot performs the command.
- Spoken reminders are fetched once and cached in the bot's file storage, so they play offline.
- Device keys are issued at Install and stored as hashes; they work signed out and link to the account when signed in.
- Voice limits: 30 a day per bot and 300 a day for the site; TTS 50 a day per bot.
- 17 Amazon stores plus an AliExpress fallback; prices stay US and are labelled.
- Passkey accounts hold no email or name; there's a delete-account option; sessions last 30 days.
- The settings format stays version 1, with new optional fields.
- Pod size: 90 × 80 × 92 mm body plus 6 mm feet; window centre at 58% height; speaker and microphone on the right side.
- One button for dismiss and talk (press or hold); no buzzer when the speaker is fitted.
- Device keys live only on the bot. Install reads them back and reuses them, so a reinstall keeps the same key. New bots are limited to 5 per visitor and 100 a day.
- Everyone gets several designs. Signing in uploads local designs as extras and never overwrites; conflicting saves keep both copies.
- The owner's sketch is described in words, not committed to the public repo.
- Merge order is A, then B+C, then D.

## 10. Left to the builder

- **Pod geometry:** the exact bulge, seam and fillet values, and the screw-boss positions, as long as the checks in §7 pass.
- **Audio codecs:** WAV or MP3 for replies, and the matching playback library on the bot.
- **Workers AI models:** the exact speech-to-text and text-to-speech model ids.
- **Logs:** how the log view shares the USB port with the flasher.
- **Tests:** the exact test harness for WebAuthn.
