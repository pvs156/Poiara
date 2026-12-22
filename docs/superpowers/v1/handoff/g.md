# Stream G handoff

Item 9 (Behavior builder) is built. Item 10 (Behavior simulation) is not started; notes for it are at the end.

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

## Not done, and why

- **The install is not blocked** by a rule that can't run. The install button belongs to stream I: see `requests/g-02.md`.
  Until then the guide's install step lists the rules that can't run, and they are left out of the image.
- **Three frozen tests are red** in `tests/v1/foundation/firmwareHooks.test.ts`. They require `mod_behavior.h` to do
  nothing: see `requests/g-01.md`, which has a tried patch.

## Choices a reviewer may want to change

- Quiet hours do not touch button and startup rules: someone is there. Reminder rules lose sound and motion.
- Two rules on the same minute: the later rule carries the error and is left out, the earlier one still runs.
- Three more errors than the spec lists: a reminder trigger without Reminders, an empty message, and rules too big for the image.
- A rule's message stays until the button is pressed; on a bot without a button it goes after a minute. A message without
  "Sound the alarm" makes no sound.
- A rule that fires while a reminder is showing takes turns with it on the screen, 4 seconds each.
- `FiringMoment` has one more optional field, `day`, so a weekly rule is not taken for already fired a week later.
- The Code step no longer says the firmware is "tested".

## Hardware only: open

- Verify the schedule on hardware after a restart: a power cycle, with and without Wi-Fi, across the firing minute.
- Sound, button dismissal and screen text on a built bot. The new screen layouts in `mod_display.h` have only been compiled.
- Nod as a rule action is unqualified motion. It ships labelled "Experimental".
- Owner: decision 10 (quiet hours), and a published firmware rebuild. Until then the published firmware ignores `beh`.

## For item 10

- `rulesFiring` in `src/behavior/eval.ts` is the only evaluator; `src/behavior/schedule.ts` has `ruleMoments` (every minute of the week a rule fires) for "Skip to next event".
- `mod_behavior.h` already sends the events: `boot {rules}`, `beh.fire {rule}`, `alert.start {from: "rule"|"reminder", text, sound}`,
  `alert.stop`, `button`. Once the clock is set each also has `d` (weekday, 0 = Sunday) and `t` ("HH:MM"). A press that
  dismisses an alert sends `alert.stop` and no `button`, because the hook is asked only after the dismiss branch.
- `sim.time`: add a row to `BEHAVIOR_COMMANDS` and put the offset in `beh_clock()`, the only place rules read the time.
  On-bot reminders read the clock themselves in `mod_reminders.h`. `behavior_status()` is the place for "TEST CLOCK"; the
  screen shows it where the time goes, so a bot without a clock needs its own line.
- While timed rules wait for the clock the screen says "time not set"; without timed rules it says "syncing time..." as before.
- `tests/v1/g/host/module_host.cpp` runs the module step by step and prints the events: a ready source of traces for `trace.ts`.
- Not registered yet: the `simulate` tab and the `sim/` pack files (`src/ui/ext/streams/g.tsx`, `src/export/contrib/g.ts`).
- Do not run two firmware compiles of this worktree at once (`firmware:build` and `tests/firmware/universal.test.ts`): they share a build folder and one fails to link.
