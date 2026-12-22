/**
 * Black Swan — 5★ Nihility, Wind. Archetype: DoT (Arcana stacker). 2.0 (live kit = her rework,
 * nanoka "enhanced").
 *
 * Shows: a stacking DoT whose multiplier is "base + X per stack" (BuffDef.dot.perStack), that goes
 * past its stack limit and is cut back after it deals damage, halves at each turn-start tick,
 * ticks after every other DoT (dot.tickLast), and is "also considered" Wind Shear, Bleed, Burn and
 * Shock (flags). Her Talent reacts to EVERY DoT instance on an enemy through the dotDamage event
 * (Break DoTs, other characters' DoTs and detonations included), and Arcana's turn-start tick splashes
 * adjacent enemies with an extra DoT.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { attackedEnemies, hasStatus } from '../helpers';
import { applyDebuff, autoTargetEnemy, debuffChance, rolls } from '../runtime';

export const ARCANA = 'blackswan.arcana';
const EPIPHANY = 'blackswan.epiphany';
const DEF_DOWN = 'blackswan.defDown';

/** Arcana: permanent, not dispellable, no hard stack limit (the excess is cut after it deals DMG). */
function arcanaDef(ctx: KitContext): BuffDef {
  return {
    id: ARCANA,
    name: 'Arcana',
    kind: 'debuff',
    dispellable: false,
    maxStacks: 100_000,
    flags: ['dot', 'windShear', 'bleed', 'burn', 'shock'],
    dot: { element: 'wind', multiplier: ctx.param('talent', 'dot'), perStack: ctx.param('talent', 'perStack'), scaling: 'atk', tickLast: true },
  };
}

/** Arcana stack limit: 50, E6 +30. */
const arcanaCap = (ctx: KitContext) => ctx.param('talent', 'cap') + (ctx.eidolon >= 6 ? 30 : 0);

export const arcanaStacks = (u: UnitState) => u.buffs.find((b) => b.def.id === ARCANA)?.stacks ?? 0;

/**
 * Black Swan inflicts `n` stacks of Arcana on `target` (the chance was already rolled).
 * E6: every stack she inflicts adds 1 more. Epiphany: every stack inflicted has a 50% FIXED chance
 * to add 1 more.
 */
function inflictArcana(ctx: KitContext, target: UnitState, n: number): void {
  if (!target.alive || n <= 0) return;
  let total = n;
  if (ctx.eidolon >= 6) total += n;
  if (ctx.api.getBuff(target, EPIPHANY)) {
    const chance = ctx.param('ult', 'extraChance');
    for (let i = 0; i < n; i++) if (rolls(ctx, chance)) total += 1;
  }
  ctx.api.addBuff(target, arcanaDef(ctx), { source: ctx.self, stacks: total });
}

/** A base-chance roll (Effect Hit Rate, Effect RES), then `n` stacks of Arcana. */
function tryArcana(ctx: KitContext, target: UnitState, baseChance: number, n: number): boolean {
  if (!target.alive) return false;
  if (!rolls(ctx, debuffChance(ctx, target, baseChance))) return false;
  inflictArcana(ctx, target, n);
  return true;
}

/** The Skill's DEF reduction (also given by A4). */
function defDown(ctx: KitContext, target: UnitState, baseChance: number): void {
  const def: BuffDef = {
    id: DEF_DOWN,
    name: 'DEF Reduction (Black Swan)',
    kind: 'debuff',
    duration: ctx.param('skill', 'turns'),
    modifiers: [{ stat: 'defReduction', value: ctx.param('skill', 'def') }],
  };
  applyDebuff(ctx, target, def, baseChance);
}

/** A2: every enemy her attack hits: 65% base chance of 5 Arcana. A4: Basic ATK / Ultimate DEF reduction. */
function afterOwnAttack(ctx: KitContext, slot: string | undefined, hitFoes: UnitState[]): void {
  for (const t of hitFoes) {
    if (!t.alive) continue;
    if (ctx.traces.a2) tryArcana(ctx, t, 0.65, 5);
    if (ctx.traces.a4 && (slot === 'basic' || slot === 'ult')) defDown(ctx, t, 1);
  }
}

export const blackswan: CharacterKit = {
  id: 'blackswan',
  name: 'Black Swan',
  rarity: 5,
  signatureLightCone: 'reforged-remembrance',
  path: 'nihility',
  element: 'wind',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.0',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1307',
      'https://static.nanoka.cc/hsr/4.7/en/character/1307.json',
      'https://honkai-star-rail.fandom.com/wiki/Black_Swan',
      'https://honkai-star-rail.fandom.com/wiki/Loom_of_Fate%27s_Caprice',
    ],
    notes: [
      'Confirmed by lee 2026-12-19 (default policy): Skill only when more than 3 Skill Points are available (4+), else Basic ATK. Ultimate whenever it is ready.',
      'Uses her reworked kit (nanoka enhanced["1"]): Arcana goes past 50 stacks and is cut back after it deals DMG, halves instead of resetting to 1, Epiphany adds stacks, A2 gives 5 stacks per enemy she attacks, A6 raises the whole team\'s DMG. Same text in 4.7 live and 4.7.55 beta. No EX Eidolon.',
      'Arcana is one debuff that is also Wind Shear, Bleed, Burn and Shock (so "vs Burned" effects and E1 see all four). It cannot be dispelled. Its turn-start tick comes after every other DoT on the enemy (wiki Gameplay Notes).',
      'Talent: every DoT instance on an enemy (Break DoTs, any character\'s DoT, detonations by Kafka, Arcana itself and its splash) has a 65% base chance to add 1 Arcana.',
      'Kafka\'s detonations set off Arcana with its current stacks; after a detonation the stacks over the limit are cut, but nothing is halved.',
      'Confirmed by lee 2026-12-18: Arcana = 240% + 12% x total stacks (1 stack = 252%); every stack counts before the DMG, then stacks over 50 (E6 80) are cut, after any Arcana DMG including detonations; the turn-start tick then halves (never below 1), except in Epiphany; the tick\'s own Talent roll comes after. Arcana is 1 DoT for Prisoner in Deep Confinement.',
      'Toughness: Basic 10, Skill 20 main / 10 adjacent, Ultimate 20 to all.',
      'Confirmed by lee 2026-12-19: Halving an odd number of stacks rounds down (the game text does not say).',
      'Confirmed by lee 2026-12-19: The splash on adjacent enemies is Arcana DMG (ignores 20% DEF) and is a DoT instance, so it can give them Arcana through the Talent.',
      'Confirmed by lee 2026-12-19: E6 doubles the stacks she inflicts; Epiphany\'s 50% extra rolls on the stacks before that doubling.',
      'Confirmed by lee 2026-12-19: E4 Energy (8 per Epiphany enemy turn start or kill) has no limit, and is boosted by Energy Regeneration Rate.',
    ],
  },
  baseStats: { hp: 1086.624, atk: 659.736, def: 485.1, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Percipience, Silent Dawn',
      text: "Deals Wind DMG equal to 100% of Black Swan's ATK to one designated enemy.",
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
      name: 'Decadence, False Twilight',
      text:
        "Deals Wind DMG equal to 90% of Black Swan's ATK to one designated enemy and adjacent targets, with a 100% base chance of reducing " +
        'their DEF by 20.8% for 3 turns.',
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: {
        dmg: skill(0.9),
        turns: flat(3),
        chance: flat(1),
        def: table([0.148, 0.154, 0.16, 0.166, 0.172, 0.178, 0.1855, 0.193, 0.2005, 0.208, 0.214, 0.22, 0.226, 0.232, 0.238]),
      },
      run(a) {
        const adj = a.api.adjacent(a.target);
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        for (const t of adj) a.hit(t, a.param('skill', 'dmg'), { toughness: 10 });
        for (const t of [a.target, ...adj]) if (t.alive) defDown(a, t, a.param('skill', 'chance'));
      },
    },
    ult: {
      name: "Bliss of Otherworld's Embrace",
      text:
        'Inflicts Epiphany on all enemies for 2 turns, then deals Wind DMG equal to 120% of her ATK to all enemies. Enemies in Epiphany take 25% more DMG; ' +
        'each stack of Arcana inflicted on them has a 50% fixed chance to add 1 more, and their Arcana is not halved after its turn-start DMG.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(1.2), turns: flat(2), vuln: ult(0.25), extraChance: flat(0.5) },
      run(a) {
        const { api, self } = a;
        const foes = api.enemies(self);
        const vuln = a.param('ult', 'vuln') + (a.eidolon >= 4 ? 0.2 : 0);
        for (const t of foes) {
          api.removeBuff(t, EPIPHANY);
          api.addBuff(t, { id: EPIPHANY, name: 'Epiphany', kind: 'debuff', duration: a.param('ult', 'turns'), modifiers: [{ stat: 'vulnerability', value: vuln }] }, { source: self });
        }
        for (const t of foes) a.hit(t, a.param('ult', 'dmg'), { toughness: 20 });
      },
    },
    talent: {
      name: "Loom of Fate's Caprice",
      text:
        'Every time an enemy takes 1 instance of DoT, 65% base chance to inflict 1 stack of Arcana. Arcana counts as Wind Shear, Bleed, Burn and Shock and deals Wind DoT ' +
        'equal to 240% of her ATK +12% per stack at the start of the enemy\'s turn, then halves. Up to 50 stacks; more can build up and the excess is removed after the DMG. ' +
        'Arcana DMG ignores 20% DEF; its turn-start DMG also deals Wind DoT equal to 180% of her ATK to adjacent enemies.',
      tags: ['dot'],
      target: 'singleEnemy',
      params: {
        dot: table([0.96, 1.1184, 1.2768, 1.4352, 1.5936, 1.752, 1.896, 2.04, 2.22, 2.4, 2.52, 2.64, 2.76, 2.88, 3]),
        chance: table([0.5, 0.515, 0.53, 0.545, 0.56, 0.575, 0.59375, 0.6125, 0.63125, 0.65, 0.665, 0.68, 0.695, 0.71, 0.725]),
        perStack: table([0.048, 0.05592, 0.06384, 0.07176, 0.07968, 0.0876, 0.0948, 0.102, 0.111, 0.12, 0.126, 0.132, 0.138, 0.144, 0.15]),
        adjacent: table([0.72, 0.8388, 0.9576, 1.0764, 1.1952, 1.314, 1.422, 1.53, 1.665, 1.8, 1.89, 1.98, 2.07, 2.16, 2.25]),
        defIgnore: flat(0.2),
        cap: flat(50),
      },
    },
    technique: {
      name: 'From Façade to Vérité',
      text:
        'At the start of battle, each enemy has a 150% base chance to get 1 Arcana. Every success tries again for 1 more stack, at 50% of the previous base chance, until one fails.',
      tags: [],
      target: 'allEnemies',
      params: { chance: flat(1.5), decay: flat(0.5) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, windDmgBoost: 0.144, effectHitRate: 0.1 },
    a2: { name: "Viscera's Disquiet", text: 'Every enemy Black Swan attacks has a 65% base chance to get 5 stacks of Arcana.' },
    a4: {
      name: "Goblet's Dredges",
      text:
        "When an enemy enters combat: 65% base chance of 1 Arcana and 100% base chance of the Skill's DEF reduction for 3 turns. Her Basic ATK and Ultimate also give the Skill's DEF reduction (100% base chance).",
    },
    a6: { name: "Candleflame's Portent", text: "All allies deal more DMG, equal to 60% of Black Swan's Effect Hit Rate, up to 72%." },
  },

  eidolons: {
    1: { name: 'Seven Pillars of Wisdom', text: 'While she is on the field, enemies with Wind Shear, Bleed, Burn or Shock have -25% Wind, Physical, Fire or Lightning RES respectively.' },
    2: { name: 'Weep Not For Me, My Lamb', text: 'When an enemy enters combat: 100% base chance of 30 stacks of Arcana.' },
    3: { name: 'As Above, So Below', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'In Tears We Gift', text: 'Enemies in Epiphany take 20% more DMG. At the start of each of their turns, or when they are defeated, she regenerates 8 Energy.' },
    5: { name: 'Linnutee Flyway', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: {
      name: 'Pantheon Merciful, Masses Pitiful',
      text: "Arcana limit +30. When a teammate attacks an enemy, 65% base chance of 1 Arcana on it. Every stack of Arcana she inflicts adds 1 more.",
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isFoe = (u: UnitState) => u.side !== self.side;

    // A6: team DMG from her Effect Hit Rate, read live.
    if (ctx.traces.a6) {
      api.addAura(self, 'blackswan.a6', (u) => u.side === self.side, [
        { stat: 'dmgBoost', value: () => Math.min(0.72, 0.6 * Math.max(0, api.getStat(self, 'effectHitRate'))) },
      ]);
    }

    // E1: RES -25% per matching status (Arcana counts as all four).
    if (ctx.eidolon >= 1) {
      api.addAura(self, 'blackswan.e1', isFoe, [
        { stat: 'windRes', value: (q) => (hasStatus(q.holder, 'windShear') ? -0.25 : 0) },
        { stat: 'physicalRes', value: (q) => (hasStatus(q.holder, 'bleed') ? -0.25 : 0) },
        { stat: 'fireRes', value: (q) => (hasStatus(q.holder, 'burn') ? -0.25 : 0) },
        { stat: 'lightningRes', value: (q) => (hasStatus(q.holder, 'shock') ? -0.25 : 0) },
      ]);
    }

    // Arcana DMG ignores 20% DEF (the splash too: it carries the Arcana id).
    ctx.on('beforeHit', ({ req }) => {
      if (req.dotId === ARCANA && req.source.id === self.id) req.extraModifiers?.push({ stat: 'defIgnore', value: ctx.param('talent', 'defIgnore') });
    });

    // "When an enemy enters combat": A4 and E2, for the first enemies and every respawn.
    const entersCombat = (e: UnitState) => {
      if (!e.alive || !isFoe(e)) return;
      if (ctx.eidolon >= 2) tryArcana(ctx, e, 1, 30);
      if (ctx.traces.a4) {
        tryArcana(ctx, e, 0.65, 1);
        defDown(ctx, e, 1);
      }
    };
    ctx.on('battleStart', () => {
      for (const e of api.enemies(self)) entersCombat(e);
      // Technique: chained Arcana rolls, each at half the previous base chance.
      if (ctx.techniqueUsed) {
        for (const e of api.enemies(self)) {
          let chance = ctx.param('technique', 'chance');
          while (e.alive && tryArcana(ctx, e, chance, 1)) chance *= ctx.param('technique', 'decay');
        }
      }
    });
    ctx.on('unitSpawned', ({ unit }) => entersCombat(unit));

    // After Arcana deals DMG: stacks over the limit are cut, a detonation included (lee 2026-12-18).
    // Only the turn-start tick splashes adjacent enemies and halves (not in Epiphany).
    // Registered before the Talent roll below, so the tick's own Arcana chance lands after the halving.
    ctx.on('dotDamage', ({ holder, buff, detonated }) => {
      if (buff.def.id !== ARCANA || buff.sourceId !== self.id) return;
      if (detonated) {
        buff.stacks = Math.min(buff.stacks, arcanaCap(ctx));
        return;
      }
      for (const adj of api.adjacent(holder)) {
        if (!adj.alive) continue;
        api.dealDamage({
          source: self, target: adj, label: 'Arcana (adjacent)', tags: ['dot'], element: 'wind', scaling: 'atk',
          multiplier: ctx.param('talent', 'adjacent'), dotId: ARCANA,
        });
        // The splash is a DoT instance too (Talent).
        tryArcana(ctx, adj, ctx.param('talent', 'chance'), 1);
      }
      if (!holder.alive || !holder.buffs.includes(buff)) return;
      let stacks = Math.min(buff.stacks, arcanaCap(ctx));
      if (!api.getBuff(holder, EPIPHANY)) stacks = Math.max(1, Math.floor(stacks / 2));
      buff.stacks = stacks;
    });

    // Talent: every DoT instance on an enemy, from anyone, rolls for 1 Arcana.
    ctx.on('dotDamage', ({ holder }) => {
      if (isFoe(holder) && holder.alive) tryArcana(ctx, holder, ctx.param('talent', 'chance'), 1);
    });

    // A2 and A4 after her own attacks.
    ctx.on('afterAttack', ({ unit, slot, hits }) => {
      if (unit.id === self.id) afterOwnAttack(ctx, slot, attackedEnemies(self, hits));
      // E6: teammates' attacks, 65% base chance of 1 Arcana on each enemy hit.
      else if (ctx.eidolon >= 6 && unit.side === self.side) {
        for (const t of attackedEnemies(unit, hits)) tryArcana(ctx, t, 0.65, 1);
      }
    });

    // E4: 8 Energy at the start of each Epiphany enemy's turn, or when it is defeated.
    if (ctx.eidolon >= 4) {
      ctx.on('turnStart', ({ unit }) => {
        if (isFoe(unit) && api.getBuff(unit, EPIPHANY)) api.gainEnergy(self, 8);
      });
      ctx.on('unitDefeated', ({ unit }) => {
        if (isFoe(unit) && unit.buffs.some((b) => b.def.id === EPIPHANY)) api.gainEnergy(self, 8);
      });
    }
  },

  policy: {
    // Skill only with more than 3 Skill Points (lee 2026-12-19), so she leaves SP for the team.
    chooseAction: (ctx) => (ctx.api.sp > 3 ? { slot: 'skill' } : { slot: 'basic', target: autoTargetEnemy(ctx) }),
    wantsUlt: () => true,
  },
};
