/**
 * Small slips in the words that matter: "taht", "strech", "slient", "clok". Only a swap of two neighbours or one letter
 * left out is put right, with the first letter as it was, so "lock" and "race" stay what they are. Pure.
 */
const KNOWN = "clock face silent quiet robot reminds remind reminder reminders reminding stretch weekday weekdays weekend weekends alarm button sound speaker speaks microphone every morning evening afternoon retro vintage purple yellow orange green white black that with which water nods voice motion buzzer without always drink called monday tuesday wednesday thursday friday saturday sunday".split(" ");
/** Spelled as they sound. */
const HEARD: Record<string, string> = { fase: "face", klock: "clock", clok: "clock", wiht: "with", whith: "with", remined: "remind", sielent: "silent", silant: "silent", butten: "button", evry: "every", vois: "voice" };
/** Words of their own that are one letter off. */
const REAL = new Set("wit than wich cock sunda grown when wake sounds clack".split(" "));

function slipOf(typed: string, right: string): boolean {
  if (typed[0] !== right[0]) return false;
  if (typed.length === right.length) {
    const i = [...typed].findIndex((c, k) => c !== right[k]);
    return i >= 0 && typed[i] === right[i + 1] && typed[i + 1] === right[i] && typed.slice(i + 2) === right.slice(i + 2);
  }
  if (typed.length !== right.length - 1 || right.length < 6) return false;
  const i = [...typed].findIndex((c, k) => c !== right[k]);
  return i < 0 ? false : typed.slice(i) === right.slice(i + 1);
}

export const fixSpelling = (text: string): string =>
  text.replace(/[A-Za-z]{4,}/g, (w) => {
    const low = w.toLowerCase();
    if (KNOWN.includes(low) || REAL.has(low)) return w;
    const right = HEARD[low] ?? KNOWN.find((k) => slipOf(low, k));
    return !right ? w : /^[A-Z]/.test(w) ? right[0].toUpperCase() + right.slice(1) : right;
  });

const ENGLISH = new Set("a an the that this with and or my me i i'm it its is are for to of on at in not when please make want need would like do does can some something which who what how be have has you your she he we will clock robot face remind reminds alarm".split(" "));
/** Small words of Spanish, French, German, Italian, Portuguese, Dutch, Polish, Turkish and Hindi in Latin letters. */
const OTHERS = new Set("un una el la los las que con sin de del y por para me mi unos quiero une le les des avec sans qui et du au je veux pour mon ma eine ein einen der das und mit ohne ich mir mich will f\u00fcr meine um uhr il lo che senza voglio per uno um uma com sem eu quero een het met zonder ik voor mijn van jest z bez i na chc\u0119 bir ve ile i\u00e7in mujhe ek jo ko ka ki ke hai mera mere chahiye aur ho baje yaad".split(" "));
/** Written in another language, as far as its small words tell: the word rules can't read it, a model can. */
export function notEnglish(text: string): boolean {
  if (/[^\u0000-\u024f\u2000-\u2bff\ufe00-\ufe0f\u{1f000}-\u{1faff}]/u.test(text)) return true;
  const w = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  const others = w.filter((x) => OTHERS.has(x)).length;
  return others >= 2 && others > w.filter((x) => ENGLISH.has(x)).length;
}
export const ONLY_ENGLISH = "I can only read English right now. Could you say it in English, or try again in a little while?";
