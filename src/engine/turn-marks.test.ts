import { describe, expect, it } from 'vitest';
import type { AbilityContext, CharacterKit } from '../core/types';
import { CHARACTERS } from '../kits';
import { dummyEnemy, simpleBuild, simpleKit } from './fixtures';
import { Battle, simulate, type SimResult } from './index';

/** Turn starts and ends for the timeline (asked by lee, 2026-12-24): turns and extra turns of characters and memosprites, Aha Instants, and one mark for a summon or countdown. */

/** Events and marks in one list, enemies left out: "[ a" = a's turn starts, "] a*" = a's extra turn ends. */
function story(r: Pick<SimResult, 'events' | 'turnMarks'>): string[] {
  const out: string[] = [];
  const marks = [...(r.turnMarks ?? [])];
  for (let i = 0; i <= r.events.length; i++) {
    while (marks[0] && marks[0].at === i) {
      const m = marks.shift()!;
      out.push(`${{ start: '[', end: ']', once: '-' }[m.phase]} ${m.name}${m.kind === 'extraTurn' ? '*' : ''}`);
    }
    const e = r.events[i];
    if (e && e.action !== 'enemy') out.push(e.label ?? e.action);
  }
  return out;
}

function fight(maxAv: number, ...kits: CharacterKit[]): Battle {
  const b = new Battle({ maxAv });
  for (const kit of kits) b.addCharacter({ kit, build: simpleBuild(kit.id) });
  b.addEnemy({ def: dummyEnemy({ id: 'dummy', baseStats: { hp: 1e12, atk: 1, spd: 90 } }) });
  b.run();
  return b;
}

describe('turn marks', () => {
  it('wrap turns and extra turns, but not the Ultimate or the follow-up after them', () => {
    const base = simpleKit({ id: 'a', spd: 100 });
    const run = (a: AbilityContext) => {
      a.hit(a.target, 1);
      if (a.self.data.done) return;
      a.self.data.done = true;
      a.api.queueFollowUp(a.self, { label: 'follow-up', tags: ['followUp'], run: () => void a.hit(a.target, 1, { tags: ['followUp'] }) });
      a.api.gainEnergy(a.self, 1000, { fixed: true });
      a.api.queueExtraTurn(a.self);
    };
    const kit: CharacterKit = { ...base, ultResource: { ...base.ultResource, start: 0 }, abilities: { ...base.abilities, skill: { ...base.abilities.skill, run } } };
    // The enemy acts too (AV 111): it gets no marks.
    expect(story(fight(120, kit))).toEqual(['[ a', 'a Skill', '] a', 'follow-up', 'a Ult', '[ a*', 'a Skill', '] a*']);
  });

  const team = (...ids: string[]) =>
    simulate({
      team: ids.map((id) => ({ kit: CHARACTERS[id]!, build: { ...simpleBuild(id), technique: false } })),
      enemies: [0, 1, 2].map((i) => ({ id: `e${i}`, def: dummyEnemy({ id: 'dummy', baseStats: { hp: 1e12, atk: 1, spd: 1 } }) })),
      cycles: 4,
    });

  it("a teammate who uses Himeko • Nova's Assist Skill has a turn without an action; the attack itself has no marks", () => {
    const s = story(team('himekonova', 'welt'));
    const used = s.indexOf('[ Welt');
    expect(s.slice(used, used + 4)).toEqual(['[ Welt', '] Welt', 'Himeko • Nova Trailblaze, By Your Side (used by Welt)', '[ Welt*']);
  });

  it("a memosprite's marks carry its own name and its memomaster's id", () => {
    const r = team('aglaea', 'sunday');
    const m = r.turnMarks!.find((x) => x.name === 'Garmentmaker')!;
    expect(m).toMatchObject({ actorId: 'aglaea', phase: 'start', kind: 'turn' });
  });

  it('an Aha Instant wraps all its Elation Skills, in its own turn and in the extra turn from Yao Guang', () => {
    const r = team('sparxie', 'yaoguang');
    const marks = r.turnMarks!.filter((m) => m.kind === 'ahaInstant');
    expect(marks.map((m) => m.phase).slice(0, 4)).toEqual(['start', 'end', 'start', 'end']);
    // Every Elation Skill of this team is inside a pair (nobody here has one without Aha).
    const inside = r.events.filter((e, i) => e.action === 'elation' && marks.some((m, k) => m.phase === 'start' && m.at <= i && marks[k + 1]!.at > i));
    const all = r.events.filter((e) => e.action === 'elation');
    expect(inside).toEqual(all);
    expect(all.some((e) => e.extraTurn) && all.some((e) => !e.extraTurn)).toBe(true);
    // Both characters in one Instant.
    expect(new Set(r.events.slice(marks[0]!.at, marks[1]!.at).filter((e) => e.action === 'elation').map((e) => e.actorId)).size).toBe(2);
  });

  it('a summon and a countdown get one mark each time, right before what they do', () => {
    const jy = team('jingyuan');
    const lord = jy.turnMarks!.filter((m) => m.kind === 'summon');
    expect(lord[0]).toMatchObject({ phase: 'once', name: 'Lightning-Lord', actorId: 'jingyuan' });
    for (const m of lord) expect(jy.events[m.at]!.label).toBe('Jing Yuan Lightning-Lord');
    const ff = team('firefly', 'ruanmei').turnMarks!.filter((m) => m.kind === 'countdown');
    expect(ff[0]).toMatchObject({ phase: 'once', name: 'Complete Combustion', actorId: 'firefly' });
  });

  it('an Elation Skill without an Aha Instant gets one mark of its own, right before it', () => {
    const { events, turnMarks = [] } = team('trailblazer-elation', 'evanescia');
    const solo = turnMarks.filter((m) => m.kind === 'soloElation');
    expect(solo.length).toBeGreaterThan(0);
    for (const m of solo) expect(events[m.at]).toMatchObject({ action: 'elation', actorId: m.actorId });
  });

  it("Khaslana's countdowns stay quiet: his extra turns already have their rows", () => {
    const { turnMarks = [] } = team('phainon', 'sunday', 'bronya', 'tingyun');
    expect(turnMarks.some((m) => m.kind === 'countdown')).toBe(false);
    expect(turnMarks.some((m) => m.kind === 'extraTurn' && m.name === 'Phainon')).toBe(true);
  });

  it('every start has its end, also with a chain of Skills and when Phainon cuts a turn short', () => {
    for (const ids of [['archer', 'phainon', 'sunday', 'bronya'], ['boothill', 'phainon', 'seele', 'sparkle'], ['castorice', 'hyacine', 'aglaea', 'phainon']]) {
      const { turnMarks = [] } = team(...ids);
      expect(turnMarks.length).toBeGreaterThan(20);
      const open: string[] = [];
      for (const m of turnMarks) {
        if (m.phase === 'once') continue;
        const key = `${m.name} ${m.kind}`;
        if (m.phase === 'start') open.push(key);
        else expect(open.pop()).toBe(key);
      }
      expect(open).toEqual([]);
    }
  });

  it('a Territory in the middle of a chain of Skills ends that turn at once, not after everything else in line', () => {
    const base = simpleKit({ id: 'a', spd: 100 });
    const run = (a: AbilityContext) => {
      a.hit(a.target, 1);
      const p = a.api.allies(a.self).find((u) => u.id === 'p')!;
      a.api.queueFollowUp(p, { label: 'territory', tags: ['followUp'], run: () => a.api.departTeammates(p) });
      a.api.queueFollowUp(p, { label: 'inside', tags: ['followUp'], run: () => a.api.returnTeammates(p) });
    };
    const kit: CharacterKit = { ...base, abilities: { ...base.abilities, skill: { ...base.abilities.skill, run, endsTurn: (ctx) => ctx.api.sp < 1, queueBetween: true } } };
    const quiet = { ...simpleKit({ id: 'p', spd: 1 }), policy: { chooseAction: () => ({ slot: 'basic' as const }), wantsUlt: () => false } };
    const s = story(fight(105, { ...kit, policy: { chooseAction: () => ({ slot: 'skill' }), wantsUlt: () => false } }, quiet));
    expect(s.slice(0, 5)).toEqual(['[ a', 'a Skill', 'territory', '] a', 'inside']);
    expect(s.filter((x) => x === '] a')).toHaveLength(s.filter((x) => x === '[ a').length);
  });
});
