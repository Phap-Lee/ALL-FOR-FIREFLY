/**
 * Characters added in HSR 3.4 ("For the Sun is Set to Die"), with their current live kit
 * (checked on nanoka.cc, game version 4.7; no rework and no EX Eidolon):
 *   - Phainon (5★ Destruction, Physical): transforms into Khaslana, sends his team away and fights 8 extra turns alone.
 *   - Saber (5★ Destruction, Wind): stores Core Resonance and turns it into Energy for a 360-Energy AoE Ultimate.
 *   - Archer (5★ The Hunt, Quantum): up to 5 Skills in one turn for 2 Skill Points each.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { archer } from './archer';
import { phainon } from './phainon';
import { saber } from './saber';

export const V3_4_CHARACTERS: CharacterKit[] = [phainon, saber, archer];
