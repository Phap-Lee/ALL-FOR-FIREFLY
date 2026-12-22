import { describe, expect, it } from 'vitest';
import type { AbilityContext, CharacterKit } from '../core/types';
import { dummyEnemy, simpleBuild, simpleKit } from './fixtures';
import { defaultPolicy } from '../kits/runtime';
import { Battle, type BattleOptions } from './battle';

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
  return orderWith({}, ...kits);
}

function orderWith(opts: Partial<BattleOptions>, ...kits: CharacterKit[]): string[] {
  const b = new Battle({ maxAv: 100, ...opts });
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

/**
 * Several Ultimates ready at the same moment (lee 2026-12-22): an Ultimate that gives Energy waits for the allies who get
 * it (one ally or the whole team), and a custom order (BattleOptions.ultOrder, set in the team planner) wins over that.
 */
describe('who uses their Ultimate first', () => {
  /** Does nothing special: its Skill just hits. Slower than the 100 SPD scripted kit, and it starts with no Energy. */
  const plain = (id: string): CharacterKit => {
    const k = scripted(id, () => {});
    return { ...k, baseStats: { ...k.baseStats, spd: 50 } };
  };
  /** The same, with an Ultimate that counts as giving the whole team Energy (Huohuo). */
  const giver = (k: CharacterKit): CharacterKit => ({ ...k, abilities: { ...k.abilities, ult: { ...k.abilities.ult, givesTeamEnergy: true } } });
  /** The same, with an Ultimate that counts as giving one ally Energy (Tingyun, Sunday). */
  const giverTo = (k: CharacterKit, target: string): CharacterKit => ({
    ...k,
    abilities: { ...k.abilities, ult: { ...k.abilities.ult, target: 'singleAlly', givesTeamEnergy: true } },
    policy: { ...defaultPolicy, wantsUlt: (ctx) => ctx.api.allies(ctx.self).find((u) => u.id === target) ?? true },
  });
  const fillAll = (a: AbilityContext) => a.api.allies(a.self).forEach((u) => fillUlt(a, u));

  it('without Energy givers: team order', () => {
    expect(order(scripted('a', fillAll), plain('b'), plain('c'))).toEqual(['a:skill', 'a:ult', 'b:ult', 'c:ult']);
  });

  it('Energy for one ally: it waits for that ally only', () => {
    expect(order(giverTo(scripted('a', fillAll), 'b'), plain('b'), plain('c'))).toEqual(['a:skill', 'b:ult', 'a:ult', 'c:ult']);
    expect(order(giverTo(scripted('a', fillAll), 'c'), plain('b'), plain('c'))).toEqual(['a:skill', 'b:ult', 'c:ult', 'a:ult']);
    // The target already goes first: nothing to wait for.
    expect(order(scripted('a', fillAll), giverTo(plain('b'), 'a'), plain('c'))).toEqual(['a:skill', 'a:ult', 'b:ult', 'c:ult']);
  });

  it('Energy for one ally: it does not wait when only someone else is ready', () => {
    const fillAandC = (x: AbilityContext) => x.api.allies(x.self).filter((u) => u.id !== 'b').forEach((u) => fillUlt(x, u));
    expect(order(giverTo(scripted('a', fillAandC), 'b'), plain('b'), plain('c'))).toEqual(['a:skill', 'a:ult', 'c:ult']);
  });

  it('two givers with the same ally keep team order behind it', () => {
    expect(order(giverTo(scripted('a', fillAll), 'c'), giverTo(plain('b'), 'c'), plain('c'))).toEqual(['a:skill', 'c:ult', 'a:ult', 'b:ult']);
  });

  it('a giver can wait for another giver, and two aimed at each other do not block the line', () => {
    expect(order(giverTo(scripted('a', fillAll), 'b'), giverTo(plain('b'), 'c'), plain('c'))).toEqual(['a:skill', 'c:ult', 'b:ult', 'a:ult']);
    expect(order(giverTo(scripted('a', fillAll), 'b'), giverTo(plain('b'), 'a'), plain('c'))).toEqual(['a:skill', 'a:ult', 'b:ult', 'c:ult']);
  });

  it('both kinds together: Tingyun behind her target, Huohuo behind the team', () => {
    expect(order(giver(scripted('a', fillAll)), giverTo(plain('b'), 'c'), plain('c'), plain('d'))).toEqual(['a:skill', 'c:ult', 'b:ult', 'd:ult', 'a:ult']);
  });

  it('Energy for the team: it goes last, wherever it stands in the team', () => {
    expect(order(giver(scripted('a', fillAll)), plain('b'), plain('c'))).toEqual(['a:skill', 'b:ult', 'c:ult', 'a:ult']);
    expect(order(scripted('a', fillAll), giver(plain('b')), plain('c'))).toEqual(['a:skill', 'a:ult', 'c:ult', 'b:ult']);
  });

  it('two givers for the team: team order between them', () => {
    expect(order(giver(scripted('a', fillAll)), plain('b'), giver(plain('c')))).toEqual(['a:skill', 'b:ult', 'a:ult', 'c:ult']);
  });

  it('an Energy giver does not wait for teammates whose Ultimate is not ready', () => {
    expect(order(giver(scripted('a', (a) => fillUlt(a))), plain('b'))).toEqual(['a:skill', 'a:ult']);
  });

  it('a custom order wins, also over "Energy givers last"', () => {
    const team = [giver(scripted('a', fillAll)), plain('b'), plain('c')];
    expect(orderWith({ ultOrder: [0, 2, 1] }, ...team)).toEqual(['a:skill', 'a:ult', 'c:ult', 'b:ult']);
    expect(orderWith({ ultOrder: [2, 0, 1] }, ...team)).toEqual(['a:skill', 'c:ult', 'a:ult', 'b:ult']);
  });

  it('a member missing from the custom order goes after everyone in it', () => {
    expect(orderWith({ ultOrder: [2] }, scripted('a', fillAll), plain('b'), plain('c'))).toEqual(['a:skill', 'c:ult', 'a:ult', 'b:ult']);
  });

  it('an Energy giver that is still waiting steps back when another Ultimate fills up', () => {
    // Line after the Skill: f1, a's Ultimate, f2. f1 fills b, whose Ultimate joins behind f2. a then goes behind b.
    const a = giver(
      scripted('a', (x) => {
        const b = x.api.allies(x.self).find((u) => u.id === 'b')!;
        x.api.queueFollowUp(x.self, { label: 'f1', run: () => void fillUlt(x, b) });
        fillUlt(x);
        followUp(x, 'f2');
      }),
    );
    expect(order(a, plain('b'))).toEqual(['a:skill', 'a:f1', 'a:f2', 'b:ult', 'a:ult']);
    // With a on top of a custom order it keeps its place in line.
    expect(orderWith({ ultOrder: [0, 1] }, a, plain('b'))).toEqual(['a:skill', 'a:f1', 'a:ult', 'a:f2', 'b:ult']);
  });
});
