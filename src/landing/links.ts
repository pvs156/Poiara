/** The links into the design tool, and which project "Resume" means. Pure. */
import type { ChatMessage } from "@/chat/store";
import { displayName, type DesignsState, type LocalDesign } from "@/model/designs";
import { STYLE_IDS, type StyleId } from "@/model/ids";
import { EXAMPLE_ID } from "@/templates/example";

/** What a start link makes: a blank project in a body, one in the first body ("new"), or the example. */
export type Start = StyleId | "new" | typeof EXAMPLE_ID;
export const isStart = (x: string): x is Start => x === "new" || x === EXAMPLE_ID || (STYLE_IDS as readonly string[]).includes(x);

// Real addresses, not click handlers: opened in a new tab or shared, they still do what the button says.
export const startHref = (what: Start): string => `/make?start=${what}`;
export const openHref = (id: string): string => `/make?open=${encodeURIComponent(id)}`;

/**
 * Opens the builder with a description already sent. The words are after the #, which a browser never sends to a server.
 */
export type Described = { say: string; style: StyleId; color: string; name?: string };
export const SAY_MAX = 200;
export const buildHref = ({ say, style, color, name }: Described): string =>
  `${startHref(style)}#${new URLSearchParams({ say: say.slice(0, SAY_MAX), color: color.replace("#", ""), ...(name ? { name } : {}) })}`;

/** What such an address asks for. Anything that isn't as `buildHref` writes it is left out. */
export function describedIn(hash: string): { say: string; color?: string; name?: string } | null {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const say = q.get("say")?.trim().slice(0, SAY_MAX);
  if (!say) return null;
  const color = q.get("color");
  const name = q.get("name")?.trim().slice(0, 60);
  return { say, ...(color && /^[0-9a-f]{6}$/i.test(color) ? { color: `#${color.toLowerCase()}` } : {}), ...(name ? { name } : {}) };
}

type Chats = Record<string, ChatMessage[]>;
/** Never named, described, changed, saved or talked about: starting something else in its place loses nothing. */
export const isBlank = (d: LocalDesign, chats: Chats): boolean =>
  !d.dirty && d.baseUpdatedAt === null && !d.name && !d.doc.prompt.trim() && !d.doc.parts.length && !chats[d.id]?.length;

/** The project to go back to: the open one, or while that is blank the one changed last. */
export function lastProject({ designs, openId }: DesignsState, chats: Chats): { id: string; name: string } | null {
  const real = designs.filter((d) => !isBlank(d, chats));
  if (!real.length) return null;
  const last = real.find((d) => d.id === openId) ?? real.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
  return { id: last.id, name: displayName(last) };
}
