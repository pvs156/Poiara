"use client";
import { TopbarDialogButton } from "../ext/TopbarDialogButton";
import { TemplateGrid } from "./LibraryCards";

/** The body of the "Library" dialog. Choosing a card closes it. */
export function LibraryDialog({ onClose }: { onClose: () => void }) {
  return (
    <>
      <p className="lib-intro">
        Ready designs to start from. Customize lets you change one first; Build takes you straight to its files. The designs you already have stay as they are.
      </p>
      <TemplateGrid onOpened={onClose} />
    </>
  );
}

export function LibraryButton() {
  return <TopbarDialogButton label="Library" title="Robot library" Dialog={LibraryDialog} />;
}
