/** Writing money down. Pure. Owner: stream D1. */

/** "$42.10". Cents are always shown, so every surface matches to the cent. */
export function formatUsd(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}$${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
