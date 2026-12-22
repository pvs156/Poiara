/** The many ways to write a time, brought to one: "quarter past 3" → "3:15", "at 15h" → "at 15:00", "3.30 pm" → "3:30 pm". Pure. */
const HOURS = "one two three four five six seven eight nine ten eleven twelve".split(" ");
const HOUR_WORD = `(?:${HOURS.join("|")})`;
const MINUTES: Record<string, number> = { five: 5, ten: 10, quarter: 15, twenty: 20, "twenty-five": 25, "twenty five": 25, half: 30, fifteen: 15, thirty: 30, "forty-five": 45, "forty five": 45 };
const MINUTE_WORD = `(?:${Object.keys(MINUTES).sort((a, b) => b.length - a.length).join("|")})`;
const digits = (w: string): number => (/^\d+$/.test(w) ? Number(w) : HOURS.indexOf(w.toLowerCase()) + 1);
const two = (n: number) => String(n).padStart(2, "0");
const isMinute = (n: number) => n >= 0 && n < 60;

export function plainTimes(text: string): string {
  return text
    .replace(/’/g, "'")
    .replace(/\b([ap])\.\s?m\b\.?/gi, "$1m")
    // "3.30 pm", "at 3.30"
    .replace(/\b(\d{1,2})\.([0-5]\d)(?=\s*[ap]m\b)/gi, "$1:$2")
    .replace(/\b(at|around|by)\s+(\d{1,2})\.([0-5]\d)\b(?!\s*(?:%|mm|cm|dollars))/gi, "$1 $2:$3")
    // "330pm", "at 1530", "1530 hours"
    .replace(/\b(\d{1,2})([0-5]\d)(?=\s*[ap]m\b)/gi, "$1:$2")
    .replace(/\bat\s+([01]?\d|2[0-3])([0-5]\d)\b(?:\s*(?:hours|hrs))?/gi, "at $1:$2")
    // "at 15h", "at 15h30"
    .replace(/\b(at|around|by)\s+(\d{1,2})\s?h(?:rs?)?([0-5]\d)?\b/gi, (_, at, h, m) => `${at} ${h}:${m ?? "00"}`)
    .replace(/\b(\d{1,2}(?::\d{2})?)\s?-?ish\b/gi, "$1")
    // "quarter past three", "10 to 4"
    .replace(new RegExp(String.raw`\b(?:a\s+)?(${MINUTE_WORD}|\d{1,2})(?:\s+minutes?)?\s+(past|after|to|before|till)\s+(${HOUR_WORD}|\d{1,2})\b(?!:|\s+(?:minutes?|times|hours?))`, "gi"), (all, m, dir, h, at: number, whole: string) => {
      const min = /^\d+$/.test(m) ? Number(m) : MINUTES[m.toLowerCase()];
      const hour = digits(h);
      const word = !/^\d+$/.test(m);
      // "9 to 5" is a working day and "10 minutes before 9 am" is worked out below
      if (!isMinute(min) || hour > 12 || (!word && !/\bat\s+$/i.test(whole.slice(0, at))) || (/after|before/i.test(dir) && !/quarter|half/i.test(m))) return all;
      if (/past|after/i.test(dir)) return `${/\bat\s+$/i.test(whole.slice(0, at)) ? "" : "at "}${hour}:${two(min)}`;
      return `${/\bat\s+$/i.test(whole.slice(0, at)) ? "" : "at "}${hour === 1 ? 12 : hour - 1}:${two(60 - min)}`;
    })
    // "at three thirty", "at three", "three pm", "three o'clock"
    .replace(new RegExp(String.raw`\b(at|around|by)\s+(${HOUR_WORD})(?:\s+(${MINUTE_WORD}))?\b(?!\s+(?:minutes?|hours?|times|different|places?))`, "gi"), (_, at, h, m) => `${at} ${digits(h)}${m ? `:${two(MINUTES[m.toLowerCase()])}` : ""}`)
    .replace(new RegExp(String.raw`\b(${HOUR_WORD})(?=\s*(?:[ap]m\b|o'?clock\b))`, "gi"), (h) => String(digits(h)));
}
