/**
 * Characters added in HSR 3.1 ("Light Slips the Gate, Shadow Greets the Throne"), with their current live kit
 * (checked on nanoka.cc, game version 4.7; no rework and no EX Eidolon):
 *   - Tribbie (5★ Harmony, Quantum): RES PEN buffer; her Ultimate Zone adds Additional DMG to every ally
 *     attack, and teammates' Ultimates trigger her AoE Follow-Up ATK. Scales on Max HP.
 *   - Mydei (5★ Destruction, Imaginary): loses HP to build Charge, enters "Vendetta" and auto-casts his
 *     Enhanced Skills, with an extra turn for "Godslayer Be God". Scales on Max HP, uses no Skill Points.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { mydei } from './mydei';
import { tribbie } from './tribbie';

export const V3_1_CHARACTERS: CharacterKit[] = [tribbie, mydei];
