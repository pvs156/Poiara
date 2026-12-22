/** A budget against what is left to pay. Pure. It fits only when nothing is unpriced: until then nobody can say. */
import { formatUsd } from "./money";
import { unknownNames } from "./text";
import type { CostEstimate } from "./types";

export type Allowance = { kind: "over" | "unknown" | "within"; budgetCents: number; /** What is priced. */ knownCents: number; /** Budget minus priced: what the rest may cost. Negative when over. */ leftCents: number; unpriced: string[] };

export function allowanceOf(e: CostEstimate, budgetUsd: number): Allowance {
  const budgetCents = Math.round(budgetUsd * 100);
  const leftCents = budgetCents - e.remainingCents;
  const unpriced = unknownNames(e, "remaining");
  return { kind: leftCents < 0 ? "over" : unpriced.length ? "unknown" : "within", budgetCents, knownCents: e.remainingCents, leftCents, unpriced };
}

const usd = (cents: number) => formatUsd(cents).replace(/\.00$/, "");
/** The first few by name, the rest counted: the cost table lists them all. */
const few = (xs: string[]) => list(xs.length > 4 ? [...xs.slice(0, 3), `${xs.length - 3} more`] : xs);
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function allowanceText(a: Allowance): string {
  const priced = `Priced parts are about ${usd(a.knownCents)}`;
  if (a.kind === "over") return `${priced}, ${usd(-a.leftCents)} over your ${usd(a.budgetCents)} budget${a.unpriced.length ? `, before ${few(a.unpriced)}` : ""}.`;
  if (a.kind === "within") return `${priced}, within your ${usd(a.budgetCents)} budget, with nothing left unpriced.`;
  return `${priced}, leaving ${usd(a.leftCents)} of your ${usd(a.budgetCents)} for what has no price yet: ${few(a.unpriced)}. I can't confirm the full budget yet.`;
}
