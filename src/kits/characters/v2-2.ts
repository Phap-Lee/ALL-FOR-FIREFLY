/**
 * Characters added in HSR 2.2 ("Then Wake to Weep"), with their current live kits (checked on nanoka.cc,
 * game version 4.7):
 *   - Robin (5★ Harmony, Physical): DMG% Skill, CRIT DMG Talent, Concerto Ultimate (team ATK + Additional
 *     DMG after every ally attack, she leaves the Action Order while it lasts).
 *   - Boothill (5★ The Hunt, Physical): Standoff duel, Enhanced Basic ATK, Pocket Trickshot Break DMG.
 * Trailblazer (Harmony) also came out in 2.2; that kit lives in trailblazer-harmony.ts (TRAILBLAZERS).
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { boothill } from './boothill';
import { robin } from './robin';

export const V2_2_CHARACTERS: CharacterKit[] = [robin, boothill];
