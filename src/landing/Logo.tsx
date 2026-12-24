import { MARK } from "./mark";

export function Logo({ hidden = false }: { hidden?: boolean }) {
  return (
    <svg className="mark" viewBox="0 0 497 100" {...(hidden ? { "aria-hidden": true } : { role: "img", "aria-label": "Poiara" })} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      {MARK.map(([d, w]) => (
        <path key={d} d={d} strokeWidth={w} />
      ))}
    </svg>
  );
}
