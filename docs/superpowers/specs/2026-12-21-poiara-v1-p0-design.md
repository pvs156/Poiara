# Poiara V1 — the 14 P0 items — program design

Date: 2026-12-21. Status: draft for owner approval.
Branch: `feat/v1-p0`. Base commit: `e3e3711`.
Sources: the product critique (14 P0 items, "ship the smallest usable version of each"), the architecture map, one code audit per item, and the code itself. Every seam below was checked against the code named beside it.

This document is the only contract for ten engineers who work at the same time, in separate git worktrees, and cannot talk to each other. Read sections 1 to 5 fully, then your own stream in section 7.

## 1. How the work is split

One engineer builds the **foundation** first. It adds every shared seam. Then ten **streams** start from the foundation commit.

| Stream | P0 items, in build order | Folder id |
|---|---|---|
| A | #1 Robot library and templates | `a` |
| B | #2 Design history, undo, versions | `b` |
| C | #3 Guided requirements intake | `c` |
| D1 | #5 Inventory, then #8 Cost and budget | `d1` |
| D2 | #11 Purchasing and receiving, then #6 Approved substitution | `d2` |
| E | #7 Printer profiles and print preparation | `e` |
| F | #4 Feasibility report | `f` |
| G | #9 Behavior builder, then #10 Behavior simulation | `g` |
| H | #12 Assembly and commissioning | `h` |
| I | #13 Device management, then #14 Firmware updates and recovery | `i` |

### The five rules that make conflicts impossible

1. **One owner per file.** Section 6 lists every existing file and every new path. You edit only paths your stream owns. Everything else is read-only to you.
2. **You add; you do not reach.** To show something in another stream's screen you fill a slot (seam 2). To react to another stream's action you listen for an event (seam 2). To use another stream's logic you call its contract function (seam 6). You never import another stream's files except the contract files named in seam 6.
3. **Contracts are frozen.** The exported names, signatures and field shapes written in section 4 do not change. You may add optional fields to a schema file you own. You may not rename, remove or re-type anything the foundation declared. If a contract is wrong, stop and write `docs/superpowers/v1/requests/<id>-NN.md`. Do not work around it.
4. **Existing tests are frozen.** Every test file that exists at the foundation commit stays unedited and green. New tests go in your own test folder (seam 9). If an old assertion contradicts this document, write a request file.
5. **Nothing claims a physical test.** `TESTED_CONFIGS` stays empty. Every template is "Preview". No new screen, file or message says "Tested", "Verified" or "Qualified". Where the critique names a status "Verified", the stored value is `verified` and the label is "Checked by you". Datasheet figures read "from datasheet figures".

The foundation ships `scripts/v1-ownership.ts` and `docs/superpowers/v1/ownership.json` (section 6 as data). `npx tsx scripts/v1-ownership.ts <id>` fails if your branch touches a path you do not own. Run it before every commit.

### Rules carried over from the repo

- Work only on your worktree branch. Never push, merge or switch branches. Never touch the dev server on port 3150.
- Commits carry no co-author or "generated with" lines, no person or client names, no absolute home paths.
- Never run `npm install` with scripts. Use `npm ci --ignore-scripts` (the wasm file is already tracked).
- `docs/ideation.md` stays untracked and untouched.
- Read `node_modules/next/dist/docs/` before writing Next code. The app is a static export: no dynamic routes, no server code, no dynamic imports of UI modules.
- Pure folders never import `@/model/store`, `@/stores/*`, `@/ui/*` or `zustand`. Pure folders are: `src/catalog`, `src/derive`, `src/guide`, `src/model` (except `store.ts`), `src/export`, `src/chat` (except `store.ts` and `send.ts`), `src/geometry`, `src/firmware` (except `useFirmware.ts`), `src/intake`, `src/sim`, and the new `src/behavior`, `src/commission`, `src/cost`, `src/check`, `src/devices`, `src/feasibility`, `src/history`, `src/inventory`, `src/print`, `src/sourcing`, `src/substitution`, `src/templates`. Two existing exceptions stay as they are: `src/export/buildPack.ts` imports `exportProjectJson`, and `src/guide/steps.ts` imports two types from `@/ui/Viewer`. The foundation adds `tests/v1/foundation/purity.test.ts` to enforce this, and widens the Worker bundle guard to also forbid `src/stores/`.
- Write the failing test before the code. Never weaken a test to pass it.

## 2. Owner decisions

These are decided. Each line says what it costs if it turns out wrong.

| # | Decision | Cost if wrong |
|---|---|---|
| 1 | The first template is a desk clock on the Pod body with the approved 2.4-inch colour screen. The critique says "OLED", but the OLED is `approved: false`. All templates are labelled Preview. | If the owner wants the OLED clock: one new template entry plus qualifying the OLED part. The library code does not change. |
| 2 | V1 data is local to the browser: inventory, history, devices, printer default. No new database tables in the Worker. Only stream I may add migration `0006`, and only after a request file proves it essential. | A signed-in user does not see this data on a second computer, and clearing site data loses it. Each screen says "Saved in this browser only". Adding sync later needs one table and one route per store; the store files already isolate it. |
| 3 | Prices stay one labelled US catalogue estimate with manual overrides. No live supplier prices, no local currency. | Totals are off for buyers outside the US. The label says so. Real supplier prices would be a new data source feeding the same `estimateCost` input. |
| 4 | Firmware updates are USB only. | No remote fix for a bad release. Recovery always needs a cable and a desktop browser. |
| 5 | The AI still writes only data, never geometry or firmware. The chat edit list stays at five kinds. | Behavior rules and requirements cannot be edited by chat in V1. Adding a chat edit kind later touches only stream C's files. |

Decisions this design adds. The owner should confirm each one.

| # | Decision | Cost if wrong |
|---|---|---|
| 6 | Two templates ship: `desk-clock` v1 and `reminder-bot` v1, both on the Pod. Nodding and voice templates wait for their own qualification. | Adding a template later is one catalogue entry and one snapshot test. |
| 7 | The requirements card stops the first message only when the sentence is ambiguous or nothing in it is supported. A sentence that maps cleanly builds at once, as today, and the questions are offered afterwards. | If the owner wants every new design to pass the summary first, stream C flips one condition, and about a dozen existing end-to-end tests need new first steps. |
| 8 | The only substitute in the registry is the 2.4-inch screen to the 1.69-inch ST7789 screen, labelled "Alternative screen. Not built and tested." It is the only other part with firmware, guide and settings support. | If the owner rejects it, delete one registry line. Every part then shows "No approved substitute". The swap logic stays proven by unit tests with an injected registry, but the display-swap acceptance has no real case. |
| 9 | A physical device is identified by its chip MAC. Device records never sync to the account and never enter a project file. | If the MAC read over the installer and the MAC reported by the firmware differ on real boards, stream I normalises one of them; the record key stays. |
| 10 | Quiet hours skip timed rules and silence sound and motion for on-bot reminders (the text still shows). Missed times are not caught up. | Changing either is a small edit in the shared evaluator and its C++ twin, plus the shared test vectors. |
| 11 | The firmware accepts a `sim.time` test command over USB that offsets the behavior clock in RAM only. It shows "TEST CLOCK" on the screen and is cleared by a restart. | Without it the hardware comparison for item 10 means waiting for real minutes. If the owner dislikes a test command in shipped firmware, stream G removes one handler. |
| 12 | The Test step keeps today's rule: an open "No" or failed check blocks Done; an unanswered check does not. | If unanswered checks should block, stream H changes one predicate, and one existing end-to-end test needs an extra answer. |
| 13 | No header-position table ("J1 pin 12") in V1. The guide keeps GPIO labels and says "match the printed label". | A beginner may still hunt for a pin. A wrong table can put 5 V on the wrong pin, so it waits for a verified board. |
| 14 | No factory reset over USB and no stored older firmware releases in V1. "Remove from My robots" only forgets the record. Rollback says "No earlier version available yet". | A user who wants to wipe a bot uses the by-hand esptool path. Real rollback needs an owner decision on where binaries are kept. |

## 3. Where the audits disagreed, and the ruling

| Topic | Audits | Ruling |
|---|---|---|
| Behavior data | #9 proposes rules; #10 proposes `reminders[]` plus quiet hours | One field, `doc.behavior`, with #9's rules. The simulator reads it. On-bot reminders stay in the bot's own storage. |
| Owned parts | #3 `intake.owned`, #5 inventory store, #8 `costs.owned`, #11 status "owned" | One record: the inventory store (D1). Intake only asks yes or no. Cost and purchasing read `matchInventory`. |
| Budget, soldering, Wi-Fi | #3 `intake`, #4 `constraints` | One field: `doc.intake` (C owns the schema). F reads and writes the same field. No `constraints` field. |
| Printer | #3 `intake.printer.bedMm`, #4 `constraints.bedMm`, #7 `doc.printer` | `doc.printer` (E). Intake keeps only `printerAccess`. |
| Soldering per part | #4 `Part.solder`, #11 part specs | `src/catalog/partSpecs.ts` (D2). `parts.ts` gets no new field. |
| Device data | #12 `doc.board`, #13 devices store, #14 `doc.device` | The devices store (I). Nothing about a physical device is stored on the design except `installedAt`. |
| Substitution rollback | #6 `substitutionRollback` on the doc, #2 history | A history checkpoint (B). The doc stores only the substitution itself. |
| "Pinned" revisions | #2, #11, #13, #14 each record installs or purchases | B records versions of kind `printed`, `installed`, `bought` from events. I keeps its own installed snapshot on the device record. Both use the same `DesignSnapshot` type. |
| Talking to the device | #12 a `check` line, #13 partition reads, #14 boot-line parsing | One request/response protocol over Web Serial (seam 7). esptool is used only to install. |
| `bom.csv` | #5 and #8 both change it | Same stream (D1), through a pack contributor. `bomCsv` itself is frozen. |
| Guide edits | #2, #5, #9, #11, #13, #14 all edit `GuidePlayer.tsx` | H alone edits it. Others use guide slots and events. The install panel moves to its own file, owned by I. |
| Unsupported requests | #4 adds a sixth chat edit; #3 writes `doc.unsupported` from intake | C writes it. No sixth edit kind. |
| Check tab position | #4 says after Bot | After Wiring, so the existing arrow-key test (Bot → Parts, End → Export) stays valid. |
| `Parts.tsx`, `Export.tsx` | six audits edit them | Frozen after the foundation. Slots only. |
| `settings.ts` | #9, #13, #14 edit it | G owns it. The foundation first adds the override options that I needs. |
| New stores | audits put them in `src/model/` | `src/stores/`, so one guard keeps them out of the Worker. |

## 4. Foundation seams

The foundation is one branch, built and merged before any stream starts. It changes shared files once. After it, shared files are frozen. Where a seam names a stream as owner of a file, the foundation writes the first version (types plus a stub that compiles and returns the "nothing yet" answer), and the stream replaces the body.

Stub rule: a stub returns the neutral value (empty list, `null`, `{}`, identity). A stream must work when every other stream is still a stub. Test your use of another stream's contract with injected fakes, not with its stub.

### Seam 1 — Schema and stores

**Why it is built this way (checked in code).** `readSaved` in `src/model/designs.ts` parses the whole design list with `DesignsStateSchema`. One failed field rejects every saved design. `z.object` strips unknown keys on load, on import and in the Worker's save. `set()` in `src/model/store.ts` bumps `rev`, which removes chat Undo, unless every patched key is in `NON_DESIGN_KEYS`.

**Helpers** — `src/model/v1/soft.ts` (foundation, frozen):

```ts
export const soft = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
/** Arrays and records that drop a bad entry and keep the rest. */
export const softArray = <T extends z.ZodType>(item: T, max: number) => /* ... */;
export const softRecord = <K extends z.ZodType, V extends z.ZodType>(key: K, value: V) => /* ... */;
```

`soft()` was checked against the installed zod 4.6: a missing value, a wrong type and a wrong inner field all parse to `undefined`, and the doc still parses.

**Field schema files.** One file per field under `src/model/v1/`. A schema file imports only `zod`, `../ids` and `./soft`. It never imports `../project` (that would be a cycle). The foundation composes them once in `ProjectDocSchema`:

```ts
template: soft(TemplateRefSchema),      intake: soft(IntakeSchema),
costs: soft(CostsSchema),               sourcing: soft(SourcingSchema),
substitutes: soft(SubstitutesSchema),   printer: soft(PrinterProfileSchema),
measured: soft(MeasuredSchema),         behavior: soft(BehaviorSchema),
sim: soft(SimSchema),                   commission: soft(CommissionSchema),
```

`version` stays `1`. `guide` is not changed. No other persisted `ProjectDoc` field is allowed in V1.

A trap, checked: in zod 4 `z.record(z.enum(PART_IDS), …)` demands every key. Records keyed by `PartId` use `z.partialRecord` (that is what `softRecord` wraps).

| Field | File (owner) | First version of the shape |
|---|---|---|
| `template` | `v1/template.ts` (A) | `{ id: string (1–40), version: int ≥ 1 }` |
| `intake` | `v1/intake.ts` (C) | `{ must?: FeatureId[]; nice?: FeatureId[]; choice?: string; budgetUsd?: number \| "unknown"; skill?: "new" \| "some" \| "confident" \| "unknown"; tools?: string[] \| "unknown"; ownsParts?: "yes" \| "no" \| "unknown"; printerAccess?: "own" \| "service" \| "none" \| "unknown"; wifi?: "yes" \| "no" \| "restricted" \| "unknown"; canSolder?: "yes" \| "no" \| "unknown"; confirmedAt?: string }`. Every key is optional, because C and F both write this field. A missing key means "not asked yet". |
| `costs` | `v1/costs.ts` (D1) | `{ supplier?: "amazon" \| "aliexpress"; printing?: "own" \| "service" \| "undecided"; overrides?: { amazon?: Record<string, number>; aliexpress?: Record<string, number> }; haveExtras?: string[]; spoolUsd?: number; serviceQuoteUsd?: number; shippingUsd?: number; taxUsd?: number }`. All amounts are US dollars, ≥ 0. Missing means unknown. |
| `sourcing` | `v1/sourcing.ts` (D2) | `{ lines: Record<PartId, { status: "ordered" \| "received" \| "verified" \| "mismatch"; qty: int ≥ 1; specRev: int; updatedAt: string; failedChecks?: string[] }>; dismissed?: PartId[] }`. No entry means "needed". The file also exports `acquiredQty(sourcing, partId): number` (quantity ordered, received or verified) and `hasPurchases(doc): boolean`. |
| `substitutes` | `v1/substitutes.ts` (D2) | `Array<{ from: PartId; to: PartId; at: string; checkpoint?: string }>`, at most 4 |
| `printer` | `v1/printer.ts` (E) | `{ presetId: string; name: string; bed: { x: number; y: number; z: number }; nozzleMm: number; material: "PLA" \| "PETG"; slicer: "PrusaSlicer" \| "OrcaSlicer" \| "Bambu Studio" \| "Cura" \| "other" }` |
| `measured` | `v1/measured.ts` (F) | `PartId[]` |
| `behavior` | `v1/behavior.ts` (G) | `{ timeZone?: string (IANA); quietHours?: { from: "HH:MM"; to: "HH:MM" }; rules: Rule[] (max 8) }`. `Rule = { id: string; on: boolean; when: { kind: "startup" } \| { kind: "at"; time: "HH:MM"; days: number[] } \| { kind: "every"; everyMin: 15–240; from: "HH:MM"; to: "HH:MM"; days: number[] } \| { kind: "button" } \| { kind: "reminder" }; do: Action[] (1–4) }`. `Action = { kind: "message"; text: string (≤ 47) } \| { kind: "happy" } \| { kind: "sound"; sound: "chime" \| "alarm" } \| { kind: "nod" }`. Days are 0–6 with 0 = Sunday, the same as C's `tm_wday`. |
| `sim` | `v1/sim.ts` (G) | `{ script: SimEvent[] (max 50) }`. `SimEvent = { at: int ≥ 0 (virtual seconds); type: "power-on" \| "power-off" \| "button" \| "wifi-on" \| "wifi-off" \| "advance" \| "reminder-add" \| "voice-hold"; ms?: number; minutes?: number; time?: "HH:MM"; text?: string }` |
| `commission` | `v1/commission.ts` (H) | `{ currentId?: string; op?: int ≥ 0; revision?: string; checks?: Record<string, { status: "pass" \| "fail" \| "recheck"; source: "device" \| "person"; fp: string; at: string; detail?: string }>; replaced?: Record<PartId, string> }` |

Streams B and I add no doc field.

**Which keys are "the design".** `src/model/v1/revision.ts` (foundation, frozen; it may import the `ProjectDoc` type, and `project.ts` never imports it):

```ts
export const DESIGN_KEYS = ["prompt", "features", "unsupported", "parts", "pins", "shell", "layout", "template", "substitutes", "behavior"] as const;
export type DesignSnapshot = Pick<ProjectDoc, (typeof DESIGN_KEYS)[number]>;
export function designSnapshot(doc: ProjectDoc): DesignSnapshot;   // deep copy of the design keys
/** What you buy, print and wire: parts (id, qty), pins, style, sizes without colour, layout, substitutes. "b" + 8 hex. */
export function buildRevisionOf(doc: ProjectDoc): string;
/** buildRevisionOf's inputs plus enabled features and behavior: what gets installed. "r" + 8 hex. */
export function revisionOf(doc: ProjectDoc): string;
```

Both hashes are FNV-1a, as in `src/guide/progress.ts`. Prompt, colour, region and the template reference do not change them. They are labels and change detectors, not security.

`NON_DESIGN_KEYS` in `src/model/store.ts` becomes: `guide`, `installedAt`, `firmware`, `intake`, `costs`, `sourcing`, `printer`, `measured`, `sim`, `commission`. A patch with only these keys does not bump `rev`. `template`, `substitutes` and `behavior` are design keys: they bump `rev`, and versions and revisions cover them. The chat Undo snapshot in `src/chat/edits.ts` is not widened.

**Stores outside the doc.** New folder `src/stores/` holds every new browser store. Each has its pure types and logic in a pure folder.

| localStorage key | Store file (owner) | Pure logic | Holds |
|---|---|---|---|
| `poiara.history.v1` | `src/stores/history.ts` (B) | `src/history/` | `{ byDesign: Record<designId, Version[]> }` |
| `poiara.inventory.v1` | `src/stores/inventory.ts` (D1) | `src/inventory/` | `{ items: OwnedItem[] }` |
| `poiara.workshop.v1` | `src/stores/workshop.ts` (E) | `src/print/` | `{ printer: PrinterProfile \| null }` — the default for new designs |
| `poiara.devices.v1` | `src/stores/devices.ts` (I) | `src/devices/` | `{ devices: DeviceRecord[]; pending: PendingInstall \| null }` |

`src/stores/kit.ts` (foundation, frozen) is the one way to make such a store:

```ts
export function createLocalStore<T>(opts: { key: string; schema: z.ZodType<T>; initial: T }):
  UseBoundStore<StoreApi<{ data: T; setData: (next: T | ((prev: T) => T)) => void; writeError: string | null }>>;
```

It validates on read (a bad value falls back to `initial`; use `softArray` inside the schema so one bad row is dropped alone), takes other tabs' writes through the `storage` event, is safe when `localStorage` is missing, and sets `writeError` when a write fails instead of failing silently. None of these stores is synced to the account or written into a project file.

### Seam 2 — UI extension registry

Folder `src/ui/ext/` (foundation, frozen, except each stream's own stub).

**Tabs.** The tab ids are fixed now, in a pure leaf file `src/model/v1/tabs.ts`:

```ts
export const TAB_IDS = ["bot", "parts", "wiring", "check", "behavior", "simulate", "code", "export"] as const;
export type TabId = (typeof TAB_IDS)[number];
export const EXT_TAB_OWNER = { check: "f", behavior: "g", simulate: "g" } as const;
```

`src/ui/state.ts` re-exports `TABS = TAB_IDS` and adds labels "Check", "Behavior", "Simulate". `BotTabs.tsx` shows a tab only if it is a core tab or its owner has registered a panel, moves the arrow keys over the visible tabs, and falls back to "bot" when the saved tab is not visible. A stream does not invent tab ids. This keeps `state.ts` free of imports from the registry (no import cycle) and keeps the type closed.

**The stub each stream fills.** `src/ui/ext/streams/<id>.tsx`:

```ts
"use client";
import type { StreamExt } from "../types";
export const ext: StreamExt = {};
```

`src/ui/ext/types.ts`:

```ts
export type StreamId = "a" | "b" | "c" | "d1" | "d2" | "e" | "f" | "g" | "h" | "i";

export type SlotProps = {
  "topbar.afterBadge": {};                 // beside the readiness badge
  "empty.main": {};                        // the empty state, under the 3D preview
  "parts.top": {};                         // banners above the parts table
  "parts.rowBadge": { row: BomRow };       // inline, after the part's role text
  "parts.rowDetail": { row: BomRow };      // inside the row's "Details" disclosure
  "parts.total": {};                       // REPLACES the table footer total
  "parts.bottom": {};
  "export.top": {};
  "export.packList": {};                   // extra <li> lines in the pack list
  "export.costLine": {};                   // REPLACES the "about $N" text
  "export.bottom": {};
  "workshop.section": {};                  // one section of the "My Workshop" dialog
  "guide.top": { step: GuideStep };
  "guide.kitRow": { partId: PartId };      // beside each part in the "Check your kit" step
  "guide.install": {};                     // REPLACES the body of the install step
};
export type SlotId = keyof SlotProps;

export type StreamExt = {
  /** Panels for the tab ids this stream owns in EXT_TAB_OWNER. */
  tabs?: Partial<Record<"check" | "behavior" | "simulate", ComponentType<{ onGo: (t: TabId) => void }>>>;
  /** Buttons in the top bar. Each item renders its own button and its own dialog. */
  topbar?: Array<{ id: string; Item: ComponentType }>;
  slots?: { [K in SlotId]?: ComponentType<SlotProps[K]> };
  /** Rendered once inside Studio, for global effects (keyboard shortcuts, unload warnings). Renders nothing. */
  mount?: ComponentType;
  /** Reactions to app events. */
  on?: { [K in keyof AppEvents]?: (payload: AppEvents[K]) => void };
};
```

`src/ui/ext/index.ts` imports the ten stubs with ten static `import` lines and exports `EXT`, `tabPanel(id)`, `visibleTabs()`. No dynamic import, no registration at run time, no side effects in stream files.

**Components registered in a stream file are function declarations** (`export function LibraryCards() { … }`), not arrow functions held in a `const`. There is an import cycle by design: `events.ts` → `index.ts` → `streams/<id>.tsx` → your component → `events.ts` (for `emit`). When a test imports your component first, a `const` component is still unset at the moment the registry reads it, and its slot is silently left unfilled. A function declaration is already there.

`src/ui/ext/Slot.tsx`: `<Slot name="parts.top" />` renders each stream's component for that slot in the fixed order a, b, c, d1, d2, e, f, g, h, i. Each one is wrapped in an error boundary that renders nothing and logs, so one stream's bug cannot blank a shared screen. For the three REPLACES slots only the owner's component is used (`parts.total` and `export.costLine`: D1; `guide.install`: I); with none registered the default content shows.

`src/ui/ext/TopbarDialogButton.tsx`: `<TopbarDialogButton label="Library" Dialog={LibraryDialog} />` — a ghost button plus a native `<dialog className="sheet">`, the same pattern as `MyBots`. The foundation lays the top bar out: stream items come before "My bots"; below 1280 px (request a-03) they move into one "More" disclosure. The foundation adds "My Workshop" itself (`src/ui/ext/Workshop.tsx`), which renders the `workshop.section` slot and is hidden while no stream fills it. Its button is in the design's top bar; its dialog is mounted once in `Studio`, beside the streams' mounts, so `openWorkshop()` shows it from the build guide too.

**Where the foundation puts slots.** It rewrites these once, with no change to what they show today:

- `Studio.tsx`: `topbar.afterBadge`, stream top-bar items, every `mount`.
- `EmptyState.tsx`: `empty.main`.
- `steps/Parts.tsx`: `parts.top`, `parts.rowBadge`, a per-row "Details" disclosure holding `parts.rowDetail` (hidden when no stream fills it), `parts.total`, `parts.bottom`. `BomRow` gains `partId`.
- `steps/Export.tsx`: `export.top`, `export.packList`, `export.costLine`, `export.bottom`. It emits `pack:downloaded` after a successful download.
- `GuidePlayer.tsx`: `guide.top`, `guide.kitRow`, `guide.install`. `GuideStep.buy` entries gain `partId`. The old `FlashPanel` moves, unchanged, to `src/ui/robots/InstallPanel.tsx` (owned by I), and the foundation pre-fills `streams/i.tsx` to register it in `guide.install`. This is the only pre-filled stub.
- `Readiness.tsx`: the badge becomes a button that opens the Check tab when that tab is visible.

Stream H owns `GuidePlayer.tsx` afterwards and must keep rendering the three guide slots. `tests/v1/foundation/guideSlots.test.tsx` (frozen) fails if one disappears.

**Events.** `src/ui/ext/events.ts`:

```ts
export type AppEvents = {
  "pack:downloaded":   { designId: string; revision: string; snapshot: DesignSnapshot; at: string };
  "install:succeeded": { designId: string; revision: string; snapshot: DesignSnapshot; at: string; firmwareVersion: string; mac: string | null; timeZone: string };
  "parts:bought":      { designId: string; revision: string; snapshot: DesignSnapshot; at: string };
};
export function emit<K extends keyof AppEvents>(type: K, payload: AppEvents[K]): void;
```

| Event | Emitted by | Listened to by |
|---|---|---|
| `pack:downloaded` | foundation (`Export.tsx`) | B (records a `printed` version) |
| `install:succeeded` | I (`InstallPanel`) | B (records an `installed` version), H (marks device results and the Test tick "needs recheck") |
| `parts:bought` | D2 (first line marked Ordered at a new revision) | B (records a `bought` version) |

The snapshot in the payload is the design as it was when the action ran, not the live doc. A listener that throws is caught and logged. Streams do not add event types.

**Checks in the UI.** `src/ui/ext/useChecks.ts` exports `useChecks(): Check[]`. It builds the context for seam 5 from the open design, `useDerived()`, the inventory store and the current built pieces, and memoises the result.

### Seam 3 — Build pack contributors

`src/export/buildPack.ts` is frozen after the foundation. Its positional signature stays (existing tests call it) and gains one optional last argument:

```ts
buildPack(p, pieces, firmware, stills, timeZone?, readiness?, extra?: { designName?: string; checks?: Check[]; inventory?: OwnedItem[]; createdAt?: string })
```

`src/export/contrib/types.ts`:

```ts
export type PackContext = { doc: ProjectDoc; designName: string; pieces: BuiltPiece[]; firmware: PackFirmware | null; stills: Record<string, string>; timeZone?: string; readiness?: Readiness; checks: Check[]; inventory: OwnedItem[]; createdAt: string };
export type PackFile = { path: string; data: string | Uint8Array };
export type PackContributor = { files: (ctx: PackContext) => PackFile[] | Promise<PackFile[]> };
```

Each stream has `src/export/contrib/<id>.ts` with `export const pack: PackContributor = { files: () => [] }`. `src/export/contrib/index.ts` lists the ten with static imports. `buildPack` writes its core files, then each contributor's files in stream order.

Path rules, enforced by `buildPack` (a violation throws in tests):

| Stream | May write |
|---|---|
| A | nothing in V1 |
| B | nothing in V1 |
| C | nothing in V1 |
| D1 | `parts/bom.csv` (replaces the core file), `parts/COSTS.txt` |
| D2 | `parts/shopping-checklist.html` |
| E | everything under `print/` (replaces the core print files) |
| F | `FEASIBILITY.txt` |
| G | `behavior/`, `sim/` |
| H | nothing: H owns `src/guide/offlineHtml.ts`, which already makes `guide.html` |
| I | nothing: `addFirmware` stays the firmware folder |

A contributor that throws is skipped, and `PACK-ERRORS.txt` names it; the pack is still made. Replacements must keep what the frozen pack tests assert: `print/<piece>.stl` names, `print/poiara.3mf` with one object per piece, `print/PRINT-SETTINGS.txt` with a `- <piece>:` line per real piece and the head line "head: as exported, open bottom on the bed", and the Amazon country link in `parts/bom.csv`.

The foundation itself writes `MANIFEST.json` last: design name, `revisionOf`, `buildRevisionOf`, `templateLabel(doc)` (seam 6), firmware version (`PackFirmware` gains an optional `version`), creation time, and a SHA-256 for every file in the pack.

### Seam 4 — CSS

`src/app/globals.css` is frozen. Each stream has one global stylesheet, `src/app/v1/<id>.css`, created empty. `src/app/v1/styles.ts` imports the ten files, and `src/app/layout.tsx` imports it once, after `globals.css`. (Next allows global CSS imported from any file under `app/`; order follows import order.)

- Use the existing tokens: `--bg`, `--panel`, `--ink`, `--muted`, `--line`, `--accent`, `--accent-ink`, `--ok`, `--bad`, `--radius`. No new colours, no new fonts.
- Reuse existing classes where they fit: `sheet`, `ghost`, `primary`, `secondary`, `chip`, `pill`, `note`, `issue`, `ok`, `msg-btn`.
- Every selector you write starts with your prefix: A `.lib-`, B `.hist-`, C `.intake-`, D1 `.inv-` and `.cost-`, D2 `.src-` and `.sub-`, E `.print-`, F `.check-`, G `.beh-` and `.sim-`, H `.gd-`, I `.robot-` and `.fw-`.
- One exception: H may also style the existing guide classes (`.guide`, `.guide .rail`, `.guide-stage`, `.guide-panel`, `.panel-nav`), but only inside `@media (max-width: 639px)`.
- Status is never colour alone. Always a word too.

### Seam 5 — Feasibility check registry

Pure folder `src/feasibility/`.

`types.ts` (foundation, frozen):

```ts
export type CheckStatus = "pass" | "fail" | "unknown";
export type CheckGroup = "requirements" | "parts" | "power" | "wiring" | "fit" | "motion" | "printer" | "budget" | "soldering" | "online" | "measurements" | "behavior" | "purchases";
export type CheckFix = { label: string; tab?: TabId; patch?: (doc: ProjectDoc) => Partial<ProjectDoc> };
export type Check = {
  id: string;            // "<stream>.<name>", unique, stable
  group: CheckGroup;
  label: string;
  status: CheckStatus;
  detail: string;        // one plain sentence; says "from datasheet figures" or "you confirmed" where that is the source
  fix?: CheckFix;        // a tab to go to, or a pure patch the report applies after the usual built-bot confirm
  blocks?: boolean;      // true: a "fail" also stops export and install
};
export type CheckContext = {
  doc: ProjectDoc; designName: string;
  fitIssues: string[]; pinError: string | null;                       // what useDerived already computes
  inventory: OwnedItem[];
  pieces: { name: PieceName; positions: Float32Array; volume: number }[] | null;   // null while the model is not current
};
export type CheckProvider = (ctx: CheckContext) => Check[];
```

`checks/<id>.ts` per stream: `export const checks: CheckProvider[] = [];`

`registry.ts` (foundation, frozen): `runChecks(ctx): Check[]` runs every provider in stream order. A provider that throws yields one `unknown` check with id `<stream>.error`. A unit test fails on a duplicate id or an id without its stream's prefix.

Rules:
- `unknown` is the honest default. Missing input is never `pass`.
- No check may produce or imply "tested". No check reads or writes readiness.
- Only `fail` with `blocks: true` blocks. `exportBlockers(d, checks = [])` in `src/ui/workspace/blockers.ts` appends those as blockers (text = label + detail, tab = `fix.tab ?? "check"`). Its old one-argument form keeps working. Because readiness is computed from blockers, a blocking failure reads "Not ready".
- Fit and pin errors are already core blockers. F reports them as rows with `blocks: false` so they are not listed twice.

Who contributes: F (most rows, section 7), D2 (`d2.purchases`), E (`e.bed`), G (`g.behavior`). F's report renders every row from every stream.

### Seam 6 — Shared pure contracts

Each row is a file with real types and a stub body, written by the foundation and then owned by the named stream. Other streams may import exactly these files from that stream, nothing else.

| Contract | File (owner) | Exports | Stub returns | Read by |
|---|---|---|---|---|
| Design revision | `src/model/v1/revision.ts` (foundation) | `DESIGN_KEYS`, `DesignSnapshot`, `designSnapshot`, `buildRevisionOf`, `revisionOf` | real | B, D2, H, I, pack |
| Checkpoint | `src/stores/checkpoint.ts` (B) | `checkpoint(reason, label?): string \| null`, `restoreVersion(versionId): boolean`, `type CheckpointReason = "before-substitution" \| "before-regeneration" \| "before-template-reset" \| "before-restore" \| "before-import"` | `null`, `false` | A, C, D2, F |
| Template identity | `src/catalog/templates.ts`, `src/templates/status.ts` (A) | `TEMPLATES: Template[]`, `getTemplate(id)`, `templateStatus(doc): { kind: "none" \| "matches" \| "modified" \| "older"; diffs: string[] }`, `templateLabel(doc): string \| null` | `[]`, `none`, `null` | B, pack manifest, C |
| Inventory match | `src/inventory/types.ts`, `src/inventory/match.ts` (D1) | `OwnedItem`, `InventoryMatch = { partId; required; reuse; uncertain; rejected; toBuy; reason? }`, `matchInventory(parts, items): InventoryMatch[]` | `reuse 0`, `toBuy = required` | D2, F, checks context |
| Inventory store | `src/stores/inventory.ts` (D1) | `useInventory` (a `createLocalStore`) | empty | `useChecks`; any stream's UI, read only |
| Cost | `src/cost/types.ts`, `src/cost/estimate.ts` (D1) | `CostInput = { doc; inventory; pieceVolumesMm3: number[] \| null }`, `CostLine`, `CostEstimate = { currency: "USD"; basis: "US catalogue estimate"; checkedOn: string \| null; lines; fullCents; remainingCents; unknown: string[] }`, `estimateCost(input)`, `formatUsd(cents)` | catalogue sum of the parts; `unknown: ["shipping", "tax"]` | A, F |
| Purchases | `src/model/v1/sourcing.ts` (D2) | `acquiredQty`, `hasPurchases` | real | D1, foundation (upgrade guard) |
| Part specs | `src/catalog/partSpecs.ts` (D2) | `PartSpec = { mustMatch: string[]; rejectIf: string[]; solder: "none" \| "may-need" \| "needs"; specRev: number; checks: { id; text }[] }`, `partSpec(id): PartSpec \| null` | `null` | F, C |
| Substitution | `src/substitution/apply.ts` (D2) | `applySubstitutes(parts, substitutes \| undefined): PartLine[]` | identity | foundation wiring only |
| Printer | `src/print/profile.ts` (E) | `GENERIC_FDM`, `printerOf(doc): PrinterProfile`, `MATERIAL_DENSITY_G_CM3` | generic 220 × 220 × 220, PLA 1.24 | D1, F |
| Behavior | `src/behavior/validate.ts`, `src/behavior/eval.ts`, `src/behavior/settings.ts` (G) | `validateBehavior(doc): BehaviorIssue[]`, `rulesFiring(behavior, at, state)`, `designTimeZone(doc, fallback): string`, `behaviorSettings(doc): Partial<BotSettings>` | `[]`, `[]`, `doc.behavior?.timeZone ?? fallback`, `{}` | I (install uses `designTimeZone`), `settingsFor` |
| Invalidation | `src/commission/invalidate.ts` (H) | `invalidateFor(doc, partIds: PartId[]): Partial<Pick<ProjectDoc, "guide" \| "commission">>` | `{}` | D2 |
| Devices | `src/devices/types.ts`, `src/devices/query.ts` (I), `src/stores/devices.ts` (I) | `DeviceRecord`, `deviceForDesign(devices, designId)`, `useDevices` | `null`, empty | H |

Foundation wiring that uses these, done once:

- `src/derive/design.ts` `derived()`: parts = `applySubstitutes(selectParts(...), doc.substitutes)`.
- `src/model/upgradeScreen.ts` and `upgradePower.ts`: return the doc unchanged when `hasPurchases(doc)` or when the old screen is the target of an entry in `doc.substitutes`; otherwise they also pass parts through `applySubstitutes`.
- `src/firmware/settings.ts` `settingsFor(project, opts)`: `opts` gains `name?`, `tz?` (a POSIX string that wins over `timeZone`), `blink?`, `nod?`; the result is merged with `behaviorSettings(project)`. Without these options the output is byte-identical to today's.
- D2's `applySubstitutes` and G's `behaviorSettings` must not import `src/derive/design.ts` (cycle).

**Names one stream uses from another stream's existing files.** These are not stubs: the files exist today and their owner will change them. The names below are contracts all the same, under rule 3: their owner may add to them, and may never rename, remove or re-type them.

| Used by | Owner and file | Frozen as it is today |
|---|---|---|
| H (firmware version check, install step) | I, `src/firmware/useFirmware.ts` | `loadFirmware(): Promise<LoadedFirmware \| null>`, `useFirmware(): { firmware: LoadedFirmware \| null; state: "loading" \| "ready" \| "missing" }`, `type LoadedFirmware = PackFirmware & { manifest: FirmwareManifest }` |
| H | I, `src/firmware/manifest.ts` | `FirmwareManifest` keeps its `version: string` field (the installed version is compared with it) |
| H, `BotLog.tsx`, `linkSession.ts` | I, `src/flash/flasher.ts` | `canFlash(nav?): { ok: boolean; reason?: string }` |
| I (`mod_ident.h`, `ident_core.h`, `mod_web.h`) | G, `firmware/poiara/settings_core.h` | `struct Settings` keeps its current fields with their types (`features`, `pins`, `tz`, `name`, `nod`, `blink`, `body`, `display`, `tft`, `amp`, `mic`, `server`, `device`, `unset`) and `has()`; `static bool settingsFromJson(const char* json, size_t len, Settings* out)`; `static size_t settingsToJson(const Settings& s, char* out, size_t cap)`; `static void clamp_nod(NodCfg& n)` |
| I (`mod_ident.h`, `mod_web.h`) | G, `firmware/poiara/settings.h` | the global `Settings S`, `void load_settings()`, `bool save_settings()` |
| D2 (swap preview) | G, `src/firmware/settings.ts` | `settingsFor(project, opts?)` |
| D2 (swap preview) | H, `src/guide/steps.ts` | `buildGuide(p: ProjectDoc): GuideStep[]` |
| D2 (swap preview), `src/chat/summary.ts` | H, `src/guide/progress.ts` | `shownDone(p, steps): Set<string>`, `stepFingerprint(step): string` |

G adds fields to `Settings` (the rules) and may change what the two JSON functions read and write for those new fields only. `settings.set` (I) changes name, tz, blink and nod on `S` and calls `save_settings()`; because `settingsToJson` writes the rules back, that does not erase them (G's scope item 7).

### Seam 7 — Device link

**Today (checked).** `src/flash/serialLog.ts` only reads text at 115200. The firmware never reads `Serial`. Nothing parses the log.

**Protocol `poi/1`.** Text lines over the same serial port, 115200 8N1, each ended by `\n`.

```
request   @poi <id> <cmd> [<json object>]
reply     @poi <id> ok <json object>
          @poi <id> err <code> <text>
event     @evt <name> <json object>
```

- `id`: 1 to 9999, chosen by the browser, echoed in the reply.
- `cmd` and `name`: `[a-z][a-z0-9.]{0,23}`.
- A request line is at most 512 bytes. A reply line is at most 4608 bytes. JSON is compact, one line.
- Error codes from the dispatcher: `unknown-command`, `bad-request`, `too-long`, `busy`. Handlers add their own.
- Any other line is log text and passes through untouched. The boot line and `Reminder: …` stay exactly as they are.
- One request at a time. The browser queues.
- A handler returns within 50 ms and never waits on the network.
- USB only. The bot's web page gets no new routes.

Command prefixes: `hello`, `ping` (foundation); `beh.*`, `sim.*` (G); `check.*` (H); `ident.*`, `settings.*` (I). Events: `beh.*`, `alert.*`, `button`, `boot` (G); `check.*` (H).

`hello` replies `{ "proto": 1, "fw": "<POIARA_VERSION>", "chip": "ESP32-S3", "mac": "<12 upper-case hex>", "settingsFormat": 1, "unset": false, "body": "pod", "features": ["clock"] }`. Clients ignore keys they do not know.

**Firmware.** New files in `firmware/poiara/` (foundation, frozen):

```cpp
// link_core.h — plain C++ and ArduinoJson only, so the host test compiles it
struct LinkReply { JsonObject out; const char* errCode; char errText[96]; };
typedef void (*LinkHandler)(JsonVariantConst args, LinkReply& reply);
struct LinkCommand { const char* name; LinkHandler fn; };          // tables end with {nullptr, nullptr}
bool   linkParse(const char* line, LinkRequest* out);
size_t linkDispatch(const LinkCommand* const* tables, const LinkRequest& req, char* out, size_t cap);
size_t linkFormatEvent(const char* name, JsonObjectConst data, char* out, size_t cap);

// mod_link.h — Serial glue and the core table
void setup_link(); void loop_link(); void link_event(const char* name, JsonObjectConst data);
```

`mod_link.h` dispatches over four tables: its own `CORE_COMMANDS` (`hello`, `ping`), then `BEHAVIOR_COMMANDS` (in `mod_behavior.h`, G), `CHECK_COMMANDS` (in `mod_check.h`, H), `IDENT_COMMANDS` (in `mod_ident.h`, I). A stream adds a command by adding a row to its own table. Nobody edits `mod_link.h`.

**Browser.** `src/flash/` (foundation, frozen; `flasher.ts` belongs to I):

```ts
// deviceLink.ts
export const LINK_PROTO = 1;
export type LinkReply<T> = { ok: true; data: T } | { ok: false; code: string; message: string };
export type Hello = { proto: number; fw: string; chip: string; mac: string; settingsFormat: number; unset: boolean; body?: string; features?: string[] };
export type LinkEvent = { name: string; data: unknown };
export interface DeviceLink {
  readonly canWrite: boolean;                       // false for a read-only port: requests fail with code "no-write", the log still works
  request<T = unknown>(cmd: string, args?: Record<string, unknown>, opts?: { timeoutMs?: number }): Promise<LinkReply<T>>;
  hello(): Promise<LinkReply<Hello>>;               // retried for up to 8 s: a board may restart when the port opens
  onLog(fn: (lines: string[]) => void): () => void;
  onEvent(fn: (e: LinkEvent) => void): () => void;
  onClose(fn: () => void): () => void;
  close(): Promise<void>;
}
export function openDeviceLink(port: SerialPort): Promise<DeviceLink>;
export function parseLinkLine(line: string): { kind: "reply"; id: number; reply: LinkReply<unknown> } | { kind: "event"; event: LinkEvent } | { kind: "log"; text: string };
export function formatRequest(id: number, cmd: string, args?: Record<string, unknown>): string;
export function normalizeMac(s: string): string;   // 12 upper-case hex, no separators

// linkSession.ts — the one open link per page (no React, no zustand)
export function currentLink(): DeviceLink | null;
export function connectLink(opts: { mayAsk: boolean; pick?: boolean }): Promise<DeviceLink | null>;   // pick: always show the port picker ("choose a robot")
export function releaseLink(): Promise<void>;
export function withPortReleased<T>(fn: () => Promise<T>): Promise<T>;   // the installer needs the port to itself
export function subscribeLink(fn: () => void): () => void;

// fakeDevice.ts — the test double
export function fakeLink(handlers: Record<string, (args: unknown) => unknown>, opts?: { hello?: Partial<Hello>; log?: string[] }): DeviceLink;
export function fakeSerialPort(handlers: Record<string, (args: unknown) => unknown>, opts?: { hello?: Partial<Hello>; log?: string[]; readOnly?: boolean }): SerialPort;
```

With exactly one port allowed, `connectLink` uses it without asking, also when `mayAsk` is true. To reach a second bot, pass `pick: true` with `mayAsk: true` from a button press: the browser's picker always opens, and the picked bot becomes the page's one link (the link that was open is closed first, unless the same port was picked; a picker closed without a choice throws and leaves the open link in place).

`src/ui/ext/useDeviceLink.ts` wraps the session for React: `connect(mayAsk, pick?)`. The foundation rewrites `src/ui/guide/BotLog.tsx` on top of it with the same buttons and text (its end-to-end tests are frozen). `BotLog.tsx` is then frozen: H's guide and I's install panel both render it. Anything that installs wraps the write in `withPortReleased`. `serialLog.ts` stays as it is. End-to-end tests install `fakeSerialPort` through the existing `__poiaraTestSerial` hook.

Foundation tests: `tests/v1/foundation/deviceLink.test.ts` (parse, format, queue, timeout, read-only port, events between replies) and `tests/v1/foundation/host/link_host.cpp` (parse, dispatch over several tables, unknown command, too long, duplicate names refused).

### Seam 8 — Firmware module hooks

`firmware/poiara/poiara.ino` is edited once by the foundation and then frozen. So are `mod_nod.h` and `mod_button.h`. (`poiara.ino` and `mod_nod.h` are also inside the landing mesh hash.)

`hooks.h` (foundation, frozen) declares what the frozen files call. The stub modules define each with the "do nothing" body.

```cpp
// G — mod_behavior.h
void setup_behavior();  void loop_behavior();
bool behavior_on_boot();                       // true: a startup rule will run, skip the default greeting (chime and beeps)
bool behavior_on_button();                     // true: handled, skip the default beep and gesture
bool behavior_quiet_now();                     // true: quiet hours, alerts show text only
void behavior_on_alert_start(const char* text);
void behavior_on_alert_stop();
// H — mod_check.h
void setup_check();  void loop_check();
void check_note_button();                      // called on every button press, before anything else
// I — mod_ident.h
void setup_ident();                            // runs before setup_wifi()
const char* ident_suffix();                    // last 4 hex of the MAC, upper case; the stub returns ""
```

What the foundation changes in the frozen files:

- `poiara.ino` includes `hooks.h`, `link_core.h`, then the existing modules, then `mod_behavior.h`, `mod_check.h`, `mod_ident.h`, `mod_link.h`.
- `setup()` opens the serial port with a 1024-byte receive buffer and a transmit buffer of `LINK_MAX_REPLY + 64` bytes (`Serial.setRxBufferSize`, `Serial.setTxBufferSize`, before `Serial.begin`). The core's defaults are 256 bytes in and none out: a long request could lose bytes during a slow loop pass, and a long reply held the loop until it had left.
- `setup()`: `setup_ident()` before `setup_wifi()`; then `setup_behavior()`, `setup_check()`, `setup_link()` last.
- The default greeting. `behavior_on_boot()` is called exactly once on every bot, early in `setup()`: after the settings load and before any output is set up. Its answer guards both default greetings: the speaker's `chime()` (bots with an amplifier) and the buzzer's two beeps (`boot_beeps()` in `poiara.ino`; they are no longer inside `setup_buzzer()`). So a startup rule replaces the default greeting on every bot. Because no output is ready when it is called, `behavior_on_boot()` only answers; the rule's actions run from `setup_behavior()`.
- `loop()`: adds `loop_link()`, `loop_behavior()`, `loop_check()`; the buzzer's pass is `loop_alert_sound(g.alerting && behavior_quiet_now())` (`mod_buzzer.h`): while an alert is quiet it switches the buzzer off on every pass, so a tone that was sounding when quiet hours began stops at once; otherwise it runs `loop_buzzer()` as before.
- `alert_start()`: the gesture and speech run only when `!behavior_quiet_now()`; then `behavior_on_alert_start(text)`. `alert_stop()` ends with `behavior_on_alert_stop()`.
- `mod_button.h` `on_button()`: `check_note_button();` first; after the dismiss branch, `if (behavior_on_button()) return;`. A press that dismisses an alert is therefore not a button event for the behavior: no button rule fires and `behavior_on_button()` is not called. G sees it as `behavior_on_alert_stop()`, and the trace reports it as the alert stopping.

With the stubs, the bot behaves exactly as before, plus `hello` and `ping`.

Firmware file owners afterwards: G — `settings_core.h`, `settings.h`, `mod_behavior.h`, new `behavior_core.h`, `mod_reminders.h`, `mod_display.h`. H — `mod_check.h`, new `check_core.h`. I — `mod_ident.h`, new `ident_core.h`, `mod_wifi.h`, `mod_web.h`. Everything else in `firmware/poiara/` is frozen.

Logic that can be tested goes in a `*_core.h` file with no `Arduino.h`, and gets a host test.

### Seam 9 — Tests

| What | Where |
|---|---|
| Your unit tests | `tests/v1/<id>/**/*.test.ts(x)` (vitest already includes `tests/**`) |
| Your host C++ tests (G, H, I) | `tests/v1/<id>/host/*.cpp`, compiled through `tests/v1/_kit/hostCpp.ts` |
| Your ONE Playwright spec | `tests/e2e/v1/<id>.spec.ts` |
| Shared e2e helpers (foundation, frozen) | `tests/e2e/v1/kit.ts`: `fresh(page)`, `seedDesign(page, doc)`, `seedStore(page, key, value)`, `useFakeDevice(page, handlers, opts)` (one bot, or several with `others`, `allowed`, `picks`) |
| Foundation tests (frozen) | `tests/v1/foundation/**` |
| Stand-ins for all ten streams (foundation, frozen) | `tests/v1/_kit/filled/**` |

**Frozen tests and your own files.** Filling your own files must never turn a frozen test red. The foundation's tests check the foundation's machinery against registries they set up themselves (an injected registry, or `vi.mock` of the stream files); none of them asserts that a stream's file is still empty. The contract tests (`contracts.test.ts`) keep only what holds for any version of a contract file: the names, the shapes, and answers such as "a design with no rules adds nothing to the settings image". `tests/v1/foundation/filledStreams.test.ts` guards this: it runs the foundation suite and the older build pack tests again with a stand-in swapped in for every stream's registry and contract files at once (`tests/v1/_kit/filled`, one file per stream), and expects them to pass. If a frozen test does go red when you fill your own files, that is a foundation bug, not yours to work around: write a request file. The guard cannot see what you change in the real files you own (the store, the guide, the parts catalogue, the firmware); a frozen test that pins one of those shows up when you run the suite.

`tests/v1/_kit/hostCpp.ts` finds `g++` and ArduinoJson the way `tests/firmware/universal.test.ts` does. Without them a host test is skipped with a printed reason. With `POIARA_REQUIRE_HOST=1` a missing toolchain is a failure; the integrator sets it.

**Private Playwright servers.** `playwright.v1.config.ts` (foundation, frozen) reads `POIARA_STREAM` and takes its ports from `tests/e2e/v1/ports.ts`:

| Stream | Web port | Worker port |
|---|---|---|
| A | 3161 | 9261 |
| B | 3162 | 9262 |
| C | 3163 | 9263 |
| D1 | 3164 | 9264 |
| D2 | 3165 | 9265 |
| E | 3166 | 9266 |
| F | 3167 | 9267 |
| G | 3168 | 9268 |
| H | 3169 | 9269 |
| I | 3170 | 9270 |

It starts `next dev -H 127.0.0.1 -p <web>` with `POIARA_WORKER_PORT=<worker>`, and the Worker with `wrangler dev --local --port <worker> --inspector-port <worker + 100>` and `ALLOWED_ORIGINS` set to the web port. The foundation makes `next.config.ts` read `POIARA_WORKER_PORT` (default 8787) for the `/api` rewrite. It never reuses an existing server.

- Your spec only: `POIARA_STREAM=<id> npx playwright test -c playwright.v1.config.ts tests/e2e/v1/<id>.spec.ts`
- The whole suite on your ports, before you hand off: `POIARA_STREAM=<id> npx playwright test -c playwright.v1.config.ts`
- Never run `npm run e2e` or `npm run dev` in a worktree: ports 3123 and 8787 are shared. Never use 3150.

**Generated files.** `public/landing/*.json` carries a hash over the hero meshes and the text of `poiara.ino` and `mod_nod.h`. The foundation regenerates it once, after its `poiara.ino` change. After that only the integrator runs `npm run landing:meshes`. If `tests/landing/meshes.test.ts` fails in your worktree, you changed CAD output or a frozen firmware file: stop and fix that. `public/firmware/` is git-ignored and built locally with `npm run firmware:build`; never commit it.

**What every stream runs before handing off:** `npx tsx scripts/v1-ownership.ts <id>`, `npm test`, `npm run lint`, `npx tsc --noEmit`, `npx tsc -p worker/tsconfig.json`, the whole Playwright suite on your ports, and (G, H, I) `npm run firmware:build`. Then write `docs/superpowers/v1/handoff/<id>.md`: what is done, each numbered behaviour with its test name, and the hardware-only clauses left open.

## 5. Foundation deliverables, in order

1. `src/model/v1/` (soft, tabs, ten field schemas, revision), `ProjectDocSchema` composition, `NON_DESIGN_KEYS`. Tests: each field round-trips; each bad value becomes `undefined` and the doc parses; a full doc stays under the Worker's 256 KB cap.
2. `src/stores/kit.ts`, the four store files with real shapes, the widened Worker bundle guard, the purity test.
3. Seam 6 contract files with stubs; the wiring in `derive/design.ts`, the two upgrade files and `settingsFor`. Tests: with stubs, every existing output is unchanged.
4. `src/feasibility/` and `exportBlockers(d, checks)`.
5. `src/ui/ext/` and the rewrites of `state.ts`, `Studio.tsx`, `BotTabs.tsx`, `EmptyState.tsx`, `Parts.tsx`, `Export.tsx`, `GuidePlayer.tsx`, `Readiness.tsx`; `InstallPanel.tsx` moved out; `BomRow.partId`, `GuideStep.buy[].partId`. The existing end-to-end suite passes unchanged.
6. `src/export/contrib/`, the `buildPack` extra argument, `MANIFEST.json`.
7. `src/app/v1/` stylesheets.
8. Device link: `link_core.h`, `mod_link.h`, `deviceLink.ts`, `linkSession.ts`, `fakeDevice.ts`, `BotLog.tsx` on the link, host and unit tests.
9. `hooks.h`, the three stub modules, the `poiara.ino` and `mod_button.h` edits, `npm run firmware:build` passes, landing meshes regenerated.
10. Test kit, `playwright.v1.config.ts`, `next.config.ts` port variable, `scripts/v1-ownership.ts`, `docs/superpowers/v1/ownership.json`, empty `requests/` and `handoff/` folders.
11. A guard test: `TESTED_CONFIGS` is empty, every entry in `TEMPLATES` has status `preview`, and `readinessOf` never returns `tested` for any template.

## 6. File ownership

"Frozen" means the foundation may have edited it, and after the foundation nobody edits it. A path not listed here is frozen.

### Every stream owns the same generic paths

`src/ui/ext/streams/<id>.tsx`, `src/export/contrib/<id>.ts`, `src/feasibility/checks/<id>.ts`, `src/app/v1/<id>.css`, `tests/v1/<id>/**`, `tests/e2e/v1/<id>.spec.ts`, `docs/superpowers/v1/requests/<id>-*.md` and `docs/superpowers/v1/handoff/<id>.md`.

### Existing hot files

| File | Owner after the foundation | Note |
|---|---|---|
| `src/model/project.ts` | frozen | new fields only through `src/model/v1/<field>.ts` |
| `src/model/ids.ts` | frozen | no new feature, part, style or piece ids in V1 |
| `src/model/store.ts` | B | public actions keep their signatures; B may add actions |
| `src/model/designs.ts` | B | |
| `src/model/readiness.ts` | A | `TESTED_CONFIGS` stays `[]` |
| `src/model/built.ts`, `upgradeScreen.ts`, `upgradePower.ts` | frozen | |
| `src/ui/state.ts` | frozen | |
| `src/ui/Studio.tsx` | frozen | |
| `src/ui/workspace/BotTabs.tsx` | frozen | |
| `src/ui/workspace/EmptyState.tsx` | frozen | A fills `empty.main` |
| `src/ui/workspace/blockers.ts`, `ExportBlockers.tsx` | frozen | |
| `src/ui/workspace/ChatPanel.tsx`, `AdjustDrawer.tsx` | C | |
| `src/ui/steps/Parts.tsx`, `Export.tsx` | frozen | slots only |
| `src/ui/steps/Features.tsx` | C | |
| `src/ui/steps/Code.tsx` | G | |
| `src/ui/steps/Shape.tsx`, `GrowToFit.tsx`, `Wire.tsx`, `apply.ts` | frozen | |
| `src/ui/MyBots.tsx` | B | |
| `src/ui/Readiness.tsx`, `derive.ts`, `parts3d.tsx` | frozen | |
| `src/ui/Viewer.tsx`, `src/ui/wireEnds.ts` | H | optional props only; G and A use the Viewer as it is |
| `src/ui/guide/GuidePlayer.tsx` | H | must keep the three guide slots |
| `src/ui/guide/BotLog.tsx` | frozen | rebuilt on the device link by the foundation; H and I both render it |
| `src/guide/*` (`steps.ts`, `progress.ts`, `troubleshoot.ts`, `offlineHtml.ts`) | H | |
| `src/chat/*`, `src/ai/*` | C | keep every export other files use (`withDependencies`, `mapPromptRules`, `applyEdits`, `snapshotOf`, …) |
| `src/catalog/parts.ts` | D2 | one change only: a placement rule on `ips-1.69-st7789`; it stays `approved: false` |
| `src/catalog/features.ts`, `regions.ts` | frozen | |
| `src/derive/*` (`selectParts.ts`, `design.ts`, `assignPins.ts`, `budgets.ts`) | frozen | |
| `src/geometry/*` | E | CAD output for existing designs must stay byte-identical |
| `src/export/buildPack.ts` | frozen | contributors only |
| `src/firmware/settings.ts` | G | |
| `src/firmware/install.ts`, `manifest.ts`, `partitions.ts`, `useFirmware.ts` | I | |
| `src/flash/flasher.ts` | I | new loader methods must be optional: the frozen e2e fake has only five |
| `src/flash/serialLog.ts` | frozen | |
| `src/account/sync.ts`, `useAccountSync.ts` | B | |
| `src/account/*` (the rest), `src/landing/*`, `src/app/*` | frozen | |
| `firmware/poiara/poiara.ino`, `mod_nod.h`, `mod_button.h` | frozen | |
| `firmware/poiara/settings_core.h`, `settings.h`, `mod_reminders.h`, `mod_display.h` | G | |
| `firmware/poiara/mod_wifi.h`, `mod_web.h` | I | |
| other `firmware/poiara/*` | frozen | |
| `worker/src/chat.ts`, `map.ts` | C | |
| `worker/src/bots.ts` | I | no V1 change is planned |
| `worker/src/index.ts`, other `worker/*`, `worker/migrations/*` | frozen | `0006` only by I, only after an approved request |
| `scripts/build-firmware.ts` | I | |
| `package.json`, lock file, `next.config.ts`, `playwright.config.ts`, `vitest.config.ts`, `.github/*`, `public/*` | frozen | a new dependency needs a request file |
| every existing test file | frozen | |

### New paths by stream

| Stream | Owns (besides the generic paths) |
|---|---|
| A | `src/catalog/templates.ts`, `src/templates/**`, `src/model/v1/template.ts`, `src/ui/library/**` |
| B | `src/history/**`, `src/stores/history.ts`, `src/stores/checkpoint.ts`, `src/ui/history/**` |
| C | `src/intake/**`, `src/model/v1/intake.ts`, `src/ui/intake/**` |
| D1 | `src/inventory/**`, `src/cost/**`, `src/stores/inventory.ts`, `src/catalog/variants.ts`, `src/catalog/packs.ts`, `src/catalog/extras.ts`, `src/model/v1/costs.ts`, `src/ui/inventory/**`, `src/ui/cost/**` |
| D2 | `src/sourcing/**`, `src/substitution/**`, `src/catalog/partSpecs.ts`, `src/catalog/substitutes.ts`, `src/model/v1/sourcing.ts`, `src/model/v1/substitutes.ts`, `src/ui/sourcing/**` |
| E | `src/print/**`, `src/catalog/printers.ts`, `src/stores/workshop.ts`, `src/model/v1/printer.ts`, `src/ui/print/**` |
| F | `src/check/**`, `src/model/v1/measured.ts`, `src/ui/check/**` |
| G | `src/behavior/**`, `src/sim/**`, `src/model/v1/behavior.ts`, `src/model/v1/sim.ts`, `src/ui/behavior/**`, `src/ui/sim/**`, `firmware/poiara/behavior_core.h`, `firmware/poiara/mod_behavior.h` |
| H | `src/commission/**`, `src/model/v1/commission.ts`, `src/ui/guide/**` except `BotLog.tsx`, `firmware/poiara/check_core.h`, `firmware/poiara/mod_check.h` |
| I | `src/devices/**`, `src/stores/devices.ts`, `src/firmware/**` except `settings.ts`, `src/ui/robots/**`, `firmware/poiara/ident_core.h`, `firmware/poiara/mod_ident.h`, `firmware/release-notes.json` |
| Foundation (frozen) | `src/model/v1/soft.ts`, `tabs.ts`, `revision.ts`; `src/stores/kit.ts`; `src/ui/ext/**` except the stream stubs; `src/export/contrib/index.ts`, `types.ts`; `src/feasibility/types.ts`, `registry.ts`; `src/flash/deviceLink.ts`, `linkSession.ts`, `fakeDevice.ts`; `src/app/v1/styles.ts`; `firmware/poiara/hooks.h`, `link_core.h`, `mod_link.h`; `tests/v1/_kit/**`, `tests/v1/foundation/**`, `tests/e2e/v1/kit.ts`, `ports.ts`; `playwright.v1.config.ts`; `scripts/v1-ownership.ts`; `docs/superpowers/v1/ownership.json` |

## 7. The 14 items

Each item has: the V1 scope as numbered behaviours, what software tests must prove, what only hardware, a second builder or the owner can close (the build does not close these), the files, and the seams used. "Files" lists the paths beyond the generic ones.

---

### Stream A — item 1: Robot library and templates

**Scope**

1. `src/catalog/templates.ts`: a `Template` is `{ id, version, name, summary, styleId, features, params (every shell size, pinned), difficulty: "beginner" | "some experience", equipment: string[], connectivity: string, assemblyMinutes: { min, max }, printHours: { min, max }, filamentGrams: { min, max }, status: "preview", evidence: null }`.
2. Two templates ship: `desk-clock` v1 (Pod, clock only, 2.4-inch screen) and `reminder-bot` v1 (Pod, clock, reminders, alarm sound, dismiss button). Both `preview`.
3. `instantiateTemplate(t): ProjectDoc` is pure: `newProject`, then `deriveFor` with the template's features and body, the pinned sizes, and `template: { id, version }`.
4. `templateStatus(doc)` returns `none`, `matches`, `modified` (with what differs: body, size, features, parts, pins) or `older`. Colour and region never count.
5. `templateLabel(doc)` returns "Desk clock v1" or "Modified from Desk clock v1".
6. `TestedConfig` in `readiness.ts` gains optional `params` (sizes without colour) and `evidence: { builtOn, notes, templateId, templateVersion }`. When `params` is present, a design matches only with the same sizes. `TESTED_CONFIGS` stays empty.
7. Library cards in the empty state (`empty.main`) and in a "Library" dialog from the top bar. A card shows: name, a "Preview" tag, behaviour, equipment, cost as "about $N in parts — US catalogue estimate; excludes printer, filament, tools, shipping and tax" (from `estimateCost`), print and assembly time as ranges labelled "estimate, not measured", difficulty, connectivity, and "No physical build recorded yet".
8. Card actions. **Customize** opens the template as a design on the Bot tab. **Build** opens it on the Export tab. Both reuse the open design only if it is empty; otherwise they call `newDesign`. Neither overwrites a design that has parts.
9. Header label (`topbar.afterBadge`): the template label, with the differences in a popover and "Reset to template". Reset asks first, calls `checkpoint("before-template-reset")`, then replaces the design keys.
10. Time and filament figures are code constants marked as estimates. A test keeps `filamentGrams` consistent with the pieces' solid volume (within the stated range).

**Software must prove**

- Every template instantiates with no refusals, no fit issues, a full pin assignment and approved parts only.
- A snapshot test pins each template's parts, pins and sizes. Changing them without a version bump fails.
- A fresh template design has status `matches`. Changing a size, a feature, the body or a part makes it `modified` and names the difference. Changing colour or region does not.
- With an injected `TestedConfig` that matches the clock, `readinessOf` returns `tested`; changing one size or one part returns `experimental`. With the shipped (empty) list nothing is ever `tested`.
- End to end: the library shows both cards with "Preview"; the words "Tested" and "Verified" appear on no card; Customize on a design that has parts creates a second design and leaves the first unchanged.
- `MANIFEST.json` in a pack from a template names its id, version and `matches` or `modified`.

**Needs hardware, a second builder or the owner**

- A second builder reproduces the clock from the published pack.
- A first physical build with evidence, before any `TESTED_CONFIGS` entry.
- Measured print and assembly times. Exact part listings. Where the reference pack is published.

**Files** — `src/catalog/templates.ts`, `src/templates/{instantiate,status}.ts`, `src/model/v1/template.ts`, `src/model/readiness.ts`, `src/ui/library/{LibraryCards,LibraryDialog,TemplateLabel}.tsx`.

**Seams** — 1 (`template`), 2 (`empty.main`, `topbar.afterBadge`, top-bar item), 3 (manifest reads `templateLabel`), 4, 6 (provides template identity; uses `estimateCost`, `checkpoint`), 9.

---

### Stream B — item 2: Design history, undo, versions

**Scope**

1. Pure `src/history/`: `Version = { id, designId, createdAt, kind: "named" | "auto" | "printed" | "installed" | "bought", label, designName, snapshot: DesignSnapshot, revision, partsCents }`. `partsCents` is the catalogue parts total at capture (from `bomRows`), so later price changes do not rewrite history. Functions: `capture`, `restoreInto(doc, version)`, `diffVersions(a, b)`, `prune`.
2. Store `poiara.history.v1`. Caps: 20 `auto` versions per design, oldest dropped first. `named`, `printed`, `installed`, `bought` are never pruned automatically. A failed write shows a visible error and never says "saved". Each version is validated alone on read; a bad one is skipped.
3. Automatic checkpoints, taken inside the model store before the change: feature or body change, Grow to fit, a chat reply that changes the design, opening a project file, reset, restore, an account or other-tab copy that replaces a different design, and a load-time upgrade. Slider and colour drags are coalesced: no new checkpoint within 2 s of the last.
4. Undo and redo: per-design stacks kept for the session, fed by the same store paths. A new edit clears redo. Buttons in the top bar. Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z, ignored while a text or number field has focus. Undo on a built design that changes parts, pins or shell asks first. Chat Undo stays as it is.
5. "History" dialog from the top bar: "Save version" with a name; a list, newest first, with kind, time, part count and price. Per row: Compare with current, Restore, Duplicate as new bot, Rename, Delete (a pinned version asks first).
6. Restore first saves the current state as an `auto` version labelled "Before restoring <name>". It restores the design keys only, clears the firmware status, and never touches `guide`, `installedAt`, `layout` or any non-design key. On a built design it asks, and says the physical bot is unchanged.
7. Compare view from `diffVersions`: parts added, removed or changed with quantities and unit prices; both totals and the difference, labelled "US catalogue estimate"; features added or removed; body and size changes; changed pin connections; behavior rules added or removed (by count).
8. Duplicate: a button in My bots and on a version row. A deep copy under a new id, named "<name> copy", with an empty guide, no `installedAt`, no account base. History is not copied.
9. Pinned versions from events: `pack:downloaded` → `printed`, labelled "Exported for printing" (a download does not prove a print); `install:succeeded` → `installed`; `parts:bought` → `bought`. One per revision per kind.
10. A note in `parts.top`, `export.top` and `guide.top` when the open design's revision differs from the latest `bought`, `printed` or `installed` version, with a Compare link.
11. `checkpoint(reason, label)` saves the open design now and returns the version id. `restoreVersion(id)` restores it if its design is open.
12. History follows a design when sync renames its id, and is removed when the design is deleted. The delete confirmation says so.
13. Constraints on `store.ts`: every existing action keeps its signature and meaning; the file is still type-checked by the Worker's config, so it uses no DOM types; history is reached only through `src/stores/history.ts`.

**Software must prove**

- End to end, the critique's sentence: design a clock; save it as "Clock"; add nod; Compare shows the servo added and a higher price; Restore "Clock"; the list now also holds "Before restoring Clock" with the servo; reload; open each and see its parts.
- Restore and undo never change `guide`, `installedAt`, `layout`, `intake`, `costs`, `sourcing`, `printer`, `measured`, `sim` or `commission`.
- A slider drag of many steps makes one checkpoint. Undo then redo returns the same doc.
- Pruning keeps every named and pinned version. One corrupt stored version is skipped and the rest load.
- Each of the three events creates exactly one pinned version per revision, from the event's snapshot, not the live doc.
- `checkpoint` returns an id; `restoreVersion` puts that design back; both are no-ops returning `null` / `false` when there is nothing to do.
- A storage write failure sets the visible error.

**Needs hardware, a second builder or the owner**

- None for the acceptance sentence.
- Owner: versions live in one browser (decision 2). Purchases and prints are self-reported; only an install is observed, and it does not show the bot works.

**Files** — `src/history/{types,version,diff}.ts`, `src/stores/history.ts`, `src/stores/checkpoint.ts`, `src/ui/history/{HistoryDialog,Compare,UndoRedo,PinnedNote}.tsx`, `src/model/store.ts`, `src/model/designs.ts`, `src/ui/MyBots.tsx`, `src/account/sync.ts`, `src/account/useAccountSync.ts`.

**Seams** — 1 (history store), 2 (top-bar items, `mount` for shortcuts, three slots, three event listeners), 4, 6 (provides checkpoint; uses revision and `templateLabel`), 9.

---

### Stream C — item 3: Guided requirements intake

**Scope**

1. Pure `src/intake/`: `readIntent(prompt, map)` returns the supported features, the unsupported clauses, an optional ambiguity `{ topic, choices }`, and answers already stated in the sentence ("under $40", "no Wi-Fi", "I have a printer").
2. A curated clarify table runs before any AI guess. Focus, study, break, stretch, water and morning words map to concrete choices built only from real features: "Break reminders at times you set" (reminders, clock), "A big clock to keep time in view" (clock, face). A countdown or pomodoro timer is listed as "not available yet".
3. **The gate (decision 7).** On the first message of an empty design: if the sentence is ambiguous, or nothing in it is supported, show the intake card in the chat and select no parts, apply no body, save no `name`. An unsupported sentence is kept as the prompt, so the header shows it; an ambiguous one is not kept until "Choose parts" (request c-01). Otherwise build at once, exactly as today.
4. Nothing supported: the card explains what Poiara can build, names the unsupported part, and offers explicit alternatives (a desk clock, a reminder bot, an animated face) plus "describe it differently".
5. Ambiguous: the card shows the choice chips. Picking one feeds the summary.
6. Questions, only those not yet answered, as chip rows on the same card, each with "Skip / not sure" (stored, so never asked again): budget band, experience, tools on hand, do you already own some parts, printer access, Wi-Fi where the bot will sit, can you solder.
7. Editable summary before parts: each behaviour marked Must have or Nice to have; the answers; an "Unsupported — will be left out" list. Honest conflicts are shown: no Wi-Fi with clock or reminders; an estimated parts total above the budget, naming the nice-to-haves that would lower it; "new to this" with a part whose spec says `may-need` soldering.
8. "Choose parts" applies `set_body` and `set_features` through `applyEdits`, so existing refusals and growth notes still work, and writes `doc.unsupported` and `doc.intake`. If the design already has parts it calls `checkpoint("before-regeneration")` first, and a built design goes through the existing confirm.
9. After a first message that was not gated: write `doc.unsupported` from the map result (today nothing writes it), and add one line "Check this build fits you" that opens the card. Designs that already have parts are never asked automatically.
10. A "Requirements" button in the Adjust drawer reopens the summary with the stored answers. "Own parts: yes" links to My Workshop.
11. Saving the summary again compares old and new answers and emits edits only for behaviour answers that changed. It never recomputes features, sizes or colour from all answers. No change means no store write.
12. A half-answered card survives a reload (an optional `intake` draft on the chat message).

**Software must prove**

- "Help me focus": a card with at least two concrete choices and the timer shown as not available; `doc.parts` stays empty.
- "A plant pot that waters itself": an explanation, at least two alternatives, no parts.
- "A clock that plays my Spotify": builds the clock at once and `doc.unsupported` holds the Spotify clause.
- "A clock for under $40, no Wi-Fi at my desk": budget and Wi-Fi are not asked again, and the summary shows the no-Wi-Fi conflict.
- After a manual width and colour edit, saving unchanged answers leaves the doc deep-equal and `rev` unchanged.
- An `intake`-only patch does not bump `rev`. A bad stored `intake` becomes `undefined` and the design loads.
- The three starter sentences still build at once; every existing chat and workspace test stays green.
- `src/intake` imports no store and no UI.

**Needs hardware, a second builder or the owner**

- Whether Claude classifies vague and unsupported requests well needs a live key and real prompts.
- Whether beginners find the questions clear needs real first-time users.
- Owner: budget bands; decision 7.

**Files** — `src/intake/{intent,clarify,extract,summary}.ts`, `src/model/v1/intake.ts`, `src/ui/intake/{IntakeCard,RequirementsButton}.tsx`, `src/chat/*`, `src/ai/*`, `src/ui/workspace/ChatPanel.tsx`, `src/ui/workspace/AdjustDrawer.tsx`, `src/ui/steps/Features.tsx`, `worker/src/chat.ts`, `worker/src/map.ts`.

**Seams** — 1 (`intake`), 4, 6 (uses `checkpoint`, `estimateCost`, `partSpec`, `TEMPLATES`), 9. C owns the chat panel and the Adjust drawer, so it needs no slot. No pack file in V1.

---

### Stream F — item 4: Feasibility report

**Scope**

1. A "Check" tab (after Wiring). It lists every check from the registry, grouped, each with a status word, one sentence of detail and, where there is one, a fix button. The header counts them: "1 fail, 3 unknown". It recalculates on every change.
2. F's own checks, in `src/feasibility/checks/f.ts`:

| Id | Status rule | Blocks |
|---|---|---|
| `f.requirement.<feature>` | pass for each enabled feature | no |
| `f.unsupported.<n>` | fail for each `doc.unsupported` entry ("not supported; it is left out") | no |
| `f.availability` | always unknown ("open the store links to confirm stock") | no |
| `f.power`, `f.pins`, `f.hub` | fail from `budgetIssues(parts)`; `f.power` is unknown when a powered part has no current figure (request d2-01); else pass "from datasheet figures" | yes |
| `f.wiring` | fail when the wiring table is not whole (rule 3) | yes |
| `f.fit`, `f.pin-assignment` | fail from `ctx.fitIssues` and `ctx.pinError` | no (already core blockers) |
| `f.motion` | only with a servo: pass or fail from the nod sweep check, "from datasheet figures" | no |
| `f.budget` | unknown with no budget; fail when `estimateCost(...).remainingCents` is above it; else pass | no |
| `f.soldering` | unknown when any part's spec is `may-need`; fail when a part `needs` soldering and `intake.canSolder` is "no"; else pass | no |
| `f.online` | lists what needs Wi-Fi or the speech server; fail when `intake.wifi` is "no" and clock, reminders, speech or voice is on; unknown when not answered | no |
| `f.measure.<part>` | unknown until the part is in `doc.measured`; then pass "you confirmed" | no |

3. Wiring integrity (`src/check/wiring.ts`, pure): every catalogue pin of every part has exactly one row in `doc.pins`; every ground pin goes to a ground rail; power pins go to a matching rail; signal GPIOs are unique and allowed; the hub-to-board ground wire is present when there is a hub. It validates the table; it does not demand equality with `assignPins`, so older built bots are not blocked. Fix: "Rebuild wiring" (`patch: pins = assignPins(parts)`).
4. A constraints card at the top of the tab edits `doc.intake.budgetUsd`, `canSolder` and `wifi`. The budget is labelled "US catalogue estimate, before tax and shipping".
5. Over budget (`src/check/cheaper.ts`, pure): try the dependency-closed subsets of the enabled features (at most 256), price each with `deriveFor` and `estimateCost`, and offer up to two variants that keep the most features under the budget. Each shows its total and "You lose: …". Apply uses the normal feature path and the built-bot confirm. If none fits, say the cheapest possible total. The text says the body does not shrink.
6. Measurements: each part with a printed pocket or opening gets a row and a checkbox "I measured mine and it matches W × D × H". Ticking adds it to `doc.measured`. Removing the part clears it.
7. `FEASIBILITY.txt` in the build pack, with the same rows.
8. A draft with failing checks still saves, syncs and reloads. Nothing in the report changes readiness except through blocking failures.

**Software must prove**

- A design over its budget shows `f.budget` fail and at least one cheaper variant with its lost features, or the cheapest-total sentence.
- An imported design with a ground row removed: `f.wiring` fails, export is blocked, readiness is "Not ready". "Rebuild wiring" clears it.
- Legacy built fixtures (no hub; the 1.69-inch screen) pass `f.wiring`.
- An imported design over the power budget is blocked (today it is not).
- An unmeasured part stays unknown across a reload until ticked. No row can read "tested".
- A design with failing rows still saves and reloads.
- Every row shows a status word.
- With fake checks from other streams injected, the report shows them and a blocking one blocks export.

**Needs hardware, a second builder or the owner**

- Real current draw, real ground continuity, real part sizes, real nod motion, and whether a listing ships with pins soldered.
- Owner: whether over-budget or unmeasured should ever block. This design blocks only power, pins, hub ports and wiring.

**Files** — `src/check/{wiring,cheaper,measure,reportText}.ts`, `src/model/v1/measured.ts`, `src/ui/check/{CheckTab,ConstraintsCard,CheaperVariants}.tsx`.

**Seams** — 1 (`measured`; writes `intake`), 2 (tab `check`), 3 (`FEASIBILITY.txt`), 4, 5 (main consumer and contributor), 6 (uses `estimateCost`, `matchInventory`, `partSpec`, `printerOf`, `checkpoint`), 9.

---

### Stream D1 — item 5: Inventory (build first)

**Scope**

1. Pure `src/inventory/`: `OwnedItem = { id, partId (approved parts only), variant: Record<string, string>, qty ≥ 1, checked: boolean, note?, addedAt, updatedAt }`, with add, update and remove, and a reader that drops a bad row and keeps the rest.
2. `src/catalog/variants.ts`: per part, the questions that decide whether an owned one fits (board: memory variant and USB connector; screen: driver, size, pin labels), each choice marked `fits`, `does-not-fit` or `unknown`, with a short "how to check" line. Every question has "Not sure" (`unknown`). Board memory N8R8 and N16R8 fit; N8R2 and N8 do not (the build needs 8 MB flash and octal PSRAM). The table is worded "from datasheets", never "tested".
3. `matchInventory(parts, items)`, pure. An item counts as reusable only when the user ticked "I checked this against the part in my hand" **and** every variant choice fits. Not ticked, or any "Not sure": `uncertain`, and it does not reduce `toBuy`. A ticked item with a non-fitting choice: `rejected`, with the reason. `reuse = min(required, fitting quantity)`. `toBuy = required − reuse`. It never changes `doc.parts`.
4. Store `poiara.inventory.v1`: one list per browser, shared by all designs.
5. "Parts I have" section in My Workshop (`workshop.section`): add, edit, delete; part, variant answers, quantity, the checked tick. Each row reads "Checked by you" or "Not checked". The section says "Saved in this browser only" and "Quantities are not reserved between designs".
6. Parts tab, per row (`parts.rowBadge`): "Need n · Have n · To buy n", and one of "You have this", "Might be yours — check it" (with the reason and an edit link), "Yours does not fit" (with the reason). In the row's details (`parts.rowDetail`): "I have this", which opens the Workshop form for that part, not checked.
7. Guide kit step (`guide.kitRow`): "You have this" beside a fully owned part. The guide's steps, needs and fingerprints are not touched.

**Software must prove**

- One checked, fitting board: `toBuy` is 0 for the board, every other line is unchanged, and `buildGuide(doc)` is identical with and without inventory.
- Two such boards still remove exactly one.
- A board that is not checked, or has a "Not sure", does not reduce `toBuy` and is reported `uncertain`.
- A checked board with N8R2 memory is `rejected` with a reason.
- 4 of 10 screws owned gives 6 to buy.
- Corrupt storage: bad rows dropped, good rows kept, no crash.
- End to end: add a board in My Workshop; the Parts tab shows "You have this" and To buy 0; reload keeps it.

**Needs hardware, a second builder or the owner**

- Whether a given board revision, clone or screen module really fits needs the part in hand.
- Owner: which variants count as compatible, including the board's USB connector.

**Files** — `src/inventory/{types,model,match}.ts`, `src/stores/inventory.ts`, `src/catalog/variants.ts`, `src/ui/inventory/{WorkshopParts,RowBadge,KitRow}.tsx`.

**Seams** — 1 (inventory store), 2 (`workshop.section`, `parts.rowBadge`, `parts.rowDetail`, `guide.kitRow`), 4, 6 (provides inventory match and store), 9.

### Stream D1 — item 8: Cost and budget (build second)

**Scope**

1. `estimateCost(input)` in `src/cost/estimate.ts`, pure, in integer cents. A `CostLine` is `{ key, group: "electronics" | "connectors" | "tools" | "print" | "shipping" | "tax" | "recurring", name, qtyNeeded, qtyAcquired, packSize, packsToBuy, unitCents: number | null, fullCents: number | null, remainingCents: number | null, source: "catalog" | "yours" | "unknown" }`. `null` is unknown and is never added as 0.
2. Two totals, both labelled. **Full replacement**: whole packs to build from nothing. **Remaining**: whole packs after subtracting what is acquired, which is `matchInventory(...).reuse` plus `acquiredQty(doc.sourcing, partId)`.
3. `src/catalog/packs.ts`: pack sizes, only where the catalogue name states one. None does today: the 20 in the jumper wires' name is their length (request d1-01). No invented pack prices.
4. `src/catalog/extras.ts`: the tools and consumables the guide names (screwdriver, flush cutters, glue or tape, USB data cable, cable ties for nodding bodies). `unitCents` is `null` (unknown) unless the user types a price. Each has an "I have this" tick (`costs.haveExtras`).
5. Print. "My printer": grams = solid volume × `MATERIAL_DENSITY_G_CM3[printerOf(doc).material]`, priced from `costs.spoolUsd` per kilogram, unknown until the user types it; labelled "from solid volume, not sliced". "Print service": `costs.serviceQuoteUsd`, else unknown. "Not decided", or the model not built yet: unknown.
6. Shipping and tax are always rows. Unknown until typed; 0 is a valid entry. While any cost is unknown the headline reads "US estimate $X + unknown: shipping, tax".
7. Recurring: "Wi-Fi" always; with speech or voice, the existing speech-server line. No price is invented.
8. Supplier selector (the region's Amazon, or AliExpress). Price overrides are stored per supplier, so switching supplier switches to that supplier's entries. A line with no entry shows "US reference price".
9. Cost panel (`parts.bottom`): per-line price override and "reset to catalogue", grouped subtotals, both totals, the unknown list, and the label "US dollars · US catalogue estimate · prices not yet checked against a store" (a date appears only when the owner sets `PRICE_CHECKED_ON`). Outside the US the same label stays and adds "local price, shipping and import charges not included".
10. One function feeds every surface: the Parts footer (`parts.total`), the Export line (`export.costLine`), `parts/bom.csv` (replaced: adds group, acquired, packs, source, full and remaining columns; unknown is written "unknown") and `parts/COSTS.txt` (currency, region, both totals, unknowns). Cents are shown everywhere, so they match.

**Software must prove**

- Changing an owned quantity changes Remaining and leaves Full alone.
- Changing the printing choice, the printer material or the supplier changes the estimate.
- Unknown shipping stays listed, and the headline names it, until a number is typed; typing 0 removes it.
- The totals in the Parts tab, the Export line, `bom.csv` and `COSTS.txt` are equal to the cent for the same design.
- With region India the label still says US catalogue estimate and adds the local-price note.
- A `costs`-only patch does not bump `rev`.
- The frozen pack test still finds the Amazon country link in `bom.csv`.

**Needs hardware, a second builder or the owner**

- Owner: real prices, pack sizes and tool prices, and the date they were checked. What to say about the speech server's future cost.
- A real print or slicer run to check the filament estimate. A real build to confirm the extras list is complete.

**Files** — `src/cost/{types,estimate,csv}.ts`, `src/catalog/packs.ts`, `src/catalog/extras.ts`, `src/model/v1/costs.ts`, `src/ui/cost/{CostPanel,PartsTotal,ExportCostLine}.tsx`.

**Seams** — 1 (`costs`), 2 (`parts.bottom`, `parts.total`, `export.costLine`), 3 (`parts/bom.csv`, `parts/COSTS.txt`), 4, 6 (provides cost; uses `acquiredQty`, `printerOf`), 9.

---

### Stream D2 — item 11: Purchasing and receiving (build first)

**Scope**

1. `src/catalog/partSpecs.ts`: for every approved part, `mustMatch` bullets (connector, variant, header side and pin labels, rating, size), `rejectIf` notes, `solder`, a `specRev` number, and receiving checks with ids. The text comes only from what `parts.ts` states. Unverified values say "nominal, measure it". The board spec names its USB connector and memory variant. The screen spec names its driver, size and the eight pin labels.
2. `partDrawing(partId)` (pure, returns an SVG string): an outline from the catalogue size and pins with connector and header positions marked, captioned "Drawing from nominal sizes, not a photo".
3. Parts row details (`parts.rowDetail`): the spec, the drawing, a soldering badge, the two existing links relabelled "Search (not an approved listing)", and either the substitution entry (item 6) or "No approved alternative yet".
4. Purchase status per row (`parts.rowBadge`): a control with Not ordered (no entry), Ordered, Received, Checked by you (stored as `verified`) and Does not match (`mismatch`), stored in `doc.sourcing`. "Needed" and "Owned" are not stored and not repeated here: D1's badge on the same row already shows Need, Have and To buy from `matchInventory`. Together the two badges give the critique's five states. A summary above the table reads such as "3 of 9 checked".
5. Receiving. Choosing Received opens the part's checks. All pass: "Checked by you". Any fail: the failed check ids are stored, the row reads "Does not match", and it offers "Order a replacement" (back to Needed, with the failed requirement shown beside the search links) and, when the registry has one, the approved substitute.
6. Design-change banner (`parts.top`), from a pure comparison of `doc.sourcing` with the current parts: "No longer in this design" for an ordered, received or checked part that was dropped or swapped; "Buy N more" or "N spare" on a quantity change; "Re-check" when the `specRev` changed. A record for a removed part is kept until the user dismisses it. The same finding is the registry check `d2.purchases` (fail, not blocking).
7. Shopping checklist: `parts/shopping-checklist.html` in the pack and a "Download shopping checklist" button (`parts.bottom`). Printable, with a checkbox, spec, drawing, soldering note and current status per part, the design name, the date, and `buildRevisionOf(doc)`.
8. Guide kit step (`guide.kitRow`): Ordered, Received, Checked by you, or a "Does not match" warning. Nothing for a part with no entry.
9. The first line marked Ordered at a new revision emits `parts:bought`.
10. A design with ordered, received or checked parts is never auto-upgraded (the foundation wires `hasPurchases` into the two upgrade files; D2 proves it).

**Software must prove**

- Every approved part has at least one `mustMatch` bullet, a `solder` value and one receiving check. The board's spec text contains its USB connector; the screen's contains its driver and size. The checklist HTML contains both.
- A failed receiving check stores `mismatch` and the failed ids, survives a reload, and offers a replacement. With a substitute registered for that part, it is offered too.
- Order the servo, then remove nod: the banner says the servo is no longer in this design, and `d2.purchases` fails.
- Screws go from 10 to 12 after an order of 10: "Buy 2 more".
- A `sourcing`-only patch does not bump `rev`; chat Undo leaves `sourcing` alone.
- A design with an ordered old screen is returned unchanged by `upgradeSaved`.
- The checklist carries the build revision, and a different design gives a different one.

**Needs hardware, a second builder or the owner**

- "A builder can identify the correct USB connector and display revision before purchase" needs someone to buy the real board and screen and compare. The code assumes a board with two USB-C ports; the owner must confirm the exact board.
- Owner: approved seller listings; real photos if drawings are not enough.
- A second builder confirming the spec and drawing lead to the right part.

**Files** — `src/catalog/partSpecs.ts`, `src/model/v1/sourcing.ts`, `src/sourcing/{status,changes,drawing,checklist}.ts`, `src/ui/sourcing/{RowStatus,RowDetail,Receiving,ChangeBanner,KitRow,ChecklistButton}.tsx`.

**Seams** — 1 (`sourcing`), 2 (`parts.top`, `parts.rowBadge`, `parts.rowDetail`, `parts.bottom`, `guide.kitRow`; emits `parts:bought`), 3 (`parts/shopping-checklist.html`), 4, 5 (`d2.purchases`), 6 (provides part specs and purchases; uses `matchInventory`, revision), 9.

### Stream D2 — item 6: Approved substitution (build second)

**Scope**

1. `src/catalog/substitutes.ts`: `SUBSTITUTES: { from, to, label, evidence: "datasheet", note }[]` with one entry (decision 8), and `substituteFor(partId, registry = SUBSTITUTES)` returning the entry or a plain reason, for example "No approved substitute for the amplifier board. Buy the exact module; the print and wiring are made for it."
2. `src/catalog/parts.ts`: `ips-1.69-st7789` gets a placement rule like the 2.4-inch screen's. It stays `approved: false`, so no new design picks it.
3. `applySubstitutes(parts, substitutes)`, pure: replaces a `from` line with its `to` part. This is the only way an unapproved part enters a new parts list.
4. `previewSubstitute(doc, from, registry?)`, pure, returns `{ nextDoc, size: { before, after }, mounting: { before, after }, connectorPins, pinChanges, settingsChange, priceDeltaCents, affectedPieces, stepsToUntick, fitIssues, refusals }`. It refuses on a `legacy` layout, on a budget issue, and when the result does not fit. `affectedPieces` are the printed pieces that host the changed part's placement or opening.
5. UI in the row details: "Seller has a different one?". With no substitute: the reason, inline. With one: a preview panel with the table above, the label "Alternative screen. Not built and tested.", and "Use this screen" and "Cancel". Cancel writes nothing. A built design gets one more line: "You will need to reprint these pieces and reinstall."
6. Apply, in this order: `checkpoint("before-substitution", …)`; then one `set()` with `parts`, `pins`, `shell`, cleared `firmware`, `substitutes` (with the checkpoint id) and the patch from `invalidateFor(doc, [from, to])`. Steps whose fingerprint changed lose their tick through the existing rule. Every other tick and answer stays.
7. After apply, a row in `parts.top`: "Using the 1.69-inch screen. Reprint: <pieces>. Switch back". Switch back calls `restoreVersion(checkpoint)` when the design has not changed since; otherwise it asks, removes the entry and re-derives, keeping later edits.
8. The swap survives a reload, a sync and later feature or body edits (the foundation's wiring passes `doc.substitutes` through every re-derive).

**Software must prove**

- `previewSubstitute` does not mutate its input. After Cancel the stored doc is JSON-identical and `rev` is unchanged.
- After apply: the parts list and `bom.csv` name the new screen; the settings image says `display: "ips-1.69"`; the wiring table uses the new part id with the same GPIOs; the guide's display steps change; placements change.
- The swap survives `upgradeSaved`, and a later "add a speaker".
- Only steps whose fingerprint changed, plus what `invalidateFor` returns (tested with an injected fake), lose their state. An unrelated tick stays.
- A part with no entry returns a non-empty reason.
- Switch back restores parts, pins and shell.
- A new design's `selectParts` never contains the 1.69-inch screen.
- With an injected registry the same tests pass for a made-up pair, so the logic does not depend on decision 8.
- The landing mesh test and every geometry test stay green after the placement rule is added. If the screen does not fit a body, `previewSubstitute` refuses for that body; D2 does not edit geometry.

**Needs hardware, a second builder or the owner**

- Owner: approve the one registry entry (decision 8), or remove it.
- The 1.69-inch screen's real size, window and fit need calipers, a print and the module.
- The firmware driving that screen on each body needs a real bot.
- Any other substitute (board, amplifier, microphone, servo, hub) needs measured modules. Software cannot invent them.

**Files** — `src/catalog/substitutes.ts`, `src/catalog/parts.ts`, `src/model/v1/substitutes.ts`, `src/substitution/{apply,preview}.ts`, `src/ui/sourcing/{SubstituteEntry,SubstitutePanel,SubstituteRow}.tsx`.

**Seams** — 1 (`substitutes`), 2 (`parts.rowDetail`, `parts.top`), 4, 6 (provides `applySubstitutes`; uses `checkpoint`, `restoreVersion`, `invalidateFor`, `estimateCost`), 9.

---

### Stream E — item 7: Printer profiles and print preparation

**Scope**

1. Print text by style and piece. The Pod's lines say "front face on the bed" and never mention a head, neck or pin.
2. `PrinterProfile` (seam 1) and `src/catalog/printers.ts`: "Generic FDM 220 × 220 × 220, 0.4 mm, PLA" (the default), three or four common machines, and Custom. Presets are labelled "from the maker's published specs, not test-printed by us".
3. "Your printer" card on the Export tab (`export.top`) and a "My printer" section in My Workshop (`workshop.section`). Choosing one writes `doc.printer` and the browser default (`poiara.workshop.v1`). `printerOf(doc)` is pure and returns `doc.printer ?? GENERIC_FDM`. E's `mount` copies the browser default onto an open design that has parts and no printer (a non-design patch).
4. `src/print/orient.ts`, pure: a fixed print orientation per style and piece (nodding body and head upright; neck on a flat face; back with its outer face down; pin on its cap; Pod body front face down). It rotates the mesh, drops it to z = 0 and writes a binary STL. No CAD geometry changes.
5. Bed check (`e.bed`, blocking): the oriented bounds of each piece against the bed minus a 5 mm margin and against Z, allowing a 90° turn. A piece that does not fit is named with its size. Unknown while the model is not built. `checkFit` and its 220 mm constant are not touched, so Grow to fit and the Worker behave as before.
6. Plates: shelf-pack the oriented pieces. `print/poiara.3mf` holds every piece, oriented and placed; with more than one plate, also `print/plate-N.3mf`. The plate count shows in `export.packList`.
7. Estimates per piece and in total: grams from solid volume × density; time as a range from an assumed flow rate. Labelled "estimate, not sliced; your slicer's numbers are the real ones".
8. Fit-test coupons, built in the CAD worker only on request, cut from the real solids so they cannot drift: a screen-mount slice, a board-rail and screw-boss corner, and (only with a servo) a servo cradle slice with the hinge-pin block. `print/coupons/*.stl` in the pack, and a "Download fit-test pieces" button (`export.bottom`) that does not need the full pack.
9. `print/PRINT-SETTINGS.txt` written from the profile: material, nozzle, bed, slicer, plates, estimates, and every assumption.

**Software must prove**

- For all three styles, every oriented piece rests on z = 0 and fits the generic bed.
- With a 120 mm bed the too-large piece is named with its size, `e.bed` fails and export is blocked.
- Each written STL is watertight (every edge shared by exactly two triangles) and has the same triangle count as its source.
- Objects on one plate do not overlap, and the 3MF XML is well formed.
- The Pod's print text never contains "head", "neck" or "pin".
- Coupons build for all three styles, at default and grown sizes, and each is non-empty and watertight.
- Grams equal volume × density within 1 %. The estimate text carries its label.
- The frozen pack tests, the geometry tests and the landing mesh hash stay green.
- A `printer`-only patch does not bump `rev`.

**Needs hardware, a second builder or the owner**

- Opening and slicing the exported STL and 3MF in a named slicer.
- Printing the coupons and the full shell: fit, orientation, unsupported bridges, tolerances.
- No preset can be called validated until someone has printed on it.
- Owner: which printers and slicers are named; whether PETG is offered.

**Files** — `src/print/{profile,orient,plates,estimate,stl,threeMf,settingsText}.ts`, `src/catalog/printers.ts`, `src/stores/workshop.ts`, `src/model/v1/printer.ts`, `src/ui/print/{PrinterCard,WorkshopPrinter,CouponsButton,PackLines}.tsx`, `src/geometry/*` (coupons in the CAD worker).

**Seams** — 1 (`printer`, workshop store), 2 (`export.top`, `export.packList`, `export.bottom`, `workshop.section`), 3 (`print/`), 4, 5 (`e.bed`), 6 (provides the printer contract), 9.

---

### Stream G — item 9: Behavior builder (build first)

**Scope**

1. `doc.behavior` (seam 1): up to 8 rules, optional quiet hours (may cross midnight), optional time zone.
2. `validateBehavior(doc)`, pure. Errors: nod on a Pod or with no servo; sound with no buzzer and no amplifier; message or expression with no screen; a button trigger with no button; a timed rule with no clock feature; no actions; a rule that can never fire (no days, or wholly inside quiet hours); two rules on the same day and minute. Warning: a time zone outside the firmware's table. An error is the blocking check `g.behavior`. Changing the body or features never deletes a rule; the rule is shown as invalid with the reason.
3. One meaning, written once: `rulesFiring(behavior, { weekday, minute, event }, firedState)`, pure. An interval is anchored to its window start, not to boot, so a restart does not shift it. Quiet hours follow decision 10. A startup rule replaces only the default greeting: the speaker's chime or the buzzer's two beeps, whichever the bot has (seam 8). No catch-up for missed times.
4. A "Behavior" tab: rules as When / If / Do rows built from selects. Options this bot cannot do are shown disabled with the reason ("The Pod doesn't have a neck"). Quiet-hours fields. A time-zone select. One preset: "Weekday hydration reminder" (Monday to Friday, every 60 minutes, 09:00–17:00, a message, the alarm sound).
5. `behaviorSettings(doc)` compiles the valid, enabled rules into the settings image under one key with short field names. `encodeSettings` already refuses an image that is too big; the tab shows that as "Too many rules for the bot's memory" before install. The settings format byte stays 1.
6. `designTimeZone(doc, browserZone)`: the design's zone wins. The Code step shows which zone will be installed. `settingsFor` (yours) applies it itself: when `opts.tz` is absent it uses `designTimeZone(project, opts.timeZone)`. The build pack calls `settingsFor(doc, { timeZone })` with the browser's zone and cannot be edited, so without this the pack's settings image would carry the browser's zone while the install carries the design's.
7. Firmware. `behavior_core.h`: the same evaluation in plain C++. `mod_behavior.h`: runs it, keeps the last-fired day and minute per rule id in its own NVS namespace so a restart does not fire twice, and shows "time not set" until the clock has synced. `settings_core.h` parses the rules and writes them back, so saving the bot's own Settings page does not erase them. `mod_reminders.h`: on-bot reminders respect quiet hours through `behavior_quiet_now()`.
8. Shared test vectors (`tests/v1/g/vectors.json`) run through both the TypeScript and the C++ evaluator.
9. The tab says: "Rules reach the bot when you install. A built bot keeps its old rules until then."

**Software must prove**

- The hydration preset is valid on a Pod with clock, reminders, alarm sound and dismiss button. It fires on the hour from 09:00 to 17:00 on a Wednesday, not on a Saturday, and not inside quiet hours.
- With an alert showing, a button event dismisses it, in quiet hours too.
- A nod action on a Pod is an error; export and install are blocked; the option is disabled in the editor with its reason.
- Removing the servo marks a nod rule invalid and keeps it.
- Every vector gives the same result in TypeScript and in C++ (weekdays, quiet hours across midnight, interval anchoring, collisions).
- A settings image with rules round-trips through `settings_core.h` (parse, write, parse) with equal rules, and `decodeSettings` reads the same.
- With a stored last-fired stamp, the C++ core does not fire the same rule again in the same minute after a restart.
- An image without rules is byte-identical to today's.
- `npm run firmware:build` succeeds.

**Needs hardware, a second builder or the owner**

- "Verify the schedule on hardware after a restart": a power cycle on a real bot, with and without Wi-Fi, across the firing minute.
- Sound, button dismissal and screen text on a built bot. Nod as a rule action is unqualified motion; it ships labelled "Experimental".
- Owner: decision 10; a published firmware rebuild.

**Files** — `src/model/v1/behavior.ts`, `src/behavior/{validate,eval,settings,preset,describe}.ts`, `src/ui/behavior/{BehaviorTab,RuleRow,QuietHours}.tsx`, `src/firmware/settings.ts`, `src/ui/steps/Code.tsx`, `firmware/poiara/{behavior_core.h,mod_behavior.h,settings_core.h,settings.h,mod_reminders.h,mod_display.h}`.

**Seams** — 1 (`behavior`), 2 (tab `behavior`), 3 (`behavior/rules.txt`, the rules in plain words), 4, 5 (`g.behavior`), 6 (provides the behavior contract), 7 (events `beh.fire`, `alert.start`, `alert.stop`, `button`, `boot`), 8 (all behavior hooks), 9.

### Stream G — item 10: Behavior simulation (build second)

**Scope**

1. `src/sim/engine.ts`, pure, with no `Date.now` and no timers: `(BotSettings, behavior, script) → timeline` of states and events on a virtual clock. It mirrors the firmware: boot order and greeting; rules through `rulesFiring`; an alert stays on screen until dismissed and its sound stops after 60 s; a short press dismisses, otherwise beeps and gestures; a hold of 0.4 s or more talks only with voice on; no timed rule fires before the clock has synced; Wi-Fi lost after sync keeps the clock; no Wi-Fi at boot shows "syncing time…"; a Pod smiles where a nodding body nods.
2. Script events: power on, power off, button press (ms), Wi-Fi off, Wi-Fi on, advance by minutes or to HH:MM, add an on-bot reminder (simulation only), hold-to-talk. Events the bot cannot do are greyed out.
3. A "Simulate" tab: Play, Pause, Reset, speed 1× and 60×, "+1 min", "+1 h", "Skip to next event"; event buttons; a 2D canvas screen laid out like the firmware's 320 × 240 screen; the 3D head driven through the Viewer's existing `nodDeg` prop; an event log with virtual time stamps.
4. Sound previews with Web Audio (chime, beep, alarm pattern), off until the "Sound" toggle is on. Speech shows as a caption "Would say: …".
5. Fixed labels, always visible: "Simulation, not a test of your bot". On hold-to-talk and speech: "Simulated online reply". On motion and sound: "Untested on hardware".
6. The script is saved in `doc.sim`. The pack gets `sim/script.json` and `sim/expected-log.txt`.
7. Firmware trace: `mod_behavior.h` sends one `@evt` line per boot, rule firing, alert start, alert stop and button press. `src/sim/trace.ts` (pure) compares a device trace with the simulated timeline: event order, message, dismissal, quiet-hour skips; it reports the first difference. The tab has "Compare with my bot", which reads live events over the device link or a pasted log.
8. `sim.time` (decision 11): sets a RAM-only offset on the behavior clock, shows "TEST CLOCK" on the screen, and is cleared by a restart.

**Software must prove**

- The same settings, rules and script always give the same timeline.
- The hydration preset with a scripted day gives the expected log, including the skipped quiet-hour firings and a button dismissal.
- Wi-Fi off at boot: no timed firing, "syncing time…". Wi-Fi lost after sync: firings continue.
- The trace comparison passes on a matching trace and names the first mismatch on a changed one.
- The engine's decisions agree with the C++ core on the shared vectors (it calls the same `rulesFiring`).
- End to end: the three labels are visible; Play, Pause, Reset and "+1 h" move the virtual clock; the log lists a firing.
- `readinessOf` returns the same value whatever `doc.sim` holds. No code path writes readiness, guide answers or `commission` from the simulator.
- A `sim`-only patch does not bump `rev`.

**Needs hardware, a second builder or the owner**

- "Replay the same scripted events in the browser and on a reference device" needs a built reference device and a person to run the script on it. Software supplies the script, the trace lines, the test clock and the comparison.
- Real loudness, screen look, servo motion, button bounce and Wi-Fi drop behaviour.

**Files** — `src/model/v1/sim.ts`, `src/sim/{types,engine,trace,expectedLog}.ts`, `src/ui/sim/{SimulateTab,BotScreen,sounds,CompareWithBot}.tsx`, and the item 9 firmware files.

**Seams** — 1 (`sim`), 2 (tab `simulate`), 3 (`sim/`), 4, 7 (`sim.time`, events), 9.

---

### Stream H — item 12: Assembly and commissioning

**Scope**

1. Narrow guide. Below 640 px: one column, a compact top bar, a shorter 3D stage, the panel below it, Back and Next always in reach, and the step rail replaced by a "Step n of N" select. From 640 px up the layout and its markup roles stay as they are (the existing guide tests are frozen).
2. Operations. `operationsFor(step)` (pure, `src/commission/operations.ts`) turns each instruction line into one operation. Below 640 px the panel shows one at a time with "Operation k of m" and a "Show all" toggle. The position is saved in `commission.op`. Step ids, instruction text and fingerprints do not change.
3. `toolsFor(step)` (pure) lists the tools named in a step's needs; the panel shows them as their own line.
4. Wiring steps get a draw-on animation per wire, so Replay works where it matters.
5. Checks. `src/commission/checks.ts`, pure: one list for the design. Each check is `pass`, `fail`, `recheck` or not checked; has a source, `device` or `person`; and carries a fingerprint of its wording and of the part ids and pins it depends on. Existing Yes/No answers in `guide.tests` are read as person checks and left in place.
6. A failed check never disappears. When its fingerprint changes, or it is invalidated, it shows "needs recheck".
7. Invalidation. `invalidateFor(doc, partIds)` returns the patch that clears those parts' wire-step ticks (and, for a swap, the install step's, because the bot needs new settings), sets their checks and every device result to `recheck`, and clears the Test tick. It is used by D2's substitution, by a new "I replaced this part" action on a part's step (recorded in `commission.replaced`), and by H's listener for `install:succeeded`. That event can arrive for a design that is no longer the open one (the builder switched designs while the install ran). `useProject.set` patches only the open design, and `markInstalled` is the store's only by-id write, so the listener applies its patch to the design named by `payload.designId`: with `set` when it is the open one, and otherwise by replacing that one design in the list through `useProject.getState().apply(...)`, with its `updatedAt` and `dirty` set the way `markInstalled` sets them. It never patches whichever design happens to be open.
8. The Test step keeps decision 12.
9. Device checks over the link. A "Run checks" button calls `hello` and `check.run` and fills: board identity (the MAC, compared with the device record for this design through `deviceForDesign`; a different board is flagged), firmware version (compared with the manifest), Wi-Fi up, clock synced with its time, and button ("press the button now", counted by the bot). What cannot be sensed (screen, sound, motion) stays a person check. Nothing sensed stays "not checked". A bot that has never joined Wi-Fi does not answer `hello` while its Wi-Fi setup portal is open (up to 180 s: `setup_link()` runs after `setup_wifi()`). When `hello` times out, say so in plain words: "Your bot isn't answering yet. If its screen shows the Wi-Fi setup, finish that first, then run the checks again." Never report it as a failed check.
10. Firmware: `check_core.h` and `mod_check.h` with `check.run`, replying `{ wifi, ip, clockSynced, time, buttonPresses, uptimeMs }`.
11. Resume by revision. The guide saves `commission.currentId` and `commission.revision = buildRevisionOf(doc)`. On reopening it resumes by step id, not by index, and when the revision changed it says "The design changed since you left. These steps need rechecking:" with the list.
12. Desktop handoff. Where the browser cannot install, the install step shows: "Installing needs Chrome or Edge on a computer", then "Download project file", "Sign in to sync", the address of the design tool, and "The guide picks up at this step on the computer". The existing reason text and firmware download stay.
13. Offline guide. `guide.html` lists one operation per line and includes a wiring drawing for every wire step, so it no longer depends on stills captured in the session.
14. Guide and troubleshooting text name no fixed host: "the address on the bot's screen" and "the Wi-Fi network whose name starts with Poiara-Setup".

**Software must prove**

- End to end at 412 × 915: walk every step of a nodding design and a Pod design; on each, `scrollWidth <= clientWidth` for the document; Back, Next and Done are reachable.
- With no Web Serial, the install step shows the handoff with all three ways to continue.
- A failed person check and a failed device check both read "fail" after a reload. Changing what a failed check depends on turns it into "needs recheck", never into nothing.
- Replacing the display, by substitution (`invalidateFor`) and by "I replaced this part": its wire-step tick, its checks and the Test tick are cleared; an unrelated step's tick stays.
- Adding a part while on step "Wire the screen" resumes on "Wire the screen", and the changed-revision note lists the new step.
- With a fake device: `hello` and `check.run` fill the device checks; a different MAC is flagged; a read-only port leaves them "not checked" with a reason.
- `check_core.h` host test: the reply has every field, and the press counter counts.
- Operations never change `stepFingerprint`: existing ticks stay valid after this stream lands.
- The frozen slot test and the frozen guide suite stay green. `npm run firmware:build` succeeds.

**Needs hardware, a second builder or the owner**

- Completing a real assembly from a 412 px phone with real parts, ideally by a second builder.
- Running `check.run` on a real bot, including whether opening the port restarts the board on each USB connector.
- Orientation, wire colours, and what is seen, heard and moved on a built bot.
- Owner: decisions 12 and 13.

**Files** — `src/model/v1/commission.ts`, `src/commission/{operations,tools,checks,invalidate,resume}.ts`, `src/ui/guide/*` (GuidePlayer, new StepSelect, Operations, Checks, Handoff, ReplacedPart; not BotLog), `src/guide/*`, `src/ui/Viewer.tsx`, `src/ui/wireEnds.ts`, `firmware/poiara/{check_core.h,mod_check.h}`.

**Seams** — 1 (`commission`), 2 (keeps the three guide slots; listens to `install:succeeded`), 4 (with the guide exception), 6 (provides `invalidateFor`; uses revision and `deviceForDesign`), 7 (`check.run`, `hello`), 8 (`check_note_button`, `setup_check`, `loop_check`), 9.

---

### Stream I — item 13: Device management (build first)

**Scope**

1. Pure `src/devices/`: `DeviceRecord = { mac, nickname, designId: string | null, installed: { revision, snapshot: DesignSnapshot, settings (without `device` and `server`), firmwareVersion, at } | null, overrides: { name?, tz?, blink?, nod? }, backup: { settings, at } | null, lastContactAt: string | null, lastRead: { settings, at } | null }`. Functions: upsert, remove, `deviceForDesign`, `pendingFor(draftDoc, record)` (a field-by-field difference), and the status text.
2. Store `poiara.devices.v1`. Deleting a design does not delete its robot; the record keeps the installed snapshot.
3. Install records the device. `InstallPanel` takes the design and its id at the press, reads the chip and MAC through the loader, and after a successful install upserts the record and emits `install:succeeded` with that snapshot. A failed or cancelled install records nothing. The one-press install, its button text and its messages stay (frozen tests). The write runs inside `withPortReleased`.
4. Install uses the record's overrides for name, time zone, blink and nod, so reinstalling one robot does not reset its name. A first install names the bot after the design's display name, not the prompt. The time zone comes from `designTimeZone`.
5. "My robots" dialog from the top bar. One card per record: nickname, the last four characters of the MAC, design name, firmware version, installed date, "Last contact <time> over USB", and its own address (`poiara-xxxx.local`, shown only for firmware that has it).
6. The status line. With no live link to that MAC it always reads "Not connected. Showing what was last installed or read." The word "Synced" is never used. A connection is never inferred.
7. "Check over USB": `hello`, then `settings.get`. With one port allowed the link uses it without asking, so the card also offers "Choose another robot", which calls `connect(true, true)` to open the browser's port picker (seam 7). A bot still in its Wi-Fi setup portal does not answer `hello` (up to 180 s); the card then says "Your bot isn't answering yet. If its screen shows the Wi-Fi setup, finish that first, then try again." A MAC that is not this card's is refused, naming the robot that is plugged in, or offering to add it. It updates `lastContactAt` and `lastRead`, and lists "Changed on the robot since install" field by field (name, time zone, blink, nod) with "Keep the robot's values" (copies them into overrides) and "Replace them".
8. Three states on the card: **Saved** (the design draft), **Installed** (the snapshot), **Pending** (`pendingFor`, field by field). A change to parts, pins or body reads "needs rewiring or reprinting, then a full install" and is never sent as a settings write.
9. "Apply over USB": edits name, time zone (a named-zone picker), blink and nod; checks the MAC; sends `settings.set` only after an explicit press. The bot keeps its device key, features and pins.
10. Reminders stay on the bot's own page. The card links to that robot's address and says they are kept on the robot.
11. Firmware. `mod_ident.h` and `ident_core.h`: `settings.get` (the settings without the device key) and `settings.set` (only name, tz, blink, nod; nod is clamped; everything else is refused). `mod_wifi.h`: mDNS name `poiara-<suffix>` and setup network `Poiara-Setup-<suffix>`, both shown on the bot's screen. `mod_web.h`: the page shows the suffix and the firmware version.
12. Backup: "Download settings backup" saves the last read settings as JSON, with no device key and no Wi-Fi details. "Restore" loads such a file and applies it through step 9.
13. "Remove from My robots" asks first and says the robot itself is unchanged.

**Software must prove**

- Two fake devices with different MACs give two cards that differ by suffix. Applying a name to one changes only that record and only that fake device.
- With no live link the card shows the not-connected line. The string "Synced" does not occur in `src/ui/robots/`.
- Editing the open draft changes Pending and leaves the Installed snapshot deep-equal.
- A MAC mismatch refuses `settings.set` and writes nothing.
- A backup file has no `device` and no `server` key. Restoring it sends only name, tz, blink and nod.
- A failed install leaves the store unchanged and emits nothing.
- `ident_core.h` host test: `settings.set` with a `features`, `pins` or `device` key is refused; nod outside 70–110 is clamped; `settings.get` never contains the device key.
- The frozen install tests stay green: the loader's new methods are optional, and a loader without them still installs.
- `npm run firmware:build` succeeds.

**Needs hardware, a second builder or the owner**

- Two physical bots on one network: distinct names and setup networks, and changing one leaves the other alone.
- That the MAC read by the installer equals the MAC the firmware reports (decision 9), on real boards, in Chrome and Edge.
- `settings.set` and restart behaviour on a real bot.
- Owner: decision 2 for device records.

**Files** — `src/devices/{types,logic,query,pending,backup}.ts`, `src/stores/devices.ts`, `src/ui/robots/{InstallPanel,MyRobots,RobotCard,ApplyOverUsb}.tsx`, `src/firmware/install.ts`, `src/flash/flasher.ts`, `firmware/poiara/{ident_core.h,mod_ident.h,mod_wifi.h,mod_web.h}`.

**Seams** — 1 (devices store), 2 (top-bar item, `guide.install`, emits `install:succeeded`), 4, 6 (provides devices; uses revision, `designTimeZone`, `settingsFor` overrides), 7 (`hello`, `settings.get`, `settings.set`), 8 (`setup_ident`, `ident_suffix`), 9.

### Stream I — item 14: Firmware updates and recovery (build second)

**Scope**

1. The manifest gains `chip: "ESP32-S3"`, `minFlashBytes` (8 MB), `settingsFormat: 1` and `notes` (from the hand-written `firmware/release-notes.json`). All are optional when reading, so an older manifest still loads. The build and the download both check the chip id in the bootloader and app image headers.
2. `checkCompatibility(manifest, { chip, flashBytes, settingsFormatOnBot })`, pure (`src/firmware/compat.ts`). It refuses, with a plain reason, a chip that is known and is not an ESP32-S3, a flash that is known and smaller than the minimum, and a settings format on the bot newer than the manifest's. A value the loader cannot report is "not identified": the install goes on and the panel says so. The check runs inside the install plan before any write, and a refusal never asks the site for a device key.
3. The loader interface gains optional `mac()`, `flashBytes()` and `md5(address, size)`. `main()` already returns the chip description; it is no longer thrown away.
4. Installed version: from `hello` when the bot answers, else from the device record, else "unknown or custom build".
5. What will change, shown before the button, as two lists that follow the keep box in step 7. **Replaced**: the firmware; features and pins from your design; and, unless the keep box is ticked, name, time zone, blink and nod. **Kept**: Wi-Fi, reminders, the bot's key. The existing sentence "This replaces settings changed on the bot." stays.
6. "Update or reinstall" on a robot card opens the same panel in inspect-then-confirm form: connect, show board, installed version, available version and notes, then Confirm.
7. Settings backup and merge. Before writing, the settings partition is read (as today) and saved, without the key, as the record's `backup`. `mergeSettings(design, found, keepBot)`, pure: features, pins, display and body always come from the design; name, tz, blink and nod come from the bot when "Keep the settings I changed on the bot" is ticked (the default on a known device), and nod is clamped.
8. Verify. After writing, the MD5 of each written region is read back and compared (when the loader can). After the restart the panel tries `hello` and compares the version with the manifest. It reports two separate lines: "Written and checked" and "The bot reported version X" or "The bot did not answer yet — not confirmed". It never says "tested".
9. Interrupted install. `pending = { mac, version, startedAt }` is stored before the first write and cleared on success. Leaving the page while writing warns. When `pending` is set, the panel and My robots show "The last install did not finish" with numbered steps: use a data cable; close other apps on the port; hold BOOT, tap RESET, release BOOT; press Retry. Retry uses the stored backup for the merge.
10. After any successful install `install:succeeded` fires, so the guide asks for its checks again.
11. Rollback: the panel lists earlier releases only when the manifest names them. V1 names none, so it reads "No earlier version available yet" (decision 14). Reinstalling the current version without redesigning works from the robot card.

**Software must prove**

- A fake loader reporting an ESP32-C3, or 4 MB of flash: refused with its reason before any write, and no request to `/api/bots`.
- A fake loader that throws during the write: `pending` is still there after a reload; the recovery steps show; Retry succeeds, the written settings carry the backed-up name, time zone, blink and nod, and `pending` is cleared.
- `mergeSettings`: pins and features always from the design; `keepBot: false` takes the design's values; nod is clamped.
- An MD5 mismatch ends in an error, not "Done".
- A `hello` version different from the manifest shows the mismatch; no answer shows "not confirmed".
- The install still never writes the NVS range (the frozen test).
- The manifest schema accepts today's manifest file unchanged.
- A device with a newer settings format is refused.

**Needs hardware, a second builder or the owner**

- On a test board: interrupt an update, recover over USB, restore the settings, re-run the checks.
- Refusing an incompatible image on real hardware (another chip, a 4 MB board).
- Web Serial behaviour on the supported desktop Chrome and Edge versions, which the owner must name.
- That esptool-js reports chip, flash size and MD5 on real boards, and that the board re-enumerates in time for `hello`.
- Real rollback needs at least two published releases and decision 14.

**Files** — `src/firmware/{compat,merge,manifest,install,useFirmware,releases}.ts`, `src/flash/flasher.ts`, `src/ui/robots/{InstallPanel,UpdatePanel,Recovery}.tsx`, `scripts/build-firmware.ts`, `firmware/release-notes.json`.

**Seams** — 1 (devices store: `pending`, `backup`), 2 (`guide.install`, `mount` for the unload warning, emits `install:succeeded`), 4, 5 (the install button is disabled while a blocking check fails, and lists it), 6, 7 (`hello`), 9.

## 8. Out of scope

Not built in this program. Each line is a cut from an audit or the critique's "Build" text that its "Acceptance" does not need.

- Any new feature, part, body or piece id. No countdown or pomodoro timer, no sensors.
- Nodding and voice templates; a focus-timer template; publishing a reference pack; any `TESTED_CONFIGS` entry.
- Account sync or database tables for history, inventory, devices or printer profiles. Sharing or exporting history.
- A sixth chat edit kind. Chat or AI editing of behavior rules, requirements, inventory or purchases.
- Live prices, supplier APIs, local currency, approved seller listings, order numbers, stock or availability data.
- A header-position table and exact 3D wire ends (decision 13).
- Substitutes other than the one registry entry. Geometry changes to make a substitute fit.
- Splitting a piece for a small bed. Slicing, slicer profiles, printer control.
- Advanced motion programming. Per-rule speech. Typed voice phrases in the simulator. Physics simulation.
- A service worker or installable offline app. The offline guide is the `guide.html` in the pack.
- Wireless firmware updates. Factory reset over USB. Writing the NVS area. Stored older releases and real rollback (decision 14). Identifying an installed version by hashing the flash.
- Revoking a device key from the site; listing a signed-in user's bots from the Worker; migration `0006` unless a request proves it essential.
- New routes on the bot's own web page; any login for it.
- Reminders over USB. They stay on the bot's page.
- Device checks that need parts or code outside the frozen modules: OLED bus probe, microphone level.
- P1 and P2 items of the critique (troubleshooting assistant, support reports, analytics, personality studio, appearance, learning mode, sharing, gallery, kits, sensor modules, integrations).

## 9. What the build does not close

Software cannot close these. They go to the owner as an open list with the release.

| Item | Open clause |
|---|---|
| 1 | A second builder reproduces the clock from its pack. First physical build and evidence. |
| 3 | Claude's handling of vague requests with a live key. Clarity for real beginners. |
| 4 | Real current, ground continuity, sizes and motion. |
| 5 | Real fit of owned board and screen variants. |
| 6 | Owner approval of the one substitute; its real fit and firmware on each body. |
| 7 | Files opened in a named slicer; coupons and shell printed; any "validated" printer. |
| 8 | Verified prices and their date; the filament estimate against a real print. |
| 9 | A schedule checked on hardware after a restart. |
| 10 | The same script replayed on a reference device and compared. |
| 11 | A builder buys the right board and screen from the spec; approved sellers. |
| 12 | A full assembly from a phone with real parts; `check.run` on a real bot. |
| 13 | Two real bots on one network; both MAC readings agree. |
| 14 | An interrupted update recovered on a real board; a wrong board refused; named Chrome and Edge versions. |

Item 2 has no hardware clause.

## 10. Integration

One integrator merges the ten stream branches into `feat/v1-p0`. Because every file has one owner, the merges cannot conflict. The order below is for finding behaviour problems early: stores and contracts first, the screens that render other streams' output last.

| Order | Stream | Why here |
|---|---|---|
| 1 | B | The model store. Everything after runs on the real undo and checkpoints. |
| 2 | D1 | Real `matchInventory` and `estimateCost`, used by D2, F, A and C. |
| 3 | D2 | Real part specs, purchases and substitution. |
| 4 | E | Real printer contract and the `print/` pack files. |
| 5 | G | Settings image and behavior firmware. |
| 6 | I | Install panel, device records, identity firmware. |
| 7 | H | Guide, `invalidateFor`, check firmware. After G and I, so all three firmware modules build together. |
| 8 | C | Intake, on top of real cost and part specs. |
| 9 | F | The report, now showing every stream's real checks. |
| 10 | A | Library cards, on real cost and print figures. |

**Before each merge**

1. `npx tsx scripts/v1-ownership.ts <id>` on the branch: it touches only its own paths.
2. The branch's handoff file lists every numbered behaviour with a test, and its open hardware clauses.
3. No file under `docs/superpowers/v1/requests/` for that stream is unanswered. A request is settled by the integrator editing the frozen file or this document, never by the stream.

**After each merge**

4. `npm test`, `npm run lint`, `npx tsc --noEmit`, `npx tsc -p worker/tsconfig.json`.
5. That stream's Playwright spec and the existing suite.

**After all ten**

6. `npm run firmware:build`, then `POIARA_REQUIRE_HOST=1 npm test` so no host C++ test is skipped.
7. `npm run landing:meshes` only if `tests/landing/meshes.test.ts` fails, and then first find out why: no stream should have changed CAD output, `poiara.ino` or `mod_nod.h`.
8. `npm run build` and `STATIC_BUILD_TEST=1 npx vitest run tests/build/static.test.ts`; then `E2E_STATIC=1 npm run e2e` plus all ten `tests/e2e/v1/*.spec.ts` against the built site.
9. The Worker bundle guard and the purity test pass.
10. One cross-stream walk, added by the integrator as `tests/e2e/v1/journey.spec.ts`: open the desk clock from the library; answer the requirements; add an owned board; see Remaining drop; mark the screen ordered; swap it for the substitute and switch back; pick a printer; add the hydration preset; simulate it; pass the Check tab; download the pack; install on a fake device; run the device checks; see the robot card; restore the first version from History.
11. A pack from that walk contains every contributor's files, no `PACK-ERRORS.txt`, and a `MANIFEST.json` whose hashes match.
12. A design carrying all ten new fields round-trips through the Worker's save and stays under 256 KB. A design saved by this build still loads when a field is deliberately corrupted.
13. Search the shipped text: "Tested" appears only in the existing readiness copy; "Verified", "Qualified" and "Synced" appear nowhere new. `TESTED_CONFIGS` is `[]`. Every template is `preview`.
14. At 412 px and at 1024 px: the top bar, each new tab, each dialog and the guide have no page-wide scroll.
15. Deploy note for the owner: the Worker and the site ship together. An older Worker strips the new fields when it saves a design.
16. Hand the owner section 9 as the open list, with the pack and firmware version it applies to.

## Foundation notes

Written by the foundation, after building sections 4 and 5. Everything in those sections exists with the names and paths given there. This section lists only what differs or was added. Where it differs from the text above, this section is what the code does.

### Added files (all foundation, frozen)

| File | Why |
|---|---|
| `src/model/v1/streams.ts` | `STREAM_IDS` and `StreamId` in a pure leaf file. The check registry and the pack contributors are pure and need the stream order, so it cannot live in `src/ui/ext/types.ts` (which re-exports `StreamId`). |
| `src/export/contrib/run.ts` | `addContributions(zip, ctx, contributors, { strict? })`, `mayWrite(stream, path)`, `PACK_PATHS`, `PackPathError`. `buildPack` keeps exactly the signature in seam 3; tests inject contributors through this file. |
| `tests/e2e/v1/foundation.spec.ts` | Proves the e2e kit in a real browser, and that designs with the new fields load and save. It asserts nothing about which stream tabs, top-bar items or slots are showing. |
| `tests/v1/_kit/filled/**`, `tests/v1/foundation/filledStreams.test.ts` | A stand-in for every stream's registry and contract files, and the guard that runs the frozen tests with all of them swapped in (seam 9). |
| `tests/v1/_kit/workerProbe.ts`, `tests/v1/foundation/workerTypes.test.ts` | Type-checks a file that imports the four browser stores under the Worker's settings (no DOM types), as `src/model/store.ts` will once B connects history. |
| `docs/superpowers/v1/FOUNDATION` | The marker `scripts/v1-ownership.ts` finds the foundation commit by (the last commit that changed it). `--base <ref>` or `POIARA_V1_BASE` overrides it. |
| `docs/superpowers/v1/requests/README.md`, `handoff/README.md` | Git does not keep empty folders. |
| `tests/v1/foundation/css.test.ts` | Enforces seam 4: each `src/app/v1/<id>.css` may only hold selectors (and `@keyframes` names) that start with its stream's prefix; stream H's guide exception is allowed only inside `@media (max-width: 639px)`. No `@import`, no `@font-face`. |

### Seam 1

- `src/model/v1/revision.ts` also exports `DesignSnapshotSchema` (the zod schema of a `DesignSnapshot`): the history and devices stores validate stored snapshots with it.
- `src/model/project.ts` also exports `type PartLine = ProjectDoc["parts"][number]`.
- `softArray` keeps the first `max` good entries (it truncates, it does not reject). `softRecord` takes any zod record key (an enum or `z.string()`).
- `substitutes`, `measured`, `behavior.rules`, `sim.script`, `sourcing.lines`, `sourcing.dismissed`, `commission.checks` and `commission.replaced` use `softArray` / `softRecord`, so one bad entry is dropped alone. Every other inner field is strict: a bad one drops its whole top-level field.
- Revisions hash a canonical form (sorted keys, parts and pins sorted), so key order and a save and reload never change them. A substitute's `at` and `checkpoint` are not hashed. The layout hashed is `layoutOf(doc)`.
- Pure types for the four stores: `src/history/types.ts` (B), `src/inventory/types.ts` (D1), `src/print/profile.ts` (E: `WorkshopStateSchema`), `src/devices/types.ts` (I). Stored bot settings are validated loosely and always lose `device` and `server`.
- `createLocalStore` also resets to `initial` when another tab clears all storage. The write error text is exported as `WRITE_ERROR`.
- `src/stores/kit.ts` names no DOM type or global (`window`, `localStorage`, `Storage`): it reaches the browser through a typed view of `globalThis`, because the Worker's type check compiles it once `src/model/store.ts` imports `src/stores/history.ts`. Keep it that way in the store files you own.

### Seam 2

- `TopbarDialogButton`: `Dialog` is the dialog's **body**, `ComponentType<{ onClose: () => void }>`. The button renders the `<dialog className="sheet">`, a heading and the ✕ itself, in a portal on `<body>`. Optional props: `title`, and `open` + `onOpenChange` to control it from outside.
- `src/ui/ext/Workshop.tsx` also exports `openWorkshop(request?: string)` and `useWorkshopRequest()`, so a parts row ("I have this") or the requirements summary can open My Workshop and say what for. The request is the opener's own string, for example `"parts:esp32s3-devkitc1"`.
- Slot shapes, where the text above left them open: `parts.total` is rendered inside `<tfoot>` and returns one or more `<tr>` of three cells; `export.packList` is inside the `<ul>` and returns `<li>`; `export.costLine` is inline inside the parts-list `<li>`; `empty.main` comes after the "describe your bot" card; `guide.top` is above the step's title. `guide.install` has no default content of its own: with no owner registered the install step's body is empty.
- `<Slot>` takes an optional `exts` prop, and `tabPanel`, `visibleTabs`, `slotComponents`, `slotFilled`, `topbarItems`, `mounts` take an optional registry, for tests. `emitTo(exts, type, payload)` is the injectable form of `emit`. `ExtBoundary` is exported from `Slot.tsx`.
- A stream that registers a tab it does not own in `EXT_TAB_OWNER` is ignored.
- Top bar: stream items and My Workshop are always rendered inside `.topbar-ext-items`. Below 1280 px CSS hides them behind one "More" button (a menu fixed to the viewport, so the narrow bar's scrolling cannot clip it). Nothing is rendered while no stream has an item.
- The readiness badge, once the Check tab is visible, is a `<button>` with the same class, label, title and test id, plus the class `readiness-button`.
- `exportBlockers(d, checks)`: a blocker's text is `"<label>: <detail>"`. A design with no parts still gets only the one "no parts yet" blocker.
- `useDeviceLink()` returns `{ supported, link, connect(mayAsk, pick?), release }`. Each component holds the page's link from its `connect` until it unmounts or calls `release`; the port is let go when the last holder leaves.
- Foundation classes were added to `globals.css` once: `.topbar-ext`, `.topbar-ext-items`, `.topbar-more`, `.row-details`, `button.readiness-button`.

### Seam 3

- `MANIFEST.json`'s `template` is `null`, or `{ id, version, status: templateStatus(doc).kind, label: templateLabel(doc) }`, so stream A's acceptance (id, version and matches / modified) needs no change to `buildPack`.
- A path-rule violation throws `PackPathError` when `NODE_ENV` is `test`. Outside tests that contributor is skipped and named in `PACK-ERRORS.txt`, like one that throws. Either way none of its files are written.
- `MANIFEST.json` and `PACK-ERRORS.txt` belong to `buildPack`: no contributor may write them.
- `PackFirmware.version` is filled by `loadFirmware` from the firmware manifest.

### Seam 5

- `registry.ts` also exports `PROVIDERS` and `runChecksWith(providers, ctx)`. A stream whose providers throw gets one `<stream>.error` check, however many of them throw.

### Seam 6

- The stubs are typed constants (`export const partSpec: (id: PartId) => PartSpec | null = () => null`), not function declarations. The names and types are the ones in the table. A stream replaces the body in either form.
- `printerOf(doc)` already returns `doc.printer ?? GENERIC_FDM`.
- `src/model/upgradeScreen.ts` exports `keepsItsParts(doc)`: true with purchases, or when an old screen in the parts list is the target of a substitute. Both upgrades return the doc unchanged then.
- `settingsFor` merges `behaviorSettings(project)` **before** the server and the device key, and drops `server` and `device` from it: only the install options can set those two.

### Seam 7

- `DeviceLink.hello(opts?)` takes optional `{ tryMs, totalMs }` (defaults 1 s and 8 s) and returns the MAC normalised. A reply that is not a poi/1 hello gives code `bad-reply`.
- `onLog` first hands a new listener the lines the link has already read (the last 200), so a log opened after a device check still shows the boot line.
- Codes the browser side adds to a failed `request`: `no-write`, `timeout`, `closed`, `bad-request` (a bad command name), `too-long`. `request` never rejects.
- `deviceLink.ts` also exports `createLink`, `LinkTransport`, `LINK_MAX_REQUEST`, `LINK_MAX_REPLY`. `linkSession.ts` also exports `linkSupported()`.
- `fakeLink` and `fakeSerialPort` return the link or port plus controls: `handlers` (replace them while a test runs), `emit(name, data)`, `print(line)`, and on the port `unplug()`. A handler that throws answers `err failed <message>`, or `err <code> …` when the error has a `code`.
- `link_core.h` adds: `LinkRequest { id, cmd, args, error, errorText }`; `linkFail(reply, code, text)` for handlers; `linkCheckTables(tables, &bad)`; `LinkLine`, `linkFeed`, `linkLineReset` (the 512-byte line assembler); `linkNameOk`. `tables` is a `nullptr`-ended list of tables.
- Duplicate names: `setup_link()` checks the four tables once. If a name is used twice or breaks the naming rule it prints one log line and every request is answered `err bad-request`, so the mistake shows on the first use.
- `ping` replies `{ "uptimeMs": <millis> }`. `hello` leaves out `body` when the settings have none.
- `hooks.h` also declares `setup_link`, `loop_link` and `link_event`, so a module included before `mod_link.h` can send events.
- `useFakeDevice(page, handlers, opts)`: a handler is a plain value (sent as the reply) or a function, which is sent to the page as source and so must not use anything outside itself. In the page `window.__poiaraFake` is the port. `opts.others` plugs in more bots (`window.__poiaraFakes` holds every port, in order), `opts.allowed` lists by position the ones the browser already allows, and `opts.picks` is the one the port picker returns (null: closed without a choice).
- `__poiaraTestSerial` takes three forms (`TestSerial` in `linkSession.ts`): one port; a list (all allowed, the picker returns the last); or `{ allowed, picked }`. A picked port counts as allowed afterwards, as in the browser.

### Seam 9

- `tests/e2e/v1/ports.ts` has one more entry, `foundation` (web 3160, Worker 9260), for the foundation's and the integrator's own runs: `POIARA_STREAM=foundation`.
- `tests/v1/_kit/hostCpp.ts`: `hostCpp(source, { arduinoJson?, flags? })` gives `{ available, reason, run(...args), file(bytes) }`; `describeHost(host, name, fn)` runs, skips with the reason on stderr, or (with `POIARA_REQUIRE_HOST=1`) fails.
- `tests/v1/_kit/` also holds `docs.ts`, `fields.ts`, `browser.ts`, `render.tsx`, `screens.tsx`, `pack.ts`: fixtures and jsdom helpers any stream's tests may import.
- `tests/worker/bundle.test.ts` (an existing test) was edited once, only to forbid more: `src/stores/`.
- `scripts/v1-ownership.ts` checks committed, staged, unstaged and untracked paths against the foundation commit, and ignores `docs/ideation.md`.

### Things the streams should know

- **G.** `behavior_on_boot()` is called once on every bot, before any output is set up, and guards both default greetings (the speaker's chime, the buzzer's two beeps). It only answers; run the startup rule's actions from `setup_behavior()`. `setup_behavior()` runs after `setup_wifi()`, which waits up to 180 s in the Wi-Fi setup portal on a bot that has never joined Wi-Fi: on such a bot the rule's actions come that much after the skipped greeting. Not changed here; an owner decision if it matters.
- **G.** The build pack's settings image is named from the design's prompt, as before (`buildPack` passes no name). Only the install passes the design's display name (I, item 13 scope 4).
- **H, I.** `setup_link()` is the last line of `setup()`, after `setup_wifi()`, which waits up to 180 s in the Wi-Fi setup portal. A bot that has never joined Wi-Fi does not answer `hello` until that ends.
- **H, I.** The frozen fake port in `tests/e2e/guide.spec.ts` has no `writable`, so a link over it is read-only (`canWrite` false). Use `useFakeDevice` for anything that sends requests.
- **I.** `InstallPanel.tsx` is the old `FlashPanel`, unchanged except that the install runs inside `withPortReleased`.
- **Everyone.** `npm run lint` was not clean before the foundation (18 errors and 14 warnings in older files, plus the generated files under `worker/.wrangler`). The foundation adds none. Compare against that, not against zero.

### Fix round (after the first review)

What changed in the frozen files after the review, all before the ten streams start. The text above already says the same; this is the list.

- **Frozen tests no longer pin the empty state.** `ext.test.tsx`, `screens.default.test.tsx`, `screens.filled.test.tsx`, `guideSlots.test.tsx`, `pack.test.ts`, `pack.contrib.test.ts`, `feasibility.test.ts`, `contracts.test.ts`, `wiring.unchanged.test.ts`, the older `tests/export/buildPack.test.ts` and `tests/e2e/v1/foundation.spec.ts` set up their own registries. `filledStreams.test.ts` is the guard (seam 9).
- **`src/stores/kit.ts`** type-checks under the Worker's settings (seam 1 above).
- **Firmware** (`poiara.ino`, `mod_buzzer.h`, `hooks.h`): serial buffers for the link, one `behavior_on_boot()` answer for both greetings, and `loop_alert_sound` (seam 8). Compiled for the ESP32-S3 and host-tested; not run on a board. The landing meshes were regenerated once more for the new sketch text.
- **`connectLink` / `connect`** take `pick` (seam 7). **`useFakeDevice`** takes several bots.
- **My Workshop**'s dialog is mounted in `Studio` (seam 2).
- **Contracts between streams' own files** are listed at the end of seam 6.
- **The whole Playwright suite is green on the streams' own configuration** (`playwright.v1.config.ts`, the development server). Three older tests were red there and had been since before V1: `Studio.tsx` added the "This is …" note more than once in React's development mode (fixed in `Studio.tsx`), and the pin-shortage helper in `tests/e2e/workspace.spec.ts` matched only the production build's script and broke when the page reloaded mid-load (the helper was repaired; no assertion changed). A red Playwright test in your worktree is yours to explain.

## Integration notes

The ten branches are merged on `feat/v1-p0`. Each request file ends with its full answer; this is the list. "Owner" means the safest reading was built and the owner still has to confirm it.

| Request | Ruling | Owner |
|---|---|---|
| a-01 | Applied: opening an identical design rebuilds its model. | No |
| a-02 | Applied: on a phone the empty chat has a button to the ready designs. | Yes |
| a-03 | Applied: "More" below 1280 px, and the labels stay on one line from 640 px up. | No |
| b-01 | Undo still never changes the guide or the install date. A project file asks before it replaces a started build. | Yes |
| b-02 | Confirmed: a duplicate drops purchases, measurements and check results. | Yes |
| c-01 | Accepted as built; behaviour 3 of item 3 is amended. | Yes |
| d1-01 | The rule stands, the 20-wire example is corrected. Real pack sizes and prices are missing. | Yes |
| d1-02 | "To buy" takes orders off. The sum stays, with a warning on the receiving screen. | Yes |
| d2-01 | `f.power` is unknown when a powered part has no current figure. The 1.69-inch screen's figure is missing. | Yes |
| d2-02 | Applied: four names added to seam 6. | No |
| f-01 | Closed: the merged tree already does it. | No |
| f-02 | Ruled against for V1: the fix lists every wire that moves. | No |
| f-03 | No change: fit errors stop the export, not the install. | Yes |
| g-01 | Applied by hand: the hook tests check contracts, not empty modules. | No |
| g-02 | Already met by stream I; now tested. | No |
| g-03 | Applied: the readiness text points to the Export tab. | No |
| h-01 | Applied with g-01. | No |
| h-02 | Applied: the chat summary counts steps with `shownDone`. | No |
| i-01 | Applied with g-01. | No |

Faults that only showed on the merged tree, fixed with a test:

- Stream G's host tests did not compile next to stream H's real check module. The test now writes its own empty hook.
- `useFirmware` wrote the firmware status into a design that was already saved to the account, which marked it as changed just by opening it. It now leaves a saved, unchanged design alone.
- Stream I's browser tests at 412 px looked for the guide's step rail, which stream H replaces with a select below 640 px. The tests use the select there.
- The simulator showed the old fixed address. It now shows `poiara-xxxx.local` and `Poiara-Setup-XXXX`, as stream I's firmware does.

Behaviour to know:

- A part swap also clears the tick of the install step, because the bot needs the design's new settings. Item 12, scope 7 now says so.
- `f.hub` rests on catalogue figures, and `e.bed` is unknown until the builder picks a printer.
- The hydration preset needs the Alarm sound. The desk clock has none, so its preset button is off, with the reason below it, until Alarm sound is added.
- `tests/e2e/v1/journey.spec.ts` is the walk of section 10, item 10. It uses a fake installer and a fake bot; no board was involved.
