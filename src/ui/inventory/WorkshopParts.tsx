"use client";
import { useId, useState } from "react";
import { getPart } from "@/catalog/parts";
import { classifyItem } from "@/inventory/fit";
import { addItem, isFull, removeItem, updateItem, type OwnedDraft } from "@/inventory/model";
import { MAX_OWNED_ITEMS, type OwnedItem } from "@/inventory/types";
import { useInventory } from "@/stores/inventory";
import { useWorkshopRequest } from "../ext/Workshop";
import { OwnedPartForm, takeFocus } from "./OwnedPartForm";
import { targetOf, type FormTarget } from "./requests";
import { answersLine, checkedLabel } from "./words";

function ItemRow({ item, onEdit, onDelete }: { item: OwnedItem; onEdit: () => void; onDelete: () => void }) {
  const { name } = getPart(item.partId);
  const { kind, reason } = classifyItem(item);
  const answers = answersLine(item);
  return (
    <li className="inv-item">
      <div className="inv-item-main">
        <strong>{name}</strong>
        <span className="inv-item-facts">
          {`${item.qty} × · `}
          <span className={item.checked ? "inv-have" : "inv-maybe"}>{checkedLabel(item)}</span>
        </span>
        {answers && <span className="inv-item-facts">{answers}</span>}
        {kind !== "fits" && (
          <span className={kind === "rejected" ? "inv-item-facts inv-no-fit" : "inv-item-facts"}>{`${kind === "rejected" ? "Does not fit." : "Does not count yet."} ${reason ?? ""}`}</span>
        )}
        {item.note && <span className="inv-item-facts inv-note">{item.note}</span>}
      </div>
      <span className="inv-item-actions">
        <button className="ghost" aria-label={`Edit your ${name}`} onClick={onEdit}>
          Edit
        </button>
        <button className="ghost" aria-label={`Delete your ${name}`} onClick={onDelete}>
          Delete
        </button>
      </span>
    </li>
  );
}

/** "Parts I have" in My Workshop: the one list of owned parts, shared by every design in this browser. */
export function WorkshopParts() {
  const request = useWorkshopRequest();
  // A new request while the dialog is up starts the section over.
  return <Section key={request ?? ""} request={request} />;
}

function Section({ request }: { request: string | null }) {
  const data = useInventory((s) => s.data);
  const setData = useInventory((s) => s.setData);
  const writeError = useInventory((s) => s.writeError);
  const id = useId();
  const [form, setForm] = useState<FormTarget | null>(() => targetOf(request, data.items));
  const [said, setSaid] = useState("");
  const [cameBack, setCameBack] = useState(false);

  // Deleted in another tab while its form was open here: back to the list.
  const editing = form?.mode === "edit" ? data.items.find((i) => i.id === form.id) : undefined;
  const full = isFull(data);
  // Asked to add, with no room: say so instead of showing a form that could not be saved.
  const noRoom = full && form?.mode === "add";
  const showForm = form !== null && !noRoom && (form.mode === "add" || editing !== undefined);

  const open = (target: FormTarget) => {
    setSaid("");
    setForm(target);
  };
  const back = (message: string) => {
    setForm(null);
    setCameBack(true);
    // A failed save has its own message; never say "Saved" over it.
    setSaid(useInventory.getState().writeError ? "" : message);
  };
  const save = (draft: OwnedDraft) => {
    const now = new Date().toISOString();
    if (form?.mode === "edit") setData((s) => updateItem(s, form.id, draft, now));
    else setData((s) => addItem(s, draft, { id: crypto.randomUUID(), now }));
    back(`Saved: ${getPart(draft.partId).name}.`);
  };
  const remove = (item: OwnedItem) => {
    const { name } = getPart(item.partId);
    if (!confirm(`Delete "${name}" from Parts I have?`)) return;
    setData((s) => removeItem(s, item.id));
    back(`Deleted: ${name}.`);
  };

  return (
    <section className="inv-section" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>Parts I have</h3>
      <p className="note">Add parts you already own. The ones you checked, and that fit, come off what you still need to buy.</p>
      {writeError ? (
        <p className="issue" role="alert">
          {writeError}
        </p>
      ) : (
        <p className="note">Saved in this browser only. Quantities are not reserved between designs.</p>
      )}
      <p className="ok inv-said" role="status">
        {said}
      </p>
      {showForm ? (
        <OwnedPartForm key={editing?.id ?? "new"} title={editing ? "Edit part" : "Add a part"} initial={editing ?? (form.mode === "add" ? { partId: form.partId } : {})} onSave={save} onCancel={() => back("")} />
      ) : (
        <>
          {full && (
            <p className={noRoom ? "issue" : "note"} role={noRoom ? "alert" : undefined}>
              {`The list is full: it holds ${MAX_OWNED_ITEMS} entries. Delete one to add another.`}
            </p>
          )}
          {data.items.length === 0 ? (
            <p className="inv-empty">Nothing here yet.</p>
          ) : (
            <ul className="inv-list">
              {data.items.map((item) => (
                <ItemRow key={item.id} item={item} onEdit={() => open({ mode: "edit", id: item.id })} onDelete={() => remove(item)} />
              ))}
            </ul>
          )}
          <button className="secondary" ref={cameBack ? takeFocus : undefined} disabled={full} onClick={() => open({ mode: "add" })}>
            Add a part
          </button>
        </>
      )}
    </section>
  );
}
