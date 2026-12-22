"use client";
import { useEffect, useId, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";

type Props = {
  /** The button's text, and the dialog's heading unless `title` is given. */
  label: string;
  title?: string;
  /** The dialog's body. Mounted only while the dialog is open. */
  Dialog: ComponentType<{ onClose: () => void }>;
  /** To open it from elsewhere: pass both, and the button follows them. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/** The heading, the ✕ and the body in a native modal dialog, the same pattern as "Projects". Shown while it is mounted. */
export function Sheet({ title, Dialog, onClose }: { title: string; Dialog: Props["Dialog"]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  /** What had the focus before the dialog took it. */
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    const d = ref.current;
    opener.current ??= document.activeElement;
    if (d && !d.open) d.showModal();
    // It is taken out of the page while open, and then the browser gives the focus to nothing.
    return () => (opener.current as HTMLElement | null)?.focus();
  }, []);
  // In <body>, not in the top bar: the bar can hide its items in the "More" menu while a dialog is open.
  return createPortal(
    <dialog ref={ref} className="sheet" aria-labelledby={id} onClose={onClose} onCancel={onClose}>
      <div className="sheet-head">
        <h2 id={id}>{title}</h2>
        <button className="ghost" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <Dialog onClose={onClose} />
    </dialog>,
    document.body,
  );
}

/**
 * A top-bar item: a ghost button that opens a dialog. `<TopbarDialogButton label="Library" Dialog={LibraryDialog} />`.
 * The dialog has the `sheet` class, a heading and a close button; `Dialog` is its body.
 */
export function TopbarDialogButton({ label, title, Dialog, open, onOpenChange }: Props) {
  const [own, setOwn] = useState(false);
  const isOpen = open ?? own;
  const set = (next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  };
  return (
    <>
      <button className="ghost" onClick={() => set(true)}>
        {label}
      </button>
      {isOpen && <Sheet title={title ?? label} Dialog={Dialog} onClose={() => set(false)} />}
    </>
  );
}
