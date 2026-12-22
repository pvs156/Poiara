/** Marker components for the stand-ins: a visible label, so a test can see where a registration landed. */
import type { ReactElement } from "react";

export function mark(label: string): () => ReactElement {
  return function Mark() {
    return <span data-filled={label}>{label}</span>;
  };
}
export function button(label: string): () => ReactElement {
  return function Item() {
    return <button className="ghost">{label}</button>;
  };
}
