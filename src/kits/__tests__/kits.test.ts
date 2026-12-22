import { describe, expect, it } from 'vitest';
import { basic, skill, ult, valueAt } from '../../core/scaling';
import { staticModifiers, sumStat } from '../../core/stats';
import { bronya } from '../characters/bronya';
import { feixiao } from '../characters/feixiao';
import { seele } from '../characters/seele';
import { inTheNight } from '../lightcones';
import { geniusOfBrilliantStars } from '../relics';
import { resolveLevels } from '../runtime';
import { MockBattle } from './mockBattle';

describe('level scaling', () => {
  it('matches known in-game tables', () => {
    expect(valueAt(basic(1.0), 1)).toBeCloseTo(0.5);
    expect(valueAt(basic(1.0), 7)).toBeCloseTo(1.1);
    expect(valueAt(skill(2.2), 1)).toBeCloseTo(1.1);
    expect(valueAt(skill(2.2), 12)).toBeCloseTo(2.42);
    expect(valueAt(ult(4.25), 1)).toBeCloseTo(2.55);
    expect(valueAt(ult(0.55), 12)).toBeCloseTo(0.594);
  });

  it('applies E3/E5 level boosts', () => {
    const lv = resolveLevels(seele, { characterId: 'seele', eidolon: 5, relicSets: [], relicStats: {} });
    expect(lv).toMatchObject({ basic: 7, skill: 12, ult: 12, talent: 12 });
  });
});

describe('static stats', () => {
  it('adds light cone, traces and set bonuses', () => {
    const build = {
      characterId: 'seele', eidolon: 0 as const,
      lightCone: { id: inTheNight.id, superimposition: 1 as const },
      relicSets: [{ id: geniusOfBrilliantStars.id, pieces: 4 as const }],
      relicStats: { critRate: 0.3 },
    };
    const { base, modifiers } = staticModifiers(seele, build, inTheNight, [geniusOfBrilliantStars]);
    expect(base.atk).toBeCloseTo(640.332 + 582.12);
    const api = new MockBattle();
    const holder = api.addCharacter(seele).unit;
    expect(sumStat(modifiers, 'critRate', { api, holder })).toBeCloseTo(0.05 + 0.18 + 0.3);
    expect(sumStat(modifiers, 'quantumDmgBoost', { api, holder })).toBeCloseTo(0.1);
    // Conditional DEF ignore only counts during a hit.
    expect(sumStat(modifiers, 'defIgnore', { api, holder })).toBe(0);
  });

  it('ignores a light cone passive on the wrong Path', () => {
    const build = { characterId: 'bronya', eidolon: 0 as const, lightCone: { id: inTheNight.id, superimposition: 1 as const }, relicSets: [], relicStats: {} };
    const { base, modifiers } = staticModifiers(bronya, build, inTheNight, []);
    expect(base.atk).toBeCloseTo(582.12 + 582.12); // base stats still count
    const api = new MockBattle();
    const holder = api.addCharacter(bronya).unit;
    expect(sumStat(modifiers, 'critRate', { api, holder })).toBeCloseTo(0.05);
  });
});

describe('Bronya', () => {
  it('Skill: dispel, +66% DMG, ally acts immediately', () => {
    const api = new MockBattle();
    const b = api.addCharacter(bronya);
    const s = api.addCharacter(seele);
    api.use(bronya, b.ctx, 'skill', s.unit);
    expect(api.called('advanceAction')).toContainEqual(['seele', 1]);
    expect(api.called('dispel')).toContainEqual(['seele', 'debuff', 1]);
    expect(api.getStat(s.unit, 'dmgBoost')).toBeCloseTo(0.66 + 0.1); // + A6 aura
  });

  it('Basic: guaranteed CRIT and 30% self advance', () => {
    const api = new MockBattle();
    const b = api.addCharacter(bronya);
    const e = api.addEnemy('e1', 1e9);
    api.use(bronya, b.ctx, 'basic', e);
    const req = api.called('dealDamage')[0]![0] as { extraModifiers: { stat: string; value: number }[] };
    expect(req.extraModifiers).toContainEqual({ stat: 'critRate', value: 1 });
    expect(api.called('advanceAction')).toContainEqual(['bronya', 0.3]);
  });

  it('Ult: CRIT DMG snapshot = 16% of her CRIT DMG + 20%', () => {
    const api = new MockBattle();
    const b = api.addCharacter(bronya);
    const s = api.addCharacter(seele);
    const seeleCdBefore = api.getStat(s.unit, 'critDmg');
    api.use(bronya, b.ctx, 'ult', s.unit);
    const bronyaCd = 0.5 + 0.24; // base + minor traces (ult buff not counted: snapshot was before it)
    expect(api.getStat(s.unit, 'critDmg') - seeleCdBefore).toBeCloseTo(0.16 * bronyaCd + 0.2);
    expect(api.getStat(s.unit, 'atkPct')).toBeCloseTo(0.28 + 0.55);
  });
});

describe('Seele', () => {
  it('kill with Skill: extra turn + Amplification (+80% DMG, +25% Quantum RES PEN)', () => {
    const api = new MockBattle();
    const s = api.addCharacter(seele);
    const e = api.addEnemy('e1', 1);
    api.addEnemy('e2', 1e9);
    api.use(seele, s.ctx, 'skill', e);
    expect(api.called('queueExtraTurn')).toEqual([['seele', 'Resurgence']]);
    const amp = api.getBuff(s.unit, 'seele.amplification')!;
    expect(amp.remaining).toBe(3);
    expect(api.getStat(s.unit, 'quantumResPen')).toBeCloseTo(0.25);
    // A2 Nightshade stack too.
    expect(api.getStat(s.unit, 'dmgBoost')).toBeCloseTo(0.8 + 0.5);
  });

  it('no Resurgence from kills during the extra turn', () => {
    const api = new MockBattle();
    const s = api.addCharacter(seele);
    const e = api.addEnemy('e1', 1);
    api.addEnemy('e2', 1e9);
    api.emit('extraTurnStart', { unit: s.unit });
    api.use(seele, s.ctx, 'basic', e);
    expect(api.called('queueExtraTurn')).toEqual([]);
  });

  it('auto-Skill after an ally hits a target at <=50% HP, once per turn', () => {
    const api = new MockBattle();
    const s = api.addCharacter(seele);
    const b = api.addCharacter(bronya);
    const e = api.addEnemy('e1', 1e9);
    e.hp = 0.4e9;
    api.fakeAttack(b.unit, [e]);
    api.fakeAttack(b.unit, [e]);
    expect(api.called('queueFollowUp')).toEqual([['seele', 'Seele Auto-Skill']]);
    api.emit('turnStart', { unit: s.unit });
    api.fakeAttack(b.unit, [e]);
    expect(api.called('queueFollowUp')).toHaveLength(2);
  });
});

describe('Feixiao', () => {
  it('starts with 3 (A2) + 1 (technique) Flying Aureus', () => {
    const api = new MockBattle();
    const f = api.addCharacter(feixiao);
    api.emit('battleStart', {});
    expect(f.unit.resources.flyingAureus).toBe(4);
  });

  it('gains 1 Flying Aureus per 2 ally attacks, and follows up once per turn', () => {
    const api = new MockBattle();
    const f = api.addCharacter(feixiao);
    const b = api.addCharacter(bronya);
    const e = api.addEnemy('e1', 1e12);
    api.fakeAttack(b.unit, [e]); // Bronya attack (1) -> Feixiao follow-up (2) => +1
    expect(f.unit.resources.flyingAureus).toBe(1);
    expect(api.called('queueFollowUp')).toEqual([['feixiao', 'Feixiao Thunderhunt']]);
    api.fakeAttack(b.unit, [e]); // no second follow-up this turn
    expect(api.called('queueFollowUp')).toHaveLength(1);
    expect(api.getBuff(f.unit, 'feixiao.thunderhunt')).toBeDefined();
  });

  it('Ult cannot be used under 6 Flying Aureus', () => {
    const api = new MockBattle();
    const f = api.addCharacter(feixiao);
    expect(feixiao.abilities.ult.canUse!(f.ctx)).toBe(false);
    f.unit.resources.flyingAureus = 6;
    expect(feixiao.abilities.ult.canUse!(f.ctx)).toBe(true);
  });

  it('A4: Follow-up CRIT DMG +36% only on follow-up hits', () => {
    const api = new MockBattle();
    const f = api.addCharacter(feixiao);
    const e = api.addEnemy('e1');
    const fua = { attacker: f.unit, target: e, tags: ['followUp' as const], element: 'wind' as const };
    const basicHit = { ...fua, tags: ['basic' as const] };
    expect(api.getStat(f.unit, 'critDmg', fua) - api.getStat(f.unit, 'critDmg', basicHit)).toBeCloseTo(0.36);
  });
});

describe('rules confirmed by lee (2026-12-16)', () => {
  it('Seele: an Ultimate kill during the extra turn still triggers Resurgence', () => {
    const api = new MockBattle();
    const s = api.addCharacter(seele);
    const e = api.addEnemy('e1', 1);
    api.addEnemy('e2', 1e9);
    api.emit('extraTurnStart', { unit: s.unit });
    api.use(seele, s.ctx, 'ult', e);
    expect(api.called('queueExtraTurn')).toEqual([['seele', 'Resurgence']]);
  });

  it('Seele: Amplification is marked to skip extra turns and cannot be dispelled', () => {
    const api = new MockBattle();
    const s = api.addCharacter(seele);
    api.emit('battleStart', {}); // technique on by default
    const amp = api.getBuff(s.unit, 'seele.amplification')!;
    expect(amp.def.skipExtraTurns).toBe(true);
    expect(amp.def.dispellable).toBe(false);
  });

  it('Technique off: no Seele Amplification, no Bronya ATK buff, Feixiao starts with 3', () => {
    const api = new MockBattle();
    const s = api.addCharacter(seele, { technique: false });
    const b = api.addCharacter(bronya, { technique: false });
    const f = api.addCharacter(feixiao, { technique: false });
    api.addEnemy('e1', 1e9);
    api.emit('battleStart', {});
    api.emit('waveStart', { wave: 1 });
    expect(api.getBuff(s.unit, 'seele.amplification')).toBeUndefined();
    expect(api.getBuff(b.unit, 'bronya.banner')).toBeUndefined();
    expect(f.unit.resources.flyingAureus).toBe(3);
    expect(api.called('dealDamage')).toEqual([]);
  });

  it('Bronya: her Ult snapshot ignores conversion buffs on her (like Sunday\'s Ult)', () => {
    const api = new MockBattle();
    const b = api.addCharacter(bronya);
    const s = api.addCharacter(seele);
    api.addBuff(b.unit, { id: 'sunday.ult', name: 'Sunday Ult', kind: 'buff', duration: 3 }, {
      source: s.unit,
      modifiers: [{ stat: 'critDmg', value: 0.5, conversion: true }],
    });
    const seeleCdBefore = api.getStat(s.unit, 'critDmg');
    api.use(bronya, b.ctx, 'ult', s.unit);
    const bronyaCd = 0.5 + 0.24; // the +50% conversion buff is left out
    expect(api.getStat(s.unit, 'critDmg') - seeleCdBefore).toBeCloseTo(0.16 * bronyaCd + 0.2);
  });

  it('levels above 10 match nanoka.cc: Bronya Ult CRIT DMG share, Seele Ult', () => {
    expect(valueAt(bronya.abilities.ult.params.cdScale!, 12)).toBeCloseTo(0.168);
    expect(valueAt(bronya.abilities.ult.params.cdFlat!, 12)).toBeCloseTo(0.216);
    expect(valueAt(seele.abilities.ult.params.dmg!, 12)).toBeCloseTo(7.92);
    expect(valueAt(seele.abilities.ult.params.dmg!, 1)).toBeCloseTo(3.6);
  });

  it('Feixiao E1: each Blitz/Skyward adds 10% to the rest of the Ult, up to 5 stacks', () => {
    const api = new MockBattle();
    const f = api.addCharacter(feixiao, { eidolon: 1 });
    const e = api.addEnemy('e1', 1e15);
    f.unit.resources.flyingAureus = 6;
    api.use(feixiao, f.ctx, 'ult', e);
    const reqs = api.called('dealDamage').map((c) => c[0] as { multiplier: number; finalMultiplier?: number });
    const hit = 0.6 + 0.3; // Lv10 Blitz/Skyward
    expect(reqs).toHaveLength(7);
    // 3.2 (lee 2026-12-22): the bonus goes in the "X% of the original DMG" bucket (finalMultiplier).
    [1, 1.1, 1.2, 1.3, 1.4, 1.5].forEach((m, i) => {
      expect(reqs[i]!.multiplier).toBeCloseTo(hit);
      expect(reqs[i]!.finalMultiplier ?? 1).toBeCloseTo(m);
    });
    expect(reqs[6]!.multiplier).toBeCloseTo(1.6);
    expect(reqs[6]!.finalMultiplier).toBeCloseTo(1.5);
  });
});

describe('light cone dynamic stats', () => {
  it('In the Night: 6 stacks at 160 SPD', () => {
    const api = new MockBattle();
    const s = api.addCharacter(seele, { lightCone: { id: inTheNight.id, superimposition: 1 } });
    // Re-run staticModifiers with the LC since MockBattle.addCharacter ignores LC lookups.
    const { base, modifiers } = staticModifiers(seele, { characterId: 'seele', eidolon: 0, relicSets: [], relicStats: { spdFlat: 45 }, lightCone: { id: inTheNight.id, superimposition: 1 } }, inTheNight, []);
    api.static.set('seele', { base, mods: modifiers });
    expect(api.total(s.unit, 'spd')).toBeCloseTo(160);
    const hit = { attacker: s.unit, target: s.unit, tags: ['skill' as const], element: 'quantum' as const };
    expect(api.getStat(s.unit, 'dmgBoost', hit)).toBeCloseTo(0.36);
  });
});
