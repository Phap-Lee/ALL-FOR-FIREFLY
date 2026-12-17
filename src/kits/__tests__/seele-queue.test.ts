import { describe, expect, it } from 'vitest';
import type { CharacterKit } from '../../core/types';
import { Battle } from '../../engine/battle';
import { dummyEnemy, simpleBuild } from '../../engine/fixtures';
import { seele } from '../characters/seele';

/**
 * Seele's Resurgence in the real engine, with the shared first-in, first-out action queue
 * (rules from lee, 2026-12-17). The enemy is 1 HP fodder that respawns, so every hit kills.
 */
function seeleOrder(opts: { fillBeforeSkillKill?: boolean; fillDuringExtraTurn?: boolean }): string[] {
  const skill = seele.abilities.skill;
  const kit: CharacterKit = {
    ...seele,
    abilities: {
      ...seele.abilities,
      skill: {
        ...skill,
        run(a) {
          const extra = !!a.self.data.inExtraTurn;
          const fill = extra ? opts.fillDuringExtraTurn : opts.fillBeforeSkillKill;
          if (fill && !a.self.data.filled) {
            a.self.data.filled = true;
            a.api.gainEnergy(a.self, 1000, { fixed: true }); // the Ult is full BEFORE the kill
          }
          skill.run!(a);
        },
      },
    },
  };
  const b = new Battle({ maxAv: 100 }); // Seele (115 SPD) gets one normal turn
  b.addCharacter({ kit, build: simpleBuild('seele') });
  b.addEnemy({ def: dummyEnemy({ id: 'fodder', baseStats: { hp: 1, atk: 1, spd: 1 } }), respawn: true });
  b.run();
  // skill* = action in an extra turn (Resurgence), FUA = her automatic Skill (a follow-up).
  return b.events
    .filter((e) => e.actorId === 'seele' && e.action !== 'other') // drop the Technique at AV 0
    .map((e) => (e.action === 'followup' ? 'FUA' : e.extraTurn ? `${e.action}*` : e.action));
}

describe('Seele Resurgence uses the shared action queue', () => {
  // Every kill is +10 Energy and her auto-Skill fires after almost every hit here, so the
  // chain runs long. The comments list the queue (oldest first) after each step.
  it('Ult full before the Skill kill: Ult plays first, its kill queues a 2nd Resurgence behind the 1st', () => {
    expect(seeleOrder({ fillBeforeSkillKill: true }).slice(0, 5)).toEqual([
      'skill', // Ult filled, then the kill: [Ult, Resurgence 1, FUA 1]
      'ult', // the Ult kill queues Resurgence 2 at the back: [Resurgence 1, FUA 1, Resurgence 2]
      'skill*', // Resurgence 1 (its kill does not chain): [FUA 1, Resurgence 2, FUA 2]
      'FUA',
      'skill*', // Resurgence 2, granted by the Ult kill
    ]);
  });

  it('Ult pressed during Resurgence waits until the extra turn is over', () => {
    expect(seeleOrder({ fillDuringExtraTurn: true })).toEqual([
      'skill', // kill: [Resurgence 1, FUA 1]
      'skill*', // Ult filled here, before FUA 2 was triggered: [FUA 1, Ult, FUA 2]
      'FUA',
      'ult', // the Ult kill grants another Resurgence: [FUA 2, Resurgence 2]
      'FUA',
      'skill*',
      'FUA',
    ]);
  });
});
