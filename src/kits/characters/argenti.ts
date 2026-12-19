/**
 * Argenti — 5★ Erudition, Physical. Archetype: AoE carry with a two-tier Ultimate. 1.5.
 *
 * Shows: ONE Energy bar (max 180) feeding TWO Ultimates: the 90-Energy "For In This Garden..." and
 * the 180-Energy "Merit Bestowed in 'My' Garden" (wiki: at 180 Energy the big one is always used).
 * The kit's ultResource costs 90 (the engine takes that), and the Ultimate pays 90 more by itself
 * when it is the 180 version. Also: Energy and CRIT Rate stacks for every enemy hit (Talent), Energy
 * whenever an enemy enters the fight (A4, respawns included) and bounce hits on random enemies.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { AbilityContext, BuffDef, CharacterKit, KitContext, StatModifier } from '../../core/types';
import { attackedEnemies } from '../helpers';
import { autoTargetEnemy, hpPct, randomEnemy } from '../runtime';

const APOTHEOSIS = 'argenti.apotheosis';
const E2 = 'argenti.e2';

/** Apotheosis cap: 10, E4 +2. */
const maxStacks = (ctx: KitContext) => ctx.param('talent', 'max') + (ctx.eidolon >= 4 ? 2 : 0);

/** +n Apotheosis: CRIT Rate +2.5% each (E1: CRIT DMG +4% each). */
function gainApotheosis(ctx: KitContext, n: number): void {
  if (n <= 0) return;
  const mods: StatModifier[] = [{ stat: 'critRate', value: ctx.param('talent', 'cr') }];
  if (ctx.eidolon >= 1) mods.push({ stat: 'critDmg', value: 0.04 });
  const def: BuffDef = { id: APOTHEOSIS, name: 'Apotheosis', kind: 'buff', dispellable: false, maxStacks: maxStacks(ctx), modifiers: mods };
  ctx.api.addBuff(ctx.self, def, { source: ctx.self, stacks: n });
}

/** Ultimate hits: every enemy, then (180 version) 6 bounces on random enemies. */
function ultimate(a: AbilityContext, big: boolean): void {
  const { api, self } = a;
  const label = big ? 'Argenti Merit Bestowed in "My" Garden' : 'Argenti For In This Garden, Supreme Beauty Bestows';
  // E2: 3 or more enemies on the field -> ATK +40% for 1 turn, before the hits.
  if (a.eidolon >= 2 && api.enemies(self).length >= 3) {
    api.addBuff(self, { id: E2, name: "Agate's Humility", kind: 'buff', duration: 1, modifiers: [{ stat: 'atkPct', value: 0.4 }] }, { source: self });
  }
  const extra: StatModifier[] = a.eidolon >= 6 ? [{ stat: 'defIgnore', value: 0.3 }] : [];
  const main = big ? a.param('ult', 'bigDmg') : a.param('ult', 'dmg');
  for (const e of api.enemies(self)) if (e.alive) a.hit(e, main, { toughness: 20, label, extraModifiers: extra });
  if (!big) return;
  for (let i = 0; i < a.param('ult', 'bounces'); i++) {
    const t = randomEnemy(a);
    if (!t) break;
    a.hit(t, a.param('ult', 'bounce'), { toughness: 5, label, extraModifiers: extra });
  }
}

export const argenti: CharacterKit = {
  id: 'argenti',
  name: 'Argenti',
  rarity: 5,
  signatureLightCone: 'an-instant-before-a-gaze',
  path: 'erudition',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.5',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1302',
      'https://static.nanoka.cc/hsr/4.7/en/character/1302.json',
      'https://honkai-star-rail.fandom.com/wiki/Argenti',
    ],
    notes: [
      'No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).',
      'Wiki: both Ultimates share one Energy bar (max 180). At 90-179 Energy the 90 version is used; at 180 the 180 version is always used.',
      'Energy starts at 50% of 180 = 90, like every character.',
      'Confirmed by lee 2026-12-17: the Talent counts each DIFFERENT enemy hit once per Basic ATK / Skill / Ultimate. The 180 Ultimate\'s bounces give nothing more once the sweep hit every enemy.',
      'Confirmed by lee 2026-12-17: Talent Energy and Apotheosis are added after the attack, so they help his next attack.',
      'No hit splits on the wiki ability pages: every hit is one hit. Toughness: Basic 10, Skill 10 each, Ultimate 20 each, bounces 5 each.',
      'Confirmed by lee 2026-12-19: A4 Generosity: 2 Energy for each enemy at the start of the fight and for each enemy that joins later (respawns). Energy Regeneration Rate boosts it.',
      'Confirmed by lee 2026-12-19: E2 ATK +40% is given before the Ultimate\'s hits, so it boosts that Ultimate.',
      'Confirmed by lee 2026-12-19: Technique: the fight starts on a Dazed enemy, so he deals 80% ATK Physical DMG to all enemies (no Toughness) and gains 15 Energy.',
      'Confirmed by lee 2026-12-19: Default policy: Skill when there is a Skill Point, else Basic ATK; Ultimate only at 180 Energy (set self.data.argentiUseSmallUlt = true to also use the 90 version).',
    ],
  },
  baseStats: { hp: 1047.816, atk: 737.352, def: 363.825, spd: 103 },
  ultResource: { key: 'energy', label: 'Energy', cost: 90, max: 180 },

  abilities: {
    basic: {
      name: 'Fleeting Fragrance',
      text: 'Deals Physical DMG equal to 100% of Argenti\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    skill: {
      name: 'Justice, Hereby Blooms',
      text: 'Deals Physical DMG equal to 120% of Argenti\'s ATK to all enemies.',
      tags: ['skill'],
      target: 'allEnemies',
      energy: 30,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(1.2) },
      run(a) {
        for (const e of a.api.enemies(a.self)) if (e.alive) a.hit(e, a.param('skill', 'dmg'), { toughness: 10 });
      },
    },
    ult: {
      name: 'For In This Garden, Supreme Beauty Bestows / Merit Bestowed in "My" Garden',
      text:
        '90 Energy: Physical DMG equal to 160% of Argenti\'s ATK to all enemies. ' +
        '180 Energy: Physical DMG equal to 280% of his ATK to all enemies, then 6 more hits of 95% of his ATK on random enemies.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(1.6), bigDmg: ult(2.8), bounce: ult(0.95), bounces: flat(6), cost: flat(90), bigCost: flat(180) },
      run(a) {
        // The engine already took 90. With 90 or more left he was at 180: pay the rest, use the big one.
        const big = a.self.energy + 1e-9 >= a.param('ult', 'bigCost') - a.param('ult', 'cost');
        if (big) a.api.gainEnergy(a.self, -(a.param('ult', 'bigCost') - a.param('ult', 'cost')), { fixed: true });
        ultimate(a, big);
      },
    },
    talent: {
      name: 'Sublime Object',
      text:
        'For every enemy hit by his Basic ATK, Skill or Ultimate, Argenti regenerates 3 Energy and gains 1 Apotheosis: CRIT Rate +2.5% per stack, max 10.',
      tags: [],
      target: 'none',
      params: {
        energy: flat(3),
        cr: table([0.01, 0.0115, 0.013, 0.0145, 0.016, 0.0175, 0.019375, 0.02125, 0.023125, 0.025, 0.0265, 0.028, 0.0295, 0.031, 0.0325]),
        max: flat(10),
      },
    },
    technique: {
      name: 'Manifesto of Purest Virtue',
      text: 'Entering the fight on a Dazed enemy: Physical DMG equal to 80% of Argenti\'s ATK to all enemies and 15 Energy.',
      tags: ['technique'],
      target: 'none',
      params: { dmg: flat(0.8), energy: flat(15) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, physicalDmgBoost: 0.144, hpPct: 0.1 },
    a2: { name: 'Piety', text: 'At the start of his turn, Argenti gains 1 Apotheosis.' },
    a4: { name: 'Generosity', text: 'When an enemy enters the fight, Argenti regenerates 2 Energy.' },
    a6: { name: 'Courage', text: 'Argenti deals 15% more DMG to enemies at 50% HP or lower.' },
  },

  eidolons: {
    1: { name: 'A Lacuna in Kingdom of Aesthetics', text: 'Each Apotheosis stack also gives CRIT DMG +4%.' },
    2: { name: "Agate's Humility", text: 'Using the Ultimate with 3 or more enemies on the field: ATK +40% for 1 turn.' },
    3: { name: "Thorny Road's Glory", text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: "Trumpet's Dedication", text: 'Starts the fight with 2 Apotheosis; the stack limit is 2 higher.' },
    5: { name: 'Snow, From Somewhere in Cosmos', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: { name: '"Your" Resplendence', text: 'The Ultimate ignores 30% of enemy DEF.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    // A6: +15% DMG against enemies at 50% HP or lower.
    if (ctx.traces.a6) {
      api.addAura(self, 'argenti.a6', (u) => u.id === self.id, [
        { stat: 'dmgBoost', value: 0.15, when: { custom: (q) => !!q.hit && hpPct(ctx, q.hit.target) <= 0.5 + 1e-9 } },
      ]);
    }

    // Talent: after his Basic ATK / Skill / Ultimate, 3 Energy and 1 Apotheosis per DIFFERENT enemy hit
    // (lee 2026-12-17: the 180 Ultimate's bounces add nothing once the sweep hit every enemy).
    ctx.on('afterAttack', ({ unit, slot, hits }) => {
      if (unit.id !== self.id || (slot !== 'basic' && slot !== 'skill' && slot !== 'ult')) return;
      const n = attackedEnemies(self, hits).length;
      if (n === 0) return;
      api.gainEnergy(self, ctx.param('talent', 'energy') * n);
      gainApotheosis(ctx, n);
    });

    // A2: +1 Apotheosis at the start of each of his (real) turns.
    ctx.on('turnStart', ({ unit }) => {
      if (unit.id === self.id && ctx.traces.a2) gainApotheosis(ctx, 1);
    });

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 4) gainApotheosis(ctx, 2);
      if (ctx.traces.a4) api.gainEnergy(self, 2 * api.enemies(self).length);
      if (ctx.techniqueUsed) {
        for (const e of api.enemies(self)) {
          api.dealDamage({ source: self, target: e, label: 'Argenti Manifesto of Purest Virtue', tags: ['technique'], element: 'physical', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
        }
        api.gainEnergy(self, ctx.param('technique', 'energy'));
      }
    });
    // A4 also for enemies that join later.
    ctx.on('unitSpawned', ({ unit }) => {
      if (ctx.traces.a4 && unit.side !== self.side) api.gainEnergy(self, 2);
    });
  },

  policy: {
    chooseAction(ctx) {
      return ctx.api.sp > 0 ? { slot: 'skill' } : { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: (ctx) => !!ctx.self.data.argentiUseSmallUlt || ctx.self.energy + 1e-9 >= ctx.api.maxEnergy(ctx.self),
  },
};
