import { describe, expect, it } from "vitest";
import type { CatalogCharacter } from "../contract";
import { realCatalog } from "../realData";
import { distinct, ELEMENT_ORDER, filterCharacters, matchesName, NO_FILTERS, normalize, PATH_ORDER, toggle } from "../search";

const c = (name: string, path: string, element: string, rarity: 4 | 5): CatalogCharacter => ({
  id: name.toLowerCase(),
  name,
  path,
  element,
  rarity,
  base: { hp: 1, atk: 1, def: 1, spd: 100, taunt: 100 },
});
const LIST = [
  c("Seele", "The Hunt", "Quantum", 5),
  c("Dan Heng • Imbibitor Lunae", "Destruction", "Imaginary", 5),
  c("March 7th", "Preservation", "Ice", 4),
  c("Herta", "Erudition", "Ice", 4),
  c("Himeko", "Erudition", "Fire", 5),
];
const names = (l: CatalogCharacter[]) => l.map((x) => x.name);

describe("name search", () => {
  it("ignores case, accents and punctuation", () => {
    expect(normalize("Dan Heng • Imbibitor Lunae")).toBe("dan heng imbibitor lunae");
    expect(matchesName("Pokémon", "pokemon")).toBe(true);
    expect(matchesName("SEELE", "seel")).toBe(true);
  });

  it("matches every word, in any order", () => {
    expect(matchesName("Dan Heng • Imbibitor Lunae", "lunae dan")).toBe(true);
    expect(matchesName("March 7th", "march 7")).toBe(true);
    expect(matchesName("March 7th", "march 8")).toBe(false);
  });

  it("empty query matches everything", () => {
    expect(matchesName("Herta", "   ")).toBe(true);
  });
});

describe("character filters", () => {
  it("no filters keeps everyone", () => {
    expect(filterCharacters(LIST, NO_FILTERS)).toHaveLength(LIST.length);
  });

  it("chips in one group are OR", () => {
    expect(names(filterCharacters(LIST, { ...NO_FILTERS, elements: ["Fire", "Quantum"] }))).toEqual(["Seele", "Himeko"]);
  });

  it("chips across groups are AND", () => {
    const f = { ...NO_FILTERS, paths: ["Erudition"], elements: ["Ice"], rarities: [4] };
    expect(names(filterCharacters(LIST, f))).toEqual(["Herta"]);
    expect(filterCharacters(LIST, { ...f, rarities: [5] })).toEqual([]);
  });

  it("name search and chips combine", () => {
    expect(names(filterCharacters(LIST, { ...NO_FILTERS, query: "h", rarities: [5] }))).toEqual(["Dan Heng • Imbibitor Lunae", "Himeko"]);
  });

  it("toggle turns a chip on and off", () => {
    expect(toggle(toggle([], "Fire"), "Fire")).toEqual([]);
    expect(toggle(["Ice"], "Fire")).toEqual(["Ice", "Fire"]);
  });

  it("chip order follows the game, unknown values go last", () => {
    expect(distinct(["Harmony", "New Path", "Destruction", "Harmony"], PATH_ORDER)).toEqual(["Destruction", "Harmony", "New Path"]);
  });

  it("every Path and Element in the real catalog has a known spot", () => {
    const cat = realCatalog();
    for (const ch of cat.characters) {
      expect(PATH_ORDER as readonly string[]).toContain(ch.path);
      expect(ELEMENT_ORDER as readonly string[]).toContain(ch.element);
    }
  });

  it("every character, light cone and set has a picture URL", () => {
    const cat = realCatalog();
    const missing = [...cat.characters, ...cat.lightCones, ...cat.relicSets, ...cat.planarSets]
      .filter((x) => !x.image)
      .map((x) => x.name);
    // If this fails for a new kit: add its nanoka link to meta.sources (and, for a relic set, a SET_ICON line in images.ts).
    expect(missing).toEqual([]);
  });
});
