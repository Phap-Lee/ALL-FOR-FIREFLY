/**
 * Clara — 5★ Destruction, Physical. Archetype: Counter DPS (her bodyguard Svarog hits back). Standard banner, 1.0.
 *
 * Shows: Counters queued from the `attacked` event (one per enemy attack), a "Mark of Counter"
 * debuff that her Skill reads, an Ultimate that changes the Talent for a number of uses
 * (Enhanced Counters, with a Blast-style splash), taunt (tauntPct) and DMG reduction buffs.
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, UnitState } from '../../core/types';
import { multiHit, openingHit, rolls } from '../runtime';

const MARK = 'clara.markOfCounter';
const isMarked = (u: UnitState) => u.buffs.some((b) => b.def.id === MARK);

function mark(ctx: KitContext, enemy: UnitState): void {
  if (enemy.alive) ctx.api.addBuff(enemy, { id: MARK, name: 'Mark of Counter', kind: 'debuff', dispellable: false }, { source: ctx.self });
}

/**
 * Svarog's Counter: 160% ATK Physical to the attacker, 10 Toughness, 5 Energy. Enhanced (from her
 * Ultimate): +160% multiplier and the enemies next to it take 50% of it (10 Toughness each).
 * A6: Counter DMG +30%.
 */
function counter(ctx: KitContext, attacker: UnitState, enhanced: boolean): void {
  const { api, self } = ctx;
  self.data[`counterPending:${attacker.id}`] = false;
  if (!attacker.alive || !self.alive) return;
  const mult = ctx.param('talent', 'dmg') + (enhanced ? ctx.param('ult', 'counterBonus') : 0);
  const a6 = ctx.traces.a6 ? [{ stat: 'dmgBoost' as const, value: 0.3 }] : [];
  const req = {
    source: self, label: enhanced ? 'Clara Enhanced Counter' : 'Clara Counter', slot: 'talent' as const,
    tags: ['followUp' as const, 'counter' as const, 'talent' as const], element: 'physical' as const, scaling: 'atk' as const, extraModifiers: a6,
  };
  const adjacent = enhanced ? api.adjacent(attacker) : [];
  api.dealDamage({ ...req, target: attacker, multiplier: mult, toughness: 10 });
  for (const e of adjacent) if (e.alive) api.dealDamage({ ...req, target: e, multiplier: mult * 0.5, toughness: 10 });
  api.gainEnergy(self, 5);
}

/** Queue at most one Counter per attacker until it has played (one per enemy attack). */
function queueCounter(ctx: KitContext, attacker: UnitState, enhanced: boolean): void {
  const key = `counterPending:${attacker.id}`;
  if (ctx.self.data[key]) return;
  ctx.self.data[key] = true;
  ctx.api.queueFollowUp(ctx.self, {
    label: enhanced ? 'Clara Enhanced Counter' : 'Clara Counter',
    tags: ['followUp', 'counter'],
    run: () => counter(ctx, attacker, enhanced),
  });
}

/** Use one Enhanced Counter if any is left. */
function takeEnhanced(ctx: KitContext): boolean {
  const left = Number(ctx.self.data.enhancedCounters ?? 0);
  if (left <= 0) return false;
  ctx.self.data.enhancedCounters = left - 1;
  return true;
}

export const clara: CharacterKit = {
  id: 'clara',
  name: 'Clara',
  rarity: 5,
  signatureLightCone: 'something-irreplaceable',
  path: 'destruction',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.0',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1107', 'https://honkai-star-rail.fandom.com/wiki/Clara'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Skill on a marked enemy (wiki): 4 extra hits of 25% each land before the base hit and reduce no Toughness.',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework ("enhanced") version, same numbers in both. Every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Her damage depends on being hit, so put enemies that attack in the enemy line (the Training Dummy, Boss Dummy and Fodder Mob all do).',
      'A4 (resist Crowd Control) does nothing here: enemies do not use crowd control.',
      'Confirmed by lee 2026-12-19: An Enhanced Counter is used up when it is queued. When Clara herself is hit with Enhanced Counters left, the Counter is Enhanced (it replaces the normal one).',
      'Confirmed by lee 2026-12-19: Enemies hit by an Enhanced Counter because they attacked ANOTHER ally are not marked (only attackers of Clara get the Mark, and E6 Counters).',
      'Confirmed by lee 2026-12-19: Enhanced Counter splash ("enemies adjacent take 50% of the DMG to the primary target") = 50% of the multiplier and 10 Toughness each (nanoka stance 30 / 30).',
      'Confirmed by lee 2026-12-19: Counters give 5 Energy (nanoka sp_base).',
      'Confirmed by lee 2026-12-19: Skill: the extra 120% on Marked enemies is a second hit with no Toughness.',
      'Confirmed by lee 2026-12-19: Ultimate and Technique taunt: +500% aggro (tauntPct +5, hidden value 5 on nanoka), like March 7th\'s Skill.',
      'Confirmed by lee 2026-12-19: E4 "-30% DMG taken after being hit, until her next turn" is refreshed by every hit and removed at the start of her turn.',
      'Confirmed by lee 2026-12-17: one Counter per enemy attack: an AoE that hits Clara and her team gives one Counter, not one per ally hit.',
    ],
  },
  baseStats: { hp: 1241.856, atk: 737.352, def: 485.1, spd: 90 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },

  abilities: {
    basic: {
      name: 'I Want to Help',
      text: 'Deals Physical DMG equal to 100% of Clara\'s ATK to one enemy.',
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
      name: 'Svarog Watches Over You',
      text: 'Deals Physical DMG equal to 120% of Clara\'s ATK to all enemies, and 120% more to enemies with a Mark of Counter. Then all Marks of Counter are removed (E1: kept).',
      tags: ['skill'],
      target: 'allEnemies',
      energy: 30,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(1.2), marked: skill(1.2) },
      run(a) {
        for (const e of a.api.enemies(a.self)) {
          // Marked: 4 extra hits of 25% come BEFORE the base hit and reduce no Toughness (wiki).
          if (isMarked(e)) multiHit(a, e, a.param('skill', 'marked'), [0.25, 0.25, 0.25, 0.25], { toughness: 0 });
          if (e.alive) a.hit(e, a.param('skill', 'dmg'), { toughness: 10 });
        }
        if (a.eidolon < 1) for (const e of a.api.enemies(a.self)) a.api.removeBuff(e, MARK);
      },
    },
    ult: {
      name: 'Promise, Not Command',
      text:
        'For 2 turns, DMG Clara takes is reduced by 25% more and enemies are much more likely to attack her. Svarog\'s next 2 Counters are Enhanced: they trigger when ANY ally is attacked, ' +
        'deal 160% more ATK, and hit the enemies next to the target for 50% of it.',
      tags: [],
      target: 'self',
      energy: 5,
      params: { aggro: flat(5), counterBonus: ult(1.6), turns: flat(2), reduction: ult(0.25), counters: flat(2) },
      run(a) {
        const turns = a.param('ult', 'turns');
        a.api.addBuff(a.self, {
          id: 'clara.ult', name: 'Promise, Not Command', kind: 'buff', duration: turns,
          modifiers: [{ stat: 'dmgReduction', value: a.param('ult', 'reduction') }, { stat: 'tauntPct', value: a.param('ult', 'aggro') }],
        }, { source: a.self });
        a.self.data.enhancedCounters = a.param('ult', 'counters') + (a.eidolon >= 6 ? 1 : 0);
        if (a.eidolon >= 2) {
          a.api.addBuff(a.self, { id: 'clara.e2', name: 'A Tight Embrace', kind: 'buff', duration: 2, modifiers: [{ stat: 'atkPct', value: 0.3 }] }, { source: a.self });
        }
      },
    },
    talent: {
      name: 'Because We\'re Family',
      text: 'DMG Clara takes from enemy attacks is reduced by 10%. Svarog marks enemies who attack Clara with a Mark of Counter and Counters them for Physical DMG equal to 160% of her ATK.',
      tags: ['followUp', 'counter', 'talent'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 10, adjacent: 10 },
      params: { dmg: skill(1.6), reduction: flat(0.1) },
    },
    technique: {
      name: 'A Small Price for Victory',
      text: 'At the start of battle, enemies are more likely to attack Clara for 2 turns.',
      tags: [],
      target: 'self',
      params: { turns: flat(2), aggro: flat(5) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { atkPct: 0.28, physicalDmgBoost: 0.144, hpPct: 0.1 },
    a2: { name: 'Kinship', text: 'When attacked, 35% fixed chance to dispel 1 debuff on Clara.' },
    a4: { name: 'Under Protection', text: 'Chance to resist Crowd Control debuffs +35%.' },
    a6: { name: 'Revenge', text: 'Svarog\'s Counter DMG +30%.' },
  },

  eidolons: {
    1: { name: 'A Tall Figure', text: 'Her Skill no longer removes Marks of Counter.' },
    2: { name: 'A Tight Embrace', text: 'After using her Ultimate, ATK +30% for 2 turns.' },
    3: { name: 'Cold Steel Armor', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Family\'s Warmth', text: 'After Clara is hit, DMG she takes is reduced by 30% until the start of her next turn.' },
    5: { name: 'A Small Promise', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Long Company', text: 'After other allies are attacked, 50% fixed chance for Svarog to Counter the attacker and Mark it. Her Ultimate gives 1 more Enhanced Counter.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      api.addBuff(self, {
        id: 'clara.talent', name: 'Under Svarog\'s Protection', kind: 'buff', dispellable: false,
        modifiers: [{ stat: 'dmgReduction', value: ctx.param('talent', 'reduction') }],
      }, { source: self });
      if (ctx.techniqueUsed) {
        openingHit(ctx);
        api.addBuff(self, {
          id: 'clara.technique', name: 'A Small Price for Victory', kind: 'buff', duration: ctx.param('technique', 'turns'),
          modifiers: [{ stat: 'tauntPct', value: ctx.param('technique', 'aggro') }],
        }, { source: self });
      }
    });

    ctx.on('turnStart', ({ unit }) => {
      if (unit.id === self.id) api.removeBuff(self, 'clara.e4');
    });

    ctx.on('attacked', ({ attacker, target }) => {
      if (!self.alive || target.side !== self.side || attacker.side === self.side) return;
      if (target.id === self.id) {
        mark(ctx, attacker);
        queueCounter(ctx, attacker, !self.data[`counterPending:${attacker.id}`] && takeEnhanced(ctx));
        if (ctx.traces.a2 && rolls(ctx, 0.35)) api.dispel(self, 'debuff', 1);
        if (ctx.eidolon >= 4) {
          api.addBuff(self, { id: 'clara.e4', name: 'Family\'s Warmth', kind: 'buff', modifiers: [{ stat: 'dmgReduction', value: 0.3 }] }, { source: self });
        }
        return;
      }
      // Another ally was attacked.
      if (self.data[`counterPending:${attacker.id}`]) return;
      if (takeEnhanced(ctx)) queueCounter(ctx, attacker, true);
      else if (ctx.eidolon >= 6 && rolls(ctx, 0.5)) {
        mark(ctx, attacker);
        queueCounter(ctx, attacker, false);
      }
    });
  },
};
