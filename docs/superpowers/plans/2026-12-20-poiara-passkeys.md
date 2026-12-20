# Poiara Passkey Login and Several Designs (Track D) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let anyone keep several designs in the browser, and let people who sign in with a passkey find those designs, their waitlist entry and their installed bots on any computer.

**Architecture:**
- **Worker:** new routes under `/api/auth/*`, `GET /api/me` and `/api/designs[/:id]`, built on `@simplewebauthn/server`. D1 gains `users`, `passkeys`, `sessions`, `designs` and a short-lived `auth_challenges` table (migration `0005`). A session is a random token in an HttpOnly cookie; D1 keeps only its SHA-256.
- **Browser store:** `poiara.project.v1` (one project) becomes `poiara.designs.v1` (a list plus an open-design pointer). `useProject` keeps its current API (`project`, `set`, `replace`, `reset`) and works on the open design, so the steps, guide and firmware code don't change.
- **Sync:** a pure `src/account/sync.ts` (tested with a fake API) uploads local-only designs as extras, downloads the account's, and saves with the `updatedAt` each copy was based on. The Worker resolves a stale save by keeping both copies.

**Tech Stack:** Next.js 16 static export, React 19, zustand 5, zod 4; Cloudflare Workers + D1; `@simplewebauthn/server` 13.x (Worker) and `@simplewebauthn/browser` 13.x (app); vitest with the `node:sqlite` D1 fake; Playwright with the Chrome DevTools WebAuthn virtual authenticator.

**Spec:** `docs/superpowers/specs/2026-12-20-poiara-feedback-round-design.md` (§5.4, §6 and §7 "D")

**Branch and merge:** `feat/passkeys`. Tasks 1–9 can be built before track B+C lands. Task 10 needs B+C merged into `main`: rebase first. Merge order is A, then B+C, then D.

## Global Constraints

**Accounts**
- No email, name or password anywhere: `users(id, created_at)` only.
- Passkeys only (`@simplewebauthn/server` on the Worker, `@simplewebauthn/browser` in the app). Registration asks for `residentKey: "required"`, `userVerification: "preferred"`, `attestationType: "none"`.
- **Relying party:** `rpID` is the hostname and `expectedOrigin` the origin that the browser is on. That is the request's `Origin` header when it passes the existing origin check (own origin or `ALLOWED_ORIGINS`), otherwise `new URL(req.url).origin`. Behind the Next dev proxy this gives `localhost` / `http://localhost:3123`.
- `rpName: "Poiara"`, `userName` and `userDisplayName`: `"Poiara"`.

**Sessions**
- Cookie `poiara_session`: 32 random bytes, base64url. Attributes exactly `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`.
- D1 stores `sessions(id_hash, user_id, expires)`, where `id_hash` is the lowercase hex SHA-256 of the token. The token itself is never stored or logged.
- Sessions last 30 days and are extended on use: when an authenticated request finds fewer than 29 days left, `expires` moves to now + 30 days and the response re-sends the cookie.
- Challenge cookie `poiara_challenge`: `HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=300`. Each challenge is used once.

**Routes**
- `POST /api/auth/register/options`, `/register/verify`, `/login/options`, `/login/verify`, `/logout`, `/delete-account`; `GET /api/me`; `GET /api/designs`, `GET|PUT|DELETE /api/designs/:id`.
- Every `/api/auth/*` request counts against `auth:<visitorKey(ip)>`, 10 a minute (`allow(db, key, 10, 60)`). Past it: 429 `{error:"slow down"}`.
- POST and PUT go through `guardJson` (JSON only, origin check). DELETE checks the origin. GETs only read.
- Without a valid session: designs routes and `/delete-account` answer 401 `{error:"sign in"}`; `GET /api/me` answers 200 `{user:null}`.
- Designs are owner-only. Someone else's id answers 404 `{error:"not found"}`, the same as a missing one.
- Design bodies are at most 262144 bytes (256 KiB), or 413. The `doc` must pass `ProjectDocSchema`, or 400 `{error:"invalid"}`. Names are 1–80 characters after trimming. Ids match `^[A-Za-z0-9_-]{1,64}$`.
- At most 100 designs per account: the 101st new id answers 403 `{error:"too many designs"}`.

**Conflicts**
- A save sends `baseUpdatedAt`, the account `updatedAt` its local copy was based on (`null` for never saved).
- If the stored row's `updated_at` differs, the Worker copies the stored row to a new id named `"<stored name> (from another device)"`, then writes the incoming copy. Nothing is overwritten silently.
- The Worker sets `updated_at` (ISO 8601 with milliseconds), always later than the row's previous value.

**Browser**
- New key `poiara.designs.v1`. The legacy `poiara.project.v1` is read once, when the new key is absent, and left in place.
- Device keys from track C are never put in a design, localStorage or a synced doc.
- Signed out, everything works as today, apart from "My bots" and "New project" creating a new design instead of clearing the open one.

**Copy (exact)**
- Header: "Sign in" (signed out), "Account" (signed in), "My bots".
- Sign-in dialog: heading "Sign in to Poiara"; line "Your designs follow you to your other computers. No email, no password."; buttons "Sign in with a passkey" and "Create a passkey".
- Prompt closed or timed out: "The passkey prompt was closed. Nothing changed."
- Unknown passkey: "That passkey isn't linked to a Poiara account. Create a passkey instead."
- Account panel: heading "Your account"; buttons "Add another passkey", "Sign out", "Delete my account".
- One-passkey warning: "If you lose this device, you'll lose this account. Add a second passkey."
- Delete confirm: "Delete your account? Designs saved to it are deleted and your bots are unlinked. Designs in this browser stay."
- Sync status (`data-testid="sync-status"`, signed in only): "Saving…", "Saved to your account", "Couldn't reach your account. Saved in this browser."
- My bots: heading "My bots"; buttons "New", "Open", "Rename", "Delete"; the open design is marked "Open now".

**Repo hygiene**
- No `Co-Authored-By` or "Generated with" lines in commits, and no personal or client names anywhere in the repo.
- No secrets in the repo or browser code. This track adds none.

## Review Focus

1. **A returning visitor whose browser still holds `poiara.project.v1`**, including the landing page's own seeding and a corrupt value. The old project must become the first, open design with nothing lost; a corrupt value must give one fresh design and no crash. Pinned in Task 6.
2. **One browser, two accounts** (sign out of A, create B; or delete an account and create a new one). Local designs carrying A's ids must upload to B as new extras with new ids, and A's rows must stay untouched. Pinned in Task 4 (404 on a foreign id, row unchanged) and Task 8 (re-id and upload).
3. **The same design edited on two computers before either saves.** The later save must keep both: the account ends with the latest copy under the original id plus "<name> (from another device)", and the second computer's list shows both. Pinned in Task 4 and Task 8.
4. **An expired, forged or deleted-account session cookie.** The designs routes must answer 401, `/api/me` `{user:null}`; the app must show "Sign in" and keep every local design. Pinned in Task 2 and Task 8.
5. **A passkey prompt that is cancelled, or a passkey this site doesn't know.** Nothing is created, no session is set, and the dialog shows the matching copy line. The challenge can't be replayed. Pinned in Task 3 and Task 9.

---

### Task 1: Migration 0005 and shared test helpers

**Files:**
- Create: `worker/migrations/0005_accounts.sql`, `tests/worker/http.ts`, `tests/worker/accounts.test.ts`

**Interfaces:**
- Produces (SQL):
  - `users(id TEXT PRIMARY KEY, created_at TEXT NOT NULL)`
  - `passkeys(credential_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, public_key TEXT NOT NULL /* base64url */, counter INTEGER NOT NULL, transports TEXT /* JSON array */, created_at TEXT NOT NULL)`, index on `user_id`
  - `sessions(id_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL /* ms */)`, index on `user_id`
  - `designs(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, doc TEXT NOT NULL /* JSON */, updated_at TEXT NOT NULL)`, index on `user_id`
  - `auth_challenges(id_hash TEXT PRIMARY KEY, challenge TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('register','add','login')), user_id TEXT, expires INTEGER NOT NULL)`
  - `CREATE TABLE IF NOT EXISTS bots(id TEXT PRIMARY KEY, key_hash TEXT UNIQUE, name TEXT, created_at TEXT, last_seen TEXT)`: the §6 contract, a no-op once track C's `0004` exists. It lets this branch run before C merges.
  - `ALTER TABLE bots ADD COLUMN user_id TEXT;` and `ALTER TABLE waitlist ADD COLUMN user_id TEXT;`
- Produces (`tests/worker/http.ts`, used by Tasks 2–5 and 10):
  - `ORIGIN = "https://poiara.example.workers.dev"`
  - `env(db?: DB, extra?: Partial<Env>)`
  - `call(path: string, init?: { method?: string; body?: unknown; cookie?: string; origin?: string; ip?: string }): Request`: JSON content type when there is a body, `cf-connecting-ip` defaulting to `1.2.3.4`.
  - `setCookies(res: Response): Record<string, { value: string; attrs: string }>`, parsed from `res.headers.getSetCookie()`.
  - `signIn(db: DB, opts?: { userId?: string; now?: number; expires?: number }): Promise<{ userId: string; cookie: string }>`: inserts a user and a session row directly (via `createSession` from Task 2, so this helper's body lands in Task 2) and returns `"poiara_session=<token>"`.

- [ ] **Step 1: Write the failing test** (`tests/worker/accounts.test.ts`, `describe("migration 0005")`):

```ts
it("creates the account tables and links bots and waitlist", () => {
  const db = fakeD1();
  const cols = (t: string) => (db.raw.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
  expect(cols("users")).toEqual(["id", "created_at"]);
  expect(cols("passkeys")).toEqual(["credential_id", "user_id", "public_key", "counter", "transports", "created_at"]);
  expect(cols("sessions")).toEqual(["id_hash", "user_id", "expires"]);
  expect(cols("designs")).toEqual(["id", "user_id", "name", "doc", "updated_at"]);
  expect(cols("bots")).toEqual(expect.arrayContaining(["id", "key_hash", "name", "created_at", "last_seen", "user_id"]));
  expect(cols("waitlist")).toContain("user_id");
});
it("keeps no email or name on users", () => {
  expect(JSON.stringify(fakeD1().raw.prepare("PRAGMA table_info(users)").all())).not.toMatch(/email|name/);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/worker/accounts.test.ts`. Expected: FAIL, `no such table: users`.
- [ ] **Step 3: Write `0005_accounts.sql`** as listed in Interfaces, and `tests/worker/http.ts` without `signIn` (Task 2 adds it).
- [ ] **Step 4: Run** `npx vitest run tests/worker && npm run worker:migrate:local`. Expected: PASS, and wrangler reports `0005_accounts.sql` applied. If a local `.wrangler` state later fails on C's `0004` (applied after `0005` locally), delete `.wrangler/state` and migrate again; production applies them in order.
- [ ] **Step 5: Commit** `feat(worker): accounts, passkeys, sessions and designs tables`.

### Task 2: Sessions, cookies and the relying party

**Files:**
- Create: `worker/src/authSession.ts`, `tests/worker/session.test.ts`
- Modify: `worker/src/guard.ts` (two small exports), `tests/worker/http.ts` (add `signIn`)

**Interfaces:**
- Consumes: `fakeD1`, `call`, `setCookies` (Task 1).
- Produces:
  - In `guard.ts`: `originAllowed(req: Request, allowedOrigins?: string): boolean` (no `Origin` counts as allowed, as today), and `guardJson(req, maxBytes, allowedOrigins = "", method: "POST" | "PUT" = "POST")`. Existing callers are unchanged.
  - `SESSION_COOKIE = "poiara_session"`, `CHALLENGE_COOKIE = "poiara_challenge"`, `SESSION_MS = 30 * 24 * 3600_000`, `REFRESH_BELOW_MS = 29 * 24 * 3600_000`.
  - `newToken(): string` (32 random bytes, base64url) and `hashToken(token: string): Promise<string>` (hex SHA-256).
  - `readCookie(req: Request, name: string): string | null`.
  - `sessionCookie(token: string): string`, `clearSessionCookie(): string` (same attributes, `Max-Age=0`), `challengeCookie(token: string): string`, `clearChallengeCookie(): string`.
  - `createSession(db: D1Database, userId: string, now?: number): Promise<string /* Set-Cookie value */>`
  - `type SessionUser = { userId: string; setCookie?: string }`
  - `sessionUser(req: Request, db: D1Database, now?: number): Promise<SessionUser | null>`: null for no cookie, an unknown hash, an expired row (and deletes it) or a row whose user is gone.
  - `endSession(req: Request, db: D1Database): Promise<void>`
  - `relyingParty(req: Request, allowedOrigins?: string): { rpID: string; origin: string }`
  - `withCookies(res: Response, ...cookies: (string | undefined)[]): Response` (appends `Set-Cookie`).

- [ ] **Step 1: Write the failing tests** (`tests/worker/session.test.ts`):
  - `createSession` → Set-Cookie value matches `/^poiara_session=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=2592000$/`; the `sessions` row's `id_hash` equals `await hashToken(token)` and does not contain the token; `expires === now + SESSION_MS`.
  - `sessionUser` with that cookie at `now + 1000` → `{ userId }` and no `setCookie`.
  - At `now + 2 * 24 * 3600_000` → `setCookie` starts with `poiara_session=<same token>`, and the row's `expires` is the new now + 30 days.
  - At `now + SESSION_MS + 1` → null, and the row is gone.
  - A forged cookie (`poiara_session=nope`) → null. A session whose `users` row was deleted → null.
  - `relyingParty`: no Origin → `{ rpID: "poiara.example.workers.dev", origin: ORIGIN }`; Origin `http://localhost:3123` with `ALLOWED_ORIGINS` containing it, on a request to `http://127.0.0.1:8787/api/auth/login/options` → `{ rpID: "localhost", origin: "http://localhost:3123" }`.
  - `guardJson(req, 10, "", "PUT")` accepts a PUT and refuses a POST with 405; `originAllowed` is false for `https://evil.example`.
- [ ] **Step 2: Run** `npx vitest run tests/worker/session.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `authSession.ts` and the `guard.ts` exports.** Use `crypto.getRandomValues` and `crypto.subtle.digest("SHA-256", …)`, which work in both Workers and Node. Add `signIn` to `tests/worker/http.ts`.
- [ ] **Step 4: Run** `npx vitest run tests/worker`. Expected: PASS (the old worker tests too).
- [ ] **Step 5: Commit** `feat(worker): hashed session cookies and the relying party`.

### Task 3: Passkey ceremonies, sign-out and /api/me

**Files:**
- Create: `worker/src/auth.ts`, `tests/worker/auth.test.ts`
- Modify: `worker/src/index.ts` (route `/api/auth/` and `/api/me`), `package.json` (`@simplewebauthn/server` in dependencies)

**Interfaces:**
- Consumes: everything in Task 2; `allow`, `visitorKey` from `worker/src/rate.ts`; `clientIp`, `guardJson`, `json` from `guard.ts`.
- Produces:
  - `AUTH_LIMIT = { count: 10, windowSec: 60 }`
  - `type AuthDeps = { now?: number; verifyRegistration?: typeof verifyRegistrationResponse; verifyAuthentication?: typeof verifyAuthenticationResponse }`
  - `handleAuth(req: Request, env: Env, deps?: AuthDeps): Promise<Response>`, dispatching on the path after `/api/auth/`; unknown → 404.
  - `handleMe(req: Request, env: Env, now?: number): Promise<Response>` → `{ user: { id: string; passkeys: number } | null }`.
  - `type Me = { id: string; passkeys: number }`. Successful `register/verify` and `login/verify` answer `{ user: Me }`.

**Behaviour:**
- **`register/options`:** with no session, kind `register` and a new user id (`newToken()`); with a session, kind `add`, the session's user, and `excludeCredentials` set to that user's passkeys. Store the challenge in `auth_challenges` under `hashToken(challengeToken)` and set `poiara_challenge`. Answers the options JSON.
- **`register/verify`:** take and delete the challenge row (missing, expired, or a different kind → 400 `{error:"expired"}`). Verify with `expectedChallenge`, `expectedOrigin` and `expectedRPID` from `relyingParty`, and `requireUserVerification: false`. Not verified → 400 `{error:"not verified"}`. Kind `register`: insert `users`, `passkeys`, `createSession`. Kind `add`: insert `passkeys` only.
- **`login/options`:** empty `allowCredentials`, kind `login`.
- **`login/verify`:** take the challenge; look up `passkeys` by `response.id`, or 400 `{error:"unknown passkey"}`; verify; update `counter`; `createSession`.
- **`logout`:** `endSession`, clear the cookie, `{ok:true}`.
- Every `/api/auth/*` call first runs `allow(env.DB, "auth:" + visitorKey(clientIp(req)), 10, 60, now)`.

- [ ] **Step 1: Write the failing tests** (`tests/worker/auth.test.ts`), using `verifyRegistration` and `verifyAuthentication` fakes that record their argument and return `{ verified: true, registrationInfo: { credential: { id: "cred-1", publicKey: new Uint8Array([1, 2, 3]), counter: 0, transports: ["internal"] } } }` or `{ verified: true, authenticationInfo: { newCounter: 5 } }`:
  - `it("creates an account with a passkey and signs in")`: options → 200 with `rp.id === "poiara.example.workers.dev"` and a `poiara_challenge` cookie; verify with that cookie → 200 `{ user: { id, passkeys: 1 } }`, a `poiara_session` cookie, one `users` row and one `passkeys` row whose `public_key` is `"AQID"`. The fake received `expectedChallenge` equal to the options' `challenge`, `expectedOrigin: ORIGIN`, and `expectedRPID: "poiara.example.workers.dev"`.
  - `it("uses the page's origin behind the dev proxy")`: on `http://127.0.0.1:8787` with Origin `http://localhost:3123` and `ALLOWED_ORIGINS` set → `rp.id === "localhost"`, and the fake gets `expectedOrigin: "http://localhost:3123"`.
  - `it("adds a second passkey to the signed-in account")`: with `signIn` → options carry `excludeCredentials` with `cred-1`; verify → `passkeys` count 2 for that user, no new `users` row; `GET /api/me` → `{ user: { passkeys: 2 } }`.
  - `it("signs in with a known passkey and stores the new counter")` → session cookie, `counter === 5`.
  - `it("refuses an unknown passkey")` → 400 `{error:"unknown passkey"}`, no Set-Cookie for `poiara_session`.
  - `it("refuses a challenge twice")`: a second verify with the same challenge cookie → 400 `{error:"expired"}`. One older than 300 s → 400 `{error:"expired"}`.
  - `it("refuses an unverified response")`: the fake returns `{ verified: false }` → 400, and `users` is empty.
  - `it("refuses another site's origin")` → 403, and the fake is not called.
  - `it("signs out")` → `sessions` empty, Set-Cookie `poiara_session=; …Max-Age=0`, then `/api/me` with the old cookie → `{user:null}`.
  - `it("slows down past 10 auth calls a minute")`: the 11th `login/options` from one IP at the same `now` → 429 `{error:"slow down"}`; at `now + 60_000` → 200.
  - `it("routes /api/auth and /api/me through the Worker")`: `worker.fetch` on `/api/me` with no cookie → 200 `{user:null}`.
- [ ] **Step 2: Run** `npx vitest run tests/worker/auth.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Install and implement.** Run `npm install @simplewebauthn/server@^13`, then write `auth.ts` with `generateRegistrationOptions`, `generateAuthenticationOptions` and the injected verifiers (defaulting to the library's). Use the library's `isoBase64URL` for key encoding. Wire `index.ts`: `pathname.startsWith("/api/auth/")` → `handleAuth`; `pathname === "/api/me"` → `handleMe`.
- [ ] **Step 4: Run** `npx vitest run tests/worker && npx tsc -p worker/tsconfig.json && npx wrangler deploy --dry-run -c worker/wrangler.jsonc --outdir .wrangler-dry`. Expected: PASS, no type errors, and the bundle builds with `@simplewebauthn/server`.
- [ ] **Step 5: Commit** `feat(worker): passkey sign-up, sign-in, sign-out and /api/me`.

### Task 4: The designs API

**Files:**
- Create: `worker/src/designs.ts`, `tests/worker/designs.test.ts`
- Modify: `worker/src/index.ts` (`/api/designs` and `/api/designs/:id`)

**Interfaces:**
- Consumes: `sessionUser`, `withCookies` (Task 2); `guardJson`, `originAllowed`; `ProjectDocSchema` from `src/model/project.ts`.
- Produces:
  - `DESIGN_MAX_BYTES = 262144`, `DESIGNS_PER_USER = 100`, `CONFLICT_SUFFIX = " (from another device)"`
  - `handleDesigns(req: Request, env: Env, now?: number): Promise<Response>`
  - Wire shapes (shared with Task 8):
    - `GET /api/designs` → `{ designs: { id: string; name: string; updatedAt: string }[] }`, newest first
    - `GET /api/designs/:id` → `{ id, name, doc: ProjectDoc, updatedAt }`
    - `PUT /api/designs/:id` with body `{ name: string; doc: ProjectDoc; baseUpdatedAt: string | null }` → `{ updatedAt: string; copy?: { id: string; name: string; updatedAt: string } }`
    - `DELETE /api/designs/:id` → `{ ok: true }`

**PUT rules (in this order):** session → origin and size via `guardJson(req, DESIGN_MAX_BYTES, env.ALLOWED_ORIGINS, "PUT")` → id pattern → body schema (`ProjectDocSchema`, name 1–80) → row lookup by id:
- Another user's row → 404.
- No row → insert (refuse at 100 rows for this user with 403).
- `row.updated_at === baseUpdatedAt` → update.
- Otherwise → insert a copy of the stored row with `crypto.randomUUID()` and name `row.name + CONFLICT_SUFFIX`, then update. Answer with `copy`.
- The new `updated_at` is `max(now, Date.parse(row.updated_at) + 1)` as ISO.

- [ ] **Step 1: Write the failing tests** (`tests/worker/designs.test.ts`), with `doc = newProject("a lamp")`:
  - `it("needs a session")`: list, get, put and delete without a cookie → 401 `{error:"sign in"}`; with an expired session → 401.
  - `it("saves, lists, reads and deletes your own design")`: PUT `d1` with base null → 200 `{updatedAt}`; list → `[{ id: "d1", name: "Lamp", updatedAt }]`; GET → `doc` equals `doc`; DELETE → `{ok:true}`; GET → 404.
  - `it("never shows or touches another account's design")`: B's GET, PUT (any base) and DELETE on A's `d1` → 404; A's row is unchanged (same `doc`, `name`, `updated_at`).
  - `it("keeps both copies when the account copy moved on")`: PUT base null → t1; PUT base t1 (name "Lamp", prompt "v2") → t2; PUT base t1 (prompt "v3") → 200 with `copy.name === "Lamp (from another device)"`. The list has 2 rows: `d1` holds "v3", and the copy holds "v2".
  - `it("makes every save later than the last")`: two PUTs at the same `now` → the second `updatedAt` > the first.
  - `it("validates the doc and the size")`: `doc: { hello: 1 }` → 400 `{error:"invalid"}`; name `""` or 81 characters → 400; id `"../x"` → 400; a body of 262145 bytes → 413; a body just under 262144 with a valid doc → 200.
  - `it("refuses a foreign origin")`: PUT and DELETE with Origin `https://evil.example` → 403.
  - `it("caps an account at 100 designs")`: the 101st new id → 403 `{error:"too many designs"}`; re-saving an existing id still → 200.
- [ ] **Step 2: Run** `npx vitest run tests/worker/designs.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `handleDesigns`** and route `pathname === "/api/designs" || pathname.startsWith("/api/designs/")` to it in `index.ts`. Append `sessionUser`'s `setCookie` to every authenticated answer.
- [ ] **Step 4: Run** `npx vitest run tests/worker`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(worker): owner-only designs that keep both copies on conflict`.

### Task 5: Delete account, waitlist link, DEPLOY.md

**Files:**
- Modify: `worker/src/auth.ts` (add `delete-account`), `worker/src/waitlist.ts`, `DEPLOY.md`
- Test: `tests/worker/accounts.test.ts` (new `describe` blocks), `tests/build/repo.test.ts` (one line)

**Interfaces:**
- Consumes: `sessionUser`, `clearSessionCookie` (Task 2); `handleAuth` (Task 3).
- Produces: `POST /api/auth/delete-account` → `{ok:true}` plus a cleared cookie, or 401 without a session. In order, it runs `UPDATE bots SET user_id = NULL WHERE user_id = ?`, `UPDATE waitlist SET user_id = NULL WHERE user_id = ?`, then deletes `designs`, `passkeys`, `sessions`, `auth_challenges` (by `user_id`) and `users`.

- [ ] **Step 1: Write the failing tests:**
  - `it("deletes the account and everything in it, and unlinks bots")`: seed user A (two passkeys, two sessions, three designs, a bots row and a waitlist row linked to A) and user B (one design, one bot). Delete as A → 200 and a cleared cookie. A has zero rows in `users`, `passkeys`, `sessions` and `designs`. A's bots and waitlist rows still exist with `user_id IS NULL`. B's rows are unchanged. A's old cookie → `/api/me` `{user:null}`, and login/verify with A's credential → 400 `{error:"unknown passkey"}`.
  - `it("needs a session to delete")` → 401 and nothing deleted.
  - `it("links a waitlist entry to the signed-in account")`: POST `/api/waitlist` with a session cookie → the row's `user_id` is the user. Signed out → `user_id` stays as it was (`NULL` for a new row; an existing link isn't cleared: `user_id = COALESCE(?7, user_id)`).
  - In `tests/build/repo.test.ts`: `expect(readFileSync("DEPLOY.md", "utf8")).toMatch(/passkeys? .*tied to the (site's )?host/i)`.
- [ ] **Step 2: Run** `npx vitest run tests/worker/accounts.test.ts tests/build/repo.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `DEPLOY.md`, add a "Sign-in (passkeys)" section:
  - Passkeys are tied to the host they were made on (`poiara.<subdomain>.workers.dev` today).
  - Moving to a custom domain means everyone creates a new passkey there. Their designs stay in each browser and upload on the next sign-in.
  - There are no secrets to set.
- [ ] **Step 4: Run** `npx vitest run tests/worker tests/build/repo.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(worker): delete my account; link waitlist entries; passkey host note`.

### Task 6: Several designs in the browser store

**Files:**
- Create: `src/model/designs.ts`, `tests/model/designs.test.ts`
- Modify: `src/model/store.ts`, `tests/model/store.test.ts`

**Interfaces:**
- Consumes: `ProjectDocSchema`, `newProject`, `ProjectDoc`.
- Produces (`src/model/designs.ts`, pure, no React):
  - `type LocalDesign = { id: string; name: string | null; doc: ProjectDoc; updatedAt: string; baseUpdatedAt: string | null; dirty: boolean }`. A null `name` means "use the prompt".
  - `type DesignsState = { designs: LocalDesign[]; openId: string }`, plus `DesignsStateSchema` (zod).
  - `displayName(d: LocalDesign): string`: `name`, else the prompt trimmed to 40 characters, else `"Untitled bot"`.
  - `fromLegacy(raw: string | null, id: string, now: string): DesignsState | null`. It reads zustand's `{ state: { project }, version }` shape and returns null when the value is absent or invalid.
  - `initialState(id: string, now: string, prompt?: string): DesignsState`
  - `updateOpen(s, doc: ProjectDoc, now: string): DesignsState` (sets `dirty`, `updatedAt`)
  - `addDesign(s, id: string, now: string, prompt?: string): DesignsState` (opens it)
  - `openDesign(s, id: string): DesignsState`
  - `renameDesign(s, id: string, name: string, now: string): DesignsState` (trimmed, 1–80; marks it dirty)
  - `removeDesign(s, id: string, newId: string, now: string): DesignsState`. If it removes the open design, the most recently updated other design opens; if none are left, a fresh one is created with `newId`.
  - `upsertDesigns(s, incoming: LocalDesign[], renamed?: Record<string, string>): DesignsState` (used by sync; `renamed` maps old id → new id, and `openId` follows)
- Produces (`src/model/store.ts`):
  - `STORAGE_KEY = "poiara.project.v1"` (legacy, kept), `DESIGNS_KEY = "poiara.designs.v1"`.
  - `useProject` state: `{ designs: LocalDesign[]; openId: string; project: ProjectDoc; set; replace; reset; newDesign(prompt?: string): string; open(id: string): void; rename(id: string, name: string): void; remove(id: string): void; apply(next: DesignsState): void }`
  - `project` always mirrors the open design's `doc`. `set`, `replace` and `reset` keep their signatures and go through `updateOpen`. `reset` clears the open design in place, as today.
  - Persist under `DESIGNS_KEY` with `partialize` to `{ designs, openId }`. When `DESIGNS_KEY` is absent, the initial state comes from `fromLegacy(localStorage.getItem(STORAGE_KEY), …)`, else `initialState`.
  - `exportProjectJson` and `importProjectJson` are unchanged.

- [ ] **Step 1: Write the failing tests** (`tests/model/designs.test.ts`):
  - `fromLegacy(JSON.stringify({ state: { project: newProject("keep me") }, version: 0 }), "a", T)` → one design, `openId: "a"`, `doc.prompt === "keep me"`, `baseUpdatedAt: null`, `dirty: true`.
  - `fromLegacy("{bad", …)`, `fromLegacy(JSON.stringify({ state: { project: { hello: 1 } } }), …)` and `fromLegacy(null, …)` → null.
  - `addDesign` then `openDesign` back → the right `doc` is open; `updateOpen` changes only the open design.
  - `removeDesign` of the open design opens the most recent other; removing the last one leaves exactly one fresh design with id `newId`.
  - `renameDesign(s, id, "  Desk lamp  ", T)` → `"Desk lamp"`; `""` and 81 characters → unchanged state.
  - `displayName` → the name; else the prompt's first 40 characters; else `"Untitled bot"`.
  - `upsertDesigns` with `renamed: { a: "b" }` while `a` is open → `openId === "b"`.
  - In `tests/model/store.test.ts`, keep the four existing tests and add `expect(DESIGNS_KEY).toBe("poiara.designs.v1")`.
- [ ] **Step 2: Run** `npx vitest run tests/model`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `designs.ts`, then rework `store.ts`** around it. Ids come from `crypto.randomUUID()`.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS. Every existing caller of `useProject` (`derive.ts`, steps, `GuidePlayer`, `useFirmware`) compiles unchanged.
- [ ] **Step 5: Commit** `feat(model): several designs per browser, migrating the saved project`.

### Task 7: "My bots" (signed out too)

**Files:**
- Create: `src/ui/MyBots.tsx`, `tests/e2e/designs.spec.ts`
- Modify: `src/ui/Studio.tsx` (header buttons; "New project" calls `newDesign()` with no confirm), `src/app/globals.css` (list and dialog styles)

**Interfaces:**
- Consumes: `useProject` (`designs`, `openId`, `newDesign`, `open`, `rename`, `remove`) and `displayName` (Task 6).
- Produces: `MyBots({ onClose }: { onClose: () => void })`, a `<dialog aria-labelledby>` with heading "My bots". One `listitem` per design shows `displayName`, "Open now" on the open one, and the buttons "Open", "Rename" (inline text field, Enter saves) and "Delete" (`confirm('Delete "<name>"? This can\'t be undone.')`). A "New" button sits at the top. Opening or creating a design calls `useUi.getState().setStep(0)` and `useModel.getState().set({ pieces: null, status: "idle" })`.

- [ ] **Step 1: Write the failing e2e tests** (`tests/e2e/designs.spec.ts`):
  - `test("an old saved project becomes the first of my bots")`: seed `poiara.project.v1` with `newProject("keep me")` as `landing.spec.ts` does; open `/make` → "Describe your gadget" has `"keep me"`; "My bots" lists one item, "keep me", marked "Open now".
  - `test("my bots keeps several designs, signed out")`: clear storage; describe "a lamp"; "New project" → the Describe field is empty; describe "a clock"; "My bots" → two items; Open "a lamp" → the field shows "a lamp"; Rename it "Desk lamp" → the list shows "Desk lamp"; reload → still two items and "Desk lamp" is open; Delete "a clock" (accept the dialog) → one item.
  - `test("signed out, the app sends no designs to the server")`: listen to `page.on("request")` through the second test's flow → no request URL contains `/api/designs`.
- [ ] **Step 2: Run** `npx playwright test tests/e2e/designs.spec.ts`. Expected: FAIL, no "My bots" button.
- [ ] **Step 3: Implement `MyBots` and the header changes.**
- [ ] **Step 4: Run** `npx playwright test`. Expected: PASS, including the unchanged `flow`, `guide`, `acceptance` and `landing` specs.
- [ ] **Step 5: Commit** `feat(ui): My bots — new, open, rename and delete designs`.

### Task 8: Account API client and sync

**Files:**
- Create: `src/account/api.ts`, `src/account/sync.ts`, `tests/account/sync.test.ts`

**Interfaces:**
- Consumes: Task 4's wire shapes; `LocalDesign`, `DesignsState`, `upsertDesigns`, `displayName` (Task 6).
- Produces:
  - `src/account/api.ts`:
    - `type Me = { id: string; passkeys: number }`
    - `class SignedOutError extends Error {}` (thrown on 401)
    - `getMe(): Promise<Me | null>` (network failure → null)
    - `logout(): Promise<void>`, `deleteAccount(): Promise<void>`
    - `designsApi: DesignsApi`, where `type DesignsApi = { list(): Promise<RemoteMeta[]>; get(id: string): Promise<RemoteDesign>; put(id: string, body: { name: string; doc: ProjectDoc; baseUpdatedAt: string | null }): Promise<PutResult>; remove(id: string): Promise<void> }`
    - `type RemoteMeta = { id: string; name: string; updatedAt: string }`, `type RemoteDesign = RemoteMeta & { doc: ProjectDoc }`, `type PutResult = { updatedAt: string; copy?: RemoteMeta } | { notFound: true }`
  - `src/account/sync.ts`:
    - `syncAll(s: DesignsState, api: DesignsApi, newId: () => string): Promise<DesignsState>`, for sign-in and page load while signed in:
      1. List the account.
      2. For each local design not on the account: `put` with `baseUpdatedAt: null`. If that gives `notFound` (the id belongs to another account), re-id with `newId()` and put again.
      3. For each local design on the account: if it is `dirty`, `saveOne`. If not, and the remote `updatedAt` differs from its `baseUpdatedAt`, take the remote copy.
      4. Add every remote design that isn't local.
      5. Keep `openId`, following any re-id.
    - `saveOne(d: LocalDesign, api: DesignsApi, newId: () => string): Promise<{ saved: LocalDesign; renamedFrom?: string; extra?: LocalDesign }>`: puts `displayName(d)`, `doc` and `baseUpdatedAt`. On success the copy gets `baseUpdatedAt = updatedAt` and `dirty = false`. On `copy` it fetches that design as `extra`. On `notFound` it re-ids.
    - `freshen(d: LocalDesign, api: DesignsApi): Promise<LocalDesign>`, run when a design is opened while signed in: if it isn't `dirty` and the remote is newer than `baseUpdatedAt`, take the remote.

- [ ] **Step 1: Write the failing tests** (`tests/account/sync.test.ts`), using an in-memory `fakeApi(rows, owner)` that applies Task 4's PUT rules (foreign ids → `notFound`, a stale base → `copy`):
  - `it("uploads local designs as extras and downloads the account's")`: local `[a, b]`, remote `[c]` → the result has a, b and c; a and b have `dirty: false` and a set `baseUpdatedAt`; `openId` is unchanged; the fake saw two PUTs with `baseUpdatedAt: null`.
  - `it("never overwrites the account on sign-in")`: local `a` with `baseUpdatedAt: null`, while the remote has no `a` but has `x` → remote `x` is unchanged and `put` was never called for `x`.
  - `it("gives designs from another account new ids")`: a local `a` owned remotely by someone else → PUT gives `notFound`, it is re-uploaded as `newId()`, `openId` follows if `a` was open, and the other owner's `a` is unchanged.
  - `it("takes the account copy when this browser has no edits")`: local `a` not dirty with base t1, remote t2 → the local doc becomes the remote doc and base becomes t2.
  - `it("keeps both when both changed")`: local `a` dirty with base t1, remote t2 → the result has `a` (the local doc, saved) plus `"<name> (from another device)"` holding the remote t2 doc.
  - `it("leaves local designs alone when the session has ended")`: `api.list` throws `SignedOutError` → `syncAll` rethrows it, and the input state object is unchanged (the caller shows "Sign in").
  - `it("freshen takes a newer account copy on open")`.
- [ ] **Step 2: Run** `npx vitest run tests/account`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `api.ts`** (`fetch` with `credentials: "same-origin"` and a JSON content type; 401 → `SignedOutError`; a 404 on PUT → `{ notFound: true }`) **and `sync.ts`.**
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(account): design sync that uploads extras and keeps both on conflict`.

### Task 9: Sign-in, account panel and live sync in /make

**Files:**
- Create: `src/account/passkey.ts`, `src/account/useAccount.ts`, `src/account/useAccountSync.ts`, `src/account/AccountButton.tsx`, `src/account/AccountPanel.tsx`, `tests/e2e/webauthn.ts`, `tests/e2e/account.spec.ts`
- Modify: `src/ui/Studio.tsx` (header: sync status, `AccountButton`; call `useAccountSync()`), `src/ui/MyBots.tsx` (Delete also calls `designsApi.remove` when signed in; Open calls `freshen`), `src/app/globals.css`, `package.json` (`@simplewebauthn/browser`)

**Interfaces:**
- Consumes: `api.ts` and `sync.ts` (Task 8); `useProject` (Task 6); the routes from Tasks 3–5.
- Produces:
  - `passkey.ts`:
    - `createPasskey(): Promise<Me>`, `signInWithPasskey(): Promise<Me>`, `addPasskey(): Promise<Me>`. Each POSTs options, calls `startRegistration({ optionsJSON })` or `startAuthentication({ optionsJSON })`, then POSTs verify.
    - `class PasskeyError extends Error { kind: "cancelled" | "unknown" | "failed" }`. A `NotAllowedError` or `AbortError` → `"cancelled"`; 400 `unknown passkey` → `"unknown"`.
  - `useAccount` (zustand, not persisted): `{ status: "checking" | "signedOut" | "signedIn"; me: Me | null; sync: "idle" | "saving" | "saved" | "offline"; refresh(): Promise<void>; signedIn(me: Me): Promise<void> /* runs syncAll */; signOut(): Promise<void>; deleteAccount(): Promise<void> }`. A `SignedOutError` anywhere → `status: "signedOut"`, with local designs kept.
  - `useAccountSync()`: on mount, `refresh()`; while signed in, subscribe to `useProject`, and 1500 ms after the open design becomes dirty, run `saveOne` and `apply` the result (`extra` joins the list).
  - `AccountButton`: "Sign in" opens the sign-in dialog; "Account" opens `AccountPanel`.
  - `AccountPanel`: the passkey count, the one-passkey warning when `me.passkeys === 1`, and the three buttons. "Delete my account" uses the exact confirm copy, then `deleteAccount()`.
  - `tests/e2e/webauthn.ts`: `addAuthenticator(page): Promise<{ cdp: CDPSession; id: string }>` (CDP `WebAuthn.enable` then `WebAuthn.addVirtualAuthenticator` with `{ protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }`), `credentials(a)`, `copyCredentials(from, to)` (`WebAuthn.getCredentials` → `WebAuthn.addCredential`), `removeAuthenticator(a)`.

- [ ] **Step 1: Write the failing e2e tests** (`tests/e2e/account.spec.ts`):
  - `test("a design follows a passkey to another computer")`: context A with an authenticator → `/make`, clear storage, describe "a lamp that nods" → "Sign in" → "Create a passkey" → the header shows "Account" and `sync-status` reaches "Saved to your account". Context B is a new `browser.newContext()` with a fresh authenticator, plus `copyCredentials(A, B)` → `/make` → "Sign in" → "Sign in with a passkey" → "My bots" lists "a lamp that nods". Opening it shows that prompt.
  - `test("signing in keeps this browser's designs and uploads them as extras")`: B already has a local "a clock" before signing in → after sign-in, "My bots" lists both, and "a clock" stays open.
  - `test("one passkey shows the warning until a second is added")`: after creating an account, the "Account" panel shows the warning text. `removeAuthenticator`, then `addAuthenticator` (a new device), then "Add another passkey" → the warning is gone and the panel says 2 passkeys.
  - `test("a closed passkey prompt changes nothing")`: `page.addInitScript` replaces `navigator.credentials.create` with one that rejects `new DOMException("closed", "NotAllowedError")`. Then "Sign in" → "Create a passkey" → the dialog shows "The passkey prompt was closed. Nothing changed.", the header still says "Sign in", and `request.get("/api/me")` → `{user:null}`.
  - `test("an unknown passkey is explained")`: create an account in context A, `copyCredentials(A, B)`, then "Delete my account" in A. In B: "Sign in" → "Sign in with a passkey" → "That passkey isn't linked to a Poiara account. Create a passkey instead."
  - `test("sign out and delete my account")`: "Sign out" → "Sign in" is back, and "My bots" still lists the designs. Sign in again, then "Delete my account" (accept) → "Sign in" is back; `request.get("/api/me")` from that context → `{user:null}`; the designs are still in "My bots".
  - `test("an ended session falls back to signed out")`: after sign-in, clear the context's cookies and reload → "Sign in" shows, the local designs remain, and no error alert appears.
- [ ] **Step 2: Run** `npx playwright test tests/e2e/account.spec.ts`. Expected: FAIL, no "Sign in" button.
- [ ] **Step 3: Install and implement.** Run `npm install @simplewebauthn/browser@^13`, then build the modules above. The sign-in dialog and account panel reuse `<dialog>` like `MyBots`. Errors render in a `role="alert"` inside the dialog.
- [ ] **Step 4: Run** `npx playwright test && npx vitest run`. Expected: PASS. Then `npm run build && E2E_STATIC=1 npx playwright test`. Expected: PASS on the static build at `localhost:3124`.
- [ ] **Step 5: Commit** `feat(ui): passkey sign-in, account panel and design sync in /make`.

### Task 10: Link installed bots to the account (after B+C merges)

**Precondition:** `feat/pod-voice` is merged into `main`. Run `git rebase main` and confirm that `worker/migrations/0004_*.sql` creates `bots` and that `worker/src/bots.ts` exists with `POST /api/bots` returning `{ id, key }`.

**Files:**
- Modify: `worker/src/bots.ts` (track C's)
- Test: `tests/worker/accounts.test.ts` (new `describe("bots")`)

**Interfaces:**
- Consumes: `sessionUser` (Task 2); C's handler for `POST /api/bots` and its test deps (whatever `bots.ts` exports; use its existing signature).
- Produces: the `bots` row's `user_id` is set from the session at creation. The response shape `{ id, key }` is unchanged.

- [ ] **Step 1: Write the failing tests:**
  - `it("links a new bot to the signed-in account")`: POST `/api/bots` with a `signIn` cookie → 200 `{ id, key }`, and `SELECT user_id FROM bots WHERE id = ?` is the user. The response carries the session's refresh cookie when due.
  - `it("leaves a signed-out bot anonymous")` → `user_id IS NULL`, and C's per-visitor limit still applies.
  - `it("a forged session cookie doesn't block install")` → 200, with `user_id IS NULL`.
- [ ] **Step 2: Run** `npx vitest run tests/worker/accounts.test.ts`. Expected: FAIL on the first test (`user_id` is null).
- [ ] **Step 3: Implement** in `bots.ts`: `const s = await sessionUser(req, env.DB, now)`, bind `s?.userId ?? null` into the insert, and `withCookies(res, s?.setCookie)`.
- [ ] **Step 4: Run** `npx vitest run && npx playwright test && npm run build && E2E_STATIC=1 npx playwright test`. Expected: PASS across all of tracks A, B+C and D.
- [ ] **Step 5: Commit** `feat(worker): link newly installed bots to the signed-in account`.

---

**Not in this plan:**
- Reading a reinstalled bot's existing link: a reinstall keeps its `bots` row, so the link stays (§5.3).
- Listing bots in the account panel. The spec asks only that bots be "saved to the account" (linked); a "Your bots" view is later.
- Moving passkeys to a custom domain (DEPLOY.md explains re-registering).
