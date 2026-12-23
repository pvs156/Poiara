"use client";
/** Starting a project and going back to one. A start never changes a project that is already there. Browser only. */
import { create } from "zustand";
import { designsApi, SignedOutError } from "@/account/api";
import { freshen } from "@/account/sync";
import { useAccount } from "@/account/useAccount";
import { useChat } from "@/chat/store";
import { STYLES } from "@/geometry/styles";
import { displayName, upsertDesigns, type LocalDesign } from "@/model/designs";
import { newProject } from "@/model/project";
import { DESIGNS_KEY, useProject } from "@/model/store";
import { currentId } from "@/stores/history";
import { useWorkshop } from "@/stores/workshop";
import { EXAMPLE_ID, exampleProject } from "@/templates/example";
import { useModel, useUi, type NarrowView } from "@/ui/state";
import { moveDraft } from "@/ui/workspace/drafts";
import { describedIn, isBlank, isStart, type Start } from "./links";

/** The project a link asked for that isn't in this browser. */
export const useMissing = create<{ id: string | null }>()(() => ({ id: null }));

/** The blank project this tab made last. Other tabs share the list of projects, but not this. */
const BLANK_KEY = "poiara.blank.v1";
export function claimBlank(id: string): void {
  try {
    sessionStorage.setItem(BLANK_KEY, id);
  } catch {
    // blocked: a blank project then stays, and the next one is added beside it
  }
}
const read = (from: () => string | null): string | null => {
  try {
    return from();
  } catch {
    return null;
  }
};
/** One that was never saved can't be open in another tab either. */
const isUnsaved = (id: string) => !read(() => localStorage.getItem(DESIGNS_KEY))?.includes(JSON.stringify(id));
const isMine = (id: string) => read(() => sessionStorage.getItem(BLANK_KEY)) === id || isUnsaved(id);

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

/** Adds a project and opens it. A blank one this tab made makes way, so pressing Start twice leaves one. */
export function startProject(what: Start, look: { color?: string; name?: string } = {}): void {
  const { designs, apply } = useProject.getState();
  const chats = useChat.getState().byDesign;
  const others = designs.filter((d) => !isBlank(d, chats) || !isMine(d.id));
  const example = what === EXAMPLE_ID;
  const styleId = example ? "retro-tv" : what === "new" ? "rounded-cube" : what;
  // The example starts with its parts, so it gets the default printer here (others: PrinterMount).
  const { printer } = useWorkshop.getState().data;
  const doc = example ? { ...exampleProject(), ...(printer ? { printer } : {}) } : { ...newProject(""), shell: { styleId, params: { ...STYLES[styleId].defaults, ...(look.color ? { color: look.color } : {}) } } };
  // A blank one isn't marked as changed, so it is never sent to the account.
  const made: LocalDesign = { id: crypto.randomUUID(), name: look.name ?? null, doc, updatedAt: new Date().toISOString(), baseUpdatedAt: null, dirty: example };
  if (example) made.name = numbered(made, others);
  apply({ designs: [...others, made], openId: made.id });
  if (!example) {
    claimBlank(made.id);
    for (const d of designs) if (!others.includes(d)) moveDraft(d.id, made.id);
  }
  useMissing.setState({ id: null });
  show(example ? "bot" : "chat");
}

/** Opens the project with this id; signed in, the account's copy when that is newer. The one already open stays as it was left. */
export async function openProject(wanted: string): Promise<void> {
  const id = currentId(wanted); // the account may have given it a new one meanwhile
  const s = useProject.getState();
  const d = s.designs.find((x) => x.id === id);
  useMissing.setState({ id: d ? null : wanted });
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

/**
 * Does what the address asks, then takes that off it, so a reload doesn't start another project. Returns the
 * description that came along with a new project, still to be sent.
 */
export function followAddress(): string | null {
  const { openId } = useProject.getState();
  if (isUnsaved(openId)) claimBlank(openId); // a first visit begins with a blank project
  const { search, pathname, hash } = window.location;
  const query = new URLSearchParams(search);
  const [start, open] = [query.get("start"), query.get("open")];
  if (start === null && open === null) return null;
  query.delete("start");
  query.delete("open");
  const described = start === null ? null : describedIn(hash);
  const rest = query.toString();
  window.history.replaceState(null, "", `${pathname}${rest ? `?${rest}` : ""}${described ? "" : hash}`);
  if (start !== null && isStart(start)) {
    startProject(start, described ?? {});
    return described?.say ?? null;
  }
  if (open !== null) void openProject(open);
  return null;
}
