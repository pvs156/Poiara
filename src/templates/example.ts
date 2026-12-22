/** The landing page's example: what the app makes of one sentence, down to its scheduled message. Pure. */
import { applyEdits } from "@/chat/edits";
import { restyle } from "@/derive/design";
import { newProject, type ProjectDoc } from "@/model/project";

export const EXAMPLE_ID = "silent-stretch-tv";
export const EXAMPLE_SENTENCE = "Make a silent retro TV that reminds me to stretch at 3 pm on weekdays";

/** The same edits the sentence gives in chat (tests/promise/front/claims.test.tsx compares them). */
export function exampleProject(): ProjectDoc {
  const start = newProject(EXAMPLE_SENTENCE);
  return applyEdits({ ...start, ...restyle(start, "retro-tv").patch }, [
    { kind: "set_exclusions", add: [{ what: "sound", said: "silent" }], remove: [], origin: "described" },
    { kind: "set_features", add: ["clock"], remove: [] },
    { kind: "set_rule", on: true, when: { kind: "at", time: "15:00", days: [1, 2, 3, 4, 5] }, do: [{ kind: "message", text: "Stretch" }], said: EXAMPLE_SENTENCE, origin: "described" },
  ]).doc;
}
