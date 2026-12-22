/** What is typed in the chat and not sent yet, for each project. This visit only: never saved. */
import { create } from "zustand";

export const useDrafts = create<{ byDesign: Record<string, string> }>()(() => ({ byDesign: {} }));

export const setDraft = (designId: string, text: string): void => useDrafts.setState((s) => ({ byDesign: { ...s.byDesign, [designId]: text } }));

/** A blank project was replaced by another: what was being typed goes along. */
export function moveDraft(from: string, to: string): void {
  const { [from]: text, ...rest } = useDrafts.getState().byDesign;
  if (text) useDrafts.setState({ byDesign: { ...rest, [to]: text } });
}
