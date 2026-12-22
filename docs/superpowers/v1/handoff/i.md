# Stream I handoff

Item 13, "Device management": built. Item 14, "Firmware updates and recovery": built.

Nothing here has run on a physical robot. Every test uses fake ports, fake loaders or a host build of the firmware's pure code.

## Item 13: each numbered behaviour and the test that proves it

Files are in `tests/v1/i/` unless a path is given. "e2e" is `tests/e2e/v1/i.spec.ts`.

| # | Behaviour | Proved by |
|---|---|---|
| 1 | Records, upsert, remove, `deviceForDesign`, `pendingFor`, status text | `devices.logic.test.ts` (whole file), `devices.pending.test.ts` (whole file) |
| 2 | Deleting a design keeps its robot and the installed snapshot | `myRobots.test.tsx` "outlives its design: the installed copy is still shown"; `devices.logic.test.ts` "one broken record is dropped alone, and a record from before the newer fields still loads" |
| 3 | A finished install records the robot and emits `install:succeeded`; a failed or cancelled one does neither | `installPanel.test.tsx` "adds the robot with the installed design, names it after the design, and announces it once", "records the design as it was at the press, not as it was edited or switched while it ran", "nothing is recorded and nothing is announced" (three cases); e2e "an install puts the robot in My robots, and it is still there after a reload", "an install that fails records nothing" |
| 4 | Overrides survive a reinstall; first name from the design's name; the design's time zone | `install.test.ts` "a first install names the robot after the design's name, not the prompt", "a reinstall keeps the robot's own name, time zone, blink and nod"; `installPanel.test.tsx` "reinstalling a known robot keeps its own name, zone, blink and nod, and leaves the other robot alone", "the design's own time zone is the one installed and announced" |
| 5 | "My robots" in the top bar, one card per robot | `myRobots.test.tsx` "is a top-bar item of stream I", "shows nickname, suffix, design, firmware, install date, last contact and the robot's own address" |
| 6 | The status line; no connection is inferred | `devices.logic.test.ts` "without a live link to this robot it is always the not-connected line"; `myRobots.test.tsx` "reads the robot, updates the contact and the reading, and says connected only while the link is open" |
| 7 | Check over USB, choose another robot, wrong robot, no answer, "Changed on the robot since install" | `devices.usb.test.ts` "checkRobot"; `myRobots.test.tsx` "Check over USB" and "Changed on the robot since install" |
| 8 | Saved, Installed and Pending kept apart; rewiring or reprinting needs a full install | `myRobots.test.tsx` "keeps the three states apart: editing the open draft changes Pending, and Installed stays deep-equal"; `devices.pending.test.ts` "a change to parts, pins or body needs rewiring or reprinting, then a full install" |
| 9 | Apply over USB, only on the press, only to this robot | `devices.usb.test.ts` "sendSettings"; `myRobots.test.tsx` "Apply over USB" |
| 10 | Reminders stay on the robot; the card links to its address | `myRobots.test.tsx` "shows nickname, suffix, design, firmware, install date, last contact and the robot's own address" |
| 11 | Firmware: `settings.get`, `settings.set`, own address and setup network, page shows suffix and version | `identHost.test.ts` (whole file): `ident_core.h`, and the real `mod_ident.h`, `mod_wifi.h` and `mod_web.h` with stand-ins for the hardware |
| 12 | Backup and restore | `devices.backup.test.ts`; `myRobots.test.tsx` "Backup and restore"; e2e "a settings backup downloads without the key, and restoring it waits for the press" |
| 13 | Remove asks first and says the robot is unchanged | `myRobots.test.tsx` "Remove asks first, says the robot is unchanged, and removes only that card"; e2e "on a phone-width screen the cards fit, and removing one asks first" |

## "Software must prove"

| Statement | Test |
|---|---|
| Two robots, two cards; a name applied to one changes only that record and that robot | `myRobots.test.tsx` "two robots: a name applied to one changes only that record and only that robot"; e2e "two robots: each is added, checked and renamed on its own" |
| No live link: the not-connected line. "Synced" is not in `src/ui/robots/` | `devices.logic.test.ts` "without a live link…"; `myRobots.test.tsx` 'src/ui/robots never says "Synced", nor claims a physical test' |
| Editing the draft changes Pending, Installed stays deep-equal | `devices.pending.test.ts` "editing the draft lists the change and leaves the installed snapshot deep-equal" |
| A MAC mismatch refuses `settings.set` and writes nothing | `devices.usb.test.ts` "a MAC mismatch refuses, and nothing reaches the other robot"; `myRobots.test.tsx` "a MAC mismatch refuses, sends nothing and writes nothing" |
| A backup has no `device` or `server`; a restore sends only the four fields | `devices.backup.test.ts` "holds the last read settings, with no device key, no server and no Wi-Fi details"; `myRobots.test.tsx` "a restore fills the form, and only the press sends name, time zone, blink and nod" |
| A failed install changes and emits nothing | `installPanel.test.tsx` "nothing is recorded and nothing is announced" |
| `ident_core.h` host test | `identHost.test.ts` |
| A loader without the new method still installs | `install.test.ts` "a loader that cannot tell the MAC, or fails to, still installs: the robot is just not known" |

## Known red tests

Three frozen tests in `tests/v1/foundation/firmwareHooks.test.ts` fail on this branch because they require `mod_ident.h` to stay the empty stub. See `docs/superpowers/v1/requests/i-01.md`. They need a foundation change; no test was edited. G and H fill `mod_behavior.h` and `mod_check.h`, which the same tests check.

## Choices a reviewer should know

- When the installer can't read the MAC, the install still finishes and `install:succeeded` carries `mac: null`, but no robot is recorded. The panel says so and points to "Add a robot over USB".
- Apply sends only the fields that were edited. After loading a backup it sends all four.
- When `settings.set` gets no reply, the card says the robot may or may not have the change. It records nothing.
- `DeviceRecord` has four extra optional fields: `designName`, `zone`, `ownAddress`, `reportedFirmware`. Older records load without them.
- Once two robots are allowed by the browser, "Check over USB" opens the browser's port picker, because the shared link only skips it when exactly one port is allowed.

## Open: needs hardware, a second builder or the owner

- Two physical robots on one network: distinct names and setup networks, and changing one leaves the other alone.
- The MAC the installer reads equals the MAC the firmware reports, on real boards, in Chrome and Edge (decision 9). If they differ, a card would refuse its own robot.
- `settings.set` and restart behaviour on a real robot. It saves to flash inside the command handler; how long that takes on a board has not been measured.
- Owner decision 2 for device records. Until then the dialog says "Saved in this browser only".

## Item 14: each numbered behaviour and the test that proves it

`updateUi` is `updateUi.test.tsx`, `update` is `update.test.ts`, `compat` is `compat.test.ts`, `merge` is `merge.test.ts`, `records` is `devices.update.test.ts`, all in `tests/v1/i/`.

| # | Behaviour | Proved by |
|---|---|---|
| 1 | Manifest fields, all optional when reading; chip id checked in the images by the build and the download | `compat` "the manifest" (whole block); `update` "an image built for another chip is refused, whatever the manifest says" |
| 2 | `checkCompatibility`, inside the plan, before any write and before any key request | `compat` "checkCompatibility" (whole block); `update` "a board that can't run this firmware is refused before any write" (three cases), "does not stop the install, and is given back as not identified"; `updateUi` "is named after the press, and what can't be told reads not identified" |
| 3 | Optional `mac()`, `flashBytes()`, `md5()`; the chip description is used | `update` "a board it can report is given back", "a loader that can't, or fails to, still installs, but nothing says it was checked" |
| 4 | Installed version: the robot's answer, else the record, else "unknown or custom build" | `records` "is the bot's word, else this browser's record, else unknown"; `updateUi` "a robot that doesn't answer: the version is this browser's record, and it can still be installed" |
| 5 | Replaced and Kept lists follow the keep box; the old sentence stays | `updateUi` "two lists that follow the keep box, and the old sentence stays" |
| 6 | "Update or reinstall": look, board, both versions, notes, Confirm | `updateUi` "shows the board, both versions and the notes, and writes only after Confirm"; e2e "a robot's card updates it after a look and a Confirm; leaving the page while it writes asks first" |
| 7 | Backup without the key; `mergeSettings`; the keep box is ticked for a known device | `merge` (whole file); `update` "are handed over without the key before the first write, and kept when asked"; `records` "is stored as pending, with the backup also on the robot's record"; `updateUi` "the box is ticked for a design whose robot is known, and the bot's own values stay", "unticked, the design's values go on, and the browser forgets the robot's own" |
| 8 | MD5 read back; then the version from `hello`; two lines | `update` "compares every written region before the restart"; `records` "after the restart"; `updateUi` "after the write" (whole block) |
| 9 | Pending before the first write, cleared on success; warning on leaving; steps and Retry in the panel and My robots | `records` "an install that starts"; `updateUi` "an install that is interrupted" (whole block); e2e "an interrupted install is still there after a reload, and Retry puts the robot's settings back" |
| 10 | `install:succeeded` after every successful install | `updateUi` "is still pending after a reload…" (fires once, on the retry), "shows the board, both versions and the notes…" (from the card) |
| 11 | Earlier releases only from the manifest; reinstalling the current version from the card | `compat` "earlier releases come only from the manifest, never the current one; this version names none"; `updateUi` "shows the version, what is new, and that there is no earlier version"; `records` "a reinstall from the card is the installed design, not the edited draft, on that robot only" |
| Seam 5 | The button is off while a blocking check fails, and lists it | `updateUi` "a blocking check turns the button off and is listed; one that doesn't block is not", "a blocking check turns Confirm off and is listed" |

### "Software must prove", item 14

| Statement | Test |
|---|---|
| ESP32-C3 or 4 MB: refused before any write, no request to `/api/bots` | `update` "a board that can't run…"; e2e "another board is refused with its reason, nothing is written, and no key is asked for" (the C3 case) |
| Write throws: pending survives a reload, steps show, Retry writes the backed-up values and clears it | `updateUi` "is still pending after a reload…"; e2e "an interrupted install…" |
| `mergeSettings` rules | `merge` |
| An MD5 mismatch is an error, not "Done" | `updateUi` "a mismatch ends in an error, not Done, and stays pending" |
| Another version shows the mismatch; no answer shows "not confirmed" | `updateUi` "another version is shown as a mismatch", "another robot, or no answer, is not confirmed; asking again can confirm it" |
| The install never writes the NVS range | frozen `tests/firmware/install.test.ts` "refuses a manifest that would write over nvs, before connecting" and `tests/e2e/guide.spec.ts` "install writes the three firmware images and the settings, never nvs" |
| Today's manifest file is accepted unchanged | `compat` "accepts a manifest from before the new fields, unchanged" |
| A newer settings format is refused | `update` "a newer settings format on the bot…"; `updateUi` "newer settings on the robot are refused before Confirm" |

### Not built in item 14

- Installing an earlier release. The panel lists releases a manifest names, with no button (decision 14). The build names none.

### Choices a reviewer should know, item 14

- "Update or reinstall" installs the design as it was last installed on that robot, not the current draft: a newer draft can need other parts or wires. The panel says so. A robot not installed from this browser can't be reinstalled from its card; the card points to the build guide.
- The keep box keeps a name, time zone, blink or nod only where it was changed on the robot (review finding 1). On a robot this browser did not install there is nothing to compare with, so all four stay, and the panel says so.
- In the guide the robot is not known before the press. With the box untouched and unticked, a robot that turns out to be in My robots still keeps its own values (item 13, scope 4), and a line under the box says so.
- On a retry the stored backup is used in place of what the robot holds. A value in it that was never changed on the robot follows the design, as in any install.
- An unfinished first install adds no robot record; its backup and design are kept with `pending` (new optional fields on `PendingInstall`).
- Only one unfinished install is stored. A finished install on another robot leaves it in place. A second install that also breaks replaces it.
- If the MD5 can't be read (an error, not a mismatch), the install finishes and says it was not checked.
- Not in the spec: "Dismiss" on the recovery notice, for a robot repaired another way. It asks first.
- If the installer can't read a board's MAC, "Update or reinstall" and "Retry" can't tell that it is another robot, and go on.
- While one tab installs, another open tab shows "The last install did not finish" until it ends.
- An interruption during the settings write (the last region) loses the robot's key, which is never stored in the browser. A design that speaks or listens gets a new one on the retry.
- Item 13 files changed: the write-failure case in `installPanel.test.tsx` now expects `pending` to be set (item 14 requires it), and the Pending note in `src/devices/pending.ts` no longer says that the next install always brings those settings.

## Open for item 14: needs hardware or the owner

- Interrupt an update on a test board, recover over USB, restore the settings, run the checks again.
- Refuse another chip and a 4 MB board on real hardware.
- esptool-js reporting chip, flash size and MD5 on real boards, and the board coming back in time for `hello`. The page tries for about 9 seconds before an open port, then up to 8 seconds for an answer.
- Web Serial on the desktop Chrome and Edge versions the owner names.
- Real rollback: two published releases and decision 14.

## Review round

The review of bcfe479 gave 4 Important findings, 10 Minor ones and no Critical one. All are fixed except one that needs a board. Each fix began with a test that failed because of the finding. Tests are in `tests/v1/i/`; "e2e" is `tests/e2e/v1/i.spec.ts`.

| Finding | Fix | Proved by |
|---|---|---|
| 1. A reinstall pinned values nobody changed, and "Nothing pending" was false | 0e94967. A value found on the robot is its own only if it already was, or differs from the last install. The Pending section lists where the design and the robot's own value differ | `install.test.ts` "a value counts as the robot's own only when it was changed there" (5 tests); `updateUi.test.tsx` "reinstalling a robot after its design changed" (the reviewer's probe, and the case with own values); `devices.pending.test.ts` "keptOnRobot" |
| 2. The backup from before an install could not be reached | 7656d6e. Change settings, Backup: "Settings from before the last install (date)" with Load and Download. The install's result names the place when it replaced something | `myRobots.test.tsx` "settings from before the last install" (3 tests); `updateUi.test.tsx` "unticked, the design's values go on…"; `devices.backup.test.ts` |
| 3. Closing My robots, or leaving the guide's step, hid the install and its result | 8e3720c, 2575375. The run is kept in `installing.ts`, not in the panel. The top-bar button says "My robots: installing 40%", and a notice on the page shows progress and then the result. It is needed because below 1100 px the button is inside "More" | `updateUi.test.tsx` "an install outlives the screen it was started from" (8 tests); e2e "My robots closed while it writes…" at 1280, 1024 and 412 px |
| 4. Recovery steps off screen after a card's update broke | 8e3720c. The steps and Retry replace Confirm in the panel, scroll into view and take the focus. The guide's step does the same | `updateUi.test.tsx` "a write that breaks: the steps and Retry take the place of Confirm…"; e2e "a card's update that breaks…" at the three widths |
| Minor: the event's time zone | 0e94967. The zone that was installed | `updateUi.test.tsx` "a robot with values of its own keeps them…" |
| Minor: the Replaced list against the hint | 0e94967 | `updateUi.test.tsx` "with the box untouched for a new design…" |
| Minor: Update and Remove during a write | 8e3720c. Also Apply over USB | `updateUi.test.tsx` "while it writes, the card's Update and Remove are off…" |
| Minor: "Fix this in the design" on a card | 1343c87 | `updateUi.test.tsx` "a blocking check turns Confirm off and is listed" |
| Minor: the failed-save message | 1343c87 | `devices.usb.test.ts` "a failed save does not claim that nothing happened…" |
| Minor: versions are hashes | 1343c87. The available version has its build date | `updateUi.test.tsx` "says when the available version was built…" |
| Minor: "last edited" was the install time | 1343c87. Now "last saved" | `myRobots.test.tsx` "an install is not shown as an edit of the design" |
| Minor: My robots beside My bots | 1343c87. The empty state points to My bots | `myRobots.test.tsx` "with no robots it says how one gets here…" |
| Minor: firmware modules checked only as text (item 13, behaviour 11) | 6a01a30. The real modules run on the host: live time zone and nod angles, setup network, mDNS name, screen messages, web page | `identHost.test.ts` "mod_ident.h, on the running robot", "mod_wifi.h", "mod_web.h" |
| Minor: `settings.set` may take more than 50 ms | Not done: it needs a board. The spec asks for this path | open |

What a reviewer should know:

- `install:succeeded` cannot carry `null` for `timeZone` (frozen type `string`). For a rule typed on the robot's page that no named zone has, it carries the rule itself, so a listener must not assume that every value is an IANA name.
- "Nothing pending" compares what this browser knows. A change made on the robot's own page shows after Check over USB.
- Blink and nod have no setting in the design, so a robot's own blink is listed against the default.
- The My robots dialog moved from the top-bar button to the stream's `mount`, so the notice can open it from the guide too.
- A finished result stays until the next install, until it is hidden, or until the page is reloaded. An unfinished install survives a reload as before.
- Tests of this stream that changed: the wording of the two lists and hints; the setup of "keeps the three states apart" (its design now has its own time zone, so the result does not depend on the machine); a reset of the install state between tests; the three text-matching firmware tests became tests that run the modules.

### Checks after the review round

Run once, at 2575375, with a load average of 33 to 47.

| Check | Result |
|---|---|
| `npx tsx scripts/v1-ownership.ts i` | clean, 63 changed paths |
| `POIARA_REQUIRE_HOST=1 npx vitest run` | 1528 passed, 5 failed, 1 skipped |
| `npx tsc --noEmit`, `npx tsc -p worker/tsconfig.json` | clean |
| `npx eslint .` without `worker/.wrangler` | 18 errors, 13 warnings (baseline 18 and 14). Plain `npm run lint` also reads the generated files there: 354 errors, 7229 warnings |
| `npm run firmware:build` | builds; app 1,557,040 bytes |
| `POIARA_STREAM=i npx playwright test -c playwright.v1.config.ts --workers=2` | 126 passed, 1 failed |

- Three of the five unit failures are the `firmwareHooks.test.ts` tests of request i-01.
- The other two are `fit.test.ts` (77 ms, limit 50) and `meshes.test.ts` "pod" (60 s time limit). Run alone afterwards, both files pass: 29 of 29 and 17 of 17.
- The browser failure is `account.spec.ts` "a session that ends while editing falls back to signed out" (30 s wait for "Sign in"). Run alone it passes 3 of 3.
- No physical robot was used.

### For the integrator

- Settle request i-01 first. Until then three `firmwareHooks.test.ts` tests are red here, and more once G and H are merged.
- **Do not ship I without H.** On this branch the guide still sends people to `poiara.local` (`src/guide/steps.ts`, `src/guide/troubleshoot.ts`), which this firmware no longer answers. H's scope 14 changes that text.
- G's simulator (`src/sim/engine.ts` on v1/g) still shows `poiara.local` and `Poiara-Setup`. This firmware says `poiara-xxxx.local` and `Poiara-Setup-XXXX`. G has to change it.

## Checks at the first hand-off (both items, before the review)

The machine was shared with other builds; the load average was between 75 and 130.

| Check | Result |
|---|---|
| `npx tsx scripts/v1-ownership.ts i` | clean, 55 changed paths |
| `npx tsc --noEmit`, `npx tsc -p worker/tsconfig.json` | clean |
| `npx eslint .` without `worker/.wrangler` | 18 errors, 13 warnings (baseline 18 and 14). Plain `npm run lint` also reads generated files in `worker/.wrangler` and reports 186 errors, 3621 warnings |
| `npm run firmware:build` | builds; app 1,557,040 bytes; the manifest has the new fields |
| `POIARA_REQUIRE_HOST=1 npx vitest run` | 1491 passed, 5 failed, 1 skipped |
| `POIARA_STREAM=i npx playwright test -c playwright.v1.config.ts --workers=2` | 119 passed, 2 failed |

The failures:

- Three in `firmwareHooks.test.ts`: the known red tests above.
- `fit.test.ts` "fitScale on the full Classic takes under 50 ms" (measured 59 ms) and `meshes.test.ts` "matches what the CAD pipeline builds today" (60 s time limit): both files pass when run alone.
- `landing.spec.ts` "start with a sentence opens the chat and keeps the project" (time limit) and "the 3D stops drawing while the story is scrolled out of view" (one extra frame): both pass when run alone.
