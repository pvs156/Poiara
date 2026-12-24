/** What to try after a No, on a bot made with today's parts. It sends people back to the wiring step: that names every pin. Pure. */
import { buttonOf, buzzerOf, screenOf } from "@/catalog/roles";
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { GuideStep } from "./steps";

export type KitFixes = { screen: string; amp: string; speaker: string; sound: string; button: string; mic: string; restarts: string };

/** "No sound: unplug the bot …" */
export const after = (what: string, fix: string): string => `${what} ${fix[0].toLowerCase()}${fix.slice(1)}`;

export function kitFixes(p: ProjectDoc, steps: GuideStep[], ref: (steps: GuideStep[], id: string) => string | null): KitFixes {
  /** The step that has this part's wires. */
  const again = (what: string, part: PartId | null) => {
    const step = steps.find((s) => s.scene.highlightPins?.some((x) => x.partId === part));
    return `Unplug the bot and open the back. Check ${what} against ${step ? ref(steps, step.id) : "the wiring steps"}.`;
  };
  const speaker = "Check the speaker's two wires are tight in the amplifier's terminals, and that their bare ends don't touch.";
  const amp = again("the amplifier's five wires", "amp-max98357a");
  return {
    screen: again("the screen's eight wires", screenOf(p.parts)),
    amp,
    speaker,
    sound: p.parts.some((l) => l.partId === "amp-max98357a") ? after("No sound:", amp) : after("No beep:", again("the buzzer's two wires", buzzerOf(p.parts))),
    button: `${again("the button's white and black wires", buttonOf(p.parts))} Check that the cable is all the way in the button's own socket too.`,
    mic: again("the microphone's six wires", "mic-inmp441"),
    restarts: "The bot restarts when it speaks: use a charger of 1 A or more, not a computer's port, and try another USB cable.",
  };
}
