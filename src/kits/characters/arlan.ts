/**
 * Arlan — 4★ Destruction, Lightning. Archetype: HP-for-damage attacker with no SP cost.
 *
 * Shows: paying HP as a cost (api.consumeHp), a DMG bonus read live from missing HP (a modifier
 * whose value is a function), a Skill that costs no Skill Points (sp: 0), and healing on a kill.
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { CharacterKit, KitContext } from '../../core/types';
import { autoTargetEnemy, hpPct, multiHit, openingToughness, splitHits } from '../runtime';

const lowHp = (ctx: KitContext, pct: number) => hpPct(ctx, ctx.self) <= pct;

export const arlan: CharacterKit = {
  id: 'arlan',
  name: 'Arlan',
  rarity: 4,
  path: 'destruction',
  element: 'lightning',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1008', 'https://honkai-star-rail.fandom.com/wiki/Arlan'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill every turn (it costs no Skill Point), never Basic ATK; Ultimate as soon as it is ready.',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Enemy hits take HP but never below 1, and his Skill cannot go below 1 either, so he soon sits at 1 HP (max Talent bonus). A6 is modelled (nullify all DMG until attacked, if he starts at 50% HP or lower: rare, fights start at full HP). A4 (DoT resist) has nothing to resist yet. E4 never triggers: allies are never knocked down.',
      'Confirmed by lee 2026-12-19: The Skill pays its HP before the hit, so the hit already gets the bigger Talent bonus.',
      'Confirmed by lee 2026-12-19: Talent bonus grows in a straight line: 72% x missing HP %.',
    ],
  },
  baseStats: { hp: 1199.52, atk: 599.76, def: 330.75, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },

  abilities: {
    basic: {
      name: 'Lightning Rush',
      text: 'Deals Lightning DMG equal to 100% of Arlan\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.3, 0.7], { toughness: 10 });
      },
    },
    skill: {
      name: 'Shackle Breaker',
      text: 'Pays 15% of his Max HP (down to 1 HP) to deal Lightning DMG equal to 240% of his ATK to one enemy. Costs no Skill Point.',
      tags: ['skill'],
      target: 'singleEnemy',
      sp: 0,
      energy: 30,
      toughness: { main: 20 },
      params: { hpCost: flat(0.15), dmg: skill(2.4) },
      run(a) {
        a.api.consumeHp(a.self, a.param('skill', 'hpCost') * a.api.maxHp(a.self), 'Arlan Shackle Breaker');
        const e1 = a.eidolon >= 1 && lowHp(a, 0.5) ? [{ stat: 'dmgBoost' as const, value: 0.1 }] : [];
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20, extraModifiers: e1 });
        if (a.eidolon >= 2) a.api.dispel(a.self, 'debuff', 1);
      },
    },
    ult: {
      name: 'Frenzied Punishment',
      text: 'Deals Lightning DMG equal to 320% of Arlan\'s ATK to one enemy and 160% to adjacent enemies. (E6: at 50% HP or lower, +20% DMG and adjacent enemies take the full 320%.)',
      tags: ['ult'],
      target: 'blast',
      energy: 5,
      toughness: { main: 20, adjacent: 20 },
      params: { dmg: ult(3.2), adj: ult(1.6) },
      run(a) {
        const e6 = a.eidolon >= 6 && lowHp(a, 0.5);
        const mods = e6 ? [{ stat: 'dmgBoost' as const, value: 0.2 }] : [];
        splitHits([a.target, ...a.api.adjacent(a.target)].map((target) => ({
          target, multiplier: a.param('ult', e6 || target === a.target ? 'dmg' : 'adj'), toughness: 20, split: [0.3, 0.1, 0.6], opts: { extraModifiers: mods },
        })), a.hit);
        if (a.eidolon >= 2) a.api.dispel(a.self, 'debuff', 1);
      },
    },
    talent: {
      name: 'Pain and Anger',
      text: 'Arlan deals more DMG the more HP he is missing, up to +72%.',
      tags: [],
      target: 'self',
      params: { dmg: skill(0.72) },
    },
    technique: {
      name: 'Swift Harvest',
      text: 'At the start of battle, deals Lightning DMG equal to 80% of Arlan\'s ATK to all enemies.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.8) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { atkPct: 0.28, effectRes: 0.18, hpPct: 0.1 },
    a2: { name: 'Revival', text: 'Defeating an enemy at 30% HP or lower restores 20% of his Max HP.' },
    a4: { name: 'Endurance', text: 'Chance to resist DoT debuffs +50%.' },
    a6: { name: 'Repel', text: 'Entering battle at 50% HP or lower, he nullifies all DMG except DoTs until he is attacked.' },
  },

  eidolons: {
    1: { name: 'To the Bitter End', text: 'At 50% HP or lower, Skill DMG +10%.' },
    2: { name: 'Breaking Free', text: 'Skill or Ultimate removes 1 debuff from him.' },
    3: { name: 'Power Through', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Turn the Tables', text: 'A killing blow instead restores him to 25% HP (once, within 2 turns).' },
    5: { name: 'Hammer and Tongs', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Self-Sacrifice', text: 'At 50% HP or lower, Ultimate DMG +20% and adjacent enemies take the main target\'s multiplier.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    // Talent: read live, so every hit uses his HP at that moment.
    api.addAura(self, 'arlan.painAndAnger', (u) => u.id === self.id, [
      { stat: 'dmgBoost', value: () => Math.max(0, 1 - hpPct(ctx, self)) * ctx.param('talent', 'dmg') },
    ]);

    // A6: entering battle at 50% HP or lower, nullify all DMG (except DoTs) until he is attacked.
    ctx.on('battleStart', () => {
      if (!ctx.traces.a6 || hpPct(ctx, self) > 0.5) return;
      api.addBuff(self, { id: 'arlan.a6', name: 'Repel', kind: 'buff', modifiers: [{ stat: 'dmgReduction', value: 1 }] }, { source: self });
    });
    ctx.on('attacked', ({ target }) => {
      if (target.id === self.id && api.getBuff(self, 'arlan.a6')) api.removeBuff(self, 'arlan.a6');
    });

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      for (const e of api.enemies(self)) {
        api.dealDamage({ source: self, target: e, label: 'Arlan Swift Harvest', tags: ['technique'], element: 'lightning', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx) });
      }
    });

    if (ctx.traces.a2) {
      ctx.on('unitDefeated', ({ killer }) => {
        if (killer?.id === self.id && lowHp(ctx, 0.3)) api.heal(self, self, 0.2 * api.maxHp(self), 'Arlan Revival');
      });
    }
  },

  // Skill every turn: it costs no SP. The engine's default policy would wait for SP.
  policy: {
    chooseAction: (ctx) => ({ slot: 'skill', target: autoTargetEnemy(ctx) }),
    wantsUlt: () => true,
  },
};
