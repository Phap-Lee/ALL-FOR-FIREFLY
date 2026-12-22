/**
 * Characters added in HSR 3.5 ("Before Their Deaths"), with their current live kit (checked on nanoka.cc, game version
 * 4.7; no rework and no EX Eidolon):
 *   - Hysilens (5★ Nihility, Physical): gives enemies DoTs on every ally attack; her Zone answers each DoT with one of her own.
 *   - Cerydra (5★ Harmony, Wind): backs one ally, whose Skill is played twice once she has 6 Charge.
 * Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { cerydra } from './cerydra';
import { hysilens } from './hysilens';

export const V3_5_CHARACTERS: CharacterKit[] = [hysilens, cerydra];
