/**
 * Characters added in HSR 4.4, with their current live kit (checked on nanoka.cc, game version 4.8; no rework and no EX Eidolon):
 *   - Himeko • Nova (5★ Erudition, Fire): main DPS whose Assist Skill the whole team can use.
 *   - Rin Tohsaka (5★ Erudition, Quantum): Skill DPS who turns Skill Points into Gem Energy. Joint Follow-Up ATK with Archer.
 *   - Gilgamesh (5★ Destruction, Lightning): gets faster with every action of the team. Joint Follow-Up ATK with Saber.
 */
import type { CharacterKit } from '../../core/types';
import { gilgamesh } from './gilgamesh';
import { himekoNova } from './himekonova';
import { rinTohsaka } from './rintohsaka';

export const V4_4_CHARACTERS: CharacterKit[] = [himekoNova, rinTohsaka, gilgamesh];
