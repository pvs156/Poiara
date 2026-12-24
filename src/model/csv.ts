/**
 * One cell of a CSV table. Text that a spreadsheet would run as a formula ("=HYPERLINK(…)") gets a ' in front:
 * a design can come from a stranger's file. A pin that is only called "+" stays as it is.
 */
export function csvCell(v: string | number): string {
  const s = typeof v === "string" && /^[=+\-@\t\r][^]/.test(v) ? `'${v}` : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
