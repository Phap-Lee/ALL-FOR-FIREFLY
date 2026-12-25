/**
 * Starting Eidolon and Superimposition when you pick something, by rarity.
 * (lee 2026-12-17: 4★ characters come in at E6, 3★/4★ light cones at S5,
 * because those are easy to max in the game.)
 *
 * 5★ picks start at E0 / S1 (confirmed by lee 2026-12-22) so an E6 or S5 left over from a 4★ pick in the
 * same slot does not carry over to a limited character or light cone.
 * The exception is the standard-banner 5★ characters in STANDARD_FIVE_STARS:
 * they also start at E6 (lee 2026-12-18), since they keep coming from the
 * standard banner and 50/50 losses. Their light cones still follow rarity.
 *
 * A kit can name its own start instead (CharacterKit.defaultEidolon): the Trailblazer kits are
 * 5★ but start at E6, because the story hands out the Trailblazer's Eidolons.
 *
 * A saved build preset always wins over these: it is your own explicit setup.
 * To change a default, edit the numbers below; the tests in
 * __tests__/rarityDefaults.test.ts say what is expected.
 */
import type { StatKey } from "./gear";

/**
 * Standard-banner 5★ characters (kit ids) that start at E6 like a 4★.
 * Add a kit id here to give another 5★ the same treatment.
 */
export const STANDARD_FIVE_STARS: ReadonlySet<string> = new Set([
  "himeko",
  "welt",
  "clara",
  "gepard",
  "bronya",
  "yanqing",
  "bailu",
]);

/**
 * Characters whose Planar Sphere starts with something else than a DMG Boost (lee 2026-12-23): DMG Boost does nothing for
 * Elation DMG. Add a kit id here to give another character its own Sphere. It must be a main stat a Sphere can have.
 */
export const DEFAULT_SPHERE: Readonly<Record<string, StatKey>> = {
  sparxie: "atk_pct",
  yaoguang: "hp_pct",
  "silverwolf-lv999": "atk_pct",
  evanescia: "atk_pct",
  "trailblazer-elation": "atk_pct",
  "robinsummeretto": "hp_pct",
  pearl: "def_pct",
  aeonaha: "hp_pct",
  "firefly-afterflare": "hp_pct", // all her DMG is Contra-Break DMG: neither ATK nor DMG Boost counts
};

/** Eidolon a character starts at when picked (0–6). */
export function defaultEidolon(rarity: number, characterId?: string): number {
  if (characterId && STANDARD_FIVE_STARS.has(characterId)) return 6;
  return rarity <= 4 ? 6 : 0;
}

/** Superimposition a light cone starts at when picked (1–5). */
export function defaultSuperimposition(rarity: number): number {
  return rarity <= 4 ? 5 : 1;
}
