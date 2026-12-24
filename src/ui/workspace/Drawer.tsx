"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "../make/icons";
import { useOpener } from "../shell/useOpener";

/** A panel beside the robot. It takes the focus when it opens, Escape closes it, and the focus goes back where it was. */
export function Drawer({ id, title, onClose, children }: { id: string; title: string; onClose: () => void; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useOpener();
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <aside className="adjust" id={id} aria-labelledby={`${id}-title`} onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && onClose()}>
      <div className="adjust-head">
        <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <button className="icon-btn" aria-label={`Close ${title}`} onClick={onClose}>
          <Icon of="close" />
        </button>
      </div>
      <div className="adjust-body">{children}</div>
    </aside>
  );
}
