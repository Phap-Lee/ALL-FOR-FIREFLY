/**
 * Yanqing — 5★ Hunt, Ice. Archetype: single-target crit DPS with a chance-based follow-up. Standard banner, 1.0.
 *
 * Shows: a self-buff that is lost when the holder takes HP damage (Soulsteel Sync, removed from the
 * `attacked` event), a fixed-chance follow-up rolled with the seeded RNG, an "on CRIT" effect
 * (didCrit), and an Ultimate whose bonus depends on another buff being up at cast time.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, StatModifier, UnitState } from '../../core/types';
import { additionalDamage, applyDebuff, hpPct, isFrozen, multiHit, rolls, splitHits } from '../runtime';
import { attackedEnemies, didCrit } from '../helpers';

const SYNC = 'yanqing.soulsteelSync';
const ULT_BUFF = 'yanqing.ult';
const ULT_CD_BUFF = 'yanqing.ultCritDmg';
const FREEZE = 'yanqing.freeze';
const FUA_LABEL = 'Yanqing One With the Sword';

/** Soulsteel Sync: aggro -60% (confirmed by lee 2026-12-19; the in-game number is not shown anywhere). */
export const YANQING_SYNC_AGGRO_CUT = 0.6;

function hasSync(u: UnitState): boolean {
  return u.buffs.some((b) => b.def.id === SYNC);
}

function giveSync(ctx: KitContext): void {
  const mods: StatModifier[] = [
    { stat: 'critRate', value: ctx.param('talent', 'cr') },
    { stat: 'critDmg', value: ctx.param('talent', 'cd') },
    { stat: 'tauntPct', value: -YANQING_SYNC_AGGRO_CUT },
  ];
  if (ctx.traces.a4) mods.push({ stat: 'effectRes', value: 0.2 });
  if (ctx.eidolon >= 2) mods.push({ stat: 'energyRegen', value: 0.1 });
  ctx.api.addBuff(ctx.self, { id: SYNC, name: 'Soulsteel Sync', kind: 'buff', duration: 1, modifiers: mods }, { source: ctx.self });
}

/** Talent follow-up: 50% ATK Ice, 10 Toughness, 65% base chance to Freeze for 1 turn, 10 Energy. */
function followUp(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  // If the target died, the follow-up fizzles: no new target, no damage, no Energy (lee 2026-12-19).
  if (!target.alive) return;
  splitHits(
    [{ target, multiplier: ctx.param('talent', 'dmg'), toughness: 10, split: [0.3, 0.7] }],
    (t, multiplier, opts) => api.dealDamage({
      source: self, target: t, label: FUA_LABEL, slot: 'talent', tags: ['followUp', 'talent'], element: 'ice', scaling: 'atk', multiplier, ...opts,
    }),
  );
  if (target.alive) {
    applyDebuff(ctx, target, { id: FREEZE, name: 'Frozen (Yanqing)', kind: 'debuff', duration: 1, flags: ['cc', 'frozen', 'freeze', 'skipTurn'] },
      ctx.param('talent', 'freezeChance'), { data: { dmg: ctx.param('talent', 'freezeDmg') } });
  }
  api.gainEnergy(self, 10);
}

export const yanqing: CharacterKit = {
  id: 'yanqing',
  name: 'Yanqing',
  rarity: 5,
  signatureLightCone: 'sleep-like-the-dead',
  path: 'hunt',
  element: 'ice',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.0',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1209', 'https://honkai-star-rail.fandom.com/wiki/Yanqing'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-19: E6 only counts enemies Yanqing defeats himself. Each kill adds 1 turn to Soulsteel Sync and to the Ultimate\'s +60% CRIT Rate. Since 2026-12-22 the Ultimate\'s CRIT DMG bonus gets the extra turn too (in the live game it does not, a known bug; lee left the choice open).',
      'Confirmed by lee 2026-12-19: the follow-up can come after his Basic ATK, Skill and Ultimate, never after another follow-up. It hits the attack\'s main target; if that target died, it fizzles (no retarget). The 60% trigger is a fixed chance; the 65% Freeze rolls against Effect RES and thaws with the usual 50% Action Advance.',
      'Confirmed by lee 2026-12-19: Soulsteel Sync cuts aggro by 60% (YANQING_SYNC_AGGRO_CUT). It adds to other aggro modifiers: base x (1 + sum), so with March 7th\'s +500% it is 1 + 5 - 0.6 = 5.4x.',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework ("enhanced") version, same numbers in both. Every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Every chance (the 60% follow-up, the Freeze) is rolled with the seeded RNG (lee, 2026-12-17).',
      'Soulsteel Sync is lost when he loses HP. A Shield that absorbs the whole hit keeps it.',
      'Confirmed by lee 2026-12-19: The whole Talent, follow-up included, only works while Soulsteel Sync is active.',
      'Confirmed by lee 2026-12-19: The follow-up gives 10 Energy (nanoka sp_base).',
      'Confirmed by lee 2026-12-19: A2 Additional DMG hits every enemy his attack hit that has an Ice Weakness, also after the follow-up.',
      'Confirmed by lee 2026-12-19: E1 checks Frozen when the attack begins, so the follow-up\'s own Freeze does not count for that follow-up.',
    ],
  },
  baseStats: { hp: 892.584, atk: 679.14, def: 412.335, spd: 109 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },

  abilities: {
    basic: {
      name: 'Frost Thorn',
      text: 'Deals Ice DMG equal to 100% of Yanqing\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.5, 0.25, 0.25], { toughness: 10 });
      },
    },
    skill: {
      name: 'Darting Ironthorn',
      text: 'Deals Ice DMG equal to 220% of Yanqing\'s ATK to one enemy and activates Soulsteel Sync for 1 turn.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(2.2) },
      run(a) {
        multiHit(a, a.target, a.param('skill', 'dmg'), [0.25, 0.25, 0.25, 0.25], { toughness: 20 });
        giveSync(a);
      },
    },
    ult: {
      name: 'Amidst the Raining Bliss',
      text: 'CRIT Rate +60%; with Soulsteel Sync active, CRIT DMG +50% too, for 1 turn. Then deals Ice DMG equal to 350% of Yanqing\'s ATK to one enemy.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: { cr: flat(0.6), cd: ult(0.5), dmg: ult(3.5) },
      run(a) {
        a.api.addBuff(a.self, { id: ULT_BUFF, name: 'Amidst the Raining Bliss', kind: 'buff', duration: 1 }, { source: a.self, modifiers: [{ stat: 'critRate', value: a.param('ult', 'cr') }] });
        // The conditional CRIT DMG is its own buff, only given while Soulsteel Sync is active.
        if (hasSync(a.self)) {
          a.api.addBuff(a.self, { id: ULT_CD_BUFF, name: 'Amidst the Raining Bliss (CRIT DMG)', kind: 'buff', duration: 1 }, { source: a.self, modifiers: [{ stat: 'critDmg', value: a.param('ult', 'cd') }] });
        }
        a.hit(a.target, a.param('ult', 'dmg'), { toughness: 30 });
      },
    },
    talent: {
      name: 'One With the Sword',
      text:
        'While Soulsteel Sync is active: enemies are less likely to attack him, CRIT Rate +20%, CRIT DMG +30%, and after he attacks there is a 60% fixed chance for a Follow-Up ATK ' +
        'dealing Ice DMG equal to 50% of his ATK, with a 65% base chance to Freeze the enemy for 1 turn (Ice Additional DMG equal to 50% of his ATK at its turn start). ' +
        'Soulsteel Sync ends when he takes DMG.',
      tags: ['followUp', 'talent'],
      target: 'singleEnemy',
      energy: 10,
      toughness: { main: 10 },
      params: {
        cr: table([0.15, 0.155, 0.16, 0.165, 0.17, 0.175, 0.18125, 0.1875, 0.19375, 0.2, 0.205, 0.21, 0.215, 0.22, 0.225]),
        cd: skill(0.3),
        chance: table([0.5, 0.51, 0.52, 0.53, 0.54, 0.55, 0.5625, 0.575, 0.5875, 0.6, 0.61, 0.62, 0.63, 0.64, 0.65]),
        dmg: skill(0.5),
        freezeDmg: skill(0.5),
        freezeChance: flat(0.65),
      },
    },
    technique: {
      name: 'The One True Sword',
      text: 'At the start of battle, Yanqing deals 30% more DMG to enemies at 50% HP or higher for 2 turns.',
      tags: [],
      target: 'self',
      params: { threshold: flat(0.5), dmg: flat(0.3), turns: flat(2) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, iceDmgBoost: 0.144, hpPct: 0.1 },
    a2: { name: 'Icing on the Kick', text: 'After Yanqing attacks, he deals Ice Additional DMG equal to 30% of his ATK to enemies with Ice Weakness.' },
    a4: { name: 'Frost Favors the Brave', text: 'While Soulsteel Sync is active, Effect RES +20%.' },
    a6: { name: 'Gentle Blade', text: 'After a CRIT Hit, SPD +10% for 2 turns.' },
  },

  eidolons: {
    1: { name: 'Svelte Saber', text: 'When Yanqing attacks a Frozen enemy, he deals Ice Additional DMG equal to 60% of his ATK.' },
    2: { name: 'Supine Serenade', text: 'While Soulsteel Sync is active, Energy Regeneration Rate +10%.' },
    3: { name: 'Sword Savant', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Searing Sting', text: 'While his HP is 80% or more, Ice RES PEN +12%.' },
    5: { name: 'Surging Strife', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Swift Swoop', text: 'When Yanqing defeats an enemy, Soulsteel Sync and the Ultimate\'s CRIT Rate and CRIT DMG buffs last 1 more turn.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 4) {
        api.addBuff(self, {
          id: 'yanqing.e4', name: 'Searing Sting', kind: 'buff', dispellable: false,
          modifiers: [{ stat: 'iceResPen', value: (q) => (hpPct(ctx, q.holder) >= 0.8 ? 0.12 : 0) }],
        }, { source: self });
      }
      if (ctx.techniqueUsed) {
        api.addBuff(self, {
          id: 'yanqing.technique', name: 'The One True Sword', kind: 'buff', duration: ctx.param('technique', 'turns'),
          modifiers: [{ stat: 'dmgBoost', value: ctx.param('technique', 'dmg'), when: { custom: (q) => !!q.hit && hpPct(ctx, q.hit.target) >= ctx.param('technique', 'threshold') } }],
        }, { source: self });
      }
    });

    // Soulsteel Sync ends when he loses HP.
    ctx.on('attacked', ({ target, hpLost }) => {
      if (target.id === self.id && hpLost > 0) api.removeBuff(self, SYNC);
    });

    // E1: which enemies were Frozen when his attack began.
    let frozenBefore = new Set<string>();
    ctx.on('beforeAction', ({ unit }) => {
      if (unit.id === self.id) frozenBefore = new Set(api.enemies(self).filter(isFrozen).map((e) => e.id));
    });

    ctx.on('afterAttack', ({ unit, kind, label, hits, targets }) => {
      if (unit.id !== self.id) return;
      const hitFoes = attackedEnemies(self, hits);
      if (ctx.traces.a2) {
        for (const e of hitFoes) if (e.alive && e.weaknesses.includes('ice')) additionalDamage(ctx, e, 0.3, 'Yanqing Icing on the Kick', { element: 'ice' });
      }
      if (ctx.eidolon >= 1) {
        for (const e of hitFoes) if (e.alive && frozenBefore.has(e.id)) additionalDamage(ctx, e, 0.6, 'Yanqing Svelte Saber', { element: 'ice' });
      }
      // Talent follow-up: not from another follow-up.
      if (kind === 'followUp' || label === FUA_LABEL || !hasSync(self)) return;
      if (!rolls(ctx, ctx.param('talent', 'chance'))) return;
      const main = targets.find((t) => t.side !== self.side) ?? hitFoes[0];
      if (main?.alive) api.queueFollowUp(self, { label: FUA_LABEL, tags: ['followUp'], run: () => followUp(ctx, main) });
    });

    // A6: SPD +10% for 2 turns after a CRIT hit.
    if (ctx.traces.a6) {
      ctx.on('afterHit', ({ result }) => {
        if (result.request.source.id !== self.id || result.request.tags.includes('additional')) return;
        if (didCrit(api, result)) {
          api.addBuff(self, { id: 'yanqing.a6', name: 'Gentle Blade', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: 0.1 }] }, { source: self });
        }
      });
    }

    // Freeze: Ice Additional DMG at the start of the frozen enemy's turn (the engine then skips its action).
    ctx.on('turnStart', ({ unit }) => {
      const f = unit.buffs.find((b) => b.def.id === FREEZE && b.sourceId === self.id);
      if (f && unit.alive) {
        api.dealDamage({ source: self, target: unit, label: 'Yanqing Freeze', tags: ['additional'], element: 'ice', scaling: 'atk', multiplier: f.data.dmg ?? 0 });
      }
    });

    // E6: Yanqing's kills extend Soulsteel Sync and both Ultimate buffs (CRIT Rate and CRIT DMG) by 1 turn.
    if (ctx.eidolon >= 6) {
      ctx.on('unitDefeated', ({ unit, killer }) => {
        if (killer?.id !== self.id || unit.side === self.side) return;
        for (const id of [SYNC, ULT_BUFF, ULT_CD_BUFF]) {
          const b = api.getBuff(self, id);
          if (b && b.remaining !== undefined) b.remaining += 1;
        }
      });
    }
  },
};
