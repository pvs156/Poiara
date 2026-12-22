# Stream I handoff

Item 13, "Device management": built. Item 14, "Firmware updates and recovery": not started; notes for it are at the end.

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
| 11 | Firmware: `settings.get`, `settings.set`, own address and setup network, page shows suffix and version | `identHost.test.ts` (whole file); the last three tests there read the module source |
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

## Starting item 14

- `src/flash/flasher.ts`: `LoaderLike.mac?()` exists. `flashBytes?()` and `md5?()` do not. The chip description from `main()` is still thrown away. `FlashIO.mac()` never throws and gives null when unknown.
- `src/firmware/install.ts`: `installFirmware` takes `name` and `overridesFor(mac)`, and returns `{ device, mac, settings, firmwareVersion, ownAddress }`. The plan callback runs before any write, so the compatibility check, the backup and `mergeSettings` belong there, before `requestDeviceKey`.
- `src/devices/types.ts`: `backup` on a record and `pending` in the store are defined and persisted, but nothing fills them yet. "Download settings backup" uses `lastRead`, not `backup`.
- `src/devices/usb.ts`: `checkRobot(link, mac)` already does `hello` with a MAC check, for the version comparison after a restart.
- `src/devices/logic.ts`: `firmwareOf(record)` gives the installed version and where it came from.
- `src/ui/robots/RobotCard.tsx`: "Update or reinstall" goes in `.robot-foot`. `.fw-` selectors in `src/app/v1/i.css` are free.
- Do not run `npm run firmware:build` while vitest runs: `tests/firmware/universal.test.ts` compiles the same sketch, and it failed once when the two overlapped (it passed alone).

## Checks

Run once at commit 61de7eb, on a machine with a load average of 75 to 103 on 10 cores.

| Check | Result |
|---|---|
| `npx tsx scripts/v1-ownership.ts i` | clean |
| `POIARA_REQUIRE_HOST=1 npx vitest run` | 1408 passed, 5 failed, 1 skipped |
| `npx tsc --noEmit` | clean (it needs the types Next generates on a first dev-server run) |
| `npx tsc -p worker/tsconfig.json` | clean |
| `npm run lint` | 18 errors outside generated files, the baseline; 84 more are in `worker/.wrangler/tmp`, which is generated |
| `npm run firmware:build` | built, app 1557040 bytes |
| Playwright, whole suite, `--workers=2` | 115 passed, 3 failed |

The failures:

- vitest, 3: the frozen stub tests of `requests/i-01.md`. Real, and red until the foundation changes.
- vitest, `tests/geometry/fit.test.ts` "fitScale on the full Classic takes under 50 ms": a speed limit. Rerun alone five times: 2 passed, 3 failed (58 to 120 ms).
- vitest, `tests/landing/meshes.test.ts` "prebuilt mesh pod > matches what the CAD pipeline builds today": hit its 60 s limit in the full run and once alone. It passed, unedited, with `--testTimeout=400000`.
- Playwright, `account.spec.ts` "signing in keeps this browser's designs…" and "a session that ends while editing…": both passed when rerun with only the failed tests.
- Playwright, `landing.spec.ts` "the 3D stops drawing while the story is scrolled out of view": one extra frame drawn. Rerun alone: 1 failed, then 2 of 4 passed.

This stream changed nothing under `src/geometry`, `src/landing`, `src/derive`, `src/catalog` or `src/model`. The geometry and landing tests should still be run once on a quiet machine.
