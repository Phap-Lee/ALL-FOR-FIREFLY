/**
 * Jiaoqiu — 5★ Nihility, Fire. Archetype: debuffer (Vulnerability stacks that are also a Burn) with an
 * Ultimate Zone. 2.4 (no rework; same kit in 4.7 live and 4.7.55 beta).
 *
 * Shows:
 *  - One stacking debuff that does three jobs: "Ashen Roast" raises DMG taken (15% at 1 stack, +5% per
 *    more stack), counts as Burned (flag 'burn') and deals a Fire DoT that does NOT grow with stacks
 *    (BuffDef.dot with perStack: 0). The Vulnerability is an aura from Jiaoqiu that reads the stack count,
 *    so "first stack 15%, then 5% each" needs no special engine support.
 *  - A field-wide Zone (a buff on Jiaoqiu that counts down at the start of HIS turns) that changes every
 *    enemy through an aura: Ultimate DMG taken +15%, and a chance of 1 more stack when an enemy acts
 *    after its DoTs ticked (6 stacks per Zone; a missed roll does not count).
 *  - "Set every enemy's stacks to the highest on the field" (Ultimate) by writing BuffInstance.stacks.
 *  - Effect Hit Rate converted to ATK (A4), marked `conversion: true`.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { attackedEnemies, tryDebuff } from '../helpers';

const ROAST = 'jiaoqiu.ashenRoast';
const ZONE = 'jiaoqiu.zone';
/** self.data key: Zone triggers left. */
const ZONE_LEFT = 'jiaoqiuZoneLeft';

/** Ashen Roast stacks on a unit (0 if none). */
export const ashenRoast = (u: UnitState): number => u.buffs.find((b) => b.def.id === ROAST)?.stacks ?? 0;
export const zoneActive = (self: UnitState): boolean => self.buffs.some((b) => b.def.id === ZONE);

function roastDef(ctx: KitContext): BuffDef {
  return {
    id: ROAST,
    name: 'Ashen Roast',
    kind: 'debuff',
    dispellable: false, // wiki: (Unremovable)
    duration: ctx.param('talent', 'turns'),
    maxStacks: ctx.eidolon >= 6 ? 9 : ctx.param('talent', 'maxStacks'),
    flags: ['burn', 'dot'],
    // Fire DoT of 180% ATK per turn, whatever the stacks (perStack 0). E2: +300%.
    dot: { element: 'fire', multiplier: ctx.param('talent', 'dot') + (ctx.eidolon >= 2 ? 3 : 0), perStack: 0, scaling: 'atk' },
  };
}

/** Try to add `n` Ashen Roast stacks (base chance). */
function roast(ctx: KitContext, target: UnitState, chance: number, n = 1): boolean {
  if (!target.alive || target.side === ctx.self.side) return false;
  return tryDebuff(ctx, target, roastDef(ctx), chance, { stacks: n });
}

/** Set an enemy's stacks to exactly `n` (Ultimate, A6, E6). Creates the debuff if needed; no chance roll. */
function setRoast(ctx: KitContext, target: UnitState, n: number): void {
  if (!target.alive || n <= 0) return;
  const def = roastDef(ctx);
  const before = ashenRoast(target);
  // addBuff adds a stack to an existing copy (and refreshes it); then write the count we want.
  const inst = ctx.api.addBuff(target, def, { source: ctx.self });
  inst.stacks = Math.min(def.maxStacks ?? 1, Math.max(before, n));
}

const highestRoast = (ctx: KitContext): number => Math.max(0, ...ctx.api.enemies(ctx.self).map(ashenRoast));

export const jiaoqiu: CharacterKit = {
  id: 'jiaoqiu',
  name: 'Jiaoqiu',
  rarity: 5,
  signatureLightCone: 'those-many-springs',
  path: 'nihility',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1218',
      'https://static.nanoka.cc/hsr/4.7/en/character/1218.json',
      'https://honkai-star-rail.fandom.com/wiki/Quartet_Finesse,_Octave_Finery',
    ],
    notes: [
      'No rework and no EX Eidolon: 4.7 live and 4.7.55 beta have the same kit.',
      'Ashen Roast is Unremovable (wiki) and counts as Burned, so "vs Burned enemies" effects see it. Its DoT ignores Burn RES (wiki); enemies here have no Burn RES anyway.',
      'The Skill puts 2 stacks on the main target: 1 from the Skill and 1 from the Talent (E1: 3). Adjacent enemies get 1 from the Talent (E1: 2).',
      'The Ultimate first sets every enemy (also ones with no Ashen Roast) to the highest stack count on the field, then hits; the hit adds the Talent stack on top.',
      'The Zone counts down at the start of Jiaoqiu\'s turns: it lasts until the start of his 3rd turn after the Ultimate.',
      'Confirmed by lee 2026-12-19: the Zone rolls when the enemy takes action, AFTER its turn-start DoTs tick, so a new stack only counts from the next tick. An enemy that loses its turn (Freeze, Rebloom) does not roll. Once per enemy per turn, also for bosses that act more than once in a turn.',
      'Confirmed by lee 2026-12-19: a Zone roll that misses (or is resisted) does not use up one of the 6 triggers; only rolls that land count, including a refresh on an enemy already at max stacks. Recasting the Ultimate resets the count to 6.',
      'Confirmed by lee 2026-12-19: Talent stacks are one roll per enemy hit per attack (not per hit of a multi-hit attack).',
      'Confirmed by lee 2026-12-19: A2 "regenerates 15 Energy" at battle start is boosted by Energy Regeneration Rate.',
      'Confirmed by lee 2026-12-19: A4 counts whole 15% steps only: 94.9% Effect Hit Rate gives no ATK yet, 95% gives the first +60%.',
      'Confirmed by lee 2026-12-19: E6 moves a defeated enemy\'s stacks to the living enemy with the fewest stacks (ties: first in line), capped at 9.',
      'Confirmed by lee 2026-12-19: default policy is Skill when there is a Skill Point, else Basic ATK, and Ultimate whenever ready.',
    ],
    guesses: [],
  },
  baseStats: { hp: 1358.28, atk: 601.524, def: 509.355, spd: 98 },
  ultResource: { key: 'energy', label: 'Energy', cost: 100, max: 100 },

  abilities: {
    basic: {
      name: 'Heart Afire',
      text: "Deals Fire DMG equal to 100% of Jiaoqiu's ATK to one designated enemy.",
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
      name: 'Scorch Onslaught',
      text:
        "Deals Fire DMG equal to 150% of Jiaoqiu's ATK to one designated enemy and 90% to adjacent enemies, with a 100% base chance to inflict 1 stack of Ashen Roast on the main target.",
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(1.5), adj: skill(0.9), chance: flat(1) },
      run(a) {
        const adj = a.api.adjacent(a.target);
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        for (const t of adj) if (t.alive) a.hit(t, a.param('skill', 'adj'), { toughness: 10 });
        roast(a, a.target, a.param('skill', 'chance'));
      },
    },
    ult: {
      name: 'Pyrograph Arcanum',
      text:
        'Sets every enemy\'s Ashen Roast stacks to the highest number on the field, then activates a Zone and deals Fire DMG equal to 100% of Jiaoqiu\'s ATK to all enemies. ' +
        'In the Zone, enemies take 15% more Ultimate DMG and have a 60% base chance to gain 1 Ashen Roast stack when they act (up to 6 stacks per Zone, at most once per enemy action). ' +
        'The Zone lasts 3 turns and counts down at the start of Jiaoqiu\'s turns.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: {
        dmg: ult(1.0),
        chance: table([0.5, 0.51, 0.52, 0.53, 0.54, 0.55, 0.5625, 0.575, 0.5875, 0.6, 0.61, 0.62, 0.63, 0.64, 0.65]),
        ultVuln: ult(0.15),
        turns: flat(3),
        triggers: flat(6),
      },
      run(a) {
        const { api, self } = a;
        const top = highestRoast(a);
        if (top > 0) for (const e of api.enemies(self)) setRoast(a, e, top);
        api.addBuff(self, { id: ZONE, name: 'Pyrograph Arcanum (Zone)', kind: 'neutral', dispellable: false, duration: a.param('ult', 'turns'), tick: 'holderTurnStart' }, { source: self });
        self.data[ZONE_LEFT] = a.param('ult', 'triggers');
        for (const e of api.enemies(self)) a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
      },
    },
    talent: {
      name: 'Quartet Finesse, Octave Finery',
      text:
        "When Jiaoqiu hits an enemy with Basic ATK, Skill or Ultimate, 100% base chance to inflict 1 stack of Ashen Roast. At 1 stack the enemy takes 15% more DMG, +5% per further stack. " +
        "Up to 5 stacks, lasts 2 turns. Enemies with Ashen Roast count as Burned and take Fire DoT equal to 180% of Jiaoqiu's ATK at the start of each turn.",
      tags: ['dot'],
      target: 'singleEnemy',
      params: {
        chance: flat(1),
        first: skill(0.15),
        per: skill(0.05),
        maxStacks: flat(5),
        turns: flat(2),
        dot: skill(1.8),
      },
    },
    technique: {
      name: 'Fiery Queller',
      text: "After entering battle, deals Fire DMG equal to 100% of Jiaoqiu's ATK to all enemies, with a 100% base chance to inflict 1 stack of Ashen Roast.",
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(1), chance: flat(1) },
    },
  },

  traces: {
    minor: { effectHitRate: 0.28, fireDmgBoost: 0.144, spdFlat: 5 },
    a2: { name: 'Pyre Cleanse', text: 'When the battle starts, regenerates 15 Energy.' },
    a4: { name: 'Hearth Kindle', text: 'For every 15% of Effect Hit Rate above 80%, ATK +60%, up to +240%.' },
    a6: { name: 'Seared Scent', text: 'While the Zone exists, enemies entering combat get Ashen Roast equal to the highest stack count on the field (at least 1).' },
  },

  eidolons: {
    1: { name: 'Pentapathic Transference', text: 'Allies deal 40% more DMG to enemies with Ashen Roast. The Talent inflicts 1 more stack each time.' },
    2: { name: 'From Savor Comes Suffer', text: 'Ashen Roast\'s Fire DoT multiplier +300%.' },
    3: { name: 'Flavored Euphony Reigns Supreme', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Leisure In, Luster Out', text: 'While the Zone exists, enemies\' ATK -15%.' },
    5: { name: 'Duel in Dawn, Dash in Dusk', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: {
      name: 'Nonamorphic Pyrobind',
      text: 'A defeated enemy\'s Ashen Roast stacks move to the enemy with the fewest. Max stacks 9; each stack lowers All-Type RES by 3%.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const foe = (u: UnitState) => u.side !== self.side;
    const roasted = (u: UnitState) => foe(u) && ashenRoast(u) > 0;

    // Ashen Roast Vulnerability: 15% at 1 stack, then +5% per stack (read live from the stacks).
    api.addAura(self, 'jiaoqiu.roastVuln', roasted, [
      { stat: 'vulnerability', value: (q) => { const n = ashenRoast(q.holder); return n > 0 ? ctx.param('talent', 'first') + ctx.param('talent', 'per') * (n - 1) : 0; } },
    ]);
    // Zone: Ultimate DMG taken +15% (E4: ATK -15%).
    api.addAura(self, 'jiaoqiu.zone', foe, [
      { stat: 'vulnerability', value: () => (zoneActive(self) ? ctx.param('ult', 'ultVuln') : 0), when: { tags: ['ult'] } },
      ...(ctx.eidolon >= 4 ? [{ stat: 'atkPct' as const, value: () => (zoneActive(self) ? -0.15 : 0) }] : []),
    ]);
    if (ctx.eidolon >= 1) {
      api.addAura(self, 'jiaoqiu.e1', (u) => u.side === self.side, [
        { stat: 'dmgBoost', value: (q) => (q.hit && ashenRoast(q.hit.target) > 0 ? 0.4 : 0) },
      ]);
    }
    if (ctx.eidolon >= 6) {
      api.addAura(self, 'jiaoqiu.e6', roasted, [{ stat: 'resReduction', value: (q) => 0.03 * ashenRoast(q.holder) }]);
    }
    if (ctx.traces.a4) {
      api.addAura(self, 'jiaoqiu.a4', (u) => u.id === self.id, [
        {
          stat: 'atkPct',
          conversion: true,
          value: (q) => Math.min(2.4, Math.max(0, Math.floor((q.api.getStat(self, 'effectHitRate') - 0.8) / 0.15 + 1e-9)) * 0.6),
        },
      ]);
    }

    ctx.on('battleStart', () => {
      self.data[ZONE_LEFT] = 0;
      if (ctx.traces.a2) api.gainEnergy(self, 15);
      if (ctx.techniqueUsed) {
        for (const e of api.enemies(self)) {
          api.dealDamage({ source: self, target: e, label: 'Jiaoqiu Fiery Queller', tags: ['technique'], element: 'fire', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
          roast(ctx, e, ctx.param('technique', 'chance'));
        }
      }
    });

    // Talent: Basic ATK, Skill and Ultimate put 1 stack (E1: 2) on every enemy they hit.
    ctx.on('afterAttack', ({ unit, hits, tags }) => {
      if (unit.id !== self.id || !tags.some((t) => t === 'basic' || t === 'skill' || t === 'ult')) return;
      const n = 1 + (ctx.eidolon >= 1 ? 1 : 0);
      for (const e of attackedEnemies(self, hits)) roast(ctx, e, ctx.param('talent', 'chance'), n);
    });

    // Zone: when an enemy takes action (after its DoTs ticked), a chance of 1 more stack.
    // Only a stack that lands uses up one of the 6 triggers (lee 2026-12-19).
    // Once per enemy per turn: a boss's extra actions in the same turn do not roll again (lee 2026-12-19).
    const rolledThisTurn = new Set<string>();
    ctx.on('turnStart', ({ unit }) => {
      if (foe(unit)) rolledThisTurn.delete(unit.id);
    });
    ctx.on('enemyAction', ({ unit }) => {
      if (!foe(unit) || !zoneActive(self) || Number(self.data[ZONE_LEFT] ?? 0) <= 0) return;
      if (rolledThisTurn.has(unit.id)) return;
      rolledThisTurn.add(unit.id);
      if (roast(ctx, unit, ctx.param('ult', 'chance'))) self.data[ZONE_LEFT] = Number(self.data[ZONE_LEFT]) - 1;
    });

    // A6: enemies joining while the Zone is up get the highest stack count (at least 1).
    ctx.on('unitSpawned', ({ unit }) => {
      if (!ctx.traces.a6 || !foe(unit) || !zoneActive(self)) return;
      setRoast(ctx, unit, Math.max(1, highestRoast(ctx)));
    });

    // E6: a defeated enemy's stacks move to the enemy with the fewest.
    ctx.on('unitDefeated', ({ unit }) => {
      if (ctx.eidolon < 6 || !foe(unit)) return;
      const n = ashenRoast(unit);
      if (n <= 0) return;
      const living = api.enemies(self);
      if (living.length === 0) return;
      const to = living.reduce((b, u) => (ashenRoast(u) < ashenRoast(b) ? u : b));
      setRoast(ctx, to, ashenRoast(to) + n);
    });
  },
};
