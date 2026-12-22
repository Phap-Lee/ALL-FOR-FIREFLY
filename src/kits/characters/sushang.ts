/**
 * Sushang — 4★ Hunt, Physical. Archetype: single-target attacker that feeds on Weakness Break.
 *
 * Shows: chance-based Additional DMG (Sword Stance) that is guaranteed on Broken enemies, a
 * stacking self-buff that grows each time it triggers (A4), an Ultimate that makes her act at once
 * (Action Advance 100%), and a team-wide trigger (any enemy being Broken).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, UnitState } from '../../core/types';
import { lowHpAggroCut, multiHit, openingToughness, rolls } from '../runtime';

const ULT_BUFF = 'sushang.dawnHerald';
const RIPOSTE = 'sushang.riposte';
const TALENT_SPD = 'sushang.dancingBlade';

/**
 * Sword Stance: Physical Additional DMG. `share` = 1 for the normal one, 0.5 for the Ultimate's
 * extra ones. `chance` is rolled (rule from lee: every chance is rolled with the seeded RNG).
 */
function swordStance(ctx: KitContext, target: UnitState, share: number, chance: number): void {
  if (!target.alive || !rolls(ctx, chance)) return;
  const riposte = ctx.api.getBuff(ctx.self, RIPOSTE)?.stacks ?? 0;
  ctx.api.dealDamage({
    source: ctx.self,
    target,
    label: share < 1 ? 'Sushang Sword Stance (extra)' : 'Sushang Sword Stance',
    tags: ['additional'],
    element: 'physical',
    scaling: 'atk',
    multiplier: ctx.param('skill', 'stance') * share,
    // A4: +2.5% Sword Stance DMG per earlier trigger (max 10 stacks).
    extraModifiers: riposte ? [{ stat: 'dmgBoost', value: 0.025 * riposte }] : [],
  });
  if (ctx.traces.a4) {
    ctx.api.addBuff(ctx.self, { id: RIPOSTE, name: 'Riposte', kind: 'buff', maxStacks: 10, dispellable: false }, { source: ctx.self });
  }
  if (ctx.eidolon >= 2) {
    ctx.api.addBuff(
      ctx.self,
      { id: 'sushang.e2', name: 'Refine in Toil', kind: 'buff', duration: 1, modifiers: [{ stat: 'dmgReduction', value: 0.2 }] },
      { source: ctx.self },
    );
  }
}

/** Talent SPD +20% for 2 turns (E6: stacks to 2). */
function dancingBlade(ctx: KitContext): void {
  ctx.api.addBuff(
    ctx.self,
    {
      id: TALENT_SPD,
      name: 'Dancing Blade',
      kind: 'buff',
      duration: ctx.param('talent', 'turns'),
      maxStacks: ctx.eidolon >= 6 ? 2 : 1,
      modifiers: [{ stat: 'spdPct', value: ctx.param('talent', 'spd') }],
    },
    { source: ctx.self },
  );
}

const anyBroken = (ctx: KitContext) => ctx.api.enemies(ctx.self).some((e) => e.broken);

/** A6: after a Basic ATK or Skill, Action Advance 15% if any enemy is Broken. */
function vanquisher(ctx: KitContext): void {
  if (ctx.traces.a6 && anyBroken(ctx)) ctx.api.advanceAction(ctx.self, 0.15, ctx.self);
}

export const sushang: CharacterKit = {
  id: 'sushang',
  name: 'Sushang',
  rarity: 4,
  path: 'hunt',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1206', 'https://honkai-star-rail.fandom.com/wiki/Sushang'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'All chances are rolled with the battle\'s seeded RNG (lee, 2026-12-17); base chances use Effect Hit Rate vs Effect RES: Sword Stance rolls 33% on an unbroken enemy and always triggers on a Broken one.',
      'Confirmed by lee 2026-12-19: Each of the Ultimate\'s 2 extra Sword Stance chances is its own 33% (guaranteed on a Broken target), at 50% DMG.',
      'Confirmed by lee 2026-12-19: The Skill checks Broken after its own hit, so a Skill that breaks the enemy gets a guaranteed Sword Stance.',
      'Confirmed by lee 2026-12-19: A4 stacks last the whole battle and each Sword Stance uses the stacks from before it.',
      'Confirmed by lee 2026-12-19: A6 looks for any Broken enemy after the action ends.',
    ],
  },
  baseStats: { hp: 917.28, atk: 564.48, def: 418.95, spd: 107 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Cloudfencer Art: Starshine',
      text: 'Deals Physical DMG equal to 100% of Sushang\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        vanquisher(a);
      },
    },
    skill: {
      name: 'Cloudfencer Art: Mountainfall',
      text:
        'Deals Physical DMG equal to 210% of Sushang\'s ATK to one enemy, with a 33% chance of Sword Stance on the final hit: ' +
        'Physical Additional DMG equal to 100% of her ATK. Always triggers on a Weakness Broken enemy.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(2.1), stance: skill(1.0), chance: flat(0.33) },
      run(a) {
        const { api, self } = a;
        const t = a.target;
        multiHit(a, t, a.param('skill', 'dmg'), [0.3, 0.7], { toughness: 20 });
        const chance = t.broken ? 1 : a.param('skill', 'chance');
        swordStance(a, t, 1, chance);
        // Ultimate: 2 extra chances at 50% of the original DMG.
        if (api.getBuff(self, ULT_BUFF)) {
          for (let i = 0; i < 2; i++) swordStance(a, t, a.param('ult', 'extraShare'), chance);
        }
        // E1: Skill on a Broken enemy refunds 1 Skill Point.
        if (a.eidolon >= 1 && t.broken) api.gainSP(1, self);
        vanquisher(a);
      },
    },
    ult: {
      name: 'Shape of Taixu: Dawn Herald',
      text:
        'Deals Physical DMG equal to 320% of Sushang\'s ATK to one enemy and she acts at once. For 2 turns: ATK +30%, and her Skill gets ' +
        '2 extra Sword Stance chances at 50% DMG.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: { dmg: ult(3.2), turns: flat(2), extraShare: flat(0.5), atk: ult(0.3) },
      run(a) {
        a.hit(a.target, a.param('ult', 'dmg'), { toughness: 30 });
        a.api.addBuff(
          a.self,
          { id: ULT_BUFF, name: 'Dawn Herald', kind: 'buff', duration: a.param('ult', 'turns'), modifiers: [{ stat: 'atkPct', value: a.param('ult', 'atk') }] },
          { source: a.self },
        );
        a.api.advanceAction(a.self, 1, a.self);
      },
    },
    talent: {
      name: 'Dancing Blade',
      text: 'When any enemy is Weakness Broken, Sushang\'s SPD +20% for 2 turns.',
      tags: [],
      target: 'self',
      params: {
        spd: table([0.15, 0.155, 0.16, 0.165, 0.17, 0.175, 0.18125, 0.1875, 0.19375, 0.2, 0.205, 0.21, 0.215, 0.22, 0.225]),
        turns: flat(2),
      },
    },
    technique: {
      name: 'Cloudfencer Art: Warcry',
      text: 'At the start of battle, deals Physical DMG equal to 80% of Sushang\'s ATK to all enemies.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.8) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { atkPct: 0.28, hpPct: 0.18, defPct: 0.125 },
    a2: { name: 'Guileless', text: 'At 50% HP or lower, enemies are less likely to attack her.' },
    a4: { name: 'Riposte', text: 'Each Sword Stance raises later Sword Stance DMG by 2.5%, up to 10 stacks.' },
    a6: { name: 'Vanquisher', text: 'After a Basic ATK or Skill, if any enemy is Weakness Broken, Action Advance 15%.' },
  },

  eidolons: {
    1: { name: 'Cut With Ease', text: 'Skill on a Weakness Broken enemy restores 1 Skill Point.' },
    2: { name: 'Refine in Toil', text: 'After Sword Stance, she takes 20% less DMG for 1 turn.' },
    3: { name: 'Rise From Fame', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    4: { name: 'Cleave With Heart', text: 'Break Effect +40%.' },
    5: { name: 'Prevail via Taixu', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    6: { name: 'Dwell Like Water', text: 'Talent SPD stacks up to 2 times, and she starts the battle with 1 stack.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    // A2: at 50% HP or lower, 50% less aggro (nanoka params 0.5, 0.5).
    if (ctx.traces.a2) lowHpAggroCut(ctx, 'sushang.a2', 0.5, 0.5);
    if (ctx.eidolon >= 4) api.addAura(self, 'sushang.e4', (u) => u.id === self.id, [{ stat: 'breakEffect', value: 0.4 }]);

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 6) dancingBlade(ctx);
      if (!ctx.techniqueUsed) return;
      for (const e of api.enemies(self)) {
        api.dealDamage({ source: self, target: e, label: 'Sushang Warcry', tags: ['technique'], element: 'physical', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx) });
      }
    });

    ctx.on('weaknessBreak', ({ target }) => {
      if (target.side !== self.side && self.alive) dancingBlade(ctx);
    });
  },
};
