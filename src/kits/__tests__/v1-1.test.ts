/**
 * HSR 1.1 content: Silver Wolf (3.4 rework), Luocha, Yukong and the three 1.1 light cones.
 * Smoke tests run every kit through a real fight; mechanic tests drive single actions with
 * Battle.performAbility so each rule can be checked on its own.
 */
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../core/scaling';
import type { CharacterBuild, CharacterKit, EnemyDef, LightConeDef, UnitState } from '../../core/types';
import { Battle } from '../../engine/battle';
import type { TeamMemberInput } from '../../engine/battle';
import { dummyEnemy, simpleBuild, simpleKit } from '../../engine/fixtures';
import { bronya } from '../characters/bronya';
import { himeko } from '../characters/himeko';
import { luocha } from '../characters/luocha';
import { SILVER_WOLF_BUGS, implantBug, silverWolf } from '../characters/silverwolf';
import { countDebuffs } from '../helpers';
import { yukong } from '../characters/yukong';
import { V1_1_CHARACTERS } from '../characters/v1-1';
import { CHARACTERS } from '../index';
import { ALL_LIGHT_CONES, beforeTheTutorialMissionStarts, echoesOfTheCoffin, incessantRain } from '../lightcones';

const build = (id: string, extra: Partial<CharacterBuild> = {}): CharacterBuild => ({ ...simpleBuild(id), ...extra });
const bigDummy = (o: Partial<EnemyDef> = {}) => dummyEnemy({ id: 'dummy', rank: 'elite', baseStats: { hp: 1e9, atk: 500, spd: 100 }, ...o });
/** An enemy that never gets a turn in short fights. */
const sleepy = (o: Partial<EnemyDef> = {}) => bigDummy({ baseStats: { hp: 1e9, atk: 500, spd: 1 }, ...o });
const damageBy = (b: Battle, id: string) => b.log.reduce((s, l) => s + (l.type === 'damage' && l.sourceUnitId === id ? l.damage : 0), 0);

/** A battle where nothing has acted yet: kits are set up and battleStart has fired. */
function setup(team: TeamMemberInput[], enemies: { def: EnemyDef; id?: string }[]): { b: Battle; units: UnitState[]; foes: UnitState[] } {
  const b = new Battle({ maxAv: 1000 });
  const units = team.map((m) => b.addCharacter(m));
  const foes = enemies.map((e) => b.addEnemy(e));
  b.start(team);
  return { b, units, foes };
}

describe('HSR 1.1 catalogue', () => {
  it('registers Silver Wolf, Luocha and Yukong', () => {
    expect(V1_1_CHARACTERS.map((k) => k.id).sort()).toEqual(['luocha', 'silverwolf', 'yukong']);
    for (const k of V1_1_CHARACTERS) {
      expect(CHARACTERS[k.id]).toBe(k);
      expect(k.meta.releasedIn).toBe('1.1');
    }
  });

  it('has the three 1.1 light cones and no 1.1 relic sets', () => {
    expect(ALL_LIGHT_CONES.filter((l) => l.meta.releasedIn === '1.1').map((l) => l.id).sort()).toEqual([
      'before-the-tutorial-mission-starts',
      'echoes-of-the-coffin',
      'incessant-rain',
    ]);
  });

  it.each(V1_1_CHARACTERS.map((k) => [k.name, k] as const))('%s fights 300 AV without errors and deals damage', (_n, kit: CharacterKit) => {
    const weak = ['physical', 'fire', 'ice', 'lightning', 'wind', 'quantum', 'imaginary'] as const;
    for (const eidolon of [0, 6] as const) {
      const b = new Battle({ maxAv: 300 });
      b.addCharacter({ kit, build: build(kit.id, { eidolon }) });
      b.addCharacter({ kit: bronya, build: build('bronya') });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['fire'] }), id: 'mob1', respawn: true });
      b.addEnemy({ def: bigDummy({ toughness: 60, weaknesses: [...weak] }) });
      b.addEnemy({ def: dummyEnemy({ id: 'mob', baseStats: { hp: 20_000, atk: 300, spd: 90 }, toughness: 20, weaknesses: ['wind'] }), id: 'mob2', respawn: true });
      expect(() => b.run()).not.toThrow();
      expect(damageBy(b, kit.id)).toBeGreaterThan(0);
    }
  });

  it('level tables match nanoka.cc', () => {
    expect(valueAt(silverWolf.abilities.skill.params.allRes!, 12)).toBeCloseTo(0.135);
    expect(valueAt(silverWolf.abilities.skill.params.implantChance!, 15)).toBeCloseTo(1.4);
    expect(valueAt(silverWolf.abilities.ult.params.def!, 12)).toBeCloseTo(0.468);
    expect(valueAt(silverWolf.abilities.talent!.params.def!, 12)).toBeCloseTo(0.132);
    expect(valueAt(silverWolf.abilities.talent!.params.chance!, 12)).toBeCloseTo(1.08);
    expect(valueAt(luocha.abilities.skill.params.flat!, 12)).toBeCloseTo(890);
    expect(valueAt(luocha.abilities.talent!.params.atk!, 12)).toBeCloseTo(0.192);
    expect(valueAt(luocha.abilities.ult.params.dmg!, 12)).toBeCloseTo(2.16);
    expect(valueAt(yukong.abilities.ult.params.cr!, 12)).toBeCloseTo(0.294);
    expect(valueAt(yukong.abilities.ult.params.cd!, 12)).toBeCloseTo(0.702);
    expect(valueAt(yukong.abilities.skill.params.atk!, 12)).toBeCloseTo(0.88);
  });
});

describe('Silver Wolf: Weakness implant', () => {
  const ehr = { effectHitRate: 2 }; // every base chance lands

  it('implants the first character\'s Type, keeps the enemy\'s RES, and the Skill lowers it by 20%', () => {
    const { b, units, foes } = setup(
      [{ kit: himeko, build: build('himeko', { technique: false }) }, { kit: silverWolf, build: build('silverwolf', { technique: false, relicStats: ehr }) }],
      [{ def: sleepy({ weaknesses: ['ice'], toughness: 100 }) }],
    );
    const [, sw] = units;
    const e = foes[0]!;
    expect(e.weaknesses).toEqual(['ice']);
    b.performAbility(sw!, 'skill', e, 'turn');
    expect(e.weaknesses).toContain('fire');
    expect(e.nativeWeaknesses).toEqual(['ice']);
    expect(b.getBuff(e, 'silverwolf.implant')?.remaining).toBe(3);
    expect(b.getStat(e, 'fireRes')).toBeCloseTo(-0.2);
  });

  it('an implanted Weakness alone does not drop RES to 0% (engine)', () => {
    const { b, units, foes } = setup([{ kit: himeko, build: build('himeko', { technique: false }) }], [{ def: sleepy({ weaknesses: ['ice'] }) }]);
    const hit = () => b.dealDamage({ source: units[0]!, target: foes[0]!, label: 't', tags: ['skill'], element: 'fire', scaling: 'atk', multiplier: 1 }).damage;
    const before = hit();
    foes[0]!.weaknesses.push('fire');
    expect(hit()).toBeCloseTo(before);
  });

  it('skips a Type the enemy is natively weak to and goes down the lineup (slot 2 next)', () => {
    const { b, units, foes } = setup(
      [{ kit: himeko, build: build('himeko', { technique: false }) }, { kit: silverWolf, build: build('silverwolf', { technique: false, relicStats: ehr }) }],
      [{ def: sleepy({ weaknesses: ['fire'] }) }],
    );
    b.performAbility(units[1]!, 'skill', foes[0], 'turn');
    expect(foes[0]!.weaknesses.sort()).toEqual(['fire', 'quantum']);
  });

  it('the Weakness goes away when the implant ends', () => {
    const { b, units, foes } = setup(
      [{ kit: himeko, build: build('himeko', { technique: false }) }, { kit: silverWolf, build: build('silverwolf', { technique: false, relicStats: ehr }) }],
      [{ def: sleepy({ weaknesses: ['ice'] }) }],
    );
    b.performAbility(units[1]!, 'skill', foes[0], 'turn');
    b.removeBuff(foes[0]!, 'silverwolf.implant');
    expect(foes[0]!.weaknesses).toEqual(['ice']);
  });

  it('enemy weak to every team Type: slot 1\'s Type, no RES reduction', () => {
    const { b, units, foes } = setup(
      [{ kit: himeko, build: build('himeko', { technique: false }) }, { kit: silverWolf, build: build('silverwolf', { technique: false, relicStats: ehr }) }],
      [{ def: sleepy({ weaknesses: ['fire', 'quantum'] }) }],
    );
    b.performAbility(units[1]!, 'skill', foes[0], 'turn');
    expect(b.getBuff(foes[0]!, 'silverwolf.implant')?.def.name).toContain('Fire');
    expect(b.getStat(foes[0]!, 'fireRes')).toBeCloseTo(0);
  });

  it('an implant does not move when its holder dies (lee 2026-12-17)', () => {
    const { b, units, foes } = setup(
      [{ kit: himeko, build: build('himeko', { technique: false }) }, { kit: silverWolf, build: build('silverwolf', { technique: false, relicStats: ehr }) }],
      [{ def: dummyEnemy({ id: 'mobA', baseStats: { hp: 1e9, atk: 1, spd: 1 } }) }, { def: sleepy({ id: 'elite' }) }],
    );
    const [a, elite] = foes;
    b.performAbility(units[1]!, 'skill', a, 'turn');
    b.dealDamage({ source: units[0]!, target: a!, label: 'kill', tags: ['skill'], element: 'fire', scaling: 'atk', multiplier: 0, fixedDamage: 2e9 });
    expect(a!.alive).toBe(false);
    expect(elite!.weaknesses).not.toContain('fire');
    expect(b.getBuff(elite!, 'silverwolf.implant')).toBeUndefined();
  });

  it('a second Skill on the same enemy re-applies the same implant and its RES -20%', () => {
    const { b, units, foes } = setup(
      [{ kit: himeko, build: build('himeko', { technique: false }) }, { kit: silverWolf, build: build('silverwolf', { technique: false, relicStats: ehr }) }],
      [{ def: sleepy({ weaknesses: ['ice'] }) }],
    );
    b.performAbility(units[1]!, 'skill', foes[0], 'turn');
    b.getBuff(foes[0]!, 'silverwolf.implant')!.remaining = 1;
    b.performAbility(units[1]!, 'skill', foes[0], 'turn');
    expect(b.getBuff(foes[0]!, 'silverwolf.implant')?.remaining).toBe(3);
    expect(foes[0]!.weaknesses.filter((w) => w === 'fire')).toHaveLength(1);
    expect(b.getStat(foes[0]!, 'fireRes')).toBeCloseTo(-0.2);
  });

  it('Talent: every attack rolls a random Bug on the target', () => {
    const { b, units, foes } = setup([{ kit: silverWolf, build: build('silverwolf', { technique: false, relicStats: ehr }) }], [{ def: sleepy() }]);
    for (let i = 0; i < 6; i++) b.performAbility(units[0]!, 'basic', foes[0], 'turn');
    const bugs = foes[0]!.buffs.filter((x) => (SILVER_WOLF_BUGS as readonly string[]).includes(x.def.id));
    expect(bugs.length).toBeGreaterThan(0);
    expect(bugs[0]!.remaining).toBe(4); // 3 turns + 1 from A2
  });

  it('Bugs: picks among the types the target lacks; with all 3 on it, refreshes one (lee 2026-12-19)', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const b = new Battle({ maxAv: 1000, seed });
      const sw = b.addCharacter({ kit: silverWolf, build: build('silverwolf', { technique: false, relicStats: ehr }) });
      const e = b.addEnemy({ def: sleepy() });
      b.start([{ kit: silverWolf, build: build('silverwolf', { technique: false, relicStats: ehr }) }]);
      const ctx = (b as any).meta(sw).ctx;
      const bugs = () => e.buffs.filter((x) => (SILVER_WOLF_BUGS as readonly string[]).includes(x.def.id));
      for (let i = 1; i <= 3; i++) {
        implantBug(ctx, e, 1);
        expect(bugs()).toHaveLength(i); // never doubles up while a type is missing
      }
      for (const x of bugs()) x.remaining = 1;
      implantBug(ctx, e, 1);
      expect(bugs()).toHaveLength(3);
      expect(bugs().filter((x) => x.remaining! > 1)).toHaveLength(1); // one of the 3 refreshed
    }
  });

  it('E2: a permanent, undispellable Vulnerability debuff from battle start that counts as a debuff (lee 2026-12-19)', () => {
    const { b, foes } = setup([{ kit: silverWolf, build: build('silverwolf', { technique: false, eidolon: 2 }) }], [{ def: sleepy() }, { def: sleepy() }]);
    for (const e of foes) {
      const d = b.getBuff(e, 'silverwolf.e2');
      expect(d?.def.kind).toBe('debuff');
      expect(d?.def.dispellable).toBe(false);
      expect(d?.remaining).toBeUndefined();
      expect(b.getStat(e, 'vulnerability')).toBeCloseTo(0.2);
      expect(countDebuffs(e)).toBe(1);
      b.dispel(e, 'debuff', 5);
      expect(b.getBuff(e, 'silverwolf.e2')).toBeDefined();
    }
  });

  it('A6: ATK +10% per 10% Effect Hit Rate, capped at +50%', () => {
    const atkOf = (rs: Record<string, number>) => {
      const { b, units } = setup([{ kit: silverWolf, build: build('silverwolf', { technique: false, relicStats: rs }) }], [{ def: sleepy() }]);
      return b.getStat(units[0]!, 'atkPct');
    };
    // Minor traces: 28% ATK and 18% EHR -> 1 step (10%).
    expect(atkOf({})).toBeCloseTo(0.28 + 0.1);
    expect(atkOf({ effectHitRate: 0.32 })).toBeCloseTo(0.28 + 0.5);
    expect(atkOf({ effectHitRate: 2 })).toBeCloseTo(0.28 + 0.5);
  });
});

describe('Luocha', () => {
  it('Skill + Ultimate = 2 Abyss Flower -> the Zone opens and heals attackers', () => {
    const ally = simpleKit({ id: 'ally', spd: 100 });
    const { b, units, foes } = setup(
      [{ kit: luocha, build: build('luocha', { technique: false }) }, { kit: ally, build: simpleBuild('ally') }],
      [{ def: sleepy() }],
    );
    const [lc, al] = units;
    b.performAbility(lc!, 'skill', al, 'turn');
    expect(b.getBuff(lc!, 'luocha.abyssFlower')?.stacks).toBe(1);
    b.performAbility(lc!, 'ult', foes[0], 'ult');
    expect(b.getBuff(lc!, 'luocha.abyssFlower')).toBeUndefined();
    expect(b.getBuff(lc!, 'luocha.zone')).toBeDefined();
    al!.hp = 100;
    b.performAbility(al!, 'basic', foes[0], 'turn');
    expect(al!.hp).toBeGreaterThan(100);
    // No Abyss Flower while the Zone is up.
    b.performAbility(lc!, 'skill', al, 'turn');
    expect(b.getBuff(lc!, 'luocha.abyssFlower')).toBeUndefined();
  });

  it('Technique opens the Zone at the start of battle', () => {
    const { b, units } = setup([{ kit: luocha, build: build('luocha') }], [{ def: sleepy() }]);
    expect(b.getBuff(units[0]!, 'luocha.zone')).toBeDefined();
  });

  it('heals an ally at 50% HP or lower by itself, then waits 2 of his turns', () => {
    const ally = simpleKit({ id: 'ally', spd: 100 });
    const { b, units, foes } = setup(
      [{ kit: luocha, build: build('luocha', { technique: false }) }, { kit: ally, build: simpleBuild('ally') }],
      [{ def: sleepy() }],
    );
    const [lc, al] = units;
    al!.hp = b.maxHp(al!) * 0.3;
    b.performAbility(al!, 'basic', foes[0], 'turn'); // any action ends -> check
    expect(al!.hp).toBeGreaterThan(b.maxHp(al!) * 0.3);
    expect(b.getBuff(lc!, 'luocha.autoCooldown')?.remaining).toBe(2);
    expect(b.getBuff(lc!, 'luocha.abyssFlower')?.stacks).toBe(1);
  });

  it('the automatic Skill counts as a Skill cast: 30 Energy boosted by ERR, no SP (lee 2026-12-19)', () => {
    const ally = simpleKit({ id: 'ally', spd: 100 });
    const { b, units, foes } = setup(
      [{ kit: luocha, build: build('luocha', { technique: false, relicStats: { energyRegen: 0.194 } }) }, { kit: ally, build: simpleBuild('ally') }],
      [{ def: sleepy() }],
    );
    const [lc, al] = units;
    const e0 = lc!.energy;
    const sp0 = b.sp;
    al!.hp = b.maxHp(al!) * 0.3;
    b.performAbility(al!, 'basic', foes[0], 'turn');
    expect(lc!.energy - e0).toBeCloseTo(30 * (1 + b.getStat(lc!, 'energyRegen')));
    expect(b.getStat(lc!, 'energyRegen')).toBeGreaterThan(0.19);
    expect(b.sp).toBe(Math.min(sp0 + 1, 5)); // only the ally's Basic ATK touched SP
  });

  it('the cooldown counts down at the start of his turns: ready again at the start of his 2nd turn', () => {
    const ally = simpleKit({ id: 'ally', spd: 100 });
    const seen: boolean[] = [];
    const probe = {
      ...luocha,
      policy: {
        ...luocha.policy!,
        chooseAction(ctx: Parameters<NonNullable<typeof luocha.policy>['chooseAction']>[0]) {
          seen.push(!!ctx.api.getBuff(ctx.self, 'luocha.autoCooldown'));
          return luocha.policy!.chooseAction(ctx);
        },
      },
    };
    const { b, units, foes } = setup(
      [{ kit: probe, build: build('luocha', { technique: false }) }, { kit: ally, build: simpleBuild('ally') }],
      [{ def: sleepy() }],
    );
    const [lc, al] = units;
    al!.hp = b.maxHp(al!) * 0.3;
    b.performAbility(al!, 'basic', foes[0], 'turn'); // off-turn trigger
    al!.hp = b.maxHp(al!);
    (b as any).takeTurn(lc, false);
    (b as any).takeTurn(lc, false);
    expect(seen).toEqual([true, false]);
  });

  it('the Zone counts down at the start of his turns: opened on turn 1, gone when turn 3 begins (lee 2026-12-19)', () => {
    const ally = simpleKit({ id: 'ally', spd: 100 });
    const seen: boolean[] = [];
    const probe = {
      ...luocha,
      policy: {
        ...luocha.policy!,
        chooseAction(ctx: Parameters<NonNullable<typeof luocha.policy>['chooseAction']>[0]) {
          seen.push(!!ctx.api.getBuff(ctx.self, 'luocha.zone'));
          return luocha.policy!.chooseAction(ctx);
        },
      },
    };
    const { b, units } = setup(
      [{ kit: probe, build: build('luocha', { technique: false }) }, { kit: ally, build: simpleBuild('ally') }],
      [{ def: sleepy() }],
    );
    const lc = units[0]!;
    lc.energy = 0; // keep the Ultimate out of it
    b.addBuff(lc, { id: 'luocha.abyssFlower', name: 'Abyss Flower', kind: 'neutral', maxStacks: 2, dispellable: false }, { source: lc });
    (b as any).takeTurn(lc, false); // Skill -> 2nd Abyss Flower -> Zone opens on turn 1
    expect(b.getBuff(lc, 'luocha.zone')?.remaining).toBe(2);
    (b as any).takeTurn(lc, false);
    expect(b.getBuff(lc, 'luocha.zone')?.remaining).toBe(1);
    lc.energy = 0;
    (b as any).takeTurn(lc, false);
    expect(seen).toEqual([false, true, false]);
    expect(b.getBuff(lc, 'luocha.abyssFlower')?.stacks).toBe(1); // turn 3 Skill already builds Abyss Flower
  });

  it('policy: saves the Ultimate while the Zone is up (lee 2026-12-19)', () => {
    const { b, units } = setup([{ kit: luocha, build: build('luocha', { technique: false }) }], [{ def: sleepy() }]);
    const lc = units[0]!;
    const ctx = (b as any).meta(lc).ctx;
    expect(luocha.policy!.wantsUlt!(ctx)).toBe(true);
    b.addBuff(lc, { id: 'luocha.zone', name: 'Zone', kind: 'neutral', duration: 2, tick: 'holderTurnStart', dispellable: false }, { source: lc });
    expect(luocha.policy!.wantsUlt!(ctx)).toBe(false);
  });

  it('cannot trigger while Luocha is Crowd Controlled, and a downed ally gets nothing', () => {
    const ally = simpleKit({ id: 'ally', spd: 100 });
    const { b, units, foes } = setup(
      [{ kit: luocha, build: build('luocha', { technique: false }) }, { kit: ally, build: simpleBuild('ally') }],
      [{ def: sleepy() }],
    );
    const [lc, al] = units;
    b.addBuff(lc!, { id: 'test.freeze', name: 'Frozen', kind: 'debuff', duration: 1, flags: ['cc', 'skipTurn', 'frozen'] }, { source: foes[0]! });
    al!.hp = b.maxHp(al!) * 0.3;
    b.performAbility(al!, 'basic', foes[0], 'turn');
    expect(al!.hp).toBeCloseTo(b.maxHp(al!) * 0.3);
    expect(b.getBuff(lc!, 'luocha.autoCooldown')).toBeUndefined();
    b.removeBuff(lc!, 'test.freeze');
    al!.alive = false;
    al!.hp = 0;
    b.performAbility(lc!, 'basic', foes[0], 'turn');
    expect(b.getBuff(lc!, 'luocha.autoCooldown')).toBeUndefined();
  });
});

describe('Yukong', () => {
  it('A6: +2 Energy (ERR) for every ally action while Roaring Bowstrings is up, Ultimates and follow-ups included (lee 2026-12-19)', () => {
    const ally = simpleKit({ id: 'ally', spd: 100 });
    const { b, units, foes } = setup(
      [{ kit: yukong, build: build('yukong', { technique: true, relicStats: { energyRegen: 0.194 } }) }, { kit: ally, build: simpleBuild('ally') }],
      [{ def: sleepy() }],
    );
    const [yk, al] = units;
    const step = 2 * (1 + b.getStat(yk!, 'energyRegen'));
    for (const [slot, kind] of [['ult', 'ult'], ['basic', 'followUp'], ['basic', 'counter'], ['basic', 'turn']] as const) {
      const e0 = yk!.energy;
      b.performAbility(al!, slot, foes[0], kind);
      expect(yk!.energy - e0).toBeCloseTo(step);
    }
  });

  it('E6: an Ultimate stack gained on her own turn without the Skill is used up when that turn ends (lee 2026-12-19)', () => {
    const { b, units, foes } = setup([{ kit: yukong, build: build('yukong', { technique: false, eidolon: 6 }) }], [{ def: sleepy() }]);
    const yk = units[0]!;
    yk.energy = 130;
    b.performAbility(yk, 'ult', foes[0], 'ult');
    expect(b.getBuff(yk, 'yukong.roaringBowstrings')?.stacks).toBe(1);
    (b as any).emit('turnEnd', { unit: yk });
    expect(b.getBuff(yk, 'yukong.roaringBowstrings')).toBeUndefined();
    // Skill turn: the Skill's turn does not use one, Ultimate stack or not.
    b.performAbility(yk, 'skill', yk, 'turn');
    b.performAbility(yk, 'ult', foes[0], 'ult');
    (b as any).emit('turnEnd', { unit: yk });
    expect(b.getBuff(yk, 'yukong.roaringBowstrings')?.stacks).toBe(2);
  });

  it('Roaring Bowstrings: +80% ATK, used up by ally turn ends but not on her Skill turn', () => {
    const ally = simpleKit({ id: 'ally', spd: 150 });
    /** Yukong (SPD 107) uses her Skill at 93.5 AV; the ally (SPD 150) acts at 66.7 and 133.3 AV. */
    const fightUntil = (maxAv: number) => {
      const b = new Battle({ maxAv });
      const yk = b.addCharacter({ kit: yukong, build: build('yukong', { technique: false }) });
      const al = b.addCharacter({ kit: ally, build: simpleBuild('ally') });
      b.addEnemy({ def: sleepy() });
      b.run();
      return { b, yk, al };
    };
    const before = fightUntil(90);
    expect(before.b.getBuff(before.yk, 'yukong.roaringBowstrings')).toBeUndefined();
    const atk0 = before.b.getStat(before.al, 'atkPct');
    const afterSkill = fightUntil(100);
    expect(afterSkill.b.getBuff(afterSkill.yk, 'yukong.roaringBowstrings')?.stacks).toBe(2); // her Skill turn did not use one
    expect(afterSkill.b.getStat(afterSkill.al, 'atkPct') - atk0).toBeCloseTo(0.8);
    const afterAlly = fightUntil(140);
    expect(afterAlly.b.getBuff(afterAlly.yk, 'yukong.roaringBowstrings')?.stacks).toBe(1); // the ally's turn at 133.3 used one
  });

  it('Ultimate CRIT buff only with Roaring Bowstrings, and ends with it', () => {
    const { b, units, foes } = setup([{ kit: yukong, build: build('yukong', { technique: false }) }], [{ def: sleepy() }]);
    const yk = units[0]!;
    const cr0 = b.getStat(yk, 'critRate');
    b.performAbility(yk, 'ult', foes[0], 'ult');
    expect(b.getStat(yk, 'critRate')).toBeCloseTo(cr0);
    b.performAbility(yk, 'skill', yk, 'turn');
    b.performAbility(yk, 'ult', foes[0], 'ult');
    expect(b.getStat(yk, 'critRate') - cr0).toBeCloseTo(0.28);
    b.removeBuff(yk, 'yukong.roaringBowstrings');
    expect(b.getStat(yk, 'critRate')).toBeCloseTo(cr0);
  });

  it('Talent: Enhanced Basic ATK (+80%, double Toughness) every other turn', () => {
    const b = new Battle({ maxAv: 300 });
    const yk = b.addCharacter({ kit: yukong, build: build('yukong', { technique: false }) });
    b.addEnemy({ def: sleepy({ weaknesses: ['imaginary'], toughness: 1000 }) });
    // Force Basic ATK every turn.
    (b as unknown as { meta(u: UnitState): { policy: unknown } }).meta(yk).policy = { chooseAction: () => ({ slot: 'basic' }), wantsUlt: () => false };
    b.run();
    const hits = b.log.flatMap((l) => (l.type === 'damage' && l.sourceUnitId === 'yukong' ? [l.label] : []));
    const [enhanced, normal] = ['Yukong Arrowslinger (Seven Layers, One Arrow)', 'Yukong Arrowslinger'];
    // Enhanced: 3 hits (20/20/60). Normal: its own split.
    expect(hits.filter((l, i) => l !== hits[i - 1]).slice(0, 3)).toEqual([enhanced, normal, enhanced]);
    expect(hits.slice(0, 4)).toEqual([enhanced, enhanced, enhanced, normal]);
  });
});

describe('1.1 light cones', () => {
  const wearer = (lc: LightConeDef) => simpleKit({ id: 'wearer', path: lc.path, spd: 100, ult: { dmg: 1, target: 'allEnemies', toughness: 20 } });
  const equip = (lc: LightConeDef, kit: CharacterKit): TeamMemberInput => ({ kit, build: { ...simpleBuild(kit.id), lightCone: { id: lc.id, superimposition: 1 } }, lightCone: lc });

  it('Incessant Rain: Aether Code (+12% DMG taken) on a hit target, EHR +24%', () => {
    const k = wearer(incessantRain);
    const { b, units, foes } = setup([equip(incessantRain, k)], [{ def: sleepy() }]);
    expect(b.getStat(units[0]!, 'effectHitRate')).toBeCloseTo(0.24);
    b.performAbility(units[0]!, 'basic', foes[0], 'turn');
    expect(b.getStat(foes[0]!, 'vulnerability')).toBeCloseTo(0.12);
  });

  it('Echoes of the Coffin: 3 Energy per enemy hit (max 3), +12 SPD to the team after the Ultimate', () => {
    const k = wearer(echoesOfTheCoffin);
    const { b, units } = setup([equip(echoesOfTheCoffin, k)], [1, 2, 3, 4].map((i) => ({ def: sleepy({ id: `e${i}` }) })));
    const w = units[0]!;
    const spd0 = b.total(w, 'spd');
    w.energy = 0;
    b.performAbility(w, 'ult', undefined, 'ult');
    expect(w.energy).toBeCloseTo(5 + 9); // Ult 5 + 3 x 3 enemies (capped)
    expect(b.total(w, 'spd') - spd0).toBeCloseTo(12);
  });

  it('Before the Tutorial Mission Starts: +4 Energy when attacking a DEF-reduced enemy', () => {
    const k = wearer(beforeTheTutorialMissionStarts);
    const { b, units, foes } = setup([equip(beforeTheTutorialMissionStarts, k)], [{ def: sleepy() }]);
    const w = units[0]!;
    w.energy = 0;
    b.performAbility(w, 'basic', foes[0], 'turn');
    expect(w.energy).toBeCloseTo(20);
    b.addBuff(foes[0]!, { id: 'x', name: 'x', kind: 'debuff', duration: 2, modifiers: [{ stat: 'defReduction', value: 0.1 }] }, { source: w });
    b.performAbility(w, 'basic', foes[0], 'turn');
    expect(w.energy).toBeCloseTo(44);
  });

  it('Before the Tutorial Mission Starts: a DEF reduction the attack itself applies does not count', () => {
    const k = wearer(beforeTheTutorialMissionStarts);
    k.abilities.basic.run = (a) => {
      a.api.addBuff(a.target, { id: 'x', name: 'x', kind: 'debuff', duration: 2, modifiers: [{ stat: 'defReduction', value: 0.1 }] }, { source: a.self });
      a.hit(a.target, 1, { toughness: 10 });
    };
    const { b, units, foes } = setup([equip(beforeTheTutorialMissionStarts, k)], [{ def: sleepy() }]);
    const w = units[0]!;
    w.energy = 0;
    b.performAbility(w, 'basic', foes[0], 'turn');
    expect(w.energy).toBeCloseTo(20);
  });
});
