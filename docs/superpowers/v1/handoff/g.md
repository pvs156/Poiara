# Stream G handoff

Item 9 (Behavior builder) and item 10 (Behavior simulation) are built. What only hardware can prove is still open.

## Item 9: numbered behaviours and their tests

Unit tests are in `tests/v1/g/`, the browser tests in `tests/e2e/v1/g.spec.ts`.

| # | Behaviour | Proved by |
|---|---|---|
| 1 | `doc.behavior`: up to 8 rules, quiet hours, time zone; survives a reload; a bad saved rule is dropped alone | `settings.test.ts` "keep their rules through a save and a load, and one bad rule is dropped alone"; `ui.test.tsx` "edits every part of a rule, and what it saves survives a reload"; e2e "adds the hydration reminder, edits it, and keeps it through a reload" |
| 2 | `validateBehavior`: every listed error, the zone warning, and rules are kept when the bot changes | `validate.test.ts` (one test per rule), "changing the bot never deletes a rule" |
| 2 | Errors block export (`g.behavior`) | `describe.test.ts` "a nod rule on a Pod blocks the export and sends you to the Behavior tab"; e2e "a nod rule on a Pod is kept, says why it can't run, and stops the export" |
| 3 | `rulesFiring`: interval from the window's start, quiet hours, no catch-up | `eval.test.ts` (44 vectors, the hydration preset over a Wednesday and a Saturday) |
| 3 | A startup rule replaces only the default greeting | `firmware.test.ts` "a startup rule replaces the default greeting and runs once" |
| 4 | The Behavior tab: selects, disabled options with reasons, quiet hours, zone, preset | `ui.test.tsx` "the Behavior tab"; e2e, also at 412 and 1024 px |
| 5 | `behaviorSettings` under one key `beh`, format byte 1, "Too many rules for the bot's memory" | `settings.test.ts` "behaviorSettings" and "the settings image"; `validate.test.ts` "rules that do not fit the bot's memory…"; `ui.test.tsx` "says when the rules don't fit the bot's memory" |
| 6 | The design's zone wins, `settingsFor` applies it, the Code step shows it | `settings.test.ts` "the design's time zone" (with the build pack's own image); `ui.test.tsx` "the Code step"; e2e "the Code tab shows the zone picked on the Behavior tab" |
| 7 | Firmware: evaluator, stored stamps, "time not set", rules parsed and written back, reminders respect quiet hours | `firmware.test.ts` "mod_behavior.h" (the real module, button and buzzer files with fake pins, clock and storage) and "the rules in settings_core.h" |
| 8 | Shared vectors `tests/v1/g/vectors.json` | `eval.test.ts` "vector: …" and `firmware.test.ts` "vector: …"; plus "agrees with rulesFiring on every minute of the week" |
| 9 | "Rules reach the bot when you install…" | `ui.test.tsx` "is registered, and says when rules reach the bot" |

The "software must prove" list, where the table does not name it:

- Hydration preset valid on a Pod: `validate.test.ts` "the hydration preset has no issue on a Pod…".
- A press dismisses an alert, in quiet hours too: `firmware.test.ts` "the hydration reminder: …" and "in quiet hours the button still dismisses…".
- Removing the servo keeps the nod rule and marks it: `validate.test.ts` "removing the servo keeps the nod rule and marks it invalid".
- Image round trip: `firmware.test.ts` "parse, write, parse gives equal rules…".
- No second firing after a restart in the same minute: `firmware.test.ts` "a restart inside the firing minute does not fire again…".
- An image without rules is byte-identical: `settings.test.ts` "without rules is byte-identical…" and the foundation's `wiring.unchanged.test.ts`.

## Item 10: numbered behaviours and their tests

| # | Behaviour | Proved by |
|---|---|---|
| 1 | `src/sim/engine.ts`: pure, follows the firmware (boot, rules, alerts, button, voice, clock, Wi-Fi) | `engine.test.ts` (whole file); purity: "the engine reads no clock and sets no timers"; `parity.test.ts` "agree on 60 made-up days" |
| 2 | Script events, and the ones a bot can't do are greyed out with the reason | `script.test.ts` "what this bot can do now"; `simtab.test.tsx` "events this bot can't do are off, with the reason" and "adds a reminder for the simulation only" |
| 3 | The Simulate tab: Play, Pause, Reset, 1x and 60x, +1 min, +1 h, Skip to next event, go to HH:MM, screen, 3D head, log | `simtab.test.tsx` "plays at 1x and 60x, pauses, and Reset goes back but keeps the script", "+1 min and +1 h move the clock…", "Skip to next event stops where something happens", "goes to a time, today or tomorrow", "the head turns on a bot that nods…"; `screen.test.ts`; `player.test.ts`; e2e "shows its three labels, moves the virtual clock…" |
| 4 | Sound previews, off until switched on; speech as "Would say: …" | `player.test.ts` "sound previews"; `simtab.test.tsx` "hold and talk shows what the bot would say"; e2e "a sound preview starts only after Sound is switched on" |
| 5 | The three fixed labels | `simtab.test.tsx` "is registered, and shows its three labels at once, whatever the bot has"; e2e "shows its three labels…" |
| 6 | The script in `doc.sim`; `sim/script.json` and `sim/expected-log.txt` in the pack | `script.test.ts` "doc.sim" and "sim/ in the build pack"; e2e "…keeps the script through a reload" |
| 7 | `src/sim/trace.ts` and "Compare with my bot", live or from a pasted log | `trace.test.ts`; `guided.test.ts` (the tab's own steps, followed on the firmware's own files); `simtab.test.tsx` "compare with my bot"; `leaving.test.tsx`; e2e "compares with a bot over USB…" and "quiet hours are watched on the bot before it is a match…" |
| 8 | `sim.time`: memory only, "TEST CLOCK" on the screen, cleared by a restart, or after five minutes without a word from the page that set it | `testclock.test.ts` (the real firmware modules in the host program); `display.test.ts` "says TEST CLOCK, with the test time, whatever else is showing…" (the real screen code) |

The "software must prove" list:

- Same input, same timeline: `engine.test.ts` "the same settings, rules and script always give the same timeline".
- The hydration preset's scripted day, with skipped quiet hours and a dismissal: `engine.test.ts` "a scripted day: …"; `script.test.ts` "the log reads like the tab's…".
- Wi-Fi off at boot: `engine.test.ts` "without Wi-Fi it waits three minutes…"; `simtab.test.tsx` "Wi-Fi off at the start: …".
- Wi-Fi lost after the clock was set: `engine.test.ts` "keeps running when Wi-Fi is lost after the clock was set".
- A matching trace matches, a changed one names its first mismatch: `trace.test.ts` "a matching trace matches…" and the "names …" tests.
- The engine agrees with the C++ core: `engine.test.ts` runs every timed vector of `vectors.json`; `parity.test.ts` runs whole scripts through the firmware's own files.
- Readiness does not depend on `doc.sim`: `script.test.ts` "readiness is the same whatever the script holds".
- Nothing in the simulator writes readiness, guide answers or `commission`: `simtab.test.tsx` "only ever changes the script: …".
- A `sim`-only patch does not bump `rev`: `script.test.ts` "saving a script does not count as a change of the design".

## Not done, and why

- **The install is not blocked** by a rule that can't run. The install button belongs to stream I: see `requests/g-02.md`.
  Until then the guide's install step lists the rules that can't run, and they are left out of the image.
- **Three frozen tests are red** in `tests/v1/foundation/firmwareHooks.test.ts`. They require `mod_behavior.h` to do
  nothing: see `requests/g-01.md`, which has a tried patch.
- **"Fix the issues on the Bot tab first"** in the guide names the wrong tab for a rule that can't run. The text belongs to
  stream A, and an older test pins it: see `requests/g-03.md`.

## Choices a reviewer may want to change

- Quiet hours do not touch button and startup rules: someone is there. Reminder rules lose sound and motion.
- Two rules on the same minute: the later rule carries the error and is left out, the earlier one still runs.
- Three more errors than the spec lists: a reminder trigger without Reminders, an empty message, and rules too big for the image.
- A rule's message stays until the button is pressed; on a bot without a button it goes after a minute. A message without
  "Sound the alarm" makes no sound.
- A rule that fires while a reminder is showing takes turns with it on the screen, 4 seconds each.
- `FiringMoment` has one more optional field, `day`, so a weekly rule is not taken for already fired a week later.
- The Code step no longer says the firmware is "tested".
- Item 10 changed one thing of item 9 on the bot's screen: "time not set" used to take the clock's place. It is now a
  small line of its own at the top, and the clock's place says "syncing time...", as item 10 asks.
- On the test clock, reminders on the bot go off too. They are not used up, and nothing that runs meanwhile is stored.
- "+1 h" and Play past the end of the script make the script longer; Reset goes back to its start and keeps it. The
  position itself is not saved: after a reload the script starts from the beginning.
- A nod, a smile and a spoken line last as long as on a real bot, also at 60x or after a jump. After a jump only the last
  sound plays.
- A simulation runs for 14 virtual days at most.
- `doc.sim` has one more optional field than the foundation's: `start` (day and time). Older designs load as before.
- The made-up voice answer is always the time: typed phrases are out of scope.

## What the parity test does not cover

`parity.test.ts` runs `mod_behavior.h`, `mod_button.h`, `mod_buzzer.h` and `mod_reminders.h`. Start-up timing, joining
Wi-Fi, the setup network and talking are modelled from reading the firmware, not run against it. The host program places
the start and the clock's setting where the engine expects them.

## Hardware only: open

- Verify the schedule on hardware after a restart: a power cycle, with and without Wi-Fi, across the firing minute.
- Sound, button dismissal and screen text on a built bot. What `mod_display.h` draws is compared with the simulator's
  picture on fake screens with made-up letter widths; no real screen has shown it.
- Nod as a rule action is unqualified motion. It ships labelled "Experimental".
- Item 10: replay the same script on a reference device and compare. Real loudness, screen look, servo motion, button
  bounce and Wi-Fi drops. The simulated screen uses the browser's font, so words can wrap at another place than on the bot.
- The bot's events name the rule that ran, not what it did. `boot` and `beh.rules` therefore carry a short code of the
  installed rules and quiet hours (`behaviorHash`, `behRulesHash`), and a bot with other rules is a difference. Firmware
  that does not send the code can still have its events compared, but the tab then says that the rules were not. Whether
  a smile, nod, chime or later message really appears is for a person to see and hear.
- `beh.rules` and the code are compiled and host-tested only.
- `sim.time` has run in the host program and compiled for the board. No board has answered it yet.
- Owner: decision 10 (quiet hours), and a published firmware rebuild. Until then the published firmware ignores `beh` and
  answers `sim.time` with an unknown command; the tab then says to install again.

## Notes

- Do not run two firmware compiles of this worktree at once (`firmware:build` and `tests/firmware/universal.test.ts`): they share a build folder and one fails to link.

## Review round

An independent review found two Critical and six Important problems and eight Minor ones. Every fix began with a failing test.

| # | What was wrong | What it does now | Proved by |
|---|---|---|---|
| C1 | Moving the test clock forward inside a minute ran the rule again, so a correct bot failed | Only switching the test clock on, or moving it back, clears what ran. The guide also never sets the clock inside a minute in which something went off. Either fix alone is enough | `testclock.test.ts` "moved forward inside the minute a rule just ran in…"; `trace.test.ts` "never sets the clock inside a minute…"; `guided.test.ts` "a press %i s into the script gives a match…" (8 press times, 3 speeds) and "made-up days give a match too" (25 days) |
| C2 | A bot without quiet hours got a match: the guide jumped over them | Each time quiet hours hold a rule back is a step: set the clock, 10 s of silence, and the bot must still answer. The result says how many were watched. They can be left out, and then there is no "✓ Your bot matches". A pasted log says it can't show them | `guided.test.ts` "quiet hours are sat through: a bot that keeps them matches, one that doesn't is caught"; `trace.test.ts` "following a bot live"; `simtab.test.tsx` "a minute that quiet hours hold back is watched…", "quiet-hour checks can be left out…", "a pasted log can't show…" |
| I1 | After a step by hand the maker waited for real hours | "Done, go on", then a second clock 5 s before the next event | `trace.test.ts` "asks when something the bot doesn't report is done…"; `guided.test.ts` "a reminder hours away and a restart in the middle need no waiting"; `simtab.test.tsx` "a step the bot doesn't report has a Done button…" |
| I2 | Step 1 could loop forever | "Press the RST button", and "Leave out the start" (also for a later start). If the port closes during a restart, connecting again goes on at the same place | `simtab.test.tsx` "the start can be left out…", "a bot that goes away while it restarts keeps its place…"; `trace.test.ts` "a later start can be left out too…" |
| I3 | A rule's alarm was silent beside an old reminder | The alarm starts the alert's minute again, on the bot and in the simulator. The log says what the screen shows | `firmware.test.ts` and `engine.test.ts` "…alarm rings for its own minute…" |
| I4 | A drawn smile came back after about 25 days | It is forgotten once it is over | `firmware.test.ts` "the drawn smile stays gone…" |
| I5 | A rule that can't run does not block the install | **Open.** The button is stream I's: `requests/g-02.md` | |
| I6 | Three frozen tests are red | **Open.** The integrator's: `requests/g-01.md` | |
| M1 | A rule that can't run kept its minutes from the others | Only a rule without errors has its minutes | `validate.test.ts` "a rule that can't run keeps no minute from the others…" |
| M2 | Repeats of a text crowded out the reminder's own words | Each text shows once, on the bot and in the simulator | `firmware.test.ts` "a text is shown once…"; `engine.test.ts` "shows each text once…" |
| M3 | Leaving the tab left the bot on its test clock | Stop and leaving the tab both send `sim.time off`. The tab's own hold on the port ends too early for that, so a mount of stream G (`src/ui/sim/testClock.tsx`) holds it a moment longer | `leaving.test.tsx`; `simtab.test.tsx` "Stop always gives the bot its own time back…"; e2e "…leaving the tab gives the bot its own time back" |
| M4 | Reminders added for a comparison go off later | The tab says to delete them, also after Stop | `simtab.test.tsx` "a step the bot doesn't report…" |
| M5 | Quiet hours lost their times when switched off and on | They come back, as long as the tab is open | `ui.test.tsx` "quiet hours switched off and on again…" |
| M6 | On a phone the button was far from the screen, and small | The button is right under the bot. Buttons are at least 40 px high | e2e "on a phone the button and the whole Pod / nodding bot are in view together" |
| M7 | The screen layouts were only searched for in the source | The real `mod_display.h` runs on fake screens of all three kinds and draws what the simulator draws | `display.test.ts` |
| M8 | "Fix the issues on the Bot tab first" | **Open.** Stream A's: `requests/g-03.md` | |

Found on the way: a one-time reminder went off again on the next day of the test clock (`testclock.test.ts` "a one-time
reminder goes off once on it…").

One test of this stream was replaced: "walks a person through the script…" in `trace.test.ts` pinned the jump over quiet
hours (C2). Its new version expects the step.

What the guided comparison still can't tell:

- Only the moments of the script are played. A bot that does something extra in the hours between is not caught, and the
  result says so.
- A rule that never runs is not reported as a difference by itself. The step says when it should run, and that nothing
  happening then is the first difference.
- After a restart the bot is on the real time until the next clock step. A rule due in that very minute runs and shows as a
  difference; Start over.
- That the RST button keeps the USB port open follows from the board settings (`Serial` is on the board's USB-to-serial
  chip). It has not been tried on a board.

Checks at the end of the round: ownership clean (71 paths); `POIARA_REQUIRE_HOST=1 npx vitest run` 1699 passed, 1 skipped, 3
failed (the three of g-01); both type checks clean; lint has the older files' 18 errors and 14 warnings and none in this
stream's; `npm run firmware:build` succeeded (1,563,199 bytes); the whole Playwright suite on stream G's ports, 126 passed.
