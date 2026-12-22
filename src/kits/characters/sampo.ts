/**
 * Sampo — 4★ Nihility, Wind. Archetype: Wind Shear (stacking DoT) and DoT vulnerability.
 *
 * Shows: a DoT that stacks (maxStacks + dot multiplier x stacks), a roll on every hit of an
 * attack, a vulnerability that only counts for DoTs (HitFilter tags: ['dot']), and a Technique
 * that delays every enemy at the start of battle.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, BuffInstance, CharacterKit, KitContext, UnitState } from '../../core/types';
import { applyDebuff, multiHit, randomEnemy, splitHits } from '../runtime';

const WIND_SHEAR = 'sampo.windShear';

function windShearDef(ctx: KitContext): BuffDef {
  return {
    id: WIND_SHEAR,
    name: 'Wind Shear (Sampo)',
    kind: 'debuff',
    duration: ctx.param('talent', 'turns') + (ctx.traces.a2 ? 1 : 0),
    maxStacks: ctx.param('talent', 'maxStacks'),
    flags: ['dot', 'windShear'],
    dot: { element: 'wind', multiplier: ctx.param('talent', 'dot') + (ctx.eidolon >= 6 ? 0.15 : 0), scaling: 'atk' },
  };
}

/** Talent: each hit has a 65% base chance to add 1 stack of Wind Shear. */
function rollWindShear(ctx: KitContext, target: UnitState): void {
  applyDebuff(ctx, target, windShearDef(ctx), ctx.param('talent', 'chance'));
}

/** Any Wind Shear: Sampo's, Break Wind Shear, or a DoT that also counts as Wind Shear (Black Swan's Arcana). */
const isWindShear = (b: BuffInstance) => b.def.kind === 'debuff' && (b.def.id === 'break.windShear' || !!b.def.flags?.includes('windShear'));
/** Total Wind Shear stacks on `u`, adding every Wind Shear debuff together (E4's 5-stack check). */
const windShearStacks = (u: UnitState) => u.buffs.filter(isWindShear).reduce((n, b) => n + b.stacks, 0);

export const sampo: CharacterKit = {
  id: 'sampo',
  name: 'Sampo',
  rarity: 4,
  path: 'nihility',
  element: 'wind',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1108', 'https://honkai-star-rail.fandom.com/wiki/Sampo'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-19: E4 is a true DoT detonation (DoT bonuses and DoT Vulnerability apply, no CRIT, 0 Toughness, 0 Energy, durations untouched). It checks every Skill bounce: if the target has 5+ Wind Shear stacks in total (all Wind Shear debuffs added together), 8% of EVERY Wind Shear on it goes off, Break Wind Shear and Black Swan\'s Arcana included, each with its own scaling. A 5th stack from an early bounce lets the later bounces trigger it.',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'A6: Sampo takes 15% less DMG from enemies that carry Wind Shear (a dmgReduction on Sampo that checks the attacker, from any source of Wind Shear).',
      'Base-chance debuffs are rolled against Effect Hit Rate and Effect RES with the seeded RNG (lee, 2026-12-17): each hit rolls for 1 stack of Wind Shear. Skill bounce targets are random (seeded).',
      'Confirmed by lee 2026-12-19: Wind Shear is tried once per hit (each Skill bounce), and a new stack refreshes the duration of all stacks.',
      'Confirmed by lee 2026-12-19: Technique: every fight is assumed to start by attacking a Blinded enemy, so all enemies are delayed 25%.',
    ],
  },
  baseStats: { hp: 1023.12, atk: 617.4, def: 396.9, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Dazzling Blades',
      text: 'Deals Wind DMG equal to 100% of Sampo\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.3, 0.3, 0.4], { toughness: 10 });
        rollWindShear(a, a.target);
      },
    },
    skill: {
      name: 'Ricochet Love',
      text: 'Deals Wind DMG equal to 56% of Sampo\'s ATK to one enemy, then 4 more times to random enemies (E1: 5 more).',
      tags: ['skill'],
      target: 'bounce',
      energy: 6,
      toughness: { main: 10 },
      params: { bounces: flat(4), dmg: skill(0.56) },
      run(a) {
        const n = a.param('skill', 'bounces') + (a.eidolon >= 1 ? 1 : 0);
        for (let i = 0; i <= n; i++) {
          const t = i === 0 && a.target.alive ? a.target : randomEnemy(a);
          if (!t) break;
          // E4: each bounce on an enemy with 5+ Wind Shear stacks (all Wind Shears counted together)
          // detonates 8% of EVERY Wind Shear on it: his own, Break Wind Shear, Black Swan's Arcana.
          // A real DoT detonation: DoT bonuses apply, no CRIT, no Toughness, no Energy (lee 2026-12-19).
          if (a.eidolon >= 4 && windShearStacks(t) >= 5) {
            a.api.detonateDots(t, 0.08, { by: a.self, label: 'Sampo E4 Wind Shear', filter: isWindShear });
          }
          a.hit(t, a.param('skill', 'dmg'), { toughness: 10 });
          rollWindShear(a, t);
        }
      },
    },
    ult: {
      name: 'Surprise Present',
      text: 'Deals Wind DMG equal to 160% of Sampo\'s ATK to all enemies, with a 100% base chance to make them take 30% more DoT for 2 turns.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: {
        dmg: ult(1.6),
        dotVuln: table([0.2, 0.21, 0.22, 0.23, 0.24, 0.25, 0.2625, 0.275, 0.2875, 0.3, 0.31, 0.32, 0.33, 0.34, 0.35]),
        turns: flat(2),
        chance: flat(1),
      },
      run(a) {
        const foes = a.api.enemies(a.self);
        splitHits(foes.map((target) => ({ target, multiplier: a.param('ult', 'dmg'), toughness: 20, split: [0.25, 0.25, 0.25, 0.25] })), a.hit);
        for (const e of foes) {
          applyDebuff(
            a, e,
            {
              id: 'sampo.surprisePresent', name: 'Surprise Present', kind: 'debuff', duration: a.param('ult', 'turns'),
              modifiers: [{ stat: 'vulnerability', value: a.param('ult', 'dotVuln'), when: { tags: ['dot'] } }],
            },
            a.param('ult', 'chance'),
          );
          rollWindShear(a, e);
        }
        if (a.traces.a4) a.api.gainEnergy(a.self, 10);
      },
    },
    talent: {
      name: 'Windtorn Dagger',
      text: 'Sampo\'s attacks have a 65% base chance to inflict Wind Shear for 3 turns: Wind DoT equal to 52% of his ATK per stack, up to 5 stacks.',
      tags: [],
      target: 'self',
      params: {
        chance: flat(0.65),
        dot: table([0.2, 0.22, 0.24, 0.26, 0.28, 0.31, 0.35, 0.4, 0.46, 0.52, 0.546, 0.572, 0.598, 0.624, 0.65]),
        turns: flat(3),
        maxStacks: flat(5),
      },
    },
    technique: {
      name: 'Shining Bright',
      text: 'Blinds enemies. Entering battle against a Blinded enemy delays every enemy\'s action by 25%.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { delay: flat(0.25) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, effectHitRate: 0.18, effectRes: 0.1 },
    a2: { name: 'Trap', text: 'Wind Shear lasts 1 more turn.' },
    a4: { name: 'Defensive Position', text: 'Ultimate regenerates 10 more Energy.' },
    a6: { name: 'Spice Up', text: 'Enemies with Wind Shear deal 15% less DMG to Sampo.' },
  },

  eidolons: {
    1: { name: 'Rising Love', text: 'Skill deals DMG 1 extra time to a random enemy.' },
    2: { name: 'Infectious Enthusiasm', text: 'Defeating an enemy with Wind Shear: 100% base chance to give every enemy 1 stack of Wind Shear.' },
    3: { name: 'Big Money!', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'The Deeper the Love, the Stronger the Hate', text: 'When the Skill hits an enemy with 5+ Wind Shear stacks, it takes 8% of its current Wind Shear DMG at once.' },
    5: { name: 'Huuuuge Money!', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Increased Spending', text: 'Wind Shear DMG multiplier +15%.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    // A6: read when an enemy hits him. Any Wind Shear counts (the game text does not say "his").
    if (ctx.traces.a6) {
      api.addAura(self, 'sampo.a6', (u) => u.id === self.id, [
        { stat: 'dmgReduction', value: 0.15, when: { custom: (q) => !!q.hit?.attacker.buffs.some((b) => b.def.flags?.includes('windShear')) } },
      ]);
    }

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      for (const e of api.enemies(self)) api.delayAction(e, ctx.param('technique', 'delay'), self);
    });

    if (ctx.eidolon >= 2) {
      ctx.on('unitDefeated', ({ unit }) => {
        if (unit.side === self.side || !unit.buffs.some((b) => b.def.id === WIND_SHEAR)) return;
        for (const e of api.enemies(self)) applyDebuff(ctx, e, windShearDef(ctx), 1);
      });
    }
  },
};
