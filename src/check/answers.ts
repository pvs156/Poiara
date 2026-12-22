/** The answers the Check tab writes into `doc.intake`, the field it shares with the requirements card. Pure. */
import type { Intake } from "@/model/v1/intake";

export type Answers = Partial<Pick<Intake, "budgetUsd" | "canSolder" | "wifi">>;

/** The answers with this change: everything else is kept, and an undefined answer goes back to "not asked yet". */
export function withAnswers(intake: Intake | undefined, change: Answers): Intake | undefined {
  const next = Object.fromEntries(Object.entries({ ...intake, ...change }).filter(([, v]) => v !== undefined)) as Intake;
  return Object.keys(next).length ? next : undefined;
}

const MAX_BUDGET_USD = 100_000;
export const BUDGET_ERROR = "Enter an amount in US dollars, 0 or more, or leave it empty.";

/** What was typed in the budget box. Empty is no budget. An amount JSON can't hold would lose every saved answer, so it is refused. */
export function parseBudget(text: string): { ok: true; usd: number | undefined } | { ok: false } {
  const t = text.trim();
  if (!t) return { ok: true, usd: undefined };
  const usd = Number(t);
  return Number.isFinite(usd) && usd >= 0 && usd <= MAX_BUDGET_USD ? { ok: true, usd } : { ok: false };
}
