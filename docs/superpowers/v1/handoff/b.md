# Stream B hand-off: item 2, design history, undo, versions

Status: built. Every numbered behaviour of the spec is in. There is one place where the spec disagrees with itself (layout, below), and one that needs a ruling (undo after opening a file, `requests/b-01.md`).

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
- **Undo after opening a project file** puts the design back but keeps the file's guide and installed date, because the spec says undo never touches those. The question it asks says so. `requests/b-01.md` asks for a ruling.
- **Full storage.** When the design list can't be saved, automatic versions are dropped (to 5, then to none) and the save is tried again. Named and pinned versions, and a part swap's way back, are never dropped this way. If it still can't be saved, every version is put back. The top bar and the dialog say what happened.
- **Duplicate also clears `commission`, `sourcing` and `measured`**: checks, orders and measurements of the first bot's parts. The spec's list does not name them. `requests/b-02.md` asks D2 and F to confirm.
- **A design has room for 480 versions.** Past that, saving is refused with a message. The stored schema reads only the first 500.
- **Restoring a version with an older set of parts** on an unbuilt design: the next page load updates the parts again, after saving a version. The dialog says this will happen.
- **Another tab** dropping a design does not delete its versions here; the account dropping it does.

## Not done

Nothing in the numbered scope. Two request files: `b-01` (undo after opening a file, needs a ruling) and `b-02` (what a duplicate leaves behind, needs a yes).

## Checks: failures seen and what they were

- Full unit run (machine load over 100): 4 tests failed and 2 CAD files timed out in setup. One was real, extra exports in `src/stores/checkpoint.ts`; it is fixed and `tests/v1` passes. The full run was not repeated after that fix. The rest are CAD and speed limits in `tests/geometry` and `tests/landing`, files this stream did not change; see the return message for each re-run.
- `tests/e2e/landing.spec.ts` "the 3D stops drawing while the story is scrolled out of view" fails now and then. With this stream's changes to existing source files put back to the foundation versions it failed 2 of 4 runs in one batch, so it is not caused by this stream. It waits a fixed 400 ms and counts one late frame.

## Review round

No Critical findings, six Important. Commits: `11474cd` (stores), `cba6efb` (screens), `e33d191` (e2e and requests).

| # | Finding | Result | Test |
|---|---|---|---|
| 1 | A drag soon after another version saved a mid-drag design as "before" | Fixed. Decided once, on the drag's first step. Within 2 s of another automatic version the drag gets none, as the spec says; Undo still goes back to before it | historyStore "a drag that starts within 2 s of another version never saves a design from the middle of the drag"; modelStore "a drag right after a feature change: …" |
| 2 | A refused save stayed in the list as "Saved by you" | Fixed. It is taken out again and the error says so | historyStore "a refused one is not in the list, …"; ui "a refused write shows the error and never says saved" (now checks the rows); e2e "when the browser refuses to save, …" |
| 3 | Undo after opening a file leaves the file's guide and install date | Partly. The spec says undo never changes those, so this needs a ruling: `requests/b-01.md`. Until then the question says exactly that and names the way to get the old design back as an unbuilt bot | ui "undoing an opened project file says what doesn't come back, …"; e2e "undo after opening a built bot's file …" |
| 4 | Undo could replace another computer's newer work | Fixed. That copy is saved as a version before it is undone | modelStore "undoing the account's newer copy, or another tab's, keeps it as a version first" |
| 5 | Full storage could delete a part swap's way back, and all automatic versions for nothing | Fixed. The way back stays, versions are put back when dropping them doesn't help, and the person is told | historyStore "never drops one a design still points at"; modelStore "dropping versions to make room …", "when that doesn't help, …"; ui "says when automatic versions were removed …" |
| 6 | A duplicate claimed parts were bought for it | Fixed as the review suggests, to be confirmed: `requests/b-02.md` | modelStore "the copy claims no parts ordered, received or measured: …" |

Minor findings, all done:

- A chat reply is always a change of its own, with a version and an undo step (modelStore "a chat reply that changes the design, each one, …", through the real chat code with a stubbed server).
- The note is one line per design and shorter (ui "is one line when the same design was ordered, exported and installed, …"). It no longer shows the date; Compare does. The e2e also checks it on the Parts tab.
- On a phone the History dialog scrolls as a whole, and its buttons are at least 40 px high (e2e "at 412 px …").
- `syncAll`'s comment now says that it tells the live store about new ids. The call stays there because `useAccount.ts` is frozen.

The lint warning on `_drop` in `designs.ts` is older than V1 and was left.

### Checks

- Unit, full run with `POIARA_REQUIRE_HOST=1` (load about 50): 1395 passed, 2 failed, 9 skipped; 3 of 102 files failed. `geometry/fit` (speed limit) and `geometry/pod` (setup timeout) pass alone. `landing/meshes` (pod, 60 s limit) timed out alone as well. A copy of the file with a 400 s limit passes 17 of 17: the meshes have not drifted, the build is slow on this machine.
- Both type checks: 0 errors. Lint: 18 errors and 14 warnings outside the generated `worker/.wrangler`, the same as before V1; none new in this stream's files.
- Playwright, whole suite, 2 workers: 122 passed, 1 failed: `account.spec.ts` "a session that ends while editing falls back to signed out". Alone it passes (4 of 4). Repeated with the whole account file on 2 workers it fails 2 of 3 times on this branch and 3 of 3 times with `src/` put back to the foundation. A trace shows the page frozen for about 30 s, so the save that finds the session ended is sent after the test's 30 s limit. Not caused by this stream.

## Open, hardware only

Item 2 has no hardware clause. Orders and prints are what the person says they did. An install is observed, but it does not show that the bot works.
