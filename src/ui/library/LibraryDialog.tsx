"use client";
import { TopbarDialogButton } from "../ext/TopbarDialogButton";
import { TemplateGrid } from "./LibraryCards";

/** The body of the "Library" dialog. Choosing a card closes it. */
export function LibraryDialog({ onClose }: { onClose: () => void }) {
  return (
    <>
      <p className="lib-intro">
        Ready designs to start from. Customize changes one first; Build goes straight to its files. A design you already have stays as it is.
      </p>
      <TemplateGrid onOpened={onClose} />
    </>
  );
}

export function LibraryButton() {
  return <TopbarDialogButton label="Library" title="Robot library" Dialog={LibraryDialog} />;
}
