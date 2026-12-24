/** What a reload would lose. The unsent chat message goes along; anything else is named, so the person can decide. */
import { useChat } from "@/chat/store";
import { isBlank } from "@/landing/links";
import { DESIGNS_KEY, useProject } from "@/model/store";
import { useDrafts } from "@/ui/workspace/drafts";

/** Only from one page load to the next, in this tab. */
const TYPED_KEY = "poiara.typed.v1";

export function keepDrafts(): void {
  const typed = Object.entries(useDrafts.getState().byDesign).filter(([, text]) => text.trim());
  try {
    if (typed.length) sessionStorage.setItem(TYPED_KEY, JSON.stringify(Object.fromEntries(typed)));
    else sessionStorage.removeItem(TYPED_KEY);
  } catch {
    // blocked: a reload then starts with an empty box
  }
}

export function restoreDrafts(): void {
  let kept: Record<string, unknown>;
  try {
    kept = (JSON.parse(sessionStorage.getItem(TYPED_KEY) ?? "{}") ?? {}) as Record<string, unknown>;
    sessionStorage.removeItem(TYPED_KEY);
  } catch {
    return;
  }
  const { designs, openId } = useProject.getState();
  const byDesign = { ...useDrafts.getState().byDesign };
  for (const [id, text] of Object.entries(kept)) {
    // A blank project that was never saved has another id after the reload.
    const at = designs.some((d) => d.id === id) ? id : openId;
    if (typeof text === "string" && !byDesign[at]) byDesign[at] = text;
  }
  useDrafts.setState({ byDesign });
}

/** The open project's latest changes are in the browser's storage, or there is nothing in it to lose. */
export function isStored(): boolean {
  const { designs, openId } = useProject.getState();
  const open = designs.find((d) => d.id === openId);
  if (!open || isBlank(open, useChat.getState().byDesign)) return true;
  try {
    const saved = JSON.parse(localStorage.getItem(DESIGNS_KEY) ?? "null") as { state?: { designs?: { id: string; updatedAt: string }[] } } | null;
    return !!saved?.state?.designs?.some((d) => d.id === open.id && d.updatedAt === open.updatedAt);
  } catch {
    return false;
  }
}

const TEXT = "textarea, input:not([type]), input:is([type=text], [type=number], [type=email], [type=search], [type=url])";

/** The name of a box, other than the chat's, that was typed in and still holds something. */
export function typedElsewhere(typedIn: Iterable<Element>): string | null {
  for (const el of typedIn) {
    if (!el.isConnected || !el.matches(TEXT) || el.closest(".composer")) continue;
    const box = el as HTMLInputElement;
    if (!box.value.trim()) continue;
    return box.getAttribute("aria-label") || box.labels?.[0]?.textContent?.trim() || box.placeholder || "a box on this page";
  }
  return null;
}
