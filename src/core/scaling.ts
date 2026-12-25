/**
 * Ability level scaling.
 *
 * HSR abilities follow a few fixed growth curves. If you know the value at the
 * "anchor" level (Lv6 for Basic ATK, Lv10 for Skill/Ult/Talent, i.e. what the
 * wiki shows for a maxed trace without eidolons), the curve gives every other
 * level, including the E3/E5 levels (Lv7 basic, Lv12 others) and Lv15.
 *
 * Checked against known tables:
 *   basic: Bronya Basic 50% (Lv1) .. 100% (Lv6) .. 110% (Lv7)
 *   skill: Seele (pre-4.2) Skill 110% (Lv1) .. 220% (Lv10) .. 242% (Lv12)
 *   ult  : Seele (pre-4.2) Ult 255% (Lv1) .. 425% (Lv10) .. 459% (Lv12)
 *          Bronya Ult ATK 33% (Lv1) .. 55% (Lv10) .. 59.4% (Lv12)
 * Some talents and buffs use other curves. When the wiki shows a full table,
 * put it in Scaling.table instead and the curve is ignored.
 */
import type { CurveName, Scaling } from './types';

/** Ratio to the anchor value, index 0 = Lv1. */
export const CURVES: Record<Exclude<CurveName, 'flat'>, readonly number[]> = {
  // anchor Lv6: +10% of anchor per level from 50%
  basic: [0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4],
  // anchor Lv10
  skill: [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8125, 0.875, 0.9375, 1.0, 1.05, 1.1, 1.15, 1.2, 1.25],
  ult: [0.6, 0.64, 0.68, 0.72, 0.76, 0.8, 0.85, 0.9, 0.95, 1.0, 1.04, 1.08, 1.12, 1.16, 1.2],
};

/** Value of a scaled number at `level` (1-based). Levels past the table clamp to its end. */
export function valueAt(s: Scaling, level: number): number {
  if (s.table && s.table.length > 0) {
    const i = Math.min(Math.max(level, 1), s.table.length) - 1;
    return s.table[i]!;
  }
  if (s.curve === 'flat') return s.at;
  const curve = CURVES[s.curve];
  const i = Math.min(Math.max(level, 1), curve.length) - 1;
  return round6(s.at * curve[i]!);
}

function round6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

// Short helpers so kit files read like the in-game text.
/** Basic ATK number, given its Lv6 value. */
export const basic = (lv6: number): Scaling => ({ at: lv6, curve: 'basic' });
/** Skill/Talent number, given its Lv10 value. */
export const skill = (lv10: number): Scaling => ({ at: lv10, curve: 'skill' });
/** Ultimate number, given its Lv10 value. */
export const ult = (lv10: number): Scaling => ({ at: lv10, curve: 'ult' });
/** Number that does not change with level. */
export const flat = (v: number): Scaling => ({ at: v, curve: 'flat' });
/** Explicit table, index 0 = Lv1. */
export const table = (values: number[]): Scaling => ({ at: values[9] ?? values[values.length - 1] ?? 0, curve: 'flat', table: values });

/** Default max ability level without eidolons. Memosprite Skill and Memosprite Talent max out at Lv6 (nanoka 3.0). */
export const DEFAULT_LEVELS = { basic: 6, skill: 10, ult: 10, talent: 10, enhancedBasic: 6, enhancedSkill: 10, memoSkill: 6, memoTalent: 6, technique: 1, elationSkill: 10, finalitySkill: 10, assistSkill: 10, linkBasic: 6, eidolon: 1 } as const;
