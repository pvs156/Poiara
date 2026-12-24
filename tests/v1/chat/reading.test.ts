/** What the words say about quiet hours and the robot's name, and small slips of the keyboard. */
import { describe, expect, it } from "vitest";
import { readName } from "@/intake/name";
import { readQuiet } from "@/intake/quiet";
import { fixSpelling, notEnglish } from "@/intake/spelling";

describe("quiet hours", () => {
  it.each([
    ["no noise after 8 at night", "20:00", "07:00", true],
    ["no noise after 8", "20:00", "07:00", true],
    ["clock with an alarm that keeps quiet between 10 pm and 7 am", "22:00", "07:00", false],
    ["it shouldn't make any noise while I sleep, so 11 pm until 6:30 am", "23:00", "06:30", false],
    ["don't beep between 9 and 6 at night", "21:00", "06:00", false],
    ["quiet hours from 22:00 to 07:30", "22:00", "07:30", false],
    ["after 10 pm it should be quiet", "22:00", "07:00", true],
    ["please stay silent at night", "22:00", "07:00", true],
    ["no sound before 8 am", "22:00", "08:00", true],
    ["keep it quiet from 9 am to 5 pm at work", "09:00", "17:00", false],
    ["no beeping from half past nine in the evening until 7", "21:30", "07:00", false],
  ])("%s", (said, from, to, assumed) => expect(readQuiet(said).quiet).toEqual({ from, to, assumed }));
  it.each([
    "a silent clock",
    "a silent bot that reminds me to blink every 20 minutes from 9 to 5",
    "A silent retro TV that reminds me to stretch at 3 pm on weekdays",
    "remind me to be quiet after 9 pm",
    "remind me to stretch at 3 pm, no sound",
    "something cute that doesn't make noise, my baby sleeps in the same room",
    "pills at 8, 14 and 20 every day, loud please",
  ])("none in: %s", (said) => expect(readQuiet(said)).toEqual({ quiet: null, rest: said }));
  it("leaves the rest of the sentence", () => {
    expect(readQuiet("pink, reminds her to do her homework at 4pm Mon to Thu, and no noise after 8 at night").rest).toBe("pink, reminds her to do her homework at 4pm Mon to Thu.");
    expect(readQuiet("clock with an alarm that keeps quiet between 10 pm and 7 am").rest).toBe("clock with an alarm.");
  });
});

describe("a name", () => {
  it.each([
    ["a robot named Max that shows the time", "Max", "a robot that shows the time"],
    ["a blue desk robot called Bo, with a face", "Bo", "a blue desk robot, with a face"],
    ["White pod called Drippy: clock, face", "Drippy", "White pod: clock, face"],
    ["a clock called tick tock", "Tick Tock", "a clock"],
    ["a clock called Tick Tock", "Tick Tock", "a clock"],
    ["call her Clover, she's a soft white pod", "Clover", ", she's a soft white pod"],
    ["call it Juno and make it dark green", "Juno", "and make it dark green"],
    ["Oh and please call it Pixel.", "Pixel", "."],
    ['rename it to "Mr. Beep"', "Mr. Beep", ""],
    ["call it Bob", "Bob", ""],
    ["its name should be Ziggy", "Ziggy", ""],
  ])("%s", (said, name, rest) => expect(readName(said)).toEqual({ name, rest }));
  it.each(["remind me to call it a day at 6 pm", "something for my son named Max", "a clock", "give it a cute Japanese name", "a robot named after my dog"])("none in: %s", (said) => expect(readName(said)).toEqual({ name: null, rest: said }));
});

describe("spelling", () => {
  it("puts small slips right", () => {
    expect(fixSpelling("a slient retro tv taht remnids me to strech at 3pm on wekdays")).toBe("a silent retro tv that reminds me to stretch at 3pm on weekdays");
    expect(fixSpelling("clok wiht a cute fase")).toBe("clock with a cute face");
  });
  it.each(["a lock on the block", "race the clock", "my cat Friya", "than which", "form a queue", "a while back", "the blank wall", "wake me"])("leaves words of their own: %s", (s) => expect(fixSpelling(s)).toBe(s));
  it("knows another language when it sees one", () => {
    for (const s of ["Un reloj silencioso que me recuerde estirarme a las 3 de la tarde", "Eine Uhr mit Gesicht, ohne Ton und ohne Bewegung", "une horloge rose avec un visage, sans son", "mujhe ek robot chahiye jo raat 10 baje dawai yaad dilaye", "時計が欲しい"]) expect(notEnglish(s), s).toBe(true);
    for (const s of ["a clock", "surprise me", "pills at 8, 14 and 20 every day, loud please", "company for lonely evenings please", "I keep forgetting everything"]) expect(notEnglish(s), s).toBe(false);
  });
});
