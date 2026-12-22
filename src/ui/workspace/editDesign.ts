/** A change made by a control in the app, through the same edits as the chat's, in one `set`. */
import { applyEdits, EDITED_KEYS, type Edit } from "@/chat/edits";
import { useProject } from "@/model/store";
import { useGrowthNote } from "../state";

/** Applies the edits to the open design. Gives back why something was refused, in words. */
export function editDesign(edits: Edit[]): string[] {
  const { project, set } = useProject.getState();
  const { doc, refused, grown } = applyEdits(project, edits);
  const patch = Object.fromEntries(EDITED_KEYS.filter((k) => JSON.stringify(doc[k]) !== JSON.stringify(project[k])).map((k) => [k, doc[k]]));
  if (Object.keys(patch).length) set(patch);
  if (grown) useGrowthNote.getState().show(grown, project.shell);
  return refused;
}
