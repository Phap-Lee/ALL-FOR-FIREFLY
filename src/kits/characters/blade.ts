/**
 * Blade — 5★ Destruction, Wind. Archetype: HP-scaling self-damage attacker. 1.2 (live kit = his
 * rework, nanoka "enhanced": every ability scales on Max HP only).
 *
 * Shows: damage that scales on Max HP (`scaling: 'hp'`), paying HP as a cost (api.consumeHp) and
 * reacting to it (`hpConsumed` event), a running tally of HP lost that a later attack spends as
 * extra flat damage (DamageRequest.flat), a state entered with a Skill that does not end the turn
 * and replaces the Basic ATK (Hellscape: `countsApplyTurn` so its own turn counts), a Follow-Up
 * ATK charged by HP loss, incoming healing (`incomingHealBoost`), and Aggro raised by a buff.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, UnitState } from '../../core/types';
import { autoTargetEnemy, multiHit, openingToughness, splitHits } from '../runtime';

const HELLSCAPE = 'blade.hellscape';
const CHARGE = 'blade.charge';

const inHellscape = (self: UnitState) => self.buffs.some((b) => b.def.id === HELLSCAPE);
const charges = (self: UnitState) => self.buffs.find((b) => b.def.id === CHARGE)?.stacks ?? 0;
const tally = (self: UnitState) => (self.data.bladeTally as number | undefined) ?? 0;

/** Add HP loss to the Ultimate's tally (capped at 90% of Max HP). */
function addTally(ctx: KitContext, amount: number): void {
  if (amount <= 0) return;
  const cap = ctx.param('ult', 'tallyCap') * ctx.api.maxHp(ctx.self);
  ctx.self.data.bladeTally = Math.min(cap, tally(ctx.self) + amount);
}

/** E4: HP going from above 50% to 50% or lower gives Max HP +20% (2 stacks max). */
function checkE4(ctx: KitContext, hpBefore: number): void {
  if (ctx.eidolon < 4) return;
  const max = ctx.api.maxHp(ctx.self);
  if (hpBefore / max > 0.5 && ctx.self.hp / max <= 0.5) {
    ctx.api.addBuff(
      ctx.self,
      { id: 'blade.e4', name: 'Rejected by Death, Infected With Life', kind: 'buff', maxStacks: 2, dispellable: false, modifiers: [{ stat: 'hpPct', value: 0.2 }] },
      { source: ctx.self },
    );
  }
}

/** Talent: +1 Charge; at max, queue the Follow-Up ATK (once). */
function gainCharge(ctx: KitContext): void {
  const { api, self } = ctx;
  const max = ctx.eidolon >= 6 ? 4 : 5;
  if (self.data.bladeFuaQueued) return;
  api.addBuff(self, { id: CHARGE, name: 'Charge', kind: 'neutral', maxStacks: max, dispellable: false }, { source: self });
  if (charges(self) < max) return;
  self.data.bladeFuaQueued = true;
  api.queueFollowUp(self, { label: 'Blade Shuhu\'s Gift', tags: ['followUp'], run: () => talentFollowUp(ctx) });
}

function talentFollowUp(ctx: KitContext): void {
  const { api, self } = ctx;
  const mult = ctx.param('talent', 'dmg') + (ctx.eidolon >= 6 ? 0.5 : 0);
  const a6 = ctx.traces.a6 ? [{ stat: 'dmgBoost' as const, value: 0.2 }] : [];
  splitHits(
    api.enemies(self).map((target) => ({ target, multiplier: mult, toughness: 10, split: [0.33, 0.33, 0.34] })),
    (target, multiplier, opts) => api.dealDamage({
      source: self, target, label: 'Blade Shuhu\'s Gift', slot: 'talent', tags: ['followUp'],
      element: 'wind', scaling: 'hp', multiplier, extraModifiers: a6, ...opts,
    }),
  );
  api.heal(self, self, ctx.param('talent', 'heal') * api.maxHp(self), 'Blade Shuhu\'s Gift');
  api.gainEnergy(self, 10 + (ctx.traces.a6 ? 15 : 0));
  api.removeBuff(self, CHARGE);
  self.data.bladeFuaQueued = false;
}

export const blade: CharacterKit = {
  id: 'blade',
  name: 'Blade',
  rarity: 5,
  signatureLightCone: 'the-unreachable-side',
  path: 'destruction',
  element: 'wind',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.2',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1205', 'https://honkai-star-rail.fandom.com/wiki/Blade'],
    notes: [
      'Uses his reworked kit (nanoka enhanced["1"], the wiki\'s "Enhanced" tab): all damage scales on Max HP, the Talent Follow-Up gives 15 more Energy with A6, A2 halves the tally instead of clearing it, A4 is incoming healing +25% and turns 20% of healing received into tally. Same numbers in 4.7 live and 4.7.55 beta. No EX Eidolon.',
      'Enemy hits take HP (never below 1, lee\'s rule), so the Charge from "taking DMG" works. His HP costs stop at 1 too.',
      'Charge needs HP actually lost (lee 2026-12-17): paying HP or being hit at 1 HP gives no Charge, no tally and no E4.',
      'When a Max HP buff (E4) lands, current HP stays the same number (the rule lee confirmed 2026-12-22 for After Rain).',
      'Confirmed by lee 2026-12-17: Hellscape Aggro: the new param #5 = 10 read as +1000% Aggro (like March 7th\'s +500% Taunt), so enemies almost always hit Blade in Hellscape.',
      'Confirmed by lee 2026-12-17: Ultimate order: HP set to 50% first (if he was above, the HP paid counts as HP lost: Charge, tally, E4), then the hits use the tally, then the tally is cleared (A2: halved). If he was below 50%, HP is raised to 50% without counting as healing.',
      'Confirmed by lee 2026-12-17: Tally "% of the tally" is added as flat damage to each hit (before DMG Boost, CRIT, DEF, RES). E1 adds 150% of the tally to the MAIN target of Forest of Swords and of the Ultimate.',
      'Confirmed by lee 2026-12-19: Hellscape lasts 3 turns COUNTING the turn of the Skill (the Skill does not end the turn), so the rotation is Skill + 3 Forest of Swords, then Skill again.',
      'Confirmed by lee 2026-12-19: Each enemy attack that takes HP from him gives 1 Charge (AoE = 1). A hit fully absorbed by a Shield gives none.',
      'Confirmed by lee 2026-12-19: A4 counts the full heal (overheal included) toward the tally, like the `healed` event amount.',
      'Confirmed by lee 2026-12-19: Talent Follow-Up: 10 Toughness to every enemy; it gives 10 Energy (the Talent\'s own) plus 15 with A6.',
      'Confirmed by lee 2026-12-19: Default policy: Skill (no Hellscape, a Skill Point free), Forest of Swords while in Hellscape, else Basic ATK. Ultimate whenever it is ready.',
    ],
  },
  baseStats: { hp: 1358.28, atk: 543.312, def: 485.1, spd: 97 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },

  abilities: {
    basic: {
      name: 'Shard Sword',
      text: 'Deals Wind DMG equal to 50% of Blade\'s Max HP to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(0.5) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.5, 0.5], { toughness: 10, scaling: 'hp' });
      },
    },
    enhancedBasic: {
      name: 'Forest of Swords',
      text:
        'Pays 10% of Blade\'s Max HP to deal Wind DMG equal to 130% of his Max HP to one enemy and 52% to adjacent enemies. ' +
        'Does not give a Skill Point. (Replaces the Basic ATK in Hellscape.)',
      tags: ['basic'],
      target: 'blast',
      sp: 0,
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { hpCost: flat(0.1), dmg: basic(1.3), adj: basic(0.52) },
      canUse: (ctx) => inHellscape(ctx.self),
      run(a) {
        const { api, self } = a;
        api.consumeHp(self, a.param('enhancedBasic', 'hpCost') * api.maxHp(self), 'Blade Forest of Swords');
        const adj = api.adjacent(a.target);
        const e1 = a.eidolon >= 1 ? 1.5 * tally(self) : 0;
        // 2 hits; adjacent enemies are hit once, by the second one (lee 2026-12-22).
        splitHits([
          { target: a.target, multiplier: a.param('enhancedBasic', 'dmg'), toughness: 20, split: [0.5, 0.5], opts: { scaling: 'hp', flat: e1 } },
          ...adj.map((t) => ({ target: t, multiplier: a.param('enhancedBasic', 'adj'), toughness: 10, split: [0, 1], opts: { scaling: 'hp' as const } })),
        ], a.hit);
      },
    },
    skill: {
      name: 'Hellscape',
      text:
        'Pays 30% of Blade\'s Max HP to enter Hellscape for 3 turns: he cannot use his Skill, deals 40% more DMG, is far more likely to be attacked, ' +
        'and his Basic ATK becomes Forest of Swords. Does not end the turn and gives no Energy.',
      tags: [],
      target: 'self',
      energy: 0,
      endsTurn: false,
      params: {
        hpCost: flat(0.3),
        turns: flat(3),
        dmg: table([0.12, 0.148, 0.176, 0.204, 0.232, 0.26, 0.295, 0.33, 0.365, 0.4, 0.428, 0.456, 0.484, 0.512, 0.54]),
        aggro: flat(10),
      },
      canUse: (ctx) => !inHellscape(ctx.self),
      run(a) {
        const { api, self } = a;
        api.consumeHp(self, a.param('skill', 'hpCost') * api.maxHp(self), 'Blade Hellscape');
        api.addBuff(
          self,
          {
            id: HELLSCAPE, name: 'Hellscape', kind: 'buff', duration: a.param('skill', 'turns'), countsApplyTurn: true, dispellable: false,
            modifiers: [
              { stat: 'dmgBoost', value: a.param('skill', 'dmg') },
              { stat: 'tauntPct', value: a.param('skill', 'aggro') },
              ...(a.eidolon >= 2 ? [{ stat: 'critRate' as const, value: 0.15 }] : []),
            ],
          },
          { source: self },
        );
      },
    },
    ult: {
      name: 'Death Sentence',
      text:
        'Sets Blade\'s HP to 50% of his Max HP and deals Wind DMG equal to 150% of his Max HP plus 120% of the tally of HP he lost to one enemy, ' +
        'and 60% of his Max HP plus 60% of the tally to adjacent enemies. The tally is capped at 90% of his Max HP and cleared after the Ultimate.',
      tags: ['ult'],
      target: 'blast',
      energy: 5,
      toughness: { main: 20, adjacent: 20 },
      params: { dmg: ult(1.5), tallyMain: ult(1.2), adj: ult(0.6), tallyAdj: ult(0.6), tallyCap: flat(0.9) },
      run(a) {
        const { api, self } = a;
        const half = 0.5 * api.maxHp(self);
        if (self.hp > half) api.consumeHp(self, self.hp - half, 'Blade Death Sentence');
        else api.setHp(self, half, 'Blade Death Sentence');
        const t = tally(self);
        const adj = api.adjacent(a.target);
        const e1 = a.eidolon >= 1 ? 1.5 * t : 0;
        a.hit(a.target, a.param('ult', 'dmg'), { toughness: 20, scaling: 'hp', flat: a.param('ult', 'tallyMain') * t + e1 });
        for (const x of adj) a.hit(x, a.param('ult', 'adj'), { toughness: 20, scaling: 'hp', flat: a.param('ult', 'tallyAdj') * t });
        self.data.bladeTally = a.traces.a2 ? 0.5 * tally(self) : 0;
      },
    },
    talent: {
      name: 'Shuhu\'s Gift',
      text:
        'When Blade takes DMG or pays HP, he gains 1 Charge (max 5; at most 1 per enemy attack). At max Charge he launches a Follow-Up ATK on all enemies ' +
        'dealing Wind DMG equal to 130% of his Max HP and restores 25% of his Max HP, then loses all Charge.',
      tags: ['followUp'],
      target: 'allEnemies',
      energy: 10,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(1.3), heal: flat(0.25) },
    },
    technique: {
      name: 'Karma Wind',
      text: 'At the start of battle, pays 20% of Blade\'s Max HP and deals Wind DMG equal to 40% of his Max HP to all enemies.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.4), hpCost: flat(0.2) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { hpPct: 0.28, critRate: 0.12, effectRes: 0.1 },
    a2: { name: 'Vita Infinita', text: 'His Ultimate only clears 50% of the tally of HP lost.' },
    a4: { name: 'Neverending Deaths', text: 'Healing he receives +25%. 20% of the healing he receives is added to the tally of HP lost.' },
    a6: { name: 'Cyclone of Destruction', text: 'Talent Follow-Up ATK DMG +20% and it regenerates 15 more Energy.' },
  },

  eidolons: {
    1: { name: 'Blade Cuts the Deepest in Hell', text: 'Forest of Swords and the Ultimate deal extra DMG to the main target equal to 150% of the tally of HP lost.' },
    2: { name: 'Ten Thousand Sorrows From One Broken Dream', text: 'In Hellscape, CRIT Rate +15%.' },
    3: { name: 'Hardened Blade Bleeds Coldest Shade', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    4: { name: 'Rejected by Death, Infected With Life', text: 'When his HP goes from above 50% to 50% or lower, Max HP +20% (up to 2 times).' },
    5: { name: 'Death By Ten Lords\' Gaze', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    6: { name: 'Reborn Into an Empty Husk', text: 'Max Charge is 4. The Talent Follow-Up ATK deals extra DMG equal to 50% of his Max HP.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    if (ctx.traces.a4) {
      api.addAura(self, 'blade.a4', (u) => u.id === self.id, [{ stat: 'incomingHealBoost', value: 0.25 }]);
      ctx.on('healed', ({ target, amount }) => {
        if (target.id === self.id) addTally(ctx, 0.2 * amount);
      });
    }

    // Paying HP (his own costs, or an ally's): Charge, tally, E4.
    ctx.on('hpConsumed', ({ unit, amount }) => {
      // Only HP actually paid counts: at 1 HP nothing is lost, so no Charge (lee 2026-12-17).
      if (unit.id !== self.id || amount <= 0) return;
      addTally(ctx, amount);
      checkE4(ctx, self.hp + amount);
      gainCharge(ctx);
    });
    // Enemy attacks: 1 Charge per attack that hits him.
    ctx.on('attacked', ({ target, hpLost }) => {
      // Only a hit that takes HP counts (a Shield that absorbs it all, or sitting at 1 HP: no Charge).
      if (target.id !== self.id || hpLost <= 0) return;
      addTally(ctx, hpLost);
      checkE4(ctx, self.hp + hpLost);
      gainCharge(ctx);
    });

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      api.consumeHp(self, ctx.param('technique', 'hpCost') * api.maxHp(self), 'Blade Karma Wind');
      for (const e of api.enemies(self)) {
        api.dealDamage({ source: self, target: e, label: 'Blade Karma Wind', tags: ['technique'], element: 'wind', scaling: 'hp', multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx) });
      }
    });
  },

  policy: {
    chooseAction(ctx) {
      const { api, self } = ctx;
      if (inHellscape(self)) return { slot: 'enhancedBasic' };
      if (api.sp > 0) return { slot: 'skill' };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: () => true,
  },
};
