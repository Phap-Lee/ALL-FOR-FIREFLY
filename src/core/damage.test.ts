import { describe, expect, it } from 'vitest';
import {
  breakDamage,
  breakDotDamage,
  computeHit,
  defMultiplier,
  maxToughnessMultiplier,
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
