"use client";
import { Component, type ReactNode } from "react";
import { slotComponents, type ExtEntry } from "./index";
import { REPLACES_OWNER, type SlotId, type SlotProps } from "./types";

/** Keeps one stream's bug from blanking a shared screen: a component that throws renders `fallback` (nothing by default), and the error is logged. */
export class ExtBoundary extends Component<{ label: string; fallback?: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error(`[ext] ${this.props.label} failed and was left out`, error);
  }
  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}

type Props<K extends SlotId> = {
  name: K;
  /** The default content of a REPLACES slot: shown while its owner has registered nothing, or when the owner's component fails. */
  fallback?: ReactNode;
  /** For tests: a registry other than the shipped one. */
  exts?: ExtEntry[];
} & SlotProps[K];

/**
 * Renders each stream's component for this slot, in the fixed order a, b, c, d1, d2, e, f, g, h, i, each inside its
 * own error boundary. It adds no element of its own. For the three REPLACES slots only the owner's component is used.
 */
export function Slot<K extends SlotId>({ name, fallback, exts, ...rest }: Props<K>) {
  const props = rest as unknown as SlotProps[K] & object;
  const parts = slotComponents(name, exts);
  if (REPLACES_OWNER[name]) {
    const own = parts[0];
    if (!own) return <>{fallback ?? null}</>;
    return (
      <ExtBoundary label={`stream ${own.id} in ${name}`} fallback={fallback}>
        <own.Component {...props} />
      </ExtBoundary>
    );
  }
  return (
    <>
      {parts.map(({ id, Component: Part }) => (
        <ExtBoundary key={id} label={`stream ${id} in ${name}`}>
          <Part {...props} />
        </ExtBoundary>
      ))}
    </>
  );
}
