/**
 * Characters added in HSR 1.5, with their current live kits (checked on nanoka.cc, game version 4.7):
 *   - Argenti (5★ Erudition, Physical): one 180 Energy bar, two Ultimates, Apotheosis;
 *   - Hanya (4★ Harmony, Physical): Burden (Skill Points back), SPD/ATK Ultimate;
 *   - Huohuo (5★ Abundance, Wind): her REWORK (Divine Provision from Skill and Ultimate, 3 turns).
 * None of them has an EX Eidolon. Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { argenti } from './argenti';
import { hanya } from './hanya';
import { huohuo } from './huohuo';

export const V1_5_CHARACTERS: CharacterKit[] = [argenti, huohuo, hanya];
