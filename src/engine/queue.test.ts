import { describe, expect, it } from 'vitest';
import type { AbilityContext, CharacterKit } from '../core/types';
import { dummyEnemy, simpleBuild, simpleKit } from './fixtures';
import { Battle } from './battle';

/**
 * Follow-ups, extra turns and Ultimates wait in ONE first-in, first-out line
 * (rule from lee, 2026-12-17). These tests build kits whose Skill script queues things and
 * fills Energy in a chosen order, then read back the order the actions were played in.
 */

/** A 100 SPD kit whose FIRST Skill runs `script` (later Skills just hit). Energy starts at 0. */
function scripted(id: string, script: (a: AbilityContext) => void): CharacterKit {
  const base = simpleKit({ id, spd: 100 });
  return {
    ...base,
    ultResource: { ...base.ultResource, start: 0 },
    abilities: {
      ...base.abilities,
      skill: {
        ...base.abilities.skill,
        run(a) {
          a.hit(a.target, 1);
          if (a.self.data.scripted) return;
          a.self.data.scripted = true;
          script(a);
        },
      },
    },
  };
}

/** Fill a unit's Ultimate right now (fixed Energy, so Energy Regen does not matter). */
const fillUlt = (a: AbilityContext, unit = a.self) => a.api.gainEnergy(unit, 1000, { fixed: true });

/** Fixed-size follow-up that just hits once. */
const followUp = (a: AbilityContext, label: string) =>
  a.api.queueFollowUp(a.self, { label, tags: ['followUp'], run: () => void a.hit(a.target, 1, { tags: ['followUp'] }) });

/** Play one turn of each kit (the dummy is too slow to act) and list what each ally did. */
function order(...kits: CharacterKit[]): string[] {
  const b = new Battle({ maxAv: 100 });
  for (const kit of kits) b.addCharacter({ kit, build: simpleBuild(kit.id) });
  b.addEnemy({ def: dummyEnemy({ id: 'dummy', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) });
  b.run();
  return b.events
    .filter((e) => e.actorId !== 'dummy')
    .map((e) => {
      const what = e.action === 'followup' ? (e.label ?? 'followup') : e.extraTurn ? `${e.action}*` : e.action;
      return `${e.actorId}:${what}`;
    });
}

describe('one queue for follow-ups, extra turns and Ultimates', () => {
  it('extra turn 1 -> Ultimate -> extra turn 2 when the Ult is pressed between the two triggers', () => {
    const kit = scripted('a', (a) => {
      a.api.queueExtraTurn(a.self);
      fillUlt(a);
      a.api.queueExtraTurn(a.self);
    });
    expect(order(kit)).toEqual(['a:skill', 'a:skill*', 'a:ult', 'a:skill*']);
  });

  it('both extra turns first when the Ult fills after the second trigger', () => {
    const kit = scripted('a', (a) => {
      a.api.queueExtraTurn(a.self);
      a.api.queueExtraTurn(a.self);
      fillUlt(a);
    });
    expect(order(kit)).toEqual(['a:skill', 'a:skill*', 'a:skill*', 'a:ult']);
  });

  it('the Ult goes first when it was already full before any extra turn was triggered', () => {
    const kit = scripted('a', (a) => {
      fillUlt(a);
      a.api.queueExtraTurn(a.self);
    });
    expect(order(kit)).toEqual(['a:skill', 'a:ult', 'a:skill*']);
  });

  it('follow-ups count as extra turns: follow-up 1 -> Ultimate -> follow-up 2', () => {
    const kit = scripted('a', (a) => {
      followUp(a, 'FUA 1');
      fillUlt(a);
      followUp(a, 'FUA 2');
    });
    expect(order(kit)).toEqual(['a:skill', 'a:FUA 1', 'a:ult', 'a:FUA 2']);
  });

  it("another ally's Ult filled during an extra turn waits until that extra turn is over", () => {
    // a's extra turn fills b's Ult, then queues a follow-up. The Ult was pressed first, so it
    // plays before the follow-up, but only after the extra turn that filled it has ended.
    const support = scripted('b', () => {});
    const kit = scripted('a', (a) => {
      a.api.queueFollowUp(a.self, {
        label: 'Grant',
        tags: ['followUp'],
        run: () => {
          const b = a.api.allies(a.self).find((u) => u.id === 'b')!;
          fillUlt(a, b);
          followUp(a, 'FUA after');
        },
      });
    });
    expect(order(kit, support)).toEqual(['a:skill', 'a:Grant', 'b:ult', 'a:FUA after', 'b:skill']);
  });

  it('a follow-up triggered by the Ultimate goes to the back of the line', () => {
    const base = scripted('a', (a) => {
      fillUlt(a);
      a.api.queueExtraTurn(a.self);
    });
    const kit: CharacterKit = {
      ...base,
      abilities: {
        ...base.abilities,
        ult: {
          ...base.abilities.ult,
          run(a) {
            a.hit(a.target, 1);
            followUp(a, 'FUA from Ult');
          },
        },
      },
    };
    expect(order(kit)).toEqual(['a:skill', 'a:ult', 'a:skill*', 'a:FUA from Ult']);
  });

  it('beforeExtraTurnsOf: a follow-up cuts in front of that unit\'s waiting extra turns only', () => {
    const kit = scripted('a', (a) => {
      fillUlt(a); // Ult pressed when the first extra turn is queued
      a.api.queueExtraTurn(a.self);
      a.api.queueExtraTurn(a.self);
      a.api.queueFollowUp(a.self, { label: 'Cut in', tags: ['followUp'], run: () => void a.hit(a.target, 1) }, { beforeExtraTurnsOf: a.self });
    });
    // Queue: [Ult, extra 1, extra 2] -> the follow-up goes in front of extra 1, behind the Ult.
    expect(order(kit)).toEqual(['a:skill', 'a:ult', 'a:Cut in', 'a:skill*', 'a:skill*']);
  });
});
