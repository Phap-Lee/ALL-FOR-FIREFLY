/**
 * Enemies. Numbers here are inputs you set to match the content you want to
 * test (Memory of Chaos, Apocalyptic Shadow, ...). DEF defaults to 200 + 10 * level.
 */
import type { EnemyDef } from '../../core/types';

/**
 * Practice target: does nothing on its turn, so damage per AV is pure team output.
 * Defaults roughly match a Lv95 endgame elite. Edit freely.
 */
export const trainingDummy: EnemyDef = {
  id: 'training-dummy',
  name: 'Training Dummy (Lv95 elite)',
  rank: 'elite',
  meta: {
    gameVersion: '4.2',
    status: 'custom',
    sources: [],
    notes: ['Custom target, not a real enemy. HP is large so the fight lasts a full cycle count.'],
  },
  level: 95,
  baseStats: { hp: 1_000_000, atk: 1000, spd: 158 },
  toughness: 160,
  weaknesses: ['quantum', 'wind', 'fire'],
  res: {},
  effectRes: 0.3,
  hitEnergy: 10, // Its attack always gives the hit ally 10 Energy.
  policy: {
    // Skips its turn. The engine treats slot 'basic' with no ability as a pass.
    chooseAction: () => ({ slot: 'basic' }),
  },
};

/** Weak adds for testing kill-based kits like Seele (Resurgence) without changing the dummy. */
export const fodderMob: EnemyDef = {
  id: 'fodder-mob',
  name: 'Fodder Mob (Lv95 normal)',
  rank: 'normal',
  meta: { gameVersion: '4.2', status: 'custom', sources: [], notes: ['Custom low-HP target for kill triggers.'] },
  level: 95,
  baseStats: { hp: 60_000, atk: 600, spd: 132 },
  toughness: 20,
  weaknesses: ['quantum', 'wind'],
  effectRes: 0.2,
  policy: { chooseAction: () => ({ slot: 'basic' }) },
};

export const ENEMIES: Record<string, EnemyDef> = Object.fromEntries(
  [trainingDummy, fodderMob].map((e) => [e.id, e]),
);
