/**
 * Guinaifen — 4★ Nihility, Fire. Archetype: Burn DoT applier and debuffer. 1.4.
 *
 * Shows: a Burn DoT (BuffDef.dot, flagged 'burn' so every "vs Burned" effect sees it), an Ultimate
 * that detonates only Burns (detonateDots with a filter), and a debuff that reacts to ANY Burn
 * dealing damage, Break Burn included (the `dotDamage` event added with this batch: Break DoTs fire
 * no afterHit, so "after their Burn causes DMG" listens there).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, BuffInstance, CharacterKit, KitContext, UnitState } from '../../core/types';
import { hasStatus } from '../helpers';
import { applyDebuff, openingHit, randomEnemy } from '../runtime';

const BURN = 'guinaifen.burn';
const FIREKISS = 'guinaifen.firekiss';
const E1 = 'guinaifen.e1';

/** A Burn of any source: Break Burn or a kit DoT flagged 'burn'. */
const isBurnDot = (b: BuffInstance) => b.def.id === 'break.burn' || (!!b.def.dot && !!b.def.flags?.includes('burn'));

/**
 * The Skill's Burn: Fire DoT of 218.208% ATK for 2 turns. E2: +40% multiplier if the target is
 * already Burned when it is applied.
 */
function tryBurn(ctx: KitContext, target: UnitState, chance: number): void {
  const mult = ctx.param('skill', 'burn') + (ctx.eidolon >= 2 && hasStatus(target, 'burn') ? 0.4 : 0);
  const def: BuffDef = {
    id: BURN, name: 'Burn (Guinaifen)', kind: 'debuff', duration: ctx.param('skill', 'turns'),
    flags: ['dot', 'burn'], dot: { element: 'fire', multiplier: mult, scaling: 'atk' },
  };
  applyDebuff(ctx, target, def, chance);
}

/** Firekiss: DMG taken +7% per stack, 3 turns, max 3 (E6: 4). */
function tryFirekiss(ctx: KitContext, target: UnitState, chance: number): void {
  const def: BuffDef = {
    id: FIREKISS, name: 'Firekiss', kind: 'debuff', duration: ctx.param('talent', 'turns'),
    maxStacks: ctx.param('talent', 'stacks') + (ctx.eidolon >= 6 ? 1 : 0),
    modifiers: [{ stat: 'vulnerability', value: ctx.param('talent', 'vuln') }],
  };
  applyDebuff(ctx, target, def, chance);
}

export const guinaifen: CharacterKit = {
  id: 'guinaifen',
  name: 'Guinaifen',
  rarity: 4,
  path: 'nihility',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1210',
      'https://static.nanoka.cc/hsr/4.7/en/character/1210.json',
      'https://honkai-star-rail.fandom.com/wiki/Guinaifen',
    ],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).',
      'Burn and Ultimate detonation multipliers use their own level tables from nanoka (Burn 218.208% at Lv10, 240.0324% at Lv12; detonation 92% / 96%).',
      'The Ultimate detonates every Burn on each enemy (Break Burn and other allies\' Burns too), each with its owner\'s stats; other DoT types are left alone.',
      'All chances (Burn, Firekiss, E1) are rolled with the seeded RNG against Effect Hit Rate and Effect RES.',
      'Confirmed by lee 2026-12-17: Firekiss reacts to ANY Burn dealing damage (Break Burn, other allies\' Burns, and detonations such as her Ultimate or Kafka\'s), while Guinaifen is alive.',
      'Confirmed by lee 2026-12-17: Burns are applied after the hits of the Skill / Basic ATK, so A6 (+20% DMG vs Burned) only helps that hit if the enemy was already Burned.',
      'Confirmed by lee 2026-12-19: E2: "while the enemy is Burned" is checked when the new Burn is applied (any Burn counts, hers included), and gives the new Burn +40% multiplier.',
      'Confirmed by lee 2026-12-19: E4: +2 Energy each time one of HER Burns deals damage, detonations included.',
      'Confirmed by lee 2026-12-19: Technique: 4 hits of 50% ATK on random enemies (the hits themselves reduce no Toughness; starting the fight with it reduces 20 on every enemy, lee 2026-12-22), each with a 100% base chance of Firekiss.',
      'Confirmed by lee 2026-12-19: Single-hit Skill, Basic ATK and Ultimate (the wiki lists no hit split for them).',
    ],
  },
  baseStats: { hp: 882, atk: 582.12, def: 441, spd: 106 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Standing Ovation',
      text: 'Deals Fire DMG equal to 100% of Guinaifen\'s ATK to one enemy. (A2: 80% base chance to Burn it like her Skill.)',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0), a2Chance: flat(0.8) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        if (a.traces.a2 && a.target.alive) tryBurn(a, a.target, a.param('basic', 'a2Chance'));
      },
    },
    skill: {
      name: 'Blazing Welcome',
      text:
        'Deals Fire DMG equal to 120% of Guinaifen\'s ATK to one enemy and 40% to adjacent enemies, with a 100% base chance to Burn them: ' +
        'Fire DoT equal to 218.208% of her ATK at the start of each turn, for 2 turns.',
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: {
        dmg: skill(1.2),
        adj: skill(0.4),
        chance: flat(1),
        burn: table([0.83904, 0.92298, 1.00692, 1.09086, 1.1748, 1.30071, 1.46859, 1.67844, 1.93026, 2.18208, 2.291202, 2.400324, 2.509446, 2.618568, 2.72769]),
        turns: flat(2),
      },
      run(a) {
        const targets = [a.target, ...a.api.adjacent(a.target)];
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        for (const e of targets.slice(1)) if (e.alive) a.hit(e, a.param('skill', 'adj'), { toughness: 10 });
        for (const e of targets) {
          if (!e.alive) continue;
          tryBurn(a, e, a.param('skill', 'chance'));
          if (a.eidolon >= 1) {
            applyDebuff(a, e, { id: E1, name: 'Effect RES Down (Guinaifen E1)', kind: 'debuff', duration: 2, modifiers: [{ stat: 'effectRes', value: -0.1 }] }, 1);
          }
        }
      },
    },
    ult: {
      name: 'Watch This Showstopper',
      text:
        'Deals Fire DMG equal to 120% of Guinaifen\'s ATK to all enemies. Every Burn on them immediately deals 92% of its normal DMG.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(1.2), detonate: table([0.72, 0.74, 0.76, 0.78, 0.8, 0.82, 0.845, 0.87, 0.895, 0.92, 0.94, 0.96, 0.98, 1, 1.02]) },
      run(a) {
        for (const e of a.api.enemies(a.self)) {
          a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
          if (e.alive) a.api.detonateDots(e, a.param('ult', 'detonate'), { by: a.self, label: 'Guinaifen Watch This Showstopper', filter: isBurnDot });
        }
      },
    },
    talent: {
      name: 'PatrAeon Benefits',
      text:
        'While Guinaifen is on the field, each time a Burn deals DMG to an enemy there is a 100% base chance to apply Firekiss: DMG taken +7% for 3 turns, up to 3 stacks.',
      tags: [],
      target: 'none',
      params: {
        chance: flat(1),
        vuln: table([0.04, 0.043, 0.046, 0.049, 0.052, 0.055, 0.05875, 0.0625, 0.06625, 0.07, 0.073, 0.076, 0.079, 0.082, 0.085]),
        turns: flat(3),
        stacks: flat(3),
      },
    },
    technique: {
      name: 'Skill Showcase',
      text: 'At the start of battle, deals Fire DMG equal to 50% of Guinaifen\'s ATK to a random enemy 4 times, each with a 100% base chance of Firekiss.',
      tags: [],
      target: 'none',
      params: { dmg: flat(0.5), hits: flat(4), chance: flat(1) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { fireDmgBoost: 0.224, breakEffect: 0.24, effectHitRate: 0.1 },
    a2: { name: 'High Poles', text: 'Basic ATK has an 80% base chance to Burn the enemy, like her Skill.' },
    a4: { name: 'Bladed Hoop', text: 'At the start of battle, Guinaifen\'s action is Advanced by 25%.' },
    a6: { name: 'Walking on Knives', text: 'Deals 20% more DMG to Burned enemies.' },
  },

  eidolons: {
    1: { name: 'Slurping Noodles During Handstand', text: 'Her Skill has a 100% base chance to lower the enemies\' Effect RES by 10% for 2 turns.' },
    2: { name: 'Brushing Teeth While Whistling', text: 'A Burn from her Basic ATK or Skill on an already Burned enemy has a 40% higher multiplier.' },
    3: { name: 'Smashing Boulder on Chest', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Blocking Pike with Neck', text: 'Each time her Burn deals DMG, Guinaifen regenerates 2 Energy.' },
    5: { name: 'Swallowing Sword to Stomach', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Catching Bullet with Hands', text: 'Firekiss can stack 1 more time.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    // A6: +20% DMG vs Burned enemies.
    if (ctx.traces.a6) {
      api.addAura(self, 'guinaifen.a6', (u) => u.id === self.id, [
        { stat: 'dmgBoost', value: 0.2, when: { custom: (q) => !!q.hit && hasStatus(q.hit.target, 'burn') } },
      ]);
    }

    // Talent + E4: a Burn dealt damage.
    ctx.on('dotDamage', ({ holder, buff }) => {
      if (!isBurnDot(buff) || !self.alive) return;
      if (holder.alive) tryFirekiss(ctx, holder, ctx.param('talent', 'chance'));
      if (ctx.eidolon >= 4 && buff.def.id === BURN && buff.sourceId === self.id) api.gainEnergy(self, 2);
    });

    ctx.on('battleStart', () => {
      if (ctx.traces.a4) api.advanceAction(self, 0.25, self);
      if (!ctx.techniqueUsed) return;
      openingHit(ctx);
      for (let i = 0; i < ctx.param('technique', 'hits'); i++) {
        const t = randomEnemy(ctx);
        if (!t) break;
        api.dealDamage({ source: self, target: t, label: 'Guinaifen Skill Showcase', tags: ['technique'], element: 'fire', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
        if (t.alive) tryFirekiss(ctx, t, ctx.param('technique', 'chance'));
      }
    });
  },
};
