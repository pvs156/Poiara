# Chat workspace for /make — design

Date: 2026-12-20. Status: draft for owner approval.
Branch: `feat/chat-workspace`, cut from `feat/big-screen` (the screen work is still being tested locally and isn't on main yet).

## Intent

Today `/make` is a seven-step wizard (Describe → Features → Parts → Shape → Wire → Code → Export). The 3D bot only shows from the Shape step on, and the only AI is one call that turns the first sentence into a feature list. The owner compared it with chat-and-build tools (a chat panel on one side, the live build on the other) and found ours "looks even worse".

The goal: once someone starts making a bot, `/make` becomes a **workspace**. A chat panel sits on the left and the live bot sits on the right. People build by talking ("make it a Retro TV", "add a speaker", "wider") and ask questions in the same place ("what does the servo do?", "how do I wire the screen?").

**Success:** someone types one sentence, sees a bot right away, refines it by chatting or by hand, and exports, without ever having to find a "Next" button.

## Goals

1. A two-pane workspace: chat on the left, the bot on the right, on every desktop screen of `/make`.
2. The chat does both jobs the owner asked for:
   - **change** the design;
   - **answer questions** about this bot and how to build it.
3. Every change the chat makes is visible and undoable.
4. Everything the chat can do can also be done by hand, so the page works without AI.
5. The old seven steps become tabs on the right. Nothing they do today is lost.

## Non-goals

- A template gallery (the reference has a Templates tab). The three example sentences we already have become starter chips; a gallery is a later round.
- Syncing chat history to the account. Chat history stays in this browser only.
- Voice input in the chat box.
- Changing the build guide itself. It keeps its own full-screen mode, opened from the workspace.
- Changing the landing page.

## Anti-goals (failure even if it works)

- The chat silently changes the design. Every change must be announced and undoable.
- The page is useless without a Claude key or past the daily limit.
- The chat can be talked into writing anything outside the allowed edits: a prompt-injected "set firmware to …" must be impossible by construction.
- The chat changes a **built** design's screen or parts without the person asking. The built-bot rules from the screen work still hold.
- It looks like a copy of another product. We take the pattern (chat + live canvas), never another product's branding, art or wording. Poiara's own colours, type and tone stay.

## Constraints

- Static Next.js export plus the Cloudflare Worker. No new servers.
- The Claude key lives only in the Worker (`ANTHROPIC_API_KEY` secret). It isn't set on the live site today, so the no-key path is the one people see first.
- Same guards as `/api/map`: origin check, body-size cap, per-visitor rate limit, site-wide daily cap. Past a limit, the rules take over.
- Accessibility at least as good as today: keyboard reachable, labelled controls, announced chat updates (`aria-live`).
- Existing e2e flows (export, guide, install, passkeys, upgrade notice) must keep working, rewritten for tabs where needed.

## Approaches considered

- **A. Chat workspace with tabs — chosen by the owner.**
  - Chat on the left; tabs on the right for Bot, Parts, Wiring, Code and Export.
  - The chat edits the design through a fixed set of safe edits, and answers questions.
  - The manual controls stay.
  - Cost: the largest build, a new Worker endpoint, and it needs the Claude key on the live site to shine.
- **B. Keep the wizard and add a chat drawer.** The cheapest, but the page still feels like a form, which is the complaint.
- **C. Chat only, with no tabs or sliders.** The cleanest look, but with no key, or past the limit, the page is close to unusable.

## The design

### Layout (desktop, ≥ 900 px wide)

```
┌ header: Poiara · design name ▾ · My bots · Build guide · Sign in ─────────┐
├─ Chat (≈ 380 px, collapsible) ─┬─ [Bot] [Parts] [Wiring] [Code] [Export] ─┤
│ poiara: Tell me what your bot  │                                          │
│   should do.                   │            live 3D bot                   │
│   (3 starter chips)            │                                          │
│ you: a desk bot that reads my  │                                          │
│   reminders aloud              │   ┌ Adjust ▸ ─────────────────────────┐  │
│ poiara: Made a Pod with clock, │   │ Body: Rounded cube | Retro TV | Pod│  │
│   reminders and a speaker.     │   │ Features ☑…  Sliders…  Colour      │  │
│   ✓ 3 changes  [Undo]          │   └───────────────────────────────────┘  │
│                                │   fit warnings, if any                   │
│ [ Ask or change something… ↑ ] │                          [Export ▸]       │
└────────────────────────────────┴──────────────────────────────────────────┘
```

- **Before the first message**, the right side shows a friendly empty state: the default body in 3D, greyed out, with "Describe your bot on the left to start". There are no tabs yet.
- **After the first message** (chat or a starter chip), the design exists and the tabs appear.
- **Tabs** (the old steps, reused as panels):
  - **Bot:** the 3D viewer and camera buttons. An **Adjust** drawer holds what the Features and Shape steps do today: body picker, feature checkboxes, sliders, colour. Fit warnings show here.
  - **Parts:** today's Parts step, including the 2.4-inch upgrade notice.
  - **Wiring:** today's Wire step.
  - **Code:** today's Code step.
  - **Export:** today's Export step, plus "Start the build guide". If something blocks export (fit issues, no parts), Export lists it with a link to the tab that fixes it. This replaces the wizard's `canLeave` gating.
- **The chat panel** collapses to a slim rail with an icon, so the bot can take the whole width. Collapsed or open is remembered.
- **Narrow screens (< 900 px):** two top tabs, **Chat** and **Bot**. The Bot side keeps its own sub-tabs. When the chat makes a change, a small "See it" button switches to the Bot side.

### The chat

**Message kinds.** Messages are shown as plain bubbles, with no avatars or names, in Poiara's warm palette:
- **The person's messages.**
- **Poiara's replies:** short, plain sentences.
- **Change notes:** a compact line under a reply, for example "✓ Body → Retro TV · ✓ added Speaker · width 84 → 92". It has an **Undo** button that restores the design exactly as it was before that reply. Undo applies to that reply's changes as one step, and only while nothing newer has changed the design. After that it shows "Undo isn't available after later changes."
- **System notes:** "Working offline — I understand simple commands like *add a speaker* or *make it wider*."

**What the chat can change**, the only edits there are:

| Edit | Effect | Guard |
|---|---|---|
| `set_features(add[], remove[])` | Turns features on/off by id | Ids must be catalog features. Dependencies are added. Features the body can't do are dropped and named in the reply. |
| `set_body(styleId)` | Switches Classic / Retro TV / Pod | Same as picking a body by hand today (`applyStyle`). |
| `set_size(param, value)` | width, depth, height, headHeight, neckGap, cornerRadius, faceScale | Clamped to the slider's min (from `minimums`) and max. The reply states the clamped value. |
| `set_color(hex)` | Body colour | Must be a valid `#rrggbb`. |
| `rename(name)` | Design name | 1–60 characters. |

- All edits go through the same functions the manual controls use (`applyFeatures`, `applyStyle`, the shell setter). Chat and hand edits can't diverge.
- **Built designs:** if the open design counts as built (the `isBuilt` rule from the screen work), any edit that would change parts or the body first shows a confirm in the chat: "This bot is already built. Changing this swaps parts you've already wired. Go ahead?" It is applied only on Yes.

**What the chat answers.** Questions about this bot and about building it: what a part does, why a pin, how to wire or print or install, what a fit warning means. Each request includes a compact summary of the design:
- body and sizes;
- features;
- parts with names;
- pin map;
- fit issues;
- guide progress;
- whether it's built.

Off-topic questions get a short, polite "I can only help with your Poiara bot." The chat never claims to have done something it didn't do. Change notes come only from edits that were actually applied.

### Server: `POST /api/chat` (Worker)

- **Request:**
  - the last 12 messages, text only, each cut to 2,000 characters;
  - the design summary, built on the client from the open design (max 8 KB).
- **Response:** `{ reply: string, edits: Edit[], source: "claude" | "rules" }`. Always 200, like `/api/map`.
- **With the key and within limits:** one Claude call with the five edit tools defined as tools, and the design summary in the system prompt. Tool inputs are validated server-side with zod against the same catalog ids and ranges; invalid edits are dropped and mentioned in the reply. Use the same model and call style as `mapWithClaude` in `src/ai/mapPrompt.ts`.
- **Without the key, or past a limit:** the **rules** (below), so the page always works.
- **Limits:** a per-visitor limit of 30 messages per 10 minutes, and a site-wide daily cap of 3,000 Claude chat calls. Both use the existing `rate.ts` counters, under their own keys (`chat:…`).
- **Nothing is stored server-side.** No chat logging.

### Rules (no-key fallback), runs client-side and in the Worker

- **Changes it understands:**
  - "add / remove / no / without \<feature words\>", using the same feature word list `mapPromptRules` uses;
  - "make it / switch to \<Classic | rounded cube | Retro TV | Pod\>";
  - "wider / narrower / taller / shorter / deeper / bigger / smaller", in steps of 5 mm (bigger/smaller scale width, depth and height together);
  - "\<colour name\>", from a short named-colour list;
  - "call it \<name\>".
- **The first message** goes through today's `mapPromptRules`: it picks the features and body, as Describe does now.
- **Anything else:** "I can't answer questions while I'm offline. The Wiring, Code and Build guide tabs explain each step." plus links to those tabs.

### State

- The open design stays where it is today (`useProject`).
- **Chat history:**
  - a small new store, kept per design id in localStorage under its own key;
  - the last 50 messages;
  - not synced to the account;
  - deleted with the design.
- **Undo snapshots:** kept in memory only, for the current session.
- `useUi.step` is replaced by `tab: "bot" | "parts" | "wiring" | "code" | "export"`. `mode: "design" | "guide"` stays.

### Visual style

Poiara's existing tokens: cream background, coral accent, the current type scale and radii. No new brand. The chat panel uses the surface colour with a 1 px divider. The composer is pinned to the bottom, with a send button, Enter to send and Shift+Enter for a new line. The tabs use the current pill/segmented style.

## Calls made after the builder check (designer's calls)

1. **Empty state and the first message.**
   - The empty state shows only when the open design has no parts **and** no chat history.
   - On a design that already has parts (a saved design, or one opened from My bots), the workspace opens straight onto the tabs. Its chat starts with one system note: "This is *\<name\>*. Ask me to change it or ask about it."
   - The first message on such a design is an ordinary edit request, never a rebuild from scratch. `mapPromptRules` and the first-message path apply only to an empty design.
   - Starter chips show only in the empty state.
2. **Confirm on built designs.**
   - `set_features`, `set_body` and `set_size` ask first: a size change on a built bot means reprinting.
   - `set_color` and `rename` go straight through.
   - The **client** does the gating, because the Worker only sees `built: true`. The Worker returns proposed edits, and the client shows the confirm before applying them. Tool descriptions tell Claude that edits to a built bot will be confirmed by the person.
   - Undo after a confirmed change works the same as any other change.
3. **What Undo restores, and when.**
   - A snapshot holds `name`, `prompt`, `features`, `parts`, `pins`, `shell` and `firmware`, taken just before a reply's edits are applied.
   - Any later change to the design invalidates that Undo: another chat reply, a slider, a checkbox, a body pick. A guide tick doesn't count.
   - Detect this with a change counter in the design store, bumped on every design `set`.
   - After a reload the snapshots are gone. Saved change notes then show "Undo isn't available after later changes." in place of the button.

## Owner decisions to confirm

1. **The Claude key** must be set on the Worker for the chat to answer questions and understand free-form requests (`npx wrangler secret put ANTHROPIC_API_KEY -c worker/wrangler.jsonc`). Each message costs a Claude call; the daily cap above bounds it.
2. **Model:** the same as `/api/map` today (`claude-opus-5-5`). The owner can choose a cheaper model later; that's a one-line change.

## Left to the builder

- Exact component split. Reuse the step components as tab panels rather than rewriting them.
- The empty-state art and wording.
- Exact breakpoints and panel width, within the ranges above.
- Animation on change notes and tab switches. Subtle, and respecting `prefers-reduced-motion`.
- How e2e tests move from wizard clicks to tabs and chat, provided every current flow is still covered.
