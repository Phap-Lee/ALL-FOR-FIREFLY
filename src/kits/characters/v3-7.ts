/**
 * Characters added in HSR 3.7, with their current live kit (checked on nanoka.cc, game version 4.7; no rework and no EX Eidolon):
 *   - Cyrene (5★ Remembrance, Ice): fills all teammates' Ultimates once, then her memosprite Demiurge gives each Chrysos Heir an Ode.
 * The Odes themselves are in the teammates' files (see src/kits/odes.ts). Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { cyrene } from './cyrene';

export const V3_7_CHARACTERS: CharacterKit[] = [cyrene];
