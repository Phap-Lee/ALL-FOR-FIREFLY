/**
 * Ruan Mei — 5★ Harmony, Ice. Archetype: Break supporter (team DMG, Break Efficiency, SPD, RES PEN). 1.6.
 *
 * Shows: two states that count down at the START of her own turns (Overtone from the Skill, the
 * Ultimate's Zone), team auras that read those states live, Break DMG dealt as "X% of her Ice
 * Break DMG" (dealDamage with tags ['break']), and Thanatoplum Rebloom, which stops a Broken
 * enemy from recovering through the engine's breakRecover event.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { autoTargetEnemy } from '../runtime';
import { attackedEnemies } from '../helpers';

const OVERTONE = 'ruanmei.overtone';
const ZONE = 'ruanmei.zone';
const REBLOOM = 'ruanmei.rebloom';
const E4 = 'ruanmei.e4';

/** Overtone: 3 turns, counted down at the start of her turns. On Ruan Mei; the team auras read it. */
function giveOvertone(ctx: KitContext): void {
  const def: BuffDef = { id: OVERTONE, name: 'Overtone', kind: 'buff', duration: ctx.param('skill', 'turns'), tick: 'holderTurnStart' };
  ctx.api.addBuff(ctx.self, def, { source: ctx.self });
}

/** A6: +6% DMG for every 10% Break Effect over 120%, max +36% (read live). */
function a6Bonus(ctx: KitContext): number {
  if (!ctx.traces.a6) return 0;
  const over = ctx.api.getStat(ctx.self, 'breakEffect') - 1.2;
  if (over <= 0) return 0;
  return Math.min(0.36, Math.floor(over / 0.1 + 1e-9) * 0.06);
}

/** Enemies that already had a Rebloom since their last recovery cannot get a new one. */
const spentKey = (self: UnitState) => `ruanmei.rebloomSpent:${self.id}`;

export const ruanmei: CharacterKit = {
  id: 'ruanmei',
  name: 'Ruan Mei',
  rarity: 5,
  signatureLightCone: 'past-self-in-mirror',
  path: 'harmony',
  element: 'ice',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.6',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1303',
      'https://static.nanoka.cc/hsr/4.7/en/character/1303.json',
      'https://honkai-star-rail.fandom.com/wiki/Ruan_Mei',
      'https://honkai-star-rail.fandom.com/wiki/Petals_to_Stream,_Repose_in_Dream',
    ],
    notes: [
      'No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).',
      'Overtone (Skill, 3 turns) and the Zone (Ultimate, 2 turns, E6 3) are on Ruan Mei and count down at the START of her turns, so a Skill every 3rd turn keeps Overtone up with no gap.',
      'Wiki: Thanatoplum Rebloom keeps the enemy Broken and uses up its turn (like Frozen). With Frozen too, Frozen goes first and Rebloom triggers on the turn after.',
      'Talent and Rebloom hits are Break DMG ("X% of her Ice Break DMG"): her Break Effect and the target\'s Max Toughness count, they cannot CRIT and reduce no Toughness.',
      'Technique (wiki): her Skill goes off at the start of the fight with no Skill Point and gives its 30 Energy.',
      'Toughness: Basic 10. Skill, Ultimate and Talent reduce none. Single hits.',
      'Confirmed by lee 2026-12-19: The Overtone DMG bonus (with A6) and the A6 Break Effect check are read live, not snapshot when she casts the Skill.',
      'Confirmed by lee 2026-12-19: Rebloom goes on every enemy hit by any ally attack while the Zone is up (follow-ups included), stays after the Zone ends, and is a debuff (it counts for Dr. Ratio and Baptism of Pure Thought).',
      'Confirmed by lee 2026-12-19: Rebloom delay = 20% of her Break Effect + 10%, applied from the fresh Action Gauge of the lost turn.',
      'Confirmed by lee 2026-12-19: A4 "regenerates 5 Energy" is boosted by Energy Regeneration Rate, like the light cone rule.',
      'Confirmed by lee 2026-12-19: Talent SPD +10% reaches the other CHARACTERS only (not summons such as Lightning-Lord).',
      'Confirmed by lee 2026-12-19: Default policy: Skill when Overtone is gone (it ends at her turn start, so there is no gap), else Basic ATK; Ultimate as soon as it is ready and the Zone is not up.',
    ],
  },
  baseStats: { hp: 1086.624, atk: 659.736, def: 485.1, spd: 104 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },

  abilities: {
    basic: {
      name: 'Threading Fragrance',
      text: 'Deals Ice DMG equal to 100% of Ruan Mei\'s ATK to one enemy.',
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
      name: 'String Sings Slow Swirls',
      text:
        'Ruan Mei gains Overtone for 3 turns (counted down at the start of her turns). While she has Overtone, all allies deal 32% more DMG ' +
        'and their Weakness Break Efficiency +50%.',
      tags: [],
      target: 'self',
      energy: 30,
      params: { dmg: skill(0.32), breakEff: flat(0.5), turns: flat(3) },
      run(a) {
        giveOvertone(a);
      },
    },
    ult: {
      name: 'Petals to Stream, Repose in Dream',
      text:
        'Deploys a Zone for 2 turns (counted down at the start of her turns). Inside it, all allies\' All-Type RES PEN +25% and their attacks put Thanatoplum Rebloom on the enemies hit. ' +
        'When such an enemy tries to recover from Weakness Break, Rebloom keeps it Broken, delays its action by 20% of Ruan Mei\'s Break Effect + 10%, and deals Break DMG equal to 50% of her Ice Break DMG. ' +
        'An enemy cannot get Rebloom again until it recovers.',
      tags: [],
      target: 'self',
      energy: 5,
      params: {
        resPen: ult(0.25),
        turns: flat(2),
        delayBe: flat(0.2),
        delayFlat: flat(0.1),
        rebloom: ult(0.5),
      },
      run(a) {
        const turns = a.param('ult', 'turns') + (a.eidolon >= 6 ? 1 : 0);
        a.api.addBuff(a.self, { id: ZONE, name: 'Petals to Stream, Repose in Dream', kind: 'buff', duration: turns, tick: 'holderTurnStart' }, { source: a.self });
      },
    },
    talent: {
      name: 'Somatotypical Helix',
      text: 'Teammates\' SPD +10%. When an ally Breaks an enemy\'s Weakness, Ruan Mei deals Break DMG equal to 120% of her Ice Break DMG to it.',
      tags: [],
      target: 'none',
      params: {
        spd: table([0.08, 0.082, 0.084, 0.086, 0.088, 0.09, 0.0925, 0.095, 0.0975, 0.1, 0.102, 0.104, 0.106, 0.108, 0.11]),
        breakDmg: skill(1.2),
      },
    },
    technique: {
      name: 'Silken Serenade',
      text: 'At the start of the fight, her Skill goes off once without using a Skill Point.',
      tags: [],
      target: 'none',
      params: {},
    },
  },

  traces: {
    minor: { breakEffect: 0.373, defPct: 0.225, spdFlat: 5 },
    a2: { name: 'Inert Respiration', text: 'All allies\' Break Effect +20%.' },
    a4: { name: 'Days Wane, Thoughts Wax', text: 'Ruan Mei regenerates 5 Energy at the start of her turn.' },
    a6: {
      name: 'Candle Lights on Still Waters',
      text: 'For every 10% of Ruan Mei\'s Break Effect over 120%, her Skill gives allies 6% more DMG, up to 36%.',
    },
  },

  eidolons: {
    1: { name: 'Neuronic Embroidery', text: 'While the Zone is up, all allies\' DMG ignores 20% of the target\'s DEF.' },
    2: { name: 'Reedside Promenade', text: 'While Ruan Mei is on the field, all allies\' ATK +40% when dealing DMG to Weakness Broken enemies.' },
    3: { name: 'Viridescent Pirouette', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    4: { name: 'Chatoyant Éclat', text: 'When an enemy\'s Weakness is Broken, Ruan Mei\'s Break Effect +100% for 3 turns.' },
    5: { name: 'Languid Barrette', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    6: { name: 'Sash Cascade', text: 'The Zone lasts 1 more turn. The Talent\'s Break DMG multiplier +200%.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const team = (u: UnitState) => u.side === self.side;
    const overtone = () => !!api.getBuff(self, OVERTONE);
    const zone = () => !!api.getBuff(self, ZONE);

    // Skill (Overtone) and A6: team DMG and Break Efficiency while she has Overtone.
    api.addAura(self, 'ruanmei.overtone', team, [
      { stat: 'dmgBoost', value: () => (overtone() ? ctx.param('skill', 'dmg') + a6Bonus(ctx) : 0) },
      { stat: 'breakEfficiency', value: () => (overtone() ? ctx.param('skill', 'breakEff') : 0) },
    ]);
    // Ultimate Zone: RES PEN (and E1 DEF ignore).
    api.addAura(self, 'ruanmei.zone', team, [
      { stat: 'resPen', value: () => (zone() ? ctx.param('ult', 'resPen') : 0) },
      { stat: 'defIgnore', value: () => (zone() && ctx.eidolon >= 1 ? 0.2 : 0) },
    ]);
    // Talent: teammates' SPD.
    api.addAura(self, 'ruanmei.talent', (u) => team(u) && u.id !== self.id && (u.kind === 'character' || u.kind === 'memosprite'), [{ stat: 'spdPct', value: ctx.param('talent', 'spd') }]);
    if (ctx.traces.a2) api.addAura(self, 'ruanmei.a2', team, [{ stat: 'breakEffect', value: 0.2 }]);
    if (ctx.eidolon >= 2) api.addAura(self, 'ruanmei.e2', team, [{ stat: 'atkPct', value: 0.4, when: { targetBroken: true } }]);

    // Talent: Break DMG on every enemy an ally Breaks. E4: her Break Effect +100%.
    ctx.on('weaknessBreak', ({ target, breaker }) => {
      if (breaker.side !== self.side || !self.alive) return;
      if (ctx.eidolon >= 4) {
        api.addBuff(self, { id: E4, name: 'Chatoyant Éclat', kind: 'buff', duration: 3, modifiers: [{ stat: 'breakEffect', value: 1 }] }, { source: self });
      }
      if (!target.alive) return;
      const mult = ctx.param('talent', 'breakDmg') + (ctx.eidolon >= 6 ? 2 : 0);
      api.dealDamage({ source: self, target, label: 'Ruan Mei Somatotypical Helix', slot: 'talent', tags: ['break'], element: 'ice', scaling: 'atk', multiplier: mult, ownRecord: true });
    });

    // Zone: ally attacks put Thanatoplum Rebloom on the enemies they hit.
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.side !== self.side || !zone()) return;
      for (const e of attackedEnemies(unit, hits)) {
        if (!e.alive || api.getBuff(e, REBLOOM) || e.data[spentKey(self)]) continue;
        api.addBuff(e, { id: REBLOOM, name: 'Thanatoplum Rebloom', kind: 'debuff', dispellable: true }, { source: self });
      }
    });

    // Rebloom triggers when the enemy tries to recover from Weakness Break.
    ctx.on('breakRecover', ({ unit, frozenTurn, outcome }) => {
      const rb = api.getBuff(unit, REBLOOM);
      if (!rb || rb.sourceId !== self.id) {
        if (!outcome.prevent) delete unit.data[spentKey(self)]; // it recovers: Rebloom can be applied again
        return;
      }
      outcome.prevent = true;
      if (frozenTurn) return; // Frozen first, Rebloom on its next turn (wiki)
      api.removeBuff(unit, REBLOOM);
      unit.data[spentKey(self)] = true;
      const be = api.getStat(self, 'breakEffect');
      api.note(unit, 'Thanatoplum Rebloom: Weakness Break extended');
      api.delayAction(unit, ctx.param('ult', 'delayBe') * be + ctx.param('ult', 'delayFlat'), self);
      api.dealDamage({ source: self, target: unit, label: 'Ruan Mei Thanatoplum Rebloom', slot: 'ult', tags: ['break'], element: 'ice', scaling: 'atk', multiplier: ctx.param('ult', 'rebloom') });
    });

    if (ctx.traces.a4) {
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id) api.gainEnergy(self, 5);
      });
    }

    // Technique: her Skill at the start of the fight, no Skill Point, with its Energy.
    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      giveOvertone(ctx);
      api.gainEnergy(self, 30);
    });
  },

  policy: {
    chooseAction(ctx) {
      // Overtone ends at the start of her turn, before she acts, so re-casting when it is gone leaves no gap.
      return !ctx.api.getBuff(ctx.self, OVERTONE) && ctx.api.sp > 0 ? { slot: 'skill' } : { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: (ctx) => !ctx.api.getBuff(ctx.self, ZONE),
  },
};
