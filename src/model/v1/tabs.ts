/** The workspace tabs, fixed for V1. A leaf file: it imports nothing, so the model, the checks and the UI can all use it. */
export const TAB_IDS = ["bot", "parts", "wiring", "check", "behavior", "simulate", "code", "export"] as const;
export type TabId = (typeof TAB_IDS)[number];
/** The tabs a stream fills (src/ui/ext). A tab here shows only once its owner registers a panel; the others are core. */
export const EXT_TAB_OWNER = { check: "f", behavior: "g", simulate: "g" } as const;
