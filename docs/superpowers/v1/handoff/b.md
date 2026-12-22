# Stream B hand-off: item 2, design history, undo, versions

Status: built. Every numbered behaviour of the spec is in. There is one place where the spec disagrees with itself (layout, below).

Test files: `tests/v1/b/{version,diff,historyStore,modelStore,sync}.test.ts`, `tests/v1/b/ui.test.tsx`, `tests/e2e/v1/b.spec.ts` (e2e).

## Behaviours and the tests that prove them

1. Pure `src/history/`
   - version: "copies the design keys, the revision and the catalogue parts total of that moment"; "puts the design keys back, clears the firmware status and leaves every other key alone"; "keeps the 20 newest automatic versions and every named and pinned one"
   - diff: "adding a servo: the part, its unit price, the higher total, the feature and its wires"
2. Store `poiara.history.v1`
   - historyStore: "stores it newest first, trims the name, and survives a reload"; "keep the 20 newest per design; named and pinned ones all stay"; "skips one corrupt version and loads the rest"; "a write failure sets the visible error and returns null, so nobody says it was saved"
   - ui: "a refused write shows the error and never says saved"; e2e: "when the browser refuses to save, the dialog and the top bar say so"
3. Automatic versions before a change
   - modelStore: "a feature change and a body change"; "Grow to fit (several sizes at once), even right after a drag"; "a slider drag of many steps makes one, holding the size from before it"; "opening a project file, and a reset"; "a copy from the account that replaces the design, open or not; the same design again makes none"; "another tab's copy of the design"; "a load-time upgrade keeps the design as it was saved, once however often the page loads"
   - e2e: "undo and redo: buttons, keys, and a slider drag as one step and one version"
4. Undo and redo
   - modelStore: "undo then redo returns the same doc"; "a new edit clears redo; an edit that changes nothing does not"; "never changes anything outside the design"; "is not saved: after a reload there is nothing to undo, and the design is as it was left"
   - ui: "the buttons follow the steps"; "asks on a built design when parts, pins or shell would change, not for anything else"; "Cmd or Ctrl+Z undoes and with Shift redoes; not in a text or number field, a dialog or the guide"
5. History dialog
   - ui: "saves a version with a name, and lists kind, time, part count and price, newest first"; "renames, and deletes: an automatic one at once, a pinned one after asking"; "empty: says how versions come about; an empty design can't be saved and says why"
   - e2e: "at 412 / 1024 / 1280 px the bar, the dialog and Compare fit"
6. Restore
   - modelStore: "checkpoint returns an id; restoreVersion puts that design back and first keeps what was there"
   - ui: "restores without asking on an unbuilt design, and keeps what was there"; "asks on a built design and says the physical bot is unchanged; no leaves it alone; nothing outside the design moves"
   - e2e: "restoring on a built bot asks first and leaves the guide alone"
7. Compare
   - diff: all of "diffVersions"; ui: "shows the servo added with its price, both totals, the difference and what they are"
8. Duplicate
   - modelStore: "a deep copy under a new id: an empty guide, not installed, no account base, and no history"; "a version becomes a new bot with that version's design and layout"
   - e2e: "duplicate from My bots and from a version; deleting a bot says its versions go too"
9. Pinned versions from events
   - ui: "printed / installed / bought: exactly one per revision, from the event's design and not the open one"; "an event for a design that is gone is ignored"
   - Only `pack:downloaded` was driven through the real app here. The other two events are sent by other streams and were proved with the event itself.
10. Note on Parts, Export and in the guide
    - ui: "fills the three slots"; "shows once the design differs from the latest pinned version, with a Compare that opens, and goes when it matches again"
    - e2e: "a downloaded pack pins a version; a later change shows a note with Compare on the tab and in the guide"
11. `checkpoint` / `restoreVersion`
    - modelStore: "every reason has words of its own"; "nothing to do: null for an empty design, false for an unknown version, another design's, or the same design"; "a refused write gives null and shows the error"
12. History follows the design
    - sync: "saving: the versions and the undo steps move to the new id"; "signing in: the same"
    - modelStore: "deleting a design deletes its versions and undo steps"; ui: "the delete question says the saved versions go too"
13. `store.ts` keeps its signatures, uses no DOM types and reaches history only through `src/stores/history.ts`: the Worker type check and the foundation contract tests.

The critique sentence is one e2e: "save a clock, add a servo, compare, restore the clock, and both are there after a reload".

## Decisions to check

- **Layout.** The spec lists `layout` among the design keys and also says restore never touches it. Restore and undo leave it alone. If a version's layout differs, the dialog says so and points to "Duplicate as new bot", which does take the version's layout.
- **Undo after opening a project file** puts the design back but keeps the file's guide and installed date, because undo may not touch those.
- **Full storage.** When the design list can't be saved, automatic versions are dropped (to 5, then to none) and the save is tried again. Named and pinned versions are never dropped this way.
- **Duplicate also clears `commission`** (checks made on the first bot). The spec's list does not name it.
- **A design has room for 480 versions.** Past that, saving is refused with a message. The stored schema reads only the first 500.
- **Restoring a version with an older set of parts** on an unbuilt design: the next page load updates the parts again, after saving a version. The dialog says this will happen.
- **Another tab** dropping a design does not delete its versions here; the account dropping it does.

## Not done

Nothing in the numbered scope. No request files were written.

## Checks: failures seen and what they were

- Full unit run (machine load over 100): 4 tests failed and 2 CAD files timed out in setup. One was real, extra exports in `src/stores/checkpoint.ts`; it is fixed and `tests/v1` passes. The full run was not repeated after that fix. The rest are CAD and speed limits in `tests/geometry` and `tests/landing`, files this stream did not change; see the return message for each re-run.
- `tests/e2e/landing.spec.ts` "the 3D stops drawing while the story is scrolled out of view" fails now and then. With this stream's changes to existing source files put back to the foundation versions it failed 2 of 4 runs in one batch, so it is not caused by this stream. It waits a fixed 400 ms and counts one late frame.

## Open, hardware only

Item 2 has no hardware clause. Orders and prints are what the person says they did. An install is observed, but it does not show that the bot works.
