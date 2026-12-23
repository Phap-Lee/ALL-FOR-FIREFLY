/**
 * Characters added in HSR 4.5, with their current live kit (checked on nanoka.cc, game version 4.8; no rework and no EX Eidolon):
 *   - Robin • Summeretto (5★ Remembrance, Wind): Vibes, Fever and the Summer Songbirds. DEF ignore, DMG taken and a 100% advance for the team.
 *   - Aventurine • Waveflair (5★ Elation, Quantum): Elation DPS fed by the attacks of his teammates.
 */
import type { CharacterKit } from '../../core/types';
import { aventurineWaveflair } from './aventurinewaveflair';
import { robinSummeretto } from './robinsummeretto';

export const V4_5_CHARACTERS: CharacterKit[] = [robinSummeretto, aventurineWaveflair];
