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
- Unsupported wording is keyword based when Claude is not reachable. See "Still true after the round" below.

## Open: needs hardware, real users or the owner

- Whether Claude classifies vague and unsupported requests well: needs a live key and real prompts.
- Whether beginners find the questions clear: needs first-time users.
- Owner: the budget bands ($40, $60, $80, $120), and decision 7 (the gate).

## Checks at the first hand-off

The machine was shared with nine other streams (load average 50 to 180), so slow tests timed out.

| Check | Result |
|---|---|
| Ownership | clean |
| Type checks (app, Worker) | clean |
| Lint outside `worker/.wrangler` | 18 errors, 14 warnings: the baseline |
| Unit tests | 1394 passed, 3 failed, 12 skipped; 2 more files hit a hook timeout. All timeouts or speed limits. Each passed when run alone; the "buzzer" CAD and "no drift" tests needed a second try |
| Browser tests | 117 passed, 3 failed. "An unknown passkey" and "Shape gives the real height" passed alone |

The third browser failure, `landing.spec.ts` "the 3D stops drawing while the story is scrolled out of view", is an existing flake: it expects drawing to stop within a fixed 400 ms and sees one more frame. In fresh copies it failed 1 of 8 on the foundation commit and 1 of 8 on this branch. In this worktree it failed more often (6 of 14 in repeated runs); the likely cause is the larger dev cache, which was not confirmed.

## Review round

New test files: `R` = `tests/v1/c/reviewRound.test.ts`, `W` = `tests/v1/c/reading.test.ts`. E now has nine tests.

| Finding | Fix | Tests |
|---|---|---|
| I1 Undo, then "Change them" | A saved card keeps its sentence, body, choice, behaviours and what is left out, and reopens from them while the design has no parts | R "Undo, then Change them" (four); U "after Undo, Change them brings the whole card back…"; E "after an Undo…" (with a reload) |
| I2 vague sentence after Undo | A design with no parts starts over with the next description. Only an answer to something Claude just said goes on as chat. The rules also read the clarify table on an empty design | R "a new sentence after an Undo starts the bot again" (four); W "the rules answer the same way on an empty design"; E "after an Undo…" |
| I3 questions and greetings | `src/intake/message.ts` tells a question, a greeting and a request apart. Claude answers a question. Without Claude, and for a greeting, the chat says what Poiara can build and offers the alternatives. Nothing is quoted, named or mapped. "Can you build me a lamp?" is read as "a lamp" | W "a question or a greeting is not a request"; R "a question or greeting as the first message"; E "a question first is answered…" |
| I4 supported things listed as left out | What follows "remind me to/of …" is reminder content until a new request starts. "Who …" about a person, looks, and words about a topic are not listed | W "supported requests are never listed as left out" |
| I5 unsupported things not listed | The thing beside a topic word is listed ("a morning coffee maker"), and so is a timer beside a clock. An ambiguous sentence with other words in it asks `/api/map` for the left-out list only. The chat names what can't be built before it asks which is closest | W "what can't be built is always listed"; R "an ambiguous sentence with something else in it" |
| M1 first unchanged save | Writes nothing. The card then says "Nothing to change." | R "saving a card nobody changed…"; S "nothing, on a design whose card was never saved before either"; U "saved with nothing changed says so…" |
| M2 near-identical choices | The texts now say that both show the time and remind, and that the second adds the face. No new choice | text only |
| M3 long card | "All optional", and the button row stays in view | U "says that every question is optional"; E "the card and the dialog fit…" |
| M4 parts added during the wait | The message is treated as chat about that design | R "parts added while the first message is read…" |
| M5 "without sound" | What is said not to be wanted is not added | W "what is said not to be wanted…" |
| M6 "$500 rent" | Not a budget inside a reminder | W "an amount inside a reminder is not a budget" |
| M7 "You said there is none" | Now "Without it, that won't work." | S "does not say the person has no Wi-Fi…" |
| M8 budget wording | "What you still need costs about …" | S "over budget…" |

Two tests of this stream changed what they expect: S "the first confirmation is stored…" asserted the M1 behaviour and was replaced, and the exact texts of M7 and M8 were updated.

### Still true after the round

- `c-01.md` still needs an answer. Questions, greetings and words that ask for nothing no longer become names.
- Without Claude the left-out list comes from word lists, so unusual wording can still be missed or listed by mistake. After "remind me to …", a later "and play music" is read as part of the reminder. In a clause that names a feature, other nouns are not checked: "a white noise machine" reads as the alarm sound.
- `checkpoint()`'s answer is still not checked. The stub returns null, so a null can't yet mean "failed".
- My Workshop opening on top of the Requirements dialog is still untested.

### Checks after the round

Load average 45 to 85.

| Check | Result |
|---|---|
| Ownership | clean |
| Type checks (app, Worker) | clean |
| Lint outside `worker/.wrangler` | 18 errors, 14 warnings: the baseline |
| Unit tests | 1533 passed, 2 failed, 1 skipped. "no drift" for the Pod timed out at 60 s and passed alone. The 50 ms speed test measured 52 ms, then 75 ms alone, then passed alone on a third run |
| Browser tests | 121 passed, 1 failed: `account.spec.ts` "a session that ends while editing falls back to signed out" |

The browser failure is not from this branch. It passes alone (once, then 6 of 6). With the whole file run twice over, it failed 2 of 2 on this round's source, on the source before this round, and on the unchanged foundation source. In a second such run on this round's source it passed 2 of 2, slowly (47 and 56 s).

In that second run, "signing in keeps this browser's designs…" also failed, 2 of 2, at its 2-minute limit. It takes 1.2 to 1.9 minutes on every version here, and passed in the full run.
