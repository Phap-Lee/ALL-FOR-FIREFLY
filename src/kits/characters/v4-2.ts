/**
 * Characters added in HSR 4.2, with their current live kit (checked on nanoka.cc, game version 4.7; no rework and no EX Eidolon):
 *   - Silver Wolf LV.999 (5★ Elation, Imaginary): no Energy, Hidden MMR, three huge Enhanced Basic ATKs in "Godmode Player".
 *   - Evanescia (5★ Elation, Physical): Energy and Certified Banger feed each other, Master Fox's Follow-Up ATKs.
 * Trailblazer (Elation) also came out in 4.2; that kit lives in trailblazer-elation.ts (TRAILBLAZERS).
 */
import type { CharacterKit } from '../../core/types';
import { evanescia } from './evanescia';
import { silverWolfLv999 } from './silverwolf-lv999';

export const V4_2_CHARACTERS: CharacterKit[] = [silverWolfLv999, evanescia];
