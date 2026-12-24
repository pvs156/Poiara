"use client";
import { useEffect, useId, useRef, useState } from "react";
import { getTemplate, type Template } from "@/catalog/templates";
import { isBuilt } from "@/model/built";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { hasPurchases } from "@/model/v1/sourcing";
import { checkpoint } from "@/stores/checkpoint";
import { templatePatch } from "@/templates/instantiate";
import { templateLabel, templateStatus } from "@/templates/status";

/** What Reset asks. It names what goes, so nobody loses rules or part swaps without being told. */
function question(t: Template, doc: ProjectDoc): string {
  const rules = doc.behavior?.rules.length ? " Your behavior rules are removed." : "";
  const swaps = doc.substitutes?.length ? " Your part swaps are undone." : "";
  const bought = hasPurchases(doc) ? " Parts you have already ordered may no longer match the parts list." : "";
  const built = isBuilt(doc) ? " This bot is already built: its printed pieces and wiring may no longer match the design." : "";
  return `Reset this design to ${t.name} v${t.version}? Its body, sizes, features, parts and wiring go back to the template's.${rules}${swaps}${bought}${built}`;
}

function resetTo(t: Template): boolean {
  const { project, set } = useProject.getState();
  if (!confirm(question(t, project))) return false;
  checkpoint("before-template-reset");
  const patch = templatePatch(t);
  // Colour is not part of a template, so it stays, as it does whenever the body is the same.
  if (patch.shell && project.shell.styleId === t.styleId) patch.shell = { ...patch.shell, params: { ...patch.shell.params, color: project.shell.params.color } };
  set(patch);
  return true;
}

function Label({ text, template }: { text: string; template: Template }) {
  const project = useProject((s) => s.project);
  const { kind, diffs } = templateStatus(project);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const open = at !== null;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAt(null);
      button.current?.focus();
    };
    const onPress = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setAt(null);
    };
    const onResize = () => setAt(null);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPress);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPress);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const toggle = () => {
    if (open) return setAt(null);
    // Fixed to the viewport, like the top bar's "More" menu, so the bar's own scrolling on a phone can't clip it.
    const r = button.current!.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 16);
    setAt({ top: r.bottom + 8, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) });
  };

  return (
    <div className="lib-from" ref={box} data-stays>
      <button ref={button} type="button" className="lib-label" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={text} title={text} onClick={toggle}>
        <span className="lib-caret" aria-hidden>
          ▾
        </span>
        <span className="lib-full">{text}</span>
        <span className="lib-short">{kind === "modified" ? "Modified" : text}</span>
      </button>
      {at && (
        <div className="lib-pop" id={id} role="group" aria-label="Template" style={{ top: at.top, left: at.left }}>
          <p className="lib-pop-status" role="status">
            {kind === "matches" && "Matches the template"}
            {kind === "modified" && `Changed from ${template.name} v${template.version}`}
            {kind === "older" && `Made from an older version. The library now has v${template.version}.`}
          </p>
          {kind === "matches" && <p>Same body, sizes, features, parts and wiring. Colour doesn&apos;t count.</p>}
          {kind === "older" && diffs.length > 0 && <p>What differs from v{template.version}:</p>}
          {diffs.length > 0 && (
            <ul>
              {diffs.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
          <p>No physical build recorded yet.</p>
          {kind !== "matches" && (
            <button
              type="button"
              className="msg-btn"
              onClick={() => {
                // The button goes away with the differences, so the keyboard goes back to the label.
                if (resetTo(template)) button.current?.focus();
              }}
            >
              Reset to template
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Beside the readiness badge: which template the open design came from, and whether it still matches. */
export function TemplateLabel() {
  const openId = useProject((s) => s.openId);
  const text = useProject((s) => templateLabel(s.project));
  const template = useProject((s) => (s.project.template ? getTemplate(s.project.template.id) : null));
  if (!text || !template) return null;
  // Keyed by design, so its popover closes when another one opens.
  return <Label key={openId} text={text} template={template} />;
}
