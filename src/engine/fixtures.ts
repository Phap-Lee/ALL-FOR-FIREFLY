/**
 * Small hand-made kits and enemies for tests and demos. Not real characters: every number
 * is chosen to make the math easy to check by hand.
 */

import { flat } from '../core/scaling';
import type { CharacterBuild, CharacterKit, Element, EnemyDef, Path, StatBlock, TargetType } from '../core/types';

export interface SimpleKitOptions {
  id: string;
  element?: Element;
  path?: Path;
  atk?: number;
  hp?: number;
  spd: number;
  maxEnergy?: number;
  basic?: { dmg: number; toughness?: number; target?: TargetType; adj?: number };
  skill?: { dmg: number; toughness?: number; target?: TargetType; adj?: number; adjToughness?: number };
  ult?: { dmg: number; toughness?: number; target?: TargetType };
}

export function simpleKit(o: SimpleKitOptions): CharacterKit {
  const b = o.basic ?? { dmg: 1, toughness: 10 };
  const s = o.skill ?? { dmg: 2, toughness: 20 };
  const u = o.ult ?? { dmg: 4, toughness: 30 };
  const eid = { name: '-', text: '-' };
  return {
    id: o.id,
    name: o.id,
    rarity: 4,
    path: o.path ?? 'hunt',
    element: o.element ?? 'quantum',
    meta: { gameVersion: 'test', status: 'custom', sources: [] },
    baseStats: { hp: o.hp ?? 1000, atk: o.atk ?? 1000, def: 500, spd: o.spd },
    ultResource: { key: 'energy', label: 'Energy', cost: o.maxEnergy ?? 120, max: o.maxEnergy ?? 120 },
    abilities: {
      basic: {
        name: 'Basic',
        text: '',
        tags: ['basic'],
        target: b.target ?? 'singleEnemy',
        toughness: { main: b.toughness ?? 10 },
        params: { dmg: flat(b.dmg), ...(b.adj !== undefined ? { adj: flat(b.adj) } : {}) },
      },
      skill: {
        name: 'Skill',
        text: '',
        tags: ['skill'],
        target: s.target ?? 'singleEnemy',
        toughness: { main: s.toughness ?? 20, adjacent: s.adjToughness },
        params: { dmg: flat(s.dmg), ...(s.adj !== undefined ? { adj: flat(s.adj) } : {}) },
      },
      ult: {
        name: 'Ult',
        text: '',
        tags: ['ult'],
        target: u.target ?? 'singleEnemy',
        toughness: { main: u.toughness ?? 30, all: u.toughness ?? 30 },
        params: { dmg: flat(u.dmg) },
      },
    },
    traces: {
      minor: {},
      a2: { name: '-', text: '-' },
      a4: { name: '-', text: '-' },
      a6: { name: '-', text: '-' },
    },
    eidolons: { 1: eid, 2: eid, 3: eid, 4: eid, 5: eid, 6: eid },
  };
}

export function simpleBuild(id: string, relicStats: StatBlock = {}): CharacterBuild {
  return { characterId: id, eidolon: 0, relicSets: [], relicStats };
}

export function dummyEnemy(o: Partial<EnemyDef> & { id: string }): EnemyDef {
  return {
    name: o.id,
    rank: 'normal',
    meta: { gameVersion: 'test', status: 'custom', sources: [] },
    level: 80,
    baseStats: { hp: 1e12, atk: 500, spd: 100 },
    toughness: 1000,
    weaknesses: [],
    ...o,
  };
}
