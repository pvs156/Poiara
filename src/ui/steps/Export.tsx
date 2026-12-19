"use client";
import { useModel } from "../state";
import { useDerived } from "../derive";

/** The build pack contents arrive with plan Task 12. */
export function ExportStep({ onStartGuide }: { onStartGuide: () => void }) {
  const { issues } = useDerived();
  const status = useModel((s) => s.status);
  const ready = status === "ready" && issues.length === 0;
  return (
    <section>
      <h1>Export</h1>
      <p className="lede">Download everything you need, then follow the build guide.</p>
      <button className="primary big" disabled={!ready}>
        Download build pack
      </button>
      <button className="secondary big" onClick={onStartGuide}>
        Start the build guide
      </button>
    </section>
  );
}
