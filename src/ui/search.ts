/**
 * search.ts — the matching rules behind every searchable picker.
 *
 * Kept free of React so it can be unit tested (see __tests__/search.test.ts).
 *
 * How a name search works:
 *   1. Both the name and the query are "normalized": lower case, accents
 *      removed (é → e), and anything that is not a letter or digit becomes a
 *      space. So "Dan Heng • Imbibitor Lunae" becomes "dan heng imbibitor lunae".
 *   2. The query is split into words. A name matches when EVERY query word
 *      appears somewhere in it, in any order. "lunae dan" finds Imbibitor
 *      Lunae, "march 7" finds March 7th, "musket" finds Musketeer of Wild Wheat.
 *
 * How the filter chips work (characters):
 *   - Inside one group (Path, Element, Rarity) chips are OR:
 *     Fire + Ice = "Fire or Ice characters".
 *   - Between groups they are AND:
 *     Fire + The Hunt = "Fire characters of The Hunt".
 *   - A group with no chip selected does not filter at all.
 */
import type { CatalogCharacter } from "./contract";

export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip accent marks left over by NFD
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** True when every word of `query` appears in `name`. An empty query matches everything. */
export function matchesName(name: string, query: string): boolean {
  const words = normalize(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const hay = normalize(name);
  return words.every((w) => hay.includes(w));
}

export interface CharacterFilters {
  query: string;
  paths: string[];
  elements: string[];
  rarities: number[];
}

export const NO_FILTERS: CharacterFilters = { query: "", paths: [], elements: [], rarities: [] };

export function filterCharacters(list: CatalogCharacter[], f: CharacterFilters): CatalogCharacter[] {
  return list.filter(
    (c) =>
      matchesName(c.name, f.query) &&
      (f.paths.length === 0 || f.paths.includes(c.path)) &&
      (f.elements.length === 0 || f.elements.includes(c.element)) &&
      (f.rarities.length === 0 || f.rarities.includes(c.rarity)),
  );
}

/** Adds `value` to the list if missing, removes it if present (chip on/off). */
export function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/**
 * Distinct values of one field, in a stable order: the game's own order when
 * given (Paths and Elements as the game lists them), anything unknown after it
 * A to Z. Chips are built from the catalog this way, so a Path or Element added
 * by a future patch shows up as a chip with no UI change.
 */
export function distinct(values: string[], order: readonly string[] = []): string[] {
  const set = [...new Set(values)];
  const rank = (v: string) => {
    const i = order.indexOf(v);
    return i === -1 ? order.length : i;
  };
  return set.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** The in-game order of the character list filters. */
export const PATH_ORDER = [
  "Destruction",
  "The Hunt",
  "Erudition",
  "Harmony",
  "Nihility",
  "Preservation",
  "Abundance",
  "Remembrance",
  "Elation",
  "Finality",
] as const;
export const ELEMENT_ORDER = ["Physical", "Fire", "Ice", "Lightning", "Wind", "Quantum", "Imaginary"] as const;
