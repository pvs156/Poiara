import type { Part } from "./parts";

export type Country =
  | "US" | "IN" | "GB" | "DE" | "FR" | "IT" | "ES" | "NL" | "SE"
  | "PL" | "CA" | "MX" | "BR" | "AU" | "JP" | "SG" | "AE" | "other";

const STORES: Record<Exclude<Country, "other">, { name: string; host: string }> = {
  US: { name: "United States", host: "amazon.com" },
  IN: { name: "India", host: "amazon.in" },
  GB: { name: "United Kingdom", host: "amazon.co.uk" },
  DE: { name: "Germany", host: "amazon.de" },
  FR: { name: "France", host: "amazon.fr" },
  IT: { name: "Italy", host: "amazon.it" },
  ES: { name: "Spain", host: "amazon.es" },
  NL: { name: "Netherlands", host: "amazon.nl" },
  SE: { name: "Sweden", host: "amazon.se" },
  PL: { name: "Poland", host: "amazon.pl" },
  CA: { name: "Canada", host: "amazon.ca" },
  MX: { name: "Mexico", host: "amazon.com.mx" },
  BR: { name: "Brazil", host: "amazon.com.br" },
  AU: { name: "Australia", host: "amazon.com.au" },
  JP: { name: "Japan", host: "amazon.co.jp" },
  SG: { name: "Singapore", host: "amazon.sg" },
  AE: { name: "United Arab Emirates", host: "amazon.ae" },
};

export const COUNTRIES: { code: Country; name: string }[] = [
  ...(Object.entries(STORES) as [Exclude<Country, "other">, { name: string }][])
    .map(([code, s]) => ({ code, name: s.name }))
    .sort((a, b) => a.name.localeCompare(b.name)),
  { code: "other", name: "Somewhere else" },
];

export const COUNTRY_CODES = COUNTRIES.map((c) => c.code) as [Country, ...Country[]];

export const OTHER_NOTE = "No Amazon store for your country yet; these links ship internationally.";

export function isCountry(v: unknown): v is Country {
  return v === "other" || (typeof v === "string" && v in STORES);
}

/** Country from a BCP 47 language tag's region subtag. No region → US; a region without a store → "other". */
export function defaultCountry(language: string): Country {
  let region: string | undefined;
  try {
    region = new Intl.Locale(language).region;
  } catch {
    return "US";
  }
  if (!region) return "US";
  return isCountry(region) ? region : "other";
}

export function buyLinks(part: Pick<Part, "search" | "aliSearch">, country: Country): { label: string; url: string }[] {
  const host = country === "other" ? "amazon.com" : STORES[country].host;
  const label = "Amazon." + host.slice("amazon.".length);
  return [
    { label, url: `https://www.${host}/s?k=${encodeURIComponent(part.search)}` },
    { label: "AliExpress", url: `https://www.aliexpress.com/wholesale?SearchText=${encodeURIComponent(part.aliSearch)}` },
  ];
}
