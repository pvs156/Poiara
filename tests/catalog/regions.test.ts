import { describe, it, expect } from "vitest";
import { buyLinks, COUNTRIES, defaultCountry, OTHER_NOTE } from "@/catalog/regions";

describe("regional store links", () => {
  it("links each country to its own Amazon store", () => {
    const p = { search: "SG90 micro servo", aliSearch: "SG90 servo" };
    expect(buyLinks(p, "IN")[0]).toEqual({ label: "Amazon.in", url: "https://www.amazon.in/s?k=SG90%20micro%20servo" });
    expect(buyLinks(p, "GB")[0].url).toMatch(/^https:\/\/www\.amazon\.co\.uk\/s\?k=/);
    expect(buyLinks(p, "JP")[0].url).toMatch(/^https:\/\/www\.amazon\.co\.jp\//);
    expect(buyLinks(p, "IN")[1]).toEqual({ label: "AliExpress", url: "https://www.aliexpress.com/wholesale?SearchText=SG90%20servo" });
  });
  it("falls back to amazon.com and AliExpress elsewhere", () => {
    const l = buyLinks({ search: "x", aliSearch: "y" }, "other");
    expect(l.map((x) => x.label)).toEqual(["Amazon.com", "AliExpress"]);
    expect(OTHER_NOTE).toBe("No Amazon store for your country yet; these links ship internationally.");
  });
  it("has all 17 stores plus somewhere else", () => {
    expect(COUNTRIES).toHaveLength(18);
    expect(COUNTRIES.at(-1)).toEqual({ code: "other", name: "Somewhere else" });
    const names = COUNTRIES.slice(0, -1).map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
  it.each([["en-IN", "IN"], ["en-GB", "GB"], ["de-DE", "DE"], ["pt-BR", "BR"], ["en", "US"], ["en-ZA", "other"], ["", "US"], ["zh-Hant-TW", "other"], ["not a locale!!", "US"]])(
    "defaultCountry(%s) is %s",
    (lang, want) => expect(defaultCountry(lang)).toBe(want),
  );
});
