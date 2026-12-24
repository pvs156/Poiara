/** The few signs of this page. They say nothing on their own: the button around them has the words. */
const PATHS = {
  tick: "m3 8.5 3.4 3.4L13 4.8",
  close: "m4 4 8 8M12 4l-8 8",
  send: "M8 13V3M3.5 7.5 8 3l4.5 4.5",
  more: "m6 3 5 5-5 5",
  file: "M4 2h5l3 3v9H4zM8 7v4M6 9.5 8 11.5l2-2",
  point: "m3.5 3 9.3 4.1-4.1 1.5L7 12.5z",
  back: "M10 3 5 8l5 5",
};
export function Icon({ of, size = 16 }: { of: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[of]} />
    </svg>
  );
}
