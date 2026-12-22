/**
 * What kind of message this is. A question or a greeting is answered, never read as a product to build. Pure.
 * A request asked politely ("Can you build me a lamp?") is read as the thing itself ("a lamp").
 */
import { CAN_BUILD, clarify } from "./clarify";
import { asksToDo, featuresNamed, words } from "./words";

export type Message = { kind: "request"; text: string } | { kind: "greeting" } | { kind: "question"; /** It asks what Poiara is or can build. */ about: boolean };

const GREETING = new Set("hi hello hey hiya yo howdy there good morning afternoon evening thanks thank you ok okay cool nice great yes no sure please poiara everyone help me test testing".split(" "));
const HELLO = /^(?:(?:hi|hello|hey|hiya|howdy|yo)(?:\s+(?:there|poiara))?|good\s+(?:morning|afternoon|evening)|please)\b[\s,.!:;-]*/i;
const POLITE = /^(?:can|could|would|will)\s+(?:you|we|i|it|this|poiara)\s+(?:please\s+)?/i;
const MAKE = /^(?:make|build|create|design|do|get|have|give)\s+(?:(?:me|us|it)\s+)?/i;
const OFFERED = /^(?:(?:what|how)\s+about|(?:is\s+it\s+possible|is\s+there\s+a\s+way)\s+to(?:\s+(?:make|build|create|have|get))?)\s+/i;
const WANTED = /^what\s+(?:i|we)(?:'d|\s+would)?\s+(?:really\s+)?(?:want|need|like)\b/i;
const ASKS =
  /^(?:(?:what|why|how|who|which|where)(?:'s|'re)?|does|did|is|are|am|should|explain|do\s+(?:you|i|we|they|these)|tell\s+me\s+(?:about|how|what|why|more|which|if|whether)|when\s+(?:will|do|does|is|are|can|should))\b/i;
const ASKS_WHAT_YOU_DO = /\bwhat\s+(?:else\s+)?(?:can|could|do)\s+(?:you|it|this|poiara|i)\b/i;
const HOW_TO = /^how\s+(?:can|do|could|should|to)\b/i;
const ABOUT_POIARA = /\b(?:what|which|how)\b.*\b(?:you|poiara|it|this|bots?|i)\b.*\b(?:do|build|make|create|support|offer|works?)\b|^(?:what|who)(?:'s|\s+is|\s+are)\s+(?:this|poiara|you)\b/i;

const namesSomething = (s: string): boolean => featuresNamed(s).length > 0 || clarify(s) !== null;

export function readMessage(message: string): Message {
  const said = message.trim();
  const all = words(said);
  if (all.length && all.every((w) => GREETING.has(w))) return { kind: "greeting" };

  const text = said.replace(HELLO, "").replace(/[\s?]+$/, "");
  const question: Message = { kind: "question", about: ABOUT_POIARA.test(text) };
  const request = (t: string): Message => ({ kind: "request", text: t.trim() });

  const offered = text.replace(OFFERED, "");
  if (offered !== text && offered.trim()) return request(offered);
  const asked = text.replace(POLITE, "");
  if (asked !== text) {
    const thing = asked.replace(MAKE, "");
    if (thing !== asked && thing.trim()) return request(thing);
    return namesSomething(asked) || (asksToDo(asked) && !/^\w+\s+(?:we|i)\b/i.test(text)) ? request(asked) : question;
  }
  if (WANTED.test(text)) return request(said);
  if (HOW_TO.test(text) && clarify(text)) return request(text);
  if (ASKS.test(text) || ASKS_WHAT_YOU_DO.test(text)) return question;
  return request(said.endsWith("?") ? text : said);
}

/** The answer when Claude can't give one: what Poiara can build, and nothing claimed about the question itself. */
export const answerFor = (m: Exclude<Message, { kind: "request" }>): string => (m.kind === "greeting" ? `Hello! Tell me what your bot should do. ${CAN_BUILD}` : m.about ? CAN_BUILD : `I can't answer that one right now. ${CAN_BUILD}`);
