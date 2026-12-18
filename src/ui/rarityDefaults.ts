/**
 * Starting Eidolon and Superimposition when you pick something, by rarity.
 * (lee 2026-12-17: 4★ characters come in at E6, 3★/4★ light cones at S5,
 * because those are easy to max in the game.)
 *
 * 5★ picks start at E0 / S1 so an E6 or S5 left over from a 4★ pick in the
 * same slot does not carry over to a limited character or light cone.
 *
 * A kit can name its own start instead (CharacterKit.defaultEidolon): the Trailblazer kits are
 * 5★ but start at E6, because the story hands out the Trailblazer's Eidolons.
 *
 * A saved build preset always wins over these: it is your own explicit setup.
 * To change a default, edit the numbers below; the tests in
 * __tests__/rarityDefaults.test.ts say what is expected.
 */

/** Eidolon a character starts at when picked (0–6). */
export function defaultEidolon(rarity: number): number {
  return rarity <= 4 ? 6 : 0;
}

/** Superimposition a light cone starts at when picked (1–5). */
export function defaultSuperimposition(rarity: number): number {
  return rarity <= 4 ? 5 : 1;
}
