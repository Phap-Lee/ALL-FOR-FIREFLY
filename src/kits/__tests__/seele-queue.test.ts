import { describe, expect, it } from 'vitest';
import type { CharacterKit } from '../../core/types';
import { Battle } from '../../engine/battle';
import { dummyEnemy, simpleBuild } from '../../engine/fixtures';
import { seele } from '../characters/seele';

/**
 * Seele's Resurgence in the real engine, with the shared first-in, first-out action queue
 * (rules from lee, 2026-12-17). The enemy is 1 HP fodder that respawns, so every hit kills.
 */
function seeleOrder(opts: { fillBeforeSkillKill?: boolean; fillAfterSkillKill?: boolean; fillDuringExtraTurn?: boolean }): string[] {
  const skill = seele.abilities.skill;
  const kit: CharacterKit = {
    ...seele,
    // Start at 0 Energy so only the test's own "fill" makes the Ult ready in the first actions.
    ultResource: { ...seele.ultResource, start: 0 },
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
          // Filled by the Skill itself (after the kill), like Skill + kill Energy would do.
          if (opts.fillAfterSkillKill && !extra && !a.self.data.filled) {
            a.self.data.filled = true;
            a.api.gainEnergy(a.self, 1000, { fixed: true });
          }
        },
      },
    },
  };
  const b = new Battle({ maxAv: 100 }); // Seele (115 SPD) gets one normal turn
  b.addCharacter({ kit, build: simpleBuild('seele') });
  b.addEnemy({ def: dummyEnemy({ id: 'fodder', baseStats: { hp: 1, atk: 1, spd: 1 } }), respawn: true });
  b.run();
  // R = an action in a Resurgence extra turn (Skill or Basic, depending on SP),
  // FUA = her automatic Skill (a follow-up).
  return b.events
    .filter((e) => e.actorId === 'seele' && e.action !== 'other') // drop the Technique at AV 0
    .map((e) => (e.action === 'followup' ? 'FUA' : e.extraTurn ? 'R' : e.action));
}

describe('Seele Resurgence uses the shared action queue', () => {
  // Rules from lee (2026-12-17):
  //  - A kill queues Resurgence at the back of the line at the moment of the kill.
  //  - Her auto-Skill (FUA) cuts in front of any Resurgence still waiting; its kill queues
  //    another Resurgence at the back.
  //  - Every Resurgence is a turn, so its own hit triggers a new auto-Skill, which then cuts in
  //    front of the next Resurgence. (A kill by that auto-Skill does not chain: Seele still
  //    counts as inside Resurgence until her next normal turn.)
  // Comments list the queue, oldest first, after each step.

  it("lee's chain: Skill kill -> Ult kill -> auto-Skill kill, then their three Resurgences in order", () => {
    expect(seeleOrder({ fillBeforeSkillKill: true }).slice(0, 8)).toEqual([
      'skill', // Ult pressed, kill: [Ult, R from Skill]; FUA cuts in: [Ult, FUA, R from Skill]
      'ult', // kill: [FUA, R from Skill, R from Ult]
      'FUA', // kill: [R from Skill, R from Ult, R from FUA]
      'R', // Resurgence from the Skill; its hit: [FUA, R from Ult, R from FUA]
      'FUA',
      'R', // Resurgence from the Ult; its hit: [FUA, R from FUA]
      'FUA',
      'R', // Resurgence from the auto-Skill
    ]);
  });

  it('an Ult that fills after the kill waits behind the Resurgence that kill queued', () => {
    expect(seeleOrder({ fillAfterSkillKill: true }).slice(0, 4)).toEqual([
      'skill', // kill: [R from Skill]; Ult pressed: [R, Ult]; FUA cuts in: [FUA, R, Ult]
      'FUA', // kill: [R from Skill, Ult, R from FUA]
      'R', // its hit: [Ult, FUA, R from FUA]
      'ult',
    ]);
  });

  it('Ult pressed during Resurgence waits until the extra turn is over', () => {
    expect(seeleOrder({ fillDuringExtraTurn: true }).slice(0, 6)).toEqual([
      'skill', // kill: [R from Skill]; FUA cuts in: [FUA, R from Skill]
      'FUA', // kill: [R from Skill, R from FUA]
      'R', // Ult filled here, then its hit: [FUA, R from FUA, Ult]
      'FUA',
      'R', // Resurgence from the auto-Skill
      'ult', // only now
    ]);
  });
});
