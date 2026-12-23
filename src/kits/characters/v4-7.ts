/**
 * Characters added in HSR 4.7, with their current live kit (checked on nanoka.cc, game version 4.8; no rework and no EX Eidolon):
 *   - Aeon ★ Aha (5★ Elation, Quantum): enabler of the Elation Path. "Emanator of Elation", "Faces of Elation", True DMG after an Aha Instant.
 */
import type { CharacterKit } from '../../core/types';
import { aeonAha } from './aeonaha';

export const V4_7_CHARACTERS: CharacterKit[] = [aeonAha];
