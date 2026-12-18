/**
 * Characters added in HSR 2.0, with their current live kits (checked on nanoka.cc, game version 4.7):
 *   - Black Swan (5★ Nihility, Wind): Arcana DoT stacker. Live kit = her rework (nanoka "enhanced").
 *   - Sparkle (5★ Harmony, Quantum): Skill Point battery, CRIT DMG buffer. Live kit = her rework.
 *   - Misha (4★ Destruction, Ice): bouncing Ultimate fed by the team's Skill Points, Freeze.
 * None of them has an EX Eidolon. Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { blackswan } from './blackswan';
import { misha } from './misha';
import { sparkle } from './sparkle';

export const V2_0_CHARACTERS: CharacterKit[] = [blackswan, sparkle, misha];
