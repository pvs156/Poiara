# Live Bot Logs and Regional Parts Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the bot's live serial messages in the build guide, and send every parts link to the buyer's own Amazon store.

**Architecture:**
- **Regions:** a pure regions module turns a part's search words and a country into store links; the project remembers the country.
- **Logs:** a pure line buffer plus a small Web Serial reader feed a `BotLog` panel in the guide. It re-opens the port the browser already allowed during Install (`navigator.serial.getPorts()`), so the install code doesn't change. That file belongs to track B+C.

**Tech Stack:** Next 16 static export, React 19, TypeScript, zod, Web Serial, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-20-poiara-feedback-round-design.md` (§5.1 and §6, track A)

## Global Constraints

**Branch and merging:**
- Branch `feat/logs-region`.
- Merge first, before B+C and D.
- Don't edit `src/firmware/install.ts`, `src/flash/flasher.ts` or `firmware/` (track B+C owns them).
- Firmware start-up log lines are track B+C's job.

**Part fields (contract with B+C):**
- Every part gets `search: string` and `aliSearch: string`.
- Fixed `buyLinks: string[]` is removed.
- Links come only from `buyLinks(part, country)`.

**Stores:** Amazon store by ISO country:
- US `amazon.com`, IN `amazon.in`, GB `amazon.co.uk`, DE `amazon.de`, FR `amazon.fr`, IT `amazon.it`, ES `amazon.es`.
- NL `amazon.nl`, SE `amazon.se`, PL `amazon.pl`, CA `amazon.ca`, MX `amazon.com.mx`, BR `amazon.com.br`.
- AU `amazon.com.au`, JP `amazon.co.jp`, SG `amazon.sg`, AE `amazon.ae`.
- Anything else is `"other"`, which gets amazon.com plus AliExpress and the note "No Amazon store for your country yet; these links ship internationally."

**Country picker and prices:**
- The picker label is "Buying in:". The default comes from `navigator.language`'s region, falling back to US.
- The value is saved as `project.region`.
- Prices stay the catalog's US numbers, labelled "US price".

**Log copy (exact):**
- Heading "Your bot says".
- Button "See what my bot is saying".
- Buttons "Copy" and "Clear".
- Disconnect line: "The bot disconnected. Plug it back in and press See what my bot is saying."
- Keep the last 200 lines; 115200 baud.

**Claims:** the Parts step must not claim "no soldering": `NO_SOLDER_VERIFIED` is false. Use `solderLine()` from `src/landing/claims.ts`.

## Review Focus

1. **A browser language with no region, or an unsupported one** (`"en"`, `"en-ZA"`) defaults to US, or to `"other"` for a region without a store, without crashing. Pinned in Task 1.
2. **A project saved before this change** (no `region`) loads, and its region is filled in from the browser rather than left blank. Pinned in Task 2.
3. **A line split across two serial reads, or ending `\r\n`,** shows as one clean line. Pinned in Task 3.
4. **The bot unplugged while the log is open** shows the disconnect line, and the button works again afterwards. Pinned in Task 4.
5. **The port already in use** (another tab or a serial monitor) shows "Close other apps or tabs using the bot's USB port, then try again." instead of an unhandled error. Pinned in Task 4.

---

### Task 1: Regions and store links

**Files:**
- Create: `src/catalog/regions.ts`
- Modify: `src/catalog/parts.ts` (replace `buyLinks: string[]` with `search` and `aliSearch` on every part; remove the `amazon()`/`ali()` helpers)
- Test: `tests/catalog/regions.test.ts`, and update `tests/catalog/parts.test.ts`

**Interfaces:**
- Produces:
  - `type Country = "US" | "IN" | "GB" | "DE" | "FR" | "IT" | "ES" | "NL" | "SE" | "PL" | "CA" | "MX" | "BR" | "AU" | "JP" | "SG" | "AE" | "other"`
  - `COUNTRIES: { code: Country; name: string }[]` (the 17, alphabetical by name, then `{ code: "other", name: "Somewhere else" }`)
  - `defaultCountry(language: string): Country`
  - `buyLinks(part: Pick<Part, "search" | "aliSearch">, country: Country): { label: string; url: string }[]` (Amazon first)
  - `OTHER_NOTE: string`

- [ ] **Step 1: Write the failing test**

```ts
it("links each country to its own Amazon store", () => {
  const p = { search: "SG90 micro servo", aliSearch: "SG90 servo" };
  expect(buyLinks(p, "IN")[0]).toEqual({ label: "Amazon.in", url: "https://www.amazon.in/s?k=SG90%20micro%20servo" });
  expect(buyLinks(p, "GB")[0].url).toMatch(/^https:\/\/www\.amazon\.co\.uk\/s\?k=/);
  expect(buyLinks(p, "JP")[0].url).toMatch(/^https:\/\/www\.amazon\.co\.jp\//);
  expect(buyLinks(p, "IN")[1]).toEqual({ label: "AliExpress", url: "https://www.aliexpress.com/wholesale?SearchText=SG90%20servo" });
});
it("falls back to amazon.com and AliExpress elsewhere", () => {
  const l = buyLinks({ search: "x", aliSearch: "y" }, "other");
  expect(l.map((x) => x.label)).toEqual(["Amazon.com", "AliExpress"]);
  expect(OTHER_NOTE).toBe("No Amazon store for your country yet; these links ship internationally.");
});
it("has all 17 stores plus somewhere else", () => {
  expect(COUNTRIES).toHaveLength(18);
  expect(COUNTRIES.at(-1)).toEqual({ code: "other", name: "Somewhere else" });
});
it.each([["en-IN", "IN"], ["en-GB", "GB"], ["de-DE", "DE"], ["pt-BR", "BR"], ["en", "US"], ["en-ZA", "other"], ["", "US"], ["zh-Hant-TW", "other"]])(
  "defaultCountry(%s) is %s",
  (lang, want) => expect(defaultCountry(lang)).toBe(want),
);
```

In `parts.test.ts`, every part must have a non-empty `search` and `aliSearch`, and no `buyLinks` property.

- [ ] **Step 2: Run** `npx vitest run tests/catalog`. Expected: FAIL, because `regions` isn't found.
- [ ] **Step 3: Implement `regions.ts` and move the parts to `search`/`aliSearch`.**
  - Keep each part's existing search words.
  - The wires and screws get an `aliSearch` too: "dupont jumper wire female female 20cm" and "M2x8 self tapping screw".
  - `defaultCountry` reads the region subtag with `new Intl.Locale(lang).region`, falling back to US when the subtag is missing or invalid.
- [ ] **Step 4: Run** `npx vitest run tests/catalog`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(parts): regional store links from each part's search words`.

### Task 2: The project's country, the parts list, the build pack and the guide

**Files:**
- Modify:
  - `src/model/project.ts` (`region: z.enum([...country codes]).optional()`)
  - `src/model/store.ts` (on load and in `newProject` callers, fill a missing `region` with `defaultCountry(navigator.language)`)
  - `src/derive/selectParts.ts` (`bomRows(parts, country)`, `bomCsv(parts, country)`)
  - `src/ui/steps/Parts.tsx`
  - `src/guide/steps.ts` (the kit step lists links)
  - `src/ui/guide/GuidePlayer.tsx` (kit step render only)
  - `src/guide/offlineHtml.ts`
  - `src/export/buildPack.ts` (pass the region to `bomCsv`)
- Test: `tests/derive/selectParts.test.ts`, `tests/model/store.test.ts`, `tests/export/buildPack.test.ts`, `tests/guide/steps.test.ts`, `tests/e2e/flow.spec.ts`

**Interfaces:**
- Consumes: `Country`, `COUNTRIES`, `defaultCountry`, `buyLinks`, `OTHER_NOTE` (Task 1).
- Produces:
  - `BomRow` gains `links: {label, url}[]` (replacing `link`).
  - `bomCsv` columns become `Part,Qty,Unit price (US),Total (US),Amazon,AliExpress,Role`.
  - `GuideStep.buy?: { name: string; links: {label, url}[] }[]` on the kit step.

- [ ] **Step 1: Write the failing tests.**
  - `bomRows(parts, "IN")[0].links[0].url` starts with `https://www.amazon.in/`.
  - `bomCsv(parts, "DE")` header line equals `Part,Qty,Unit price (US),Total (US),Amazon,AliExpress,Role`, and the rows contain `amazon.de`.
  - **Store:** a saved `poiara.project.v1` without `region`, loaded with `navigator.language = "en-IN"` (stubbed), has `region === "IN"`.
  - **Build pack:** a project with `region: "GB"` writes `parts/bom.csv` containing `amazon.co.uk`.
  - **Guide:** `buildGuide(p).find(s => s.id === "kit")!.buy!` has one entry per part line, each with an Amazon link for `p.region`.
  - **e2e** (`flow.spec.ts`, "Buying in switches every parts link"):
    - on the Parts step, `getByLabel("Buying in:")` has value `US` (the browser locale is en-US);
    - select `IN`; the first part link's `href` matches `^https://www.amazon.in/`;
    - the page shows "US price";
    - the page doesn't contain "no soldering".
- [ ] **Step 2: Run** `npx vitest run tests/derive tests/model tests/export tests/guide`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Parts step:** a `<label>Buying in: <select>` from `COUNTRIES`, writing `project.region` through the store.
  - **Table:** an Amazon link plus a small AliExpress link per row, and the price column header "US price".
  - **Below the table:** `OTHER_NOTE` when the region is `"other"`.
  - **Lede:** "Off-the-shelf parts that plug together with jumper wires." followed by `solderLine()`.
- [ ] **Step 4: Run** the same command, then `npx playwright test flow -g "Buying in"`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(parts): Buying in picker drives the parts list, build pack and guide`.

### Task 3: Line buffer and serial reader

**Files:**
- Create: `src/flash/serialLog.ts`
- Test: `tests/flash/serialLog.test.ts`

**Interfaces:**
- Produces:
  - `appendChunk(state: { lines: string[]; partial: string }, chunk: string, max = 200): { lines: string[]; partial: string }`. Splits on `\n`, strips a trailing `\r`, and keeps the last `max` lines.
  - `class PortBusyError extends Error`
  - `openBotLog(port: SerialPort, onLines: (lines: string[]) => void, onClose: () => void): Promise<{ close(): Promise<void> }>`. It:
    - opens at 115200;
    - reads `port.readable` through a `TextDecoderStream`;
    - calls `onClose` once when the reader ends or the device goes away;
    - throws `PortBusyError` when `port.open` rejects with `InvalidStateError` or a message matching `/already open|busy|in use/i`.

- [ ] **Step 1: Write the failing tests.**
  - `appendChunk({lines:[],partial:""}, "Hel")` then `"lo\r\nWor"` then `"ld\n"` gives lines `["Hello","World"]` and `partial ""`.
  - 250 lines in keep the last 200, ending with `"line 249"`.
  - `openBotLog` with a fake port whose `readable` emits `"Poiara abc · body pod\n"` then closes:
    - calls `onLines` with `["Poiara abc · body pod"]`;
    - calls `onClose` exactly once.
  - A fake port whose `open` rejects with `new DOMException("The port is already open.", "InvalidStateError")` rejects with `PortBusyError`.
- [ ] **Step 2: Run** `npx vitest run tests/flash/serialLog.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(flash): serial line reader for the bot's log`.

### Task 4: The "Your bot says" panel in the guide

**Files:**
- Create: `src/ui/guide/BotLog.tsx`
- Modify: `src/ui/guide/GuidePlayer.tsx` (the Install step's panel and the Test-it step render `<BotLog />`; after a successful install it opens automatically)
- Test: `tests/e2e/guide.spec.ts`

**Interfaces:**
- Consumes: `appendChunk`, `openBotLog`, `PortBusyError` (Task 3); `canFlash` (existing).
- Produces:
  - `<BotLog autoOpen?: boolean />`.
  - It picks a port with `navigator.serial.getPorts()` (the first one), falling back to `requestPort()` on the button.
  - A test seam: when `globalThis.__poiaraTestSerial` (a `SerialPort`-like fake) is set, it's used instead of `navigator.serial`, the same pattern as `__poiaraTestLoader` in `flasher.ts`.

- [ ] **Step 1: Write the failing e2e tests** (`guide.spec.ts`).
  - **"the bot's log shows what it prints":** with an init script setting `__poiaraTestSerial` to a fake that emits `"Poiara abc · features: clock\n"`, open the Install step and click "See what my bot is saying". Then:
    - the region `getByRole("log", { name: "Your bot says" })` contains `Poiara abc · features: clock`;
    - "Copy" and "Clear" exist;
    - clicking "Clear" empties the log.
  - **"unplugging shows how to reconnect":** the fake closes after one line. The log shows "The bot disconnected. Plug it back in and press See what my bot is saying.", and the button is enabled.
  - **"a busy port says so":** the fake's `open` rejects as busy. An alert shows "Close other apps or tabs using the bot's USB port, then try again."
  - **"without Web Serial":** the existing test also expects no "See what my bot is saying" button, only the Chrome-or-Edge note.
- [ ] **Step 2: Run** `npx playwright test guide`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - The log is a `<div role="log" aria-label="Your bot says" aria-live="polite">` with monospace lines, scrolled to the bottom on each update.
  - "Copy" writes all lines to the clipboard.
  - Closing the panel or leaving the step calls `close()`.
- [ ] **Step 4: Run** `npx playwright test guide`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(guide): Your bot says, live serial log after install`.

### Task 5: Whole-branch check

- [ ] **Step 1: Run** `npx vitest run && WRANGLER_HIDE_BANNER=true npx playwright test`. Expected: all pass.
- [ ] **Step 2: Run** `npm run build && WRANGLER_HIDE_BANNER=true E2E_STATIC=1 npx playwright test`. Expected: all pass against the static build.
- [ ] **Step 3:** Hand off for merge. The branch merges before B+C and D.
