import { describe, expect, it } from "vitest";
import { statedSchedules } from "@/intake/when";

const read = (s: string) => statedSchedules(s).schedules.map(({ when, message, unclear }) => [when.kind === "at" ? when.time : `${when.everyMin}m ${when.from}-${when.to}`, when.days.join(""), message, ...(unclear ? ["?"] : [])]);

describe("scheduled messages in a sentence", () => {
  it.each<[string, string[][]]>([
    ["Make a silent retro TV that reminds me to stretch at 3 pm on weekdays.", [["15:00", "12345", "Stretch"]]],
    ["a bot that reminds me to drink water every hour from 9 to 5 on weekdays", [["60m 09:00-17:00", "12345", "Drink water"]]],
    ["remind me to take my pills at 8:30am every day", [["08:30", "0123456", "Take my pills"]]],
    ["At 3 pm on weekdays, remind me to stretch", [["15:00", "12345", "Stretch"]]],
    ["remind me to take out the trash on Monday and Thursday at 7 pm", [["19:00", "14", "Take out the trash"]]],
    ["remind me to stretch at 10 am and 3 pm on weekdays", [["10:00", "12345", "Stretch"], ["15:00", "12345", "Stretch"]]],
    ["remind me to stretch at 10 am and drink water at 3 pm", [["10:00", "0123456", "Stretch"], ["15:00", "0123456", "Drink water"]]],
    ["remind me to stand up and stretch at noon", [["12:00", "0123456", "Stand up and stretch"]]],
    ["a pod that shows \"Go home\" at 17:30 Monday to Friday", [["17:30", "12345", "Go home"]]],
    ["remind me to call mum at 6 on Sundays", [["18:00", "0", "Call mum"]]],
    ["remind me to read at 9 at night", [["21:00", "0123456", "Read"]]],
    ["remind me to stretch every day except Friday at 4pm", [["16:00", "012346", "Stretch"]]],
    ["remind me to blink every 20 minutes between 9 and 5", [["20m 09:00-17:00", "0123456", "Blink"]]],
    ["remind me to stretch at 3 pm, no wait, 4 pm on weekdays", [["16:00", "12345", "Stretch"]]],
    ["remind me to stretch at 3 p.m. on weekdays. No buzzer.", [["15:00", "12345", "Stretch"]]],
  ])("%s", (s, want) => expect(read(s)).toEqual(want));

  it("says what it filled in", () => {
    expect(statedSchedules("remind me to stretch at 3").schedules[0].assumed).toEqual(["3 as 3 PM", "every day"]);
    expect(statedSchedules("remind me to stretch at 3 pm on weekdays").schedules[0].assumed).toEqual([]);
  });

  it.each([
    ["remind me to stretch in the afternoon", "15:00"],
    ["remind me to stretch after lunch on weekdays", "13:00"],
    ["remind me to water the plants on Mondays", "09:00"],
    ["remind me to call the bank tomorrow at 3 pm", "15:00"],
  ])("a draft when the time can't be told: %s", (s, time) => {
    const [d] = statedSchedules(s).schedules;
    expect(d).toMatchObject({ when: { time }, unclear: expect.any(String) });
  });

  it.each(["a clock that reminds me about meetings", "remind me to stretch", "a cute clock for my desk", "a timer for 25 minutes", "under $45 for my desk at work", "remind me every now and then"])("nothing scheduled in: %s", (s) => expect(read(s)).toEqual([]));
});
