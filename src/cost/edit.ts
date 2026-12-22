/** Changing doc.costs. Pure: each returns the next value, or undefined when nothing is left to save. Owner: stream D1. */
import type { Costs } from "@/model/v1/costs";
import type { Supplier } from "./text";

const MAX_USD = 99_999;

/** A typed amount in dollars, rounded to whole cents; "1,299" is 1299. Empty is unknown; anything else that is not 0 to 99999 is refused. */
export function parseUsd(text: string): { ok: true; usd: number | undefined } | { ok: false } {
  const t = text.trim();
  if (!t) return { ok: true, usd: undefined };
  if (!/^((\d+|\d{1,3}(,\d{3})+)(\.\d*)?|\.\d+)$/.test(t)) return { ok: false };
  const usd = Number(t.replaceAll(",", ""));
  return usd > MAX_USD ? { ok: false } : { ok: true, usd: Math.round(usd * 100) / 100 };
}

const isEmpty = (v: unknown) => v === undefined || (typeof v === "object" && v !== null && Object.keys(v).length === 0);
/** Without its empty entries; undefined when none is left. */
function tidy<T extends object>(value: T): T | undefined {
  const next = Object.fromEntries(Object.entries(value).filter(([, v]) => !isEmpty(v))) as T;
  return isEmpty(next) ? undefined : next;
}

/** Your price for one line, at the supplier chosen now. */
export function withPrice(costs: Costs | undefined, key: string, usd: number | undefined): Costs | undefined {
  const supplier = costs?.supplier ?? "amazon";
  const prices = { ...costs?.overrides?.[supplier] };
  if (usd === undefined) delete prices[key];
  else prices[key] = usd;
  return tidy({ ...costs, overrides: tidy({ ...costs?.overrides, [supplier]: prices }) });
}
export const clearedPrice = (costs: Costs | undefined, key: string) => withPrice(costs, key, undefined);

export type AmountField = "spoolUsd" | "serviceQuoteUsd" | "shippingUsd" | "taxUsd";
export const withAmount = (costs: Costs | undefined, field: AmountField, usd: number | undefined): Costs | undefined => tidy({ ...costs, [field]: usd });
export const withSupplier = (costs: Costs | undefined, supplier: Supplier): Costs | undefined => tidy({ ...costs, supplier });
export const withPrinting = (costs: Costs | undefined, printing: NonNullable<Costs["printing"]>): Costs | undefined => tidy({ ...costs, printing });
export const withExtra = (costs: Costs | undefined, id: string, have: boolean): Costs | undefined =>
  tidy({ ...costs, haveExtras: [...(costs?.haveExtras ?? []).filter((x) => x !== id), ...(have ? [id] : [])] });
