/** Everyday ideas in loose words, for comparing models. Each asks for something Poiara can build. */
import type { Brief } from "../promise/briefs";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const one = (id: string, say: string, want: Brief["turns"][0][1]): Brief => ({ id: `idea: ${id}`, turns: [[say, want]] });

export const IDEAS: Brief[] = [
  one("grumpy cat", "a grumpy cat that tells me to stop working at 6 pm", { on: ["face"], rules: [["18:00", ALL, "stop working"]] }),
  one("goodnight", "a little buddy that says goodnight to me at 10 pm", { on: ["face"], rules: [["22:00", ALL, "goodnight"]] }),
  one("lonely", "I work from home alone and want some company on my desk", { on: ["face"] }),
  one("kid", "something cute for my daughter that wakes her up for school at 7 am", { on: ["alarm-sound"], rules: [["07:00", ALL, "wake up, good morning, school, rise and shine"]] }),
  one("posture", "a tiny robot that nags me to sit up straight every 30 minutes from 9 to 5", { rules: [["30m 09:00-17:00", ALL, "sit up straight"]] }),
  one("grandma", "help my grandmother remember her tablets at 9 am and 9 pm, loud enough to hear", { on: ["alarm-sound"], rules: [["09:00", ALL, "tablets"], ["21:00", ALL, "tablets"]] }),
  one("hands busy", "I cook a lot, I want to ask it the time without touching it", { on: ["voice"] }),
  one("vintage", "an old school telly for my desk that shows what time it is", { on: ["clock"], body: "retro-tv" }),
  one("agrees", "a robot that nods at me like it agrees with everything", { on: ["nod"] }),
  one("smiles", "make me something that smiles when I walk up to my desk", { on: ["face"] }),
  one("reads out", "a gadget that reads my reminders out loud", { on: ["speech"] }),
  one("meeting", "I always miss my 2 pm standup, poke me 5 minutes before on weekdays", { rules: [["13:55", [1, 2, 3, 4, 5], "standup"]] }),
];
