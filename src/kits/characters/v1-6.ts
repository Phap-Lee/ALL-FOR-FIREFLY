/**
 * Characters added in HSR 1.6, with their current live kits (checked on nanoka.cc, game version 4.7):
 *   - Ruan Mei (5★ Harmony, Ice): Overtone, Break support, Thanatoplum Rebloom;
 *   - Dr. Ratio (5★ The Hunt, Imaginary): debuff-scaling Follow-Up ATK, Wiseman's Folly;
 *   - Xueyi (4★ Destruction, Quantum): Karma from Toughness removed, Follow-Up ATK.
 * None of them has a rework or an EX Eidolon. Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { drratio } from './drratio';
import { ruanmei } from './ruanmei';
import { xueyi } from './xueyi';

export const V1_6_CHARACTERS: CharacterKit[] = [ruanmei, drratio, xueyi];
