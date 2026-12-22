"use client";
import { useProject } from "@/model/store";
import { displayName } from "@/model/designs";
import { checklistName, shoppingChecklistHtml } from "@/sourcing/checklist";
import { useInventory } from "@/stores/inventory";

/** Downloads the open design's shopping checklist, as it is at the press. The same page is in the build pack. */
function download() {
  const { project, designs, openId } = useProject.getState();
  const design = designs.find((d) => d.id === openId) ?? designs[0];
  const name = displayName(design);
  const html = shoppingChecklistHtml({
    doc: project,
    designName: name,
    createdAt: new Date().toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    inventory: useInventory.getState().data.items,
  });
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = checklistName(name);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function ChecklistButton() {
  const hasParts = useProject((s) => s.project.parts.length > 0);
  if (!hasParts) return null;
  return (
    <div className="src-checklist">
      <button type="button" className="secondary" onClick={download}>
        Download shopping checklist
      </button>
      <span className="src-hint">A page to print or open on your phone: what each part must match, with a drawing.</span>
    </div>
  );
}
