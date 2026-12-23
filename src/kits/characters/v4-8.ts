/**
 * Characters added in HSR 4.8, with their current live kit (checked on nanoka.cc, game version 4.8; no rework and no EX Eidolon):
 *   - Ellen (5★ Destruction, Ice): Basic ATK damage dealer with a summon ("Sharkboo").
 *   - Astra Yao (5★ Harmony, Quantum): buffer for Basic ATK DMG, with an extra joint effect next to Ellen ("Zoned In on Zero").
 */
import type { CharacterKit } from '../../core/types';
import { astraYao } from './astrayao';
import { ellen } from './ellen';

export const V4_8_CHARACTERS: CharacterKit[] = [ellen, astraYao];
