import { describe, expect, it } from 'vitest';
import {
  breakDamage,
  breakDotDamage,
  computeHit,
  contraBreakDamage,
  defMultiplier,
  elationDamage,
  maxToughnessMultiplier,
  punchlineMultiplier,
  resMultiplier,
  superBreakDamage,
} from './damage';

/**
 * In-game examples come from the Prydwen damage formula guide, where the author compared
 * the formula with damage numbers on screen (level 50 characters vs level 50 enemies, no crit).
 * https://www.prydwen.gg/star-rail/guides/damage-formula
 */
describe('normal hits vs in-game numbers (Prydwen)', () => {
  const same50 = { attackerLevel: 50, enemyLevel: 50, critRate: 0, critDmg: 0, critMode: 'noCrit' as const };

  it('Tingyun Basic ATK: 312 unbroken, 346 broken, 389 vs Lightning-weak', () => {
    const tingyun = { ...same50, multiplier: 0.6, scalingStat: 1062, dmgBonus: 0.258 + 0.1 };
    expect(Math.round(computeHit({ ...tingyun, res: 0.2, isBroken: false }).damage)).toBe(312);
    expect(Math.round(computeHit({ ...tingyun, res: 0.2, isBroken: true }).damage)).toBe(346);
    // Prydwen notes the game showed a number 1 away from this, from rounded stats on screen.
    expect(computeHit({ ...tingyun, res: 0, isBroken: false }).damage).toBeCloseTo(389.4, 0);
  });

  it('Qingque Basic ATK: 518, and 648 vs Quantum-weak', () => {
    const qq = { ...same50, multiplier: 0.7, scalingStat: 1432, dmgBonus: 0.186 + 0.15 + 0.1 };
    expect(Math.round(computeHit({ ...qq, res: 0.2, isBroken: false }).damage)).toBe(518);
    expect(Math.round(computeHit({ ...qq, res: 0, isBroken: false }).damage)).toBe(648);
  });
});

describe('DEF multiplier', () => {
  it('is 50% at equal level', () => {
    expect(defMultiplier({ attackerLevel: 80, enemyLevel: 80 })).toBeCloseTo(0.5, 10);
  });
  it('is 1000/2150 for a level 80 character vs a level 95 enemy', () => {
    expect(defMultiplier({ attackerLevel: 80, enemyLevel: 95 })).toBeCloseTo(1000 / 2150, 10);
  });
  it('DEF ignore and DEF reduction add together and stop at 0 DEF', () => {
    expect(defMultiplier({ attackerLevel: 80, enemyLevel: 95, defIgnore: 0.2 })).toBeCloseTo(0.5208333, 6);
    expect(defMultiplier({ attackerLevel: 80, enemyLevel: 95, defIgnore: 0.6, defReduction: 0.6 })).toBe(1);
  });
});

describe('RES multiplier', () => {
  it('is 1 - (RES - PEN)', () => {
    expect(resMultiplier(0.2)).toBeCloseTo(0.8);
    expect(resMultiplier(0, 0.25)).toBeCloseTo(1.25);
  });
  it('clamps RES between -100% and 90%', () => {
    expect(resMultiplier(0.2, 5)).toBe(2);
    expect(resMultiplier(1.5)).toBeCloseTo(0.1);
  });
});

describe('crit zone', () => {
  const base = { multiplier: 1, scalingStat: 1000, attackerLevel: 80, enemyLevel: 80, res: 0, isBroken: true };
  it('expected value uses CRIT Rate capped at 100%', () => {
    expect(computeHit({ ...base, critRate: 0.5, critDmg: 1 }).zones.crit).toBeCloseTo(1.5);
    expect(computeHit({ ...base, critRate: 1.3, critDmg: 1 }).zones.crit).toBeCloseTo(2);
  });
});

describe('Break and Super Break', () => {
  it('Max Toughness multiplier: 0.5 + toughness / 40 (display units)', () => {
    expect(maxToughnessMultiplier(120)).toBeCloseTo(3.5);
    expect(maxToughnessMultiplier(30)).toBeCloseTo(1.25);
  });

  /**
   * Community worked example (r/HonkaiStarRail, "Calculating & understanding Super Break"):
   * Xueyi Ultimate, MoC 12, level 80 vs level 95, 180 internal Toughness (= 60 display),
   * 200% Break Effect, Harmony MC A2 at 160%, DEF mult 0.52083, RES mult 1.25 -> 70641.6
   */
  it('Super Break matches the Xueyi worked example', () => {
    const dmg = superBreakDamage({
      attackerLevel: 80,
      enemyLevel: 95,
      defIgnore: 0.2,
      res: 0,
      resPen: 0.25,
      isBroken: true,
      breakEffect: 2,
      toughnessReduced: 60,
      superBreakMultiplier: 1.6,
    });
    expect(dmg).toBeCloseTo(70641.62, 1);
  });

  it('Break DMG = LvMult x ElementMult x ToughnessMult x (1+BE) x DEF x RES (formula check)', () => {
    const dmg = breakDamage({
      attackerLevel: 80,
      enemyLevel: 80,
      res: 0,
      element: 'physical',
      breakEffect: 1,
      maxToughness: 120,
    });
    expect(dmg).toBeCloseTo(3767.5533 * 2 * 3.5 * 2 * 0.5 * 1, 3);
  });

  it('Bleed is capped by 2 x LvMult x ToughnessMult', () => {
    const common = { attackerLevel: 80, enemyLevel: 80, res: 0, isBroken: true, breakEffect: 0, maxToughness: 40 };
    const small = breakDotDamage({ ...common, element: 'physical', enemyMaxHp: 10_000, enemyRank: 'normal' });
    expect(small).toBeCloseTo(0.16 * 10_000 * 0.5, 6);
    const huge = breakDotDamage({ ...common, element: 'physical', enemyMaxHp: 1e9, enemyRank: 'elite' });
    expect(huge).toBeCloseTo(2 * 3767.5533 * 1.5 * 0.5, 3);
  });

  it('Wind Shear scales with stacks; Imprisonment deals no damage', () => {
    const common = { attackerLevel: 80, enemyLevel: 80, res: 0, isBroken: true, breakEffect: 0, maxToughness: 40, enemyMaxHp: 1, enemyRank: 'boss' as const };
    expect(breakDotDamage({ ...common, element: 'wind', stacks: 3 })).toBeCloseTo(3 * 3767.5533 * 0.5, 3);
    expect(breakDotDamage({ ...common, element: 'imaginary' })).toBe(0);
  });
});

describe('Elation DMG (4.0)', () => {
  it('Punchline multiplier: 1 + 5P / (P + 240)', () => {
    expect(punchlineMultiplier(0)).toBe(1);
    expect(punchlineMultiplier(60)).toBeCloseTo(2, 12);
    expect(punchlineMultiplier(240)).toBeCloseTo(3.5, 12);
    expect(punchlineMultiplier(1e9)).toBeCloseTo(6, 4);
  });

  it('level x multiplier x CRIT x Elation x Punchline x merrymake x the enemy side', () => {
    const dmg = elationDamage({
      attackerLevel: 80, enemyLevel: 80, multiplier: 0.5, critRate: 0.5, critDmg: 1, elation: 0.6, punchline: 60, merrymake: 0.25, res: 0.2, defIgnore: 1, isBroken: true,
    }).damage;
    expect(dmg).toBeCloseTo(7535.107 * 0.5 * 1.5 * 1.6 * 2 * 1.25 * 0.8, 6);
  });

  it('says which constant to add for a level without a multiplier', () => {
    expect(() => elationDamage({ attackerLevel: 79, enemyLevel: 80, multiplier: 1, critRate: 0, critDmg: 0, elation: 0, punchline: 0, res: 0, isBroken: false })).toThrow(/ELATION_LEVEL_MULTIPLIER/);
  });
});

describe('Contra-Break DMG (5.0 beta)', () => {
  const flat = { attackerLevel: 80, enemyLevel: 80, res: 0, breakEffect: 0, critRate: 0, critDmg: 0 };

  it('an ability: 1600 x multiplier x Toughness Reduction / 10 x every zone', () => {
    const dmg = contraBreakDamage({
      ...flat, multiplier: 2, per: { toughnessReduced: 15 }, breakEffect: 1.5, breakDmgBonus: 0.2, critRate: 0.5, critDmg: 1, baseBonus: 0.3, boost: 0.25, vulnerability: 0.1, isBroken: false,
    }).damage;
    expect(dmg).toBeCloseTo(1600 * 2 * 1.5 * 2.5 * 1.2 * 1.5 * 1.3 * 1.25 * 1.1 * 0.5 * 0.9, 6);
  });

  it("the example from lee's formulas: Firefly • Afterflare's Enhanced Skill on one enemy deals about 46,000", () => {
    const zones = { ...flat, breakEffect: 2, critRate: 0.7, critDmg: 1.5, baseBonus: 0.3, isBroken: true };
    const all = contraBreakDamage({ ...zones, multiplier: 1.6, per: { toughnessReduced: 20 } }).damage;
    const bounce = contraBreakDamage({ ...zones, multiplier: 1.6, per: { toughnessReduced: 5 } }).damage;
    expect(all + 5 * bounce).toBeCloseTo(11_520 * 3 * 1.3 * 2.05 * 0.5, 6);
  });

  it('a filled bar: 1600 x (0.5 + Max Toughness / 40), the same for every Type', () => {
    expect(contraBreakDamage({ ...flat, multiplier: 1, per: { maxToughness: 120 }, isBroken: true }).damage).toBeCloseTo(1600 * 3.5 * 0.5, 6);
  });

  it('says which constant to add for a level without a multiplier', () => {
    expect(() => contraBreakDamage({ ...flat, attackerLevel: 79, multiplier: 1, per: { maxToughness: 1 }, isBroken: true })).toThrow(/CONTRA_BREAK_LEVEL_MULTIPLIER/);
  });
});
