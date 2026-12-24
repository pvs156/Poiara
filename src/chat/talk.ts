/** Messages that are neither a wish nor a question about the bot: "undo that", "thanks, that's perfect!". Pure. */
const SOFT = String.raw`(?:(?:please|ok(?:ay)?|actually|no|nope|oops|hmm+|wait|sorry|oh|never\s*mind|can\s+(?:you|we)|could\s+you|let'?s|i\s+(?:want|would\s+like|'d\s+like)\s+to|just)\b[\s,.!-]*)*`;
const WAS = String.raw`(?:(?:to\s+)?(?:how|what|the\s+way)\s+it\s+was(?:\s+(?:before|earlier))?|to\s+(?:before|the\s+(?:last|previous|earlier|old)\s+(?:one|version|design)))`;
const UNDO = new RegExp(String.raw`^\W*${SOFT}(?:undo(?:\s+(?:that|it|this|the\s+(?:last|previous)(?:\s+(?:one|change|thing|step))?|(?:that|my|your)\s+(?:last\s+)?change))?|revert(?:\s+(?:that|it|this|the\s+last\s+change))?|(?:go|change\s+it|put\s+it|set\s+it|take\s+it)\s+back(?:\s+${WAS})?|take\s+that\s+back|${WAS})(?:\s+please)?\W*$`, "i");
export const asksUndo = (message: string): boolean => UNDO.test(message.replace(/’/g, "'"));

const PRAISE = /^\W*(?:(?:oh|wow|ok(?:ay)?|yes|yay|haha|many|so\s+much|very\s+much|a\s+lot|really|just|it|this|that|he|she|it's|this\s+is|that's|that\s+is|looks|looking|is|i|we|you|you're|the|robot|bot|now|and|so|absolutely|all|good|great|nice|lovely|perfect|awesome|amazing|cool|cute|adorable|beautiful|brilliant|fantastic|wonderful|excellent|best|love|like|thanks|thank|thx|ty|cheers|done|for\s+now|much|a|job|work|happy|with)\b[\s,.!-]*)+$/i;
const WARM = /\b(?:good|great|nice|lovely|perfect|awesome|amazing|cool|cute|adorable|beautiful|brilliant|fantastic|wonderful|excellent|best|love|thanks|thank|thx|ty|cheers|happy)\b/i;
/** Only thanks or praise, with nothing asked for. */
export const isPraise = (message: string): boolean => {
  const text = message.replace(/’/g, "'").replace(/[^\p{L}\p{N}\s,.!'?-]/gu, " ");
  return !text.includes("?") && WARM.test(text) && PRAISE.test(text) && !/^\W*(?:an?\s+)?(?:cool|cute|nice|good|lovely|beautiful|adorable)?\s*(?:robot|bot)\W*$/i.test(text);
};
export const YOURE_WELCOME = "Glad you like it! Tell me whenever you want to change something, or build the real one when you're ready.";
