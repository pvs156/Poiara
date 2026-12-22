# One promise: design

**Outcome.** A person describes a desk bot once. Chat, settings, simulator, check report, shopping list and build pack
all say the same thing about it, before and after every change.

**Reference brief.** "Make a silent retro TV that reminds me to stretch at 3 pm on weekdays. No buzzer, no voice, no
motion. I have a Bambu A1 mini and a $45 budget."

## What we found

| Critique | Verdict |
|---|---|
| 1–4 exclusions, replies, schedule, requirement tracking | Confirmed. One root cause: the request is thrown away after parsing. |
| 5–6 states and cost | Confirmed. |
| 7–8, 11–12, 15 landing, resume, names, mobile, printer default | Confirmed in code. |
| 9–10 preview and processing state | Confirmed. |
| 13–14 replay, devices | Partly there (simulator, compare, device records). Missing the shortcut and the link from the project. |
| 16 a real printed reference | True, and only a person with a printer can do it. |

One disagreement: Reminders does not need sound. The firmware shows a reminder with no buzzer fitted, so "Reminders
requires Alarm sound" was a catalogue rule, not a hardware one. It becomes a default that can be left out.

## Architecture

1. **The request is stored** (`doc.brief`, `src/model/v1/brief.ts`), apart from the effective settings: exclusions and
   scheduled messages, each with a stable id, its origin and the person's words. It is part of the design, so undo,
   history and revisions cover it.
2. **One reader** (`src/intake/brief.ts`) turns words into exclusions, schedules, a printer and a budget. It is
   deterministic and runs on every message, whichever planner answers. Claude may add to it, never lose from it.
3. **One resolver** (`src/derive/resolve.ts`) decides which features survive the exclusions. Every derive goes through it.
4. **Every change is an edit** (`src/chat/edits.ts`), now also `set_exclusions`, `set_rule`, `remove_rule`,
   `set_printer`, `set_budget`.
5. **Replies come from the difference** (`src/chat/outcome.ts`) between the design before and after. A planner's own
   words are shown only when nothing changed.
6. **Requirements are evaluated, not remembered** (`src/check/requirements.ts`): a pure function of the current design.

A scheduled message is a behavior rule. Silent: a message on the screen, no button. Kept until dismissed: the same with
the button. With sound: the message and the alarm, with the button.

## Contracts

- An excluded thing appears in no part, pin, feature, rule action or simulated sound.
- Asking by hand for something excluded changes nothing until the exclusion is lifted; the refusal says how.
- A time that is not certain is kept as a draft rule that is off, and the reply asks.
- Affordable is said only when nothing is unpriced.
- Nothing says tested, verified or qualified.

## Streams (after the core)

| Stream | Owns | Gaps |
|---|---|---|
| truth | `src/feasibility`, `src/check`, `src/ui/check`, `src/ui/cost`, `src/ui/steps/Export.tsx`, `src/ui/robots/Install*`, `src/ui/Readiness.tsx` | 4, 5, 6 |
| preview | `src/ui/workspace` (Bot tab promise panel, chat actions, processing state), `src/ui/sim`, `src/ui/behavior`, `src/sim` | 9, 10, 13 |
| front door | `src/landing`, `src/app`, printer choice in `src/ui/print` | 7, 8, 15 |
| shell | `src/ui/Studio.tsx`, `src/ui/MyBots.tsx`, `src/ui/robots/MyRobots*`, `RobotCard`, tab bar, `globals.css` | 11, 12, 14 |

## Release test

`tests/promise/briefs.ts`: 30 fixed briefs, run on the rules path and on a scripted Claude path that misbehaves (loses
exclusions, claims changes). Zero false success, zero violated exclusions, zero contradictory reports.

## Not in software's reach

A printed reference build, maker sessions, independent builds and the second-week follow-up. Personality packs, new
bodies and a marketplace stay out.
