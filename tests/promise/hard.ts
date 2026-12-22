/** Sentences that once broke the promise, from a review that tried to break it. Add to them; don't soften them. */
import type { Brief } from "./briefs";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const WORK = [1, 2, 3, 4, 5];
const STRETCH = "A silent TV that reminds me to stretch at 3 pm on weekdays";
const one = (id: string, say: string, want: Brief["turns"][0][1]): Brief => ({ id, turns: [[say, want]] });
/** The usual silent TV, then one more message. */
const then = (id: string, say: string, want: Brief["turns"][0][1]): Brief => ({ id, turns: [[STRETCH, { rules: [["15:00", WORK, "Stretch"]] }], [say, want]] });

export const HARD: Brief[] = [
  // 1: a silent <place> <thing>
  one("silent desk clock", "A silent desk clock that reminds me to stretch at 3 pm", { exclude: ["sound"], off: ["alarm-sound"], rules: [["15:00", ALL, "Stretch"]] }),
  one("silent office buddy", "A silent office buddy with reminders", { exclude: ["sound"], off: ["alarm-sound"], on: ["reminders"] }),
  one("silent office, the place", "A clock with an alarm for my silent office", { exclude: [], on: ["alarm-sound"] }),
  // 2: other ways to say no
  one("never makes a sound", "A clock that never makes a sound", { exclude: ["sound"], off: ["alarm-sound"] }),
  one("must not make any noise", "A bot that reminds me to stretch at 3 pm, it must not make any noise", { exclude: ["sound"], off: ["alarm-sound"], rules: [["15:00", ALL, "Stretch"]] }),
  one("shouldn't ever", "A clock that shouldn't ever make noise, reminds me to eat at 1 pm", { exclude: ["sound"], off: ["alarm-sound"], rules: [["13:00", ALL, "Eat"]] }),
  one("without making noise", "A clock that nods without making noise", { exclude: ["sound"], on: ["nod"], off: ["alarm-sound"] }),
  one("don't want it to beep", "A clock with an alarm. I don't want it to beep", { exclude: ["buzzer"], off: ["alarm-sound"] }),
  one("no annoying buzzer", "A clock with no annoying buzzer", { exclude: ["buzzer"], off: ["alarm-sound"] }),
  one("hate", "I hate buzzers. Make a clock with reminders", { exclude: ["buzzer"], off: ["alarm-sound"], on: ["reminders"] }),
  one("sound off", "A clock with reminders; sound off", { exclude: ["sound"], off: ["alarm-sound"] }),
  one("buttonless", "A buttonless clock that reminds me to stretch at 3 pm", { exclude: ["button"], off: ["dismiss-button"] }),
  one("non-moving", "A non-moving clock with a face", { exclude: ["motion"], on: ["face"], off: ["nod"] }),
  one("the need for", "A clock with an alarm, without the need for a speaker", { exclude: ["voice"], on: ["alarm-sound"], off: ["speech"] }),
  one("neither nor", "A clock with a face and neither sound nor motion", { exclude: ["sound", "motion"], off: ["alarm-sound", "nod"] }),
  one("sound-free", "A sound-free, motionless clock", { exclude: ["sound", "motion"], off: ["alarm-sound", "nod"] }),
  one("mute robot", "A mute robot that shows the time", { exclude: ["sound"] }),
  one("don't miss", "A clock with an alarm so I never miss an alarm", { exclude: [], on: ["alarm-sound"] }),
  one("don't mind", "A clock with an alarm, I don't mind the sound", { exclude: [], on: ["alarm-sound"] }),
  { id: "don't remove", turns: [["A clock with an alarm", { on: ["alarm-sound"] }], ["don't remove the buzzer", { exclude: [], on: ["alarm-sound"] }]] },
  // 3: cancel and move, in the words of a new reminder
  then("move the reminder to", "move the reminder to stretch to 4 pm", { rules: [["16:00", WORK, "Stretch"]] }),
  then("change my reminder at", "change my reminder to stretch at 5 pm", { rules: [["17:00", WORK, "Stretch"]] }),
  then("instead of", "remind me at 4 pm instead of 3 pm", { rules: [["16:00", WORK, "Stretch"]] }),
  then("not anymore", "don't remind me to stretch at 3 pm anymore", { rules: [] }),
  then("cancel by time", "cancel the 3 pm reminder", { rules: [] }),
  then("cancel another time", "cancel the reminder to stretch at 4 pm", { rules: [["15:00", WORK, "Stretch"]], says: [/Which one/] }),
  then("a second one", "also remind me to drink water at 11 am", { rules: [["15:00", WORK, "Stretch"], ["11:00", ALL, "Drink water"]] }),
  // 4 and 5: days it must not run
  then("not on Fridays", "It should not run on Fridays", { rules: [["15:00", [1, 2, 3, 4], "Stretch"]] }),
  then("skip Fridays", "skip Fridays", { rules: [["15:00", [1, 2, 3, 4], "Stretch"]] }),
  one("unless Friday", "A silent TV that reminds me to stretch at 3 pm unless it's Friday", { rules: [["15:00", [0, 1, 2, 3, 4, 6], "Stretch"]] }),
  one("without missing", "A silent TV that reminds me to stretch at 3 pm on weekdays without missing Friday", { rules: [["15:00", WORK, "Stretch"]] }),
  one("no reminders on weekends", "A silent TV that reminds me to stretch at 3 pm, no reminders on weekends", { rules: [["15:00", WORK, "Stretch"]] }),
  one("not on, next sentence", "A silent TV that reminds me to stretch at 3 pm. Not on Sundays.", { rules: [["15:00", [1, 2, 3, 4, 5, 6], "Stretch"]] }),
  // 6: words inside the reminder
  one("alarm system", "A clock that reminds me to turn off the alarm system at 9 pm", { exclude: [], rules: [["21:00", ALL, "Turn off the alarm system"]] }),
  one("speaker cover", "A clock that reminds me to remove the speaker cover at 5 pm", { exclude: [], rules: [["17:00", ALL, "Remove the speaker cover"]] }),
  one("button for the alarm", "A clock with an alarm and a button to turn off the alarm", { exclude: [], on: ["alarm-sound", "dismiss-button"] }),
  // 7: a time read wrong
  one("3.30 pm", "A silent TV that reminds me to stretch at 3.30 pm", { rules: [["15:30", ALL, "Stretch"]] }),
  one("10 minutes before", "A silent TV that reminds me to stretch 10 minutes before 9 am", { rules: [["08:50", ALL, "Stretch"]] }),
  one("between", "A silent TV that reminds me to get up between 2 and 3 pm", { rules: [["14:00", ALL, "Get up", "?"]] }),
  one("every other day", "A silent TV that reminds me to stretch at 3 pm every other day", { rules: [["15:00", ALL, "Stretch", "?"]] }),
  one("not at 1 but at 2", "A silent TV that doesn't remind me to eat at 1 pm but at 2 pm", { rules: [["14:00", ALL, "Eat"]] }),
  // 8: times said in other ways
  one("quarter past", "A silent TV that reminds me to stretch at quarter past 3", { rules: [["15:15", ALL, "Stretch"]] }),
  one("half past", "A silent TV that reminds me to stretch at half past two", { rules: [["14:30", ALL, "Stretch"]] }),
  one("15h", "A silent TV that reminds me to stretch at 15h", { rules: [["15:00", ALL, "Stretch"]] }),
  one("3ish", "A silent TV that reminds me to stretch at 3ish", { rules: [["15:00", ALL, "Stretch"]] }),
  one("1530", "A silent TV that reminds me to stretch at 1530", { rules: [["15:30", ALL, "Stretch"]] }),
  one("twice a day", "A silent TV that reminds me to stretch twice a day", { rules: [["09:00", ALL, "Stretch", "?"]] }),
  one("wakes me", "An alarm clock that wakes me at 7 am on weekdays", { on: ["alarm-sound"], rules: [["07:00", WORK, "Wake up"]] }),
  // 9: several times
  one("two times, three days", "A silent TV that reminds me to stretch at 9am and 5pm Mon, Wed and Fri", { rules: [["09:00", [1, 3, 5], "Stretch"], ["17:00", [1, 3, 5], "Stretch"]] }),
  one("weekdays and weekends", "A silent TV that reminds me to stretch at 3pm on weekdays, but at 5pm on weekends", { rules: [["15:00", WORK, "Stretch"], ["17:00", [0, 6], "Stretch"]] }),
  one("bare numbers", "A silent TV that reminds me to stretch three times a day at 10, 1 and 4", { rules: [["10:00", ALL, "Stretch"], ["13:00", ALL, "Stretch"], ["16:00", ALL, "Stretch"]] }),
  one("times first", "A silent TV that alerts me at 9:15, 11:45 and 16:20 to check the oven", { rules: [["09:15", ALL, "Check the oven"], ["11:45", ALL, "Check the oven"], ["16:20", ALL, "Check the oven"]] }),
  one("no time for one", "A silent TV that reminds me to stretch at 3 pm, drink water", { rules: [["15:00", ALL, "Stretch"]], says: [/drink water/] }),
  // 10: two at once
  one("same minute", "A silent TV that reminds me to stretch at 3 pm and call mum at 3 pm", { rules: [["15:00", ALL, "Stretch"], ["15:00", ALL, "Call mum", "?"]] }),
  // 15: understood, so not "can't build"
  one("time first", "Every weekday at 3 pm remind me to stretch, silently", { exclude: ["sound"], rules: [["15:00", WORK, "Stretch"]], never: /can't build/ }),
  one("p.m.", "A silent TV that reminds me to stretch at 3 p.m. on weekdays", { rules: [["15:00", WORK, "Stretch"]], never: /can't build/ }),
  one("bare budget", "A silent clock, budget is 45", { budget: 45, never: /can't build/ }),
  // from a second round of new sentences
  one("nudge", "A silent pod that nudges me to stand up every 45 minutes from 9 to 6 on workdays", { exclude: ["sound"], body: "pod", rules: [["45m 09:00-18:00", WORK, "Stand up"]], never: /can't build/ }),
  one("half past and quarter to", "A little TV, please keep it quiet, tell me to take a break at half past ten and at quarter to four", { body: "retro-tv", exclude: ["sound"], rules: [["10:30", ALL, "Take a break"], ["15:45", ALL, "Take a break"]], never: /can't build/ }),
  one("three bare times", "A clock with reminders to drink water at 11, 2 and 4 on weekdays, no sound please", { exclude: ["sound"], rules: [["11:00", WORK, "Drink water"], ["14:00", WORK, "Drink water"], ["16:00", WORK, "Drink water"]], never: /can't build/ }),
  one("morning and night", "I want a robot which doesn't make noise and reminds me to take my pills at 8 in the morning and 8 at night", { exclude: ["sound"], rules: [["08:00", ALL, "Take my pills"], ["20:00", ALL, "Take my pills"]], never: /can't build/ }),
  one("days last", "A bot that alerts me at noon to eat, weekdays only", { rules: [["12:00", WORK, "Eat"]], never: /can't build/ }),
  one("must never", "Desk clock. It must never beep. Remind me to log off at 5:45pm Mon-Thu.", { exclude: ["buzzer"], rules: [["17:45", [1, 2, 3, 4], "Log off"]], never: /can't build/ }),
  one("an alarm at", "A TV clock with an alarm at 6:30 am on weekdays", { on: ["alarm-sound"], rules: [["06:30", WORK, "Alarm"]], never: /can't build/ }),
  one("two shown", "A clock that shows \"Go home\" at 5 pm on Fridays and \"Lunch\" at noon", { rules: [["17:00", [5], "Go home"], ["12:00", ALL, "Lunch"]], never: /can't build/ }),
  one("not to", "A clock that reminds me not to slouch at 10am", { rules: [["10:00", ALL, "Don't slouch"]] }),
  one("a dotted model", "I have a Voron 2.4. Make a desk clock", { printer: null, says: [/Voron 2\.4/], never: /can't build/ }),
  one("not just", "A robot that doesn't just beep, it talks", { exclude: [], on: ["speech"] }),
  then("make it 5", "make it 5", { rules: [["17:00", WORK, "Stretch"]] }),
  then("actually", "Actually make it 4 pm", { rules: [["16:00", WORK, "Stretch"]], never: /can't build/ }),
  then("also on", "also on Saturdays", { rules: [["15:00", [1, 2, 3, 4, 5, 6], "Stretch"]] }),
  then("from to", "move the reminder from 3 pm to 4 pm", { rules: [["16:00", WORK, "Stretch"]] }),
  then("stop reminding", "stop reminding me to stretch", { rules: [] }),
  then("sound on", "turn the sound on", { exclude: [], says: [/no longer ask for no sound/] }),
  // and a third
  one("someone else", "A silent robot for my kid's room that tells him to brush his teeth at 7:30 am and 8 pm", { exclude: ["sound"], rules: [["07:30", ALL, "Brush his teeth"], ["20:00", ALL, "Brush his teeth"]], never: /can't build/ }),
  one("something quiet", "I need something quiet on my desk which reminds me about standup at 9:55 every weekday morning", { exclude: ["sound"], rules: [["09:55", WORK, "Standup"]], never: /can't build/ }),
  one("three sentences", "A retro tv. it should remind me to breathe at 2pm. it shouldn't talk or move", { exclude: ["voice", "motion"], rules: [["14:00", ALL, "Breathe"]], never: /can't build/ }),
  one("a list", "Reminder bot: pills 9am, lunch 12:30, walk 6pm", { rules: [["09:00", ALL, "Pills"], ["12:30", ALL, "Lunch"], ["18:00", ALL, "Walk"]], never: /can't build/ }),
  one("alarm I can stop", "A clock whose alarm I can turn off with a button", { exclude: [], on: ["alarm-sound", "dismiss-button"], says: [/has an alarm/] }),
  one("no Wi-Fi needed", "A clock that doesn't need WiFi and never moves", { exclude: ["motion"], never: /can't build/ }),
  then("four instead", "can you make it 4 instead?", { rules: [["16:00", WORK, "Stretch"]] }),
  then("rename", "rename the message to Walk", { rules: [["15:00", WORK, "Walk"]] }),
  then("pause", "pause it", { rules: [["15:00", WORK, "Stretch", "?"]] }),
  then("lost its clock", "I don't want the clock", { off: ["clock"], says: [/“Stretch” can't run now/] }),
  { id: "sound after all", turns: [[STRETCH, {}], ["with sound please", { on: ["alarm-sound"], says: [/alarm/i] }], ["I changed my mind, no sound", { off: ["alarm-sound"], rules: [["15:00", WORK, "Stretch"]] }]] },
  then("printer later", "I have a Voron 2.4", { printer: null, says: [/bed size of your Voron 2\.4/], rules: [["15:00", WORK, "Stretch"]] }),
  // and a fourth
  one("pings her", "Hey, could you design a tiny telly for my mum that pings her at 8am and 8pm to take her tablets? She hates beeping noises", { exclude: ["buzzer"], body: "retro-tv", rules: [["08:00", ALL, "Take her tablets"], ["20:00", ALL, "Take her tablets"]] }),
  one("says at 8", "A robot that says good morning at 8 every day", { on: ["speech"], rules: [["08:00", ALL, "Good morning"]], never: /can't build/ }),
  one("goes off", "I want an alarm that goes off at 6 on weekdays and 9 on weekends", { on: ["alarm-sound"], rules: [["06:00", WORK, "Alarm"], ["09:00", [0, 6], "Alarm"]], never: /can't build/ }),
  one("absolutely no", "make me a pod: clock, face, voice control, but absolutely no moving parts", { exclude: ["motion"], on: ["clock", "face", "voice"], never: /can't build/ }),
  one("that is quiet", "A clock robot that is quiet", { exclude: ["sound"], never: /can't build/ }),
  one("never reminds", "A bot that never reminds me of anything, just shows the time", { on: ["clock"], off: ["reminders"], rules: [], never: /can't build/ }),
  then("time and words", "actually do it at 3:15 and make the text \"Stand tall\"", { rules: [["15:15", WORK, "Stand tall"]] }),
  then("sound but no buzzer", "add sound but no buzzer", { exclude: ["buzzer"] }),
  one("no printer", "A silent clock. I don't have a Bambu A1 mini, I have no printer", { printer: null, never: /recognized/ }),
];
