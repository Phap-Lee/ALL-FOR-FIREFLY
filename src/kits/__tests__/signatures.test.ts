import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '..';
import { LIGHT_CONES } from '../lightcones';

// Signature light cones (CharacterKit.signatureLightCone): the UI equips them at S1
// when you pick a 5★ character that has no saved preset.
describe('signature light cones', () => {
  const fiveStars = Object.values(CHARACTERS).filter((k) => k.rarity === 5);
  /** The Trailblazer has no signature light cone in the game, except on the Path of Finality (5.0). */
  const NO_SIGNATURE = new Set(['trailblazer-destruction', 'trailblazer-preservation', 'trailblazer-harmony', 'trailblazer-remembrance', 'trailblazer-elation']);

  it('every 5★ character names one (it may not be in the sim yet), except most Trailblazers', () => {
    expect(fiveStars.filter((k) => !k.signatureLightCone && !NO_SIGNATURE.has(k.id)).map((k) => k.id)).toEqual([]);
  });

  it('4★ characters have none', () => {
    expect(Object.values(CHARACTERS).filter((k) => k.rarity === 4 && k.signatureLightCone).map((k) => k.id)).toEqual([]);
  });

  it('each one that is in the sim is a 5★ cone of the same Path', () => {
    for (const k of fiveStars) {
      const lc = k.signatureLightCone ? LIGHT_CONES[k.signatureLightCone] : undefined;
      if (!lc) continue;
      expect({ id: k.id, rarity: lc.rarity, path: lc.path }).toEqual({ id: k.id, rarity: 5, path: k.path });
    }
  });

  it('no two characters share one (a beta rework is the same character as the live kit)', () => {
    const ids = fiveStars.filter((k) => k.signatureLightCone && !k.id.endsWith('-rework')).map((k) => k.signatureLightCone);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
