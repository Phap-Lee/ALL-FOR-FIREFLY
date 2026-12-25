/**
 * Herta — 4★ Erudition, Ice. Archetype: AoE with a follow-up that fires when enemies drop to 50% HP.
 *
 * Shows: watching every hit (afterHit) for an HP threshold being crossed, queueing a follow-up per
 * trigger, and Energy from a follow-up (the engine gives queued actions none, so the kit adds it).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { CharacterKit, KitContext } from '../../core/types';
import { isBareBreakDmg } from '../helpers';
import { additionalDamage, hpPct, isFrozen, splitHits } from '../runtime';

/** Talent follow-up: 40% ATK Ice to all enemies, 5 Toughness each, +5 Energy. */
function talentFollowUp(ctx: KitContext): void {
  const { api, self } = ctx;
  if (ctx.eidolon >= 2) {
    api.addBuff(
      self,
      { id: 'herta.e2', name: 'Keep the Ball Rolling', kind: 'buff', maxStacks: 5, dispellable: false, modifiers: [{ stat: 'critRate', value: 0.03 }] },
      { source: self },
    );
  }
  const e4 = ctx.eidolon >= 4 ? [{ stat: 'dmgBoost' as const, value: 0.1 }] : [];
  for (const e of api.enemies(self)) {
    api.dealDamage({
      source: self, target: e, label: 'Herta Fine, I\'ll Do It Myself', slot: 'talent', tags: ['followUp'],
      element: 'ice', scaling: 'atk', multiplier: ctx.param('talent', 'dmg'), toughness: 5, extraModifiers: e4,
    });
  }
  api.gainEnergy(self, 5);
}

export const herta: CharacterKit = {
  id: 'herta',
  name: 'Herta',
  rarity: 4,
  path: 'erudition',
  element: 'ice',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1013', 'https://honkai-star-rail.fandom.com/wiki/Herta'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Confirmed by lee 2026-12-19: The follow-up gives her 5 Energy (the Talent\'s Energy value on nanoka.cc).',
      'Confirmed by lee 2026-12-19: E2 CRIT Rate stacks last the whole battle.',
      'Confirmed by lee: one follow-up for EACH enemy that drops from above 50% to 50% or lower, by any ally hit except DoT/Break DMG (her own follow-up counts too).',
      'Confirmed by lee 2026-12-22: the Skill\'s "50% HP or higher" bonus (A2 included) is checked before each of its 2 hits.',
    ],
  },
  baseStats: { hp: 952.56, atk: 582.12, def: 396.9, spd: 100 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },

  abilities: {
    basic: {
      name: 'What Are You Looking At?',
      text: 'Deals Ice DMG equal to 100% of Herta\'s ATK to one enemy. (E1: +40% ATK Additional DMG if the target is at 50% HP or lower.)',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        const low = hpPct(a, a.target) <= 0.5;
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        if (a.eidolon >= 1 && low && a.target.alive) additionalDamage(a, a.target, 0.4, 'Herta Kick You When You\'re Down', { element: 'ice' });
      },
    },
    skill: {
      name: 'One-Time Offer',
      text: 'Deals Ice DMG equal to 100% of Herta\'s ATK to all enemies; +20% DMG (A2: +45%) to enemies at 50% HP or higher.',
      tags: ['skill'],
      target: 'allEnemies',
      energy: 30,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(1.0), threshold: flat(0.5), bonus: flat(0.2) },
      run(a) {
        const bonus = a.param('skill', 'bonus') + (a.traces.a2 ? 0.25 : 0);
        // "HP 50% or more" is checked before each of the 2 hits (lee 2026-12-22).
        splitHits(
          a.api.enemies(a.self).map((target) => ({ target, multiplier: a.param('skill', 'dmg'), toughness: 10, split: [0.3, 0.7] })),
          (target, multiplier, opts) =>
            a.hit(target, multiplier, { ...opts, extraModifiers: hpPct(a, target) >= a.param('skill', 'threshold') ? [{ stat: 'dmgBoost', value: bonus }] : [] }),
        );
      },
    },
    ult: {
      name: 'It\'s Magic, I Added Some Magic',
      text: 'Deals Ice DMG equal to 200% of Herta\'s ATK to all enemies. (A6: +20% DMG to Frozen enemies. E6: ATK +25% for 1 turn after.)',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(2.0) },
      run(a) {
        for (const e of a.api.enemies(a.self)) {
          const frozen = a.traces.a6 && isFrozen(e); // A6: +20% DMG vs Frozen enemies
          a.hit(e, a.param('ult', 'dmg'), { toughness: 20, extraModifiers: frozen ? [{ stat: 'dmgBoost', value: 0.2 }] : [] });
        }
        if (a.eidolon >= 6) {
          a.api.addBuff(a.self, { id: 'herta.e6', name: 'No One Can Betray Me', kind: 'buff', duration: 1, modifiers: [{ stat: 'atkPct', value: 0.25 }] }, { source: a.self });
        }
      },
    },
    talent: {
      name: 'Fine, I\'ll Do It Myself',
      text: 'When an ally\'s attack drops an enemy to 50% HP or lower, Herta launches a follow-up: Ice DMG equal to 40% of her ATK to all enemies.',
      tags: ['followUp'],
      target: 'allEnemies',
      toughness: { main: 5, all: 5 },
      params: {
        threshold: flat(0.5),
        dmg: table([0.25, 0.265, 0.28, 0.295, 0.31, 0.325, 0.34375, 0.3625, 0.38125, 0.4, 0.415, 0.43, 0.445, 0.46, 0.475]),
      },
    },
    technique: {
      name: 'It Can Still Be Optimized',
      text: 'At the start of battle, Herta\'s ATK +40% for 3 turns.',
      tags: ['technique'],
      target: 'self',
      params: { atk: flat(0.4), turns: flat(3) },
    },
  },

  traces: {
    minor: { iceDmgBoost: 0.224, defPct: 0.225, critRate: 0.067 },
    a2: { name: 'Efficiency', text: 'Skill\'s bonus DMG to enemies at 50% HP or higher +25%.' },
    a4: { name: 'Puppet', text: 'Chance to resist Crowd Control debuffs +35%.' },
    a6: { name: 'Icing', text: 'Ultimate deals 20% more DMG to Frozen enemies.' },
  },

  eidolons: {
    1: { name: 'Kick You When You\'re Down', text: 'Basic ATK on an enemy at 50% HP or lower adds Ice Additional DMG equal to 40% of her ATK.' },
    2: { name: 'Keep the Ball Rolling', text: 'Each Talent trigger: CRIT Rate +3%, up to 5 stacks.' },
    3: { name: 'That\'s the Kind of Girl I Am', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Hit Where It Hurts', text: 'Talent DMG +10%.' },
    5: { name: 'Cuss Big or Cuss Nothing', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'No One Can Betray Me', text: 'After her Ultimate, ATK +25% for 1 turn.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      api.addBuff(
        self,
        { id: 'herta.technique', name: 'It Can Still Be Optimized', kind: 'buff', duration: ctx.param('technique', 'turns'), modifiers: [{ stat: 'atkPct', value: ctx.param('technique', 'atk') }] },
        { source: self },
      );
    });

    // Talent: watch every ally hit for an enemy crossing the 50% line.
    ctx.on('afterHit', ({ result }) => {
      const { source, target, tags } = result.request;
      if (source.side !== self.side || target.side === self.side || !self.alive) return;
      if (isBareBreakDmg(result.request) || tags.some((t) => t === 'dot' || t === 'superBreak')) return;
      const max = api.maxHp(target);
      const before = (target.hp + result.damage) / max;
      const after = target.hp / max;
      const line = ctx.param('talent', 'threshold');
      if (before > line && after <= line) {
        api.queueFollowUp(self, { label: 'Herta Fine, I\'ll Do It Myself', tags: ['followUp'], run: () => talentFollowUp(ctx) });
      }
    });
  },
};
