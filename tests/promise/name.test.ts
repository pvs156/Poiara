import { expect, it } from "vitest";
import { firstWords } from "@/model/suggestName";

it.each([
  ["A retro TV desk clock with a face that nods", "A retro TV desk clock with a face"],
  ["A clock that", "A clock that"],
  ["the", "the"],
  ["Supercalifragilisticexpialidocious-clock-for-my-desk", "Supercalifragilisticexpialidocious-clock"],
])("%s → %s", (words, name) => expect(firstWords(words)).toBe(name));
