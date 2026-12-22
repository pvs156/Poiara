"use client";
/** Starting a project and going back to one. A start never changes a project that is already there. Browser only. */
import { designsApi, SignedOutError } from "@/account/api";
import { freshen } from "@/account/sync";
import { useAccount } from "@/account/useAccount";
import { useChat } from "@/chat/store";
import { STYLES } from "@/geometry/styles";
import { displayName, upsertDesigns, type LocalDesign } from "@/model/designs";
import { newProject } from "@/model/project";
import { useProject } from "@/model/store";
import { currentId } from "@/stores/history";
import { EXAMPLE_ID, exampleProject } from "@/templates/example";
import { useModel, useUi, type NarrowView } from "@/ui/state";
import { isBlank, isStart, type Start } from "./links";

/** The Bot tab, with no other project's model or jump left over. */
function show(view: NarrowView) {
  useModel.getState().set({ pieces: null, status: "idle" });
  const ui = useUi.getState();
  ui.setMode("design");
  ui.setTab("bot");
  ui.setNarrowView(view);
  ui.setJump(null);
}

/** "Silent stretch TV 2" when that name is taken; null lets the project name itself. */
function numbered(d: LocalDesign, others: LocalDesign[]): string | null {
  const taken = new Set(others.map(displayName));
  const name = displayName(d);
  if (!taken.has(name)) return null;
  let n = 2;
  while (taken.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

/** Adds a project and opens it. Only a blank open one makes way, so pressing Start twice leaves one. */
export function startProject(what: Start): void {
  const { designs, openId, apply } = useProject.getState();
  const chats = useChat.getState().byDesign;
  const others = designs.filter((d) => d.id !== openId || !isBlank(d, chats));
  const example = what === EXAMPLE_ID;
  const styleId = example ? "retro-tv" : what === "new" ? "rounded-cube" : what;
  const doc = example ? exampleProject() : { ...newProject(""), shell: { styleId, params: { ...STYLES[styleId].defaults } } };
  // A blank one isn't marked as changed, so it is never sent to the account.
  const made: LocalDesign = { id: crypto.randomUUID(), name: null, doc, updatedAt: new Date().toISOString(), baseUpdatedAt: null, dirty: example };
  if (example) made.name = numbered(made, others);
  apply({ designs: [...others, made], openId: made.id });
  show(example ? "bot" : "chat");
}

/** Opens the project with this id; signed in, the account's copy when that is newer. The one already open stays as it was left. */
export async function openProject(wanted: string): Promise<void> {
  const id = currentId(wanted); // the account may have given it a new one meanwhile
  const s = useProject.getState();
  const d = s.designs.find((x) => x.id === id);
  if (!d || id === s.openId) return;
  s.open(id);
  show(d.doc.parts.length ? "bot" : "chat");
  if (useAccount.getState().status !== "signedIn") return; // on a page load, the sync that follows brings it
  try {
    const fresh = await freshen(d, designsApi);
    const live = useProject.getState();
    const now = live.designs.find((x) => x.id === id);
    if (fresh !== d && now?.updatedAt === d.updatedAt) live.apply(upsertDesigns({ designs: live.designs, openId: live.openId }, [fresh]));
  } catch (e) {
    if (e instanceof SignedOutError) useAccount.getState().ended();
  }
}

/** Does what the address asks, then takes that off it, so a reload doesn't start another project. */
export function followAddress(): void {
  const { search, pathname, hash } = window.location;
  const query = new URLSearchParams(search);
  const [start, open] = [query.get("start"), query.get("open")];
  if (start === null && open === null) return;
  query.delete("start");
  query.delete("open");
  const rest = query.toString();
  window.history.replaceState(null, "", `${pathname}${rest ? `?${rest}` : ""}${hash}`);
  if (start !== null && isStart(start)) startProject(start);
  else if (open !== null) void openProject(open);
}
