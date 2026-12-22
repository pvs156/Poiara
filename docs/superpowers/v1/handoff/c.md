# Stream C handoff: item 3, guided requirements intake

A vague or unbuildable first message now opens a requirements card in the chat instead of picking parts. A clear one still builds at once, and offers the card in one line.

## Behaviours and the tests that prove them

Files: `I` = `tests/v1/c/intent.test.ts`, `S` = `tests/v1/c/summary.test.ts`, `M` = `tests/v1/c/firstMessage.test.ts`, `U` = `tests/v1/c/card.test.tsx`, `E` = `tests/e2e/v1/c.spec.ts`.

| # | Behaviour | Tests |
|---|---|---|
| 1 | `readIntent` | I "the acceptance sentences", I "answers already in the sentence", I "the mapper" |
| 2 | Clarify table before any AI guess | I "every choice is built only from real features, and none promises a timer"; I "runs before any AI guess: a map that guessed features does not hide the ambiguity"; I "a timer asked for beside a clock is left out by name, and never counts as the clock" |
| 3 | The gate | M "the gate" (all six); E '"Help me focus" offers choices…'. Name: see Gaps |
| 4 | Nothing supported | M '"A plant pot that waters itself"…'; U "unsupported: the explanation, three alternatives, and Describe it differently…"; E '"A plant pot that waters itself" is explained…' |
| 5 | Choice chips feed the summary | U "ambiguous: at least two choices…"; S "a picked choice becomes must and nice, with what it depends on" |
| 6 | Questions, with Skip stored | S "cover the seven topics, each with choices"; S "what the sentence said counts as answered; the rest stays open; a skip is an answer"; U "Skip is stored as an answer and not asked again…"; U "tools takes several answers, then closes on Done…" |
| 7 | Editable summary and conflicts | S "honest conflicts" (all); S "a behaviour another one needs stays, and says what needs it"; U "asks only what the sentence didn't say, and shows the no-Wi-Fi conflict"; U "a card with nothing left in it can't choose parts" |
| 8 | Choose parts | M "Choose parts applies the body and the features…"; M "a changed behaviour on a design with parts takes a checkpoint first…"; M "a built design is asked first…"; M "a refused change says why and saves nothing"; U "a refusal is shown on the card, and the card stays" |
| 9 | After an ungated message | M '"A clock that plays my Spotify"…'; M "stores Claude's unsupported list even when the reply changes nothing…"; M "a design that already has parts is never asked…"; M "later messages never add a card"; U "shows once the design has parts, and not after they are undone" |
| 10 | Requirements button, My Workshop link | U "reopens the summary with the stored answers…"; U "owning parts links to My Workshop, only when there is one"; E "Requirements in Adjust…" |
| 11 | Saving again changes only what changed | S "what saving changes" (all); M "after hand edits, saving unchanged answers changes nothing at all"; M "changed answers alone don't bump rev…"; E "Requirements in Adjust…" |
| 12 | A half-answered card survives a reload | M "a half-answered card is still there after a reload"; S "survives JSON, and a broken one is refused"; U "a broken stored card shows nothing…"; E '"Help me focus"…' |

## "Software must prove"

| Statement | Test |
|---|---|
| "Help me focus" | M, U and E, as in rows 3 and 5 |
| "A plant pot that waters itself" | M, U and E, as in row 4 |
| "A clock that plays my Spotify" | M and E '"A clock that plays my Spotify" builds the clock…' |
| "A clock for under $40, no Wi-Fi at my desk" | U "asks only what the sentence didn't say…"; M "stores what the sentence already answers…"; E "a stated budget and no Wi-Fi…" (with $5, so the budget conflict shows whatever the catalogue costs) |
| Width and colour edit, then unchanged save | M "after hand edits, saving unchanged answers changes nothing at all"; E "Requirements in Adjust…" |
| `intake`-only patch; bad stored `intake` | M "an intake-only patch does not bump rev"; M "a bad stored intake is dropped and the design still loads" |
| Three starters build at once | M "builds at once: …" (three) |
| `src/intake` imports no store and no UI | `tests/v1/foundation` purity test |

## Gaps

- **Name on an unsupported first message.** The spec says save none; existing browser tests require it. Built as described in `docs/superpowers/v1/requests/c-01.md`, which needs an answer.
- **Not seen with real data from other streams.** `checkpoint`, `partSpec`, `TEMPLATES` and the workshop slot are stubs on this branch. The soldering conflict, the template features behind the alternatives, the checkpoint and the My Workshop link were tested with injected stand-ins. In the running app here the soldering conflict and the link never show.

## For the integrator

- My Workshop opens from inside the Requirements dialog. Check the two dialogs together once stream-owned content fills the slot.
- An unclear first sentence waits for `/api/map` (at most 8 s) and then for `/api/chat`. A sentence the rules understand whole doesn't wait for the map before it asks for a reply.
- The chat's Undo also restores `unsupported`. It keeps the answers, so nothing is asked twice.
- Unsupported wording is keyword based when Claude is not reachable. "A study lamp" is read as "study" and the lamp isn't listed; loosely worded "with …" phrases may be listed as left out.

## Open: needs hardware, real users or the owner

- Whether Claude classifies vague and unsupported requests well: needs a live key and real prompts.
- Whether beginners find the questions clear: needs first-time users.
- Owner: the budget bands ($40, $60, $80, $120), and decision 7 (the gate).

## Checks at hand-off

The machine was shared with nine other streams (load average 50 to 180), so slow tests timed out.

| Check | Result |
|---|---|
| Ownership | clean |
| Type checks (app, Worker) | clean |
| Lint outside `worker/.wrangler` | 18 errors, 14 warnings: the baseline |
| Unit tests | 1394 passed, 3 failed, 12 skipped; 2 more files hit a hook timeout. All timeouts or speed limits. Each passed when run alone; the "buzzer" CAD and "no drift" tests needed a second try |
| Browser tests | 117 passed, 3 failed. "An unknown passkey" and "Shape gives the real height" passed alone |

The third browser failure, `landing.spec.ts` "the 3D stops drawing while the story is scrolled out of view", is an existing flake: it expects drawing to stop within a fixed 400 ms and sees one more frame. In fresh copies it failed 1 of 8 on the foundation commit and 1 of 8 on this branch. In this worktree it failed more often (6 of 14 in repeated runs); the likely cause is the larger dev cache, which was not confirmed.
