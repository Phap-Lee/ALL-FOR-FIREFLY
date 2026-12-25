/**
 * The male Trailblazer, one kit per Path he has unlocked, each picked as its own character:
 *   - Trailblazer (Destruction) (5★ Physical, 1.0): Blast DPS with a two-mode Ultimate.
 *   - Trailblazer (Preservation) (5★ Fire, 1.0): team Shields, Taunt, ATK + DEF scaling.
 *   - Trailblazer (Harmony) (5★ Imaginary, 2.2): Backup Dancer Super Break support.
 *   - Trailblazer (Remembrance) (5★ Ice, 3.0): memosprite Mem, which charges from the team's Energy
 *     and gives one ally "Mem's Support" (True DMG on every hit).
 *   - Trailblazer (Elation) (5★ Lightning, 4.2): lets a teammate use their Elation Skill right away.
 *   - Trailblazer (Finality) (5★ Wind, 5.0 beta): gives enemies the team's Weaknesses and leads Finality Chorus.
 * All of them start at E6 when picked (`defaultEidolon: 6`): the game gives the Trailblazer's
 * Eidolons through the story. Kept as one list so src/kits/index.ts only needs one line.
 */
import type { CharacterKit } from '../../core/types';
import { trailblazerDestruction } from './trailblazer-destruction';
import { trailblazerElation } from './trailblazer-elation';
import { trailblazerFinality } from './trailblazer-finality';
import { trailblazerHarmony } from './trailblazer-harmony';
import { trailblazerPreservation } from './trailblazer-preservation';
import { trailblazerRemembrance } from './trailblazer-remembrance';

export const TRAILBLAZERS: CharacterKit[] = [trailblazerDestruction, trailblazerPreservation, trailblazerHarmony, trailblazerRemembrance, trailblazerElation, trailblazerFinality];
