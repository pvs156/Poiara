"use client";
/** Placeholder until the build guide lands (plan Task 11). */
export function GuidePlayer({ onExit }: { onExit: () => void }) {
  return (
    <div className="boot">
      The build guide is coming next. <button onClick={onExit}>Back to design</button>
    </div>
  );
}
