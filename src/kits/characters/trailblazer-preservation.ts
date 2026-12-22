/**
 * Trailblazer (Preservation) — 5★ Preservation, Fire. The male Trailblazer's second Path (1.0).
 *
 * Shows: a stack resource ("Magma Will") filled by his own actions AND by being hit (the
 * `attacked` event), an Enhanced Basic ATK unlocked at 4 stacks or made free by the Ultimate,
 * damage that scales on ATK + DEF (DEF part passed as the hit's `flat`), a team Shield after every
 * action, a Taunt debuff (flag 'taunt') on all enemies, and a buff that lasts "until the action is
 * over" (A6).
 *
 * The Trailblazer's Eidolons come free with the story, so the UI starts this kit at E6
 * (`defaultEidolon: 6`) even though it is a 5★.
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { applyDebuff, autoTargetEnemy, splitHits } from '../runtime';

const NAME = 'Trailblazer (Preservation)';
const MAGMA = 'tb-preservation.magma';
const SHIELD = 'tb-preservation.shield';
const SKILL_DR = 'tb-preservation.skill';
const A2 = 'tb-preservation.a2';
const A6 = 'tb-preservation.a6';
const E6 = 'tb-preservation.e6';
const TAUNT = 'tb-preservation.taunt';
/** self.data keys: Magma Will stacks, next Basic ATK is enhanced for free (after his Ultimate). */
const STACKS = 'tbpMagma';
const FREE = 'tbpFreeEnhanced';

export const magmaWill = (self: UnitState) => Number(self.data[STACKS] ?? 0);
/** True when his next Basic ATK is the enhanced one (4+ Magma Will, or right after his Ultimate). */
export const enhancedReady = (self: UnitState) => magmaWill(self) >= 4 || !!self.data[FREE];

/** Magma Will lives in self.data; a neutral buff with the same stack count shows it in the UI. */
function setMagma(ctx: KitContext, n: number): void {
  const max = ctx.param('talent', 'maxStacks');
  const v = Math.max(0, Math.min(max, n));
  ctx.self.data[STACKS] = v;
  ctx.api.removeBuff(ctx.self, MAGMA);
  if (v > 0) ctx.api.addBuff(ctx.self, { id: MAGMA, name: 'Magma Will', kind: 'neutral', maxStacks: max, dispellable: false }, { source: ctx.self, stacks: v });
}
const gainMagma = (ctx: KitContext, n: number) => setMagma(ctx, magmaWill(ctx.self) + n);

/** Shield amount: X% of his DEF + flat, times his Shield bonus. */
function shieldValue(ctx: KitContext, defPct: number, flatAmount: number): number {
  return (defPct * ctx.api.total(ctx.self, 'def') + flatAmount) * (1 + ctx.api.getStat(ctx.self, 'shieldBoost'));
}

/** Talent: Shield for all allies after his Basic ATK, Skill or Ultimate (E2: bigger). Replaces his older one. */
function teamShield(ctx: KitContext): void {
  let amount = shieldValue(ctx, ctx.param('talent', 'def'), ctx.param('talent', 'flat'));
  if (ctx.eidolon >= 2) amount += shieldValue(ctx, 0.02, 27);
  const def: BuffDef = { id: SHIELD, name: 'Treasure of the Architects', kind: 'buff', duration: ctx.param('talent', 'turns'), flags: ['shield'] };
  for (const u of ctx.api.allies(ctx.self)) ctx.api.addBuff(u, def, { source: ctx.self, data: { shield: amount } });
}

/** E6: DEF +10% per stack, up to 3, after his Enhanced Basic ATK or Ultimate. */
function e6Stack(ctx: KitContext): void {
  if (ctx.eidolon < 6) return;
  ctx.api.addBuff(ctx.self, { id: E6, name: 'City-Forging Bulwarks', kind: 'buff', maxStacks: 3, dispellable: false, modifiers: [{ stat: 'defPct', value: 0.1 }] }, { source: ctx.self });
}

/** E1 extra DMG on the main target: 25% of his DEF (Basic) / 50% (Enhanced Basic). */
const e1Flat = (ctx: KitContext, pct: number) => (ctx.eidolon >= 1 ? pct * ctx.api.total(ctx.self, 'def') : 0);

export const trailblazerPreservation: CharacterKit = {
  id: 'trailblazer-preservation',
  name: NAME,
  rarity: 5,
  defaultEidolon: 6,
  path: 'preservation',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.0',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/8003',
      'https://static.nanoka.cc/hsr/4.7/en/character/8003.json',
      'https://honkai-star-rail.fandom.com/wiki/Trailblazer/Preservation',
    ],
    notes: [
      'Male Trailblazer (nanoka id 8003; the female one, 8004, has the same kit). No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).',
      'Starts at E6 when picked: the Trailblazer\'s Eidolons come from the story, not from pulls.',
      'Toughness (nanoka show_stance_list / 3): Basic 10, Enhanced Basic 20 main / 10 adjacent, Ultimate 20 to all, Skill none.',
      'Energy (nanoka): Basic 20, Enhanced Basic 30 (it also recovers 1 Skill Point), Skill 30, Ultimate 5.',
      'The Talent Shield goes to every ally after his Basic ATK (either kind), Skill and Ultimate, lasts 2 turns, and replaces the Shield he gave before.',
      'The game only allows one Trailblazer per team; the sim does not stop you from picking two.',
      'Confirmed by lee 2026-12-18: the Skill\'s 50% DMG Reduction and the Taunt last 1 turn (through the end of his next turn); being hit gives 1 Magma Will per enemy attack, even when it hits him several times.',
      'Confirmed by lee 2026-12-19: Taunt from the Skill is a debuff rolled against each enemy\'s Effect RES (100% base chance) and lasts for 1 of that enemy\'s turns.',
      'Confirmed by lee 2026-12-19: E1\'s extra DEF-based DMG is added to the main target\'s hit only.',
      'Confirmed by lee 2026-12-19: A6: the 5 Energy comes at the start of his turn (boosted by Energy Regeneration Rate); the ATK +15% stays until his action ends.',
      'Confirmed by lee 2026-12-19: Default policy: Enhanced Basic ATK whenever it is ready, Skill when the team has 4 or more Skill Points, otherwise Basic ATK. Ultimate as soon as it is ready.',
    ],
  },
  baseStats: { hp: 1241.856, atk: 601.524, def: 606.375, spd: 95 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Ice-Breaking Light',
      text: 'Deals Fire DMG equal to 100% of the Trailblazer\'s ATK to one designated enemy and gains 1 stack of "Magma Will."',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, flat: e1Flat(a, 0.25) });
        gainMagma(a, 1);
      },
    },
    enhancedBasic: {
      name: 'Ice-Breaking Light (Enhanced)',
      text:
        'Consumes 4 stacks of "Magma Will" to enhance Basic ATK, dealing Fire DMG equal to 135% of the Trailblazer\'s ATK to one designated enemy ' +
        'and Fire DMG equal to 54% of the Trailblazer\'s ATK to enemies adjacent to it.',
      tags: ['basic'],
      target: 'blast',
      sp: 1,
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: {
        dmg: table([0.9, 0.99, 1.08, 1.17, 1.26, 1.35, 1.4625, 1.575, 1.6875, 1.8]),
        adj: table([0.36, 0.396, 0.432, 0.468, 0.504, 0.54, 0.585, 0.63, 0.675, 0.72]),
      },
      canUse: (ctx) => enhancedReady(ctx.self),
      run(a) {
        if (a.self.data[FREE]) a.self.data[FREE] = 0;
        else setMagma(a, magmaWill(a.self) - 4);
        // 2 hits on the main target (wiki). Adjacent enemies are hit once, by the second one (lee 2026-12-22).
        splitHits([
          { target: a.target, multiplier: a.param('enhancedBasic', 'dmg'), toughness: 20, split: [0.5, 0.5], opts: { flat: e1Flat(a, 0.5) } },
          ...a.api.adjacent(a.target).map((target) => ({ target, multiplier: a.param('enhancedBasic', 'adj'), toughness: 10, split: [0, 1] })),
        ], a.hit);
        if (a.traces.a4) a.api.heal(a.self, a.self, 0.05 * a.api.maxHp(a.self), `${NAME} Unwavering Gallantry`);
        e6Stack(a);
      },
    },
    skill: {
      name: 'Ever-Burning Amber',
      text:
        'Increases the Trailblazer\'s DMG Reduction by 50% and gains 1 stack of Magma Will, with a 100% base chance to Taunt all enemies for 1 turn.',
      tags: [],
      target: 'self',
      energy: 30,
      params: {
        dr: table([0.4, 0.41, 0.42, 0.43, 0.44, 0.45, 0.4625, 0.475, 0.4875, 0.5, 0.51, 0.52, 0.53, 0.54, 0.55]),
        chance: flat(1),
        turns: flat(1),
      },
      run(a) {
        a.api.addBuff(a.self, { id: SKILL_DR, name: 'Ever-Burning Amber', kind: 'buff', duration: 1, modifiers: [{ stat: 'dmgReduction', value: a.param('skill', 'dr') }] }, { source: a.self });
        gainMagma(a, 1);
        const taunt: BuffDef = { id: TAUNT, name: 'Taunted (Trailblazer)', kind: 'debuff', duration: a.param('skill', 'turns'), flags: ['taunt'] };
        for (const e of a.api.enemies(a.self)) applyDebuff(a, e, taunt, a.param('skill', 'chance'));
        if (a.traces.a2) {
          const def: BuffDef = { id: A2, name: 'The Strong Defend the Weak', kind: 'buff', duration: 1, modifiers: [{ stat: 'dmgReduction', value: 0.15 }] };
          for (const u of a.api.allies(a.self)) a.api.addBuff(u, def, { source: a.self });
        }
      },
    },
    ult: {
      name: 'War-Flaming Lance',
      text:
        'Deals Fire DMG equal to 100% of the Trailblazer\'s ATK plus 150% of the Trailblazer\'s DEF to all enemies. ' +
        'The next Basic ATK will be automatically enhanced and does not cost Magma Will.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { atk: skill(1.0), def: skill(1.5) },
      run(a) {
        const defPart = a.param('ult', 'def') * a.api.total(a.self, 'def');
        for (const e of a.api.enemies(a.self)) a.hit(e, a.param('ult', 'atk'), { toughness: 20, flat: defPart });
        a.self.data[FREE] = 1;
        e6Stack(a);
      },
    },
    talent: {
      name: 'Treasure of the Architects',
      text:
        'Each time the Trailblazer is hit, they gain 1 stack of "Magma Will" for a max of 8 stacks. When "Magma Will" has no fewer than 4 stacks, ' +
        'the Trailblazer\'s Basic ATK becomes enhanced. When the Trailblazer uses Basic ATK, Skill, or Ultimate, apply a Shield to all allies that absorbs DMG ' +
        'equal to 6% of the Trailblazer\'s DEF plus 80. The Shield lasts for 2 turns.',
      tags: [],
      target: 'allAllies',
      params: {
        def: table([0.04, 0.0425, 0.045, 0.0475, 0.05, 0.052, 0.054, 0.056, 0.058, 0.06, 0.062, 0.064, 0.066, 0.068, 0.07]),
        flat: table([20, 32, 41, 50, 56, 62, 66.5, 71, 75.5, 80, 84.5, 89, 93.5, 98, 102.5]),
        turns: flat(2),
        maxStacks: flat(8),
      },
    },
    technique: {
      name: 'Call of the Guardian',
      text: 'At the start of the next battle, gains a Shield that absorbs DMG equal to 30% of the Trailblazer\'s DEF plus 384 for 1 turn.',
      tags: [],
      target: 'self',
      params: { def: flat(0.3), flat: flat(384), turns: flat(1) },
    },
  },

  traces: {
    minor: { defPct: 0.35, atkPct: 0.18, hpPct: 0.1 },
    a2: { name: 'The Strong Defend the Weak', text: 'After using the Skill, the DMG taken by all allies decreases by 15% for 1 turn.' },
    a4: { name: 'Unwavering Gallantry', text: 'Using Enhanced Basic ATK restores the Trailblazer\'s HP by 5% of their Max HP.' },
    a6: {
      name: 'Action Beats Overthinking',
      text: 'When the Trailblazer is protected by a Shield at the beginning of the turn, increases their ATK by 15% and regenerates 5 Energy until the action is over.',
    },
  },

  eidolons: {
    1: {
      name: 'Earth-Shaking Resonance',
      text: 'Basic ATK additionally deals Fire DMG equal to 25% of the Trailblazer\'s DEF; Enhanced Basic ATK additionally deals Fire DMG equal to 50% of the Trailblazer\'s DEF.',
    },
    2: { name: 'Time-Defying Tenacity', text: 'The Talent Shield blocks extra DMG equal to 2% of the Trailblazer\'s DEF plus 27.' },
    3: { name: 'Trail-Blazing Blueprint', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'Nation-Building Oath', text: 'At the start of the battle, immediately gains 4 stacks of Magma Will.' },
    5: { name: 'Spirit-Warming Flame', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: { name: 'City-Forging Bulwarks', text: 'After the Trailblazer uses Enhanced Basic ATK or Ultimate, their DEF increases by 10%. Stacks up to 3 times.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 4) gainMagma(ctx, 4);
      if (ctx.techniqueUsed) {
        const amount = shieldValue(ctx, ctx.param('technique', 'def'), ctx.param('technique', 'flat'));
        api.addBuff(self, { id: 'tb-preservation.technique', name: 'Call of the Guardian', kind: 'buff', duration: ctx.param('technique', 'turns'), flags: ['shield'] }, { source: self, data: { shield: amount } });
      }
    });

    // Talent: 1 Magma Will each time an enemy attack hits him.
    ctx.on('attacked', ({ attacker, target }) => {
      if (target.id === self.id && attacker.side !== self.side) gainMagma(ctx, 1);
    });

    // Talent: team Shield after his Basic ATK (either kind), Skill or Ultimate.
    ctx.on('afterAction', ({ unit, slot }) => {
      if (unit.id !== self.id || !slot || !['basic', 'enhancedBasic', 'skill', 'ult'].includes(slot)) return;
      teamShield(ctx);
    });

    // A6: Shielded at the start of his turn -> ATK +15% until that action ends, and 5 Energy.
    if (ctx.traces.a6) {
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id !== self.id || !self.buffs.some((b) => b.def.flags?.includes('shield'))) return;
        api.addBuff(self, { id: A6, name: 'Action Beats Overthinking', kind: 'buff', dispellable: false, modifiers: [{ stat: 'atkPct', value: 0.15 }] }, { source: self });
        api.gainEnergy(self, 5);
      });
      ctx.on('afterAction', ({ unit, kind }) => {
        if (unit.id === self.id && kind === 'turn') api.removeBuff(self, A6);
      });
    }
  },

  policy: {
    chooseAction(ctx) {
      // No target for the Enhanced Basic ATK: the engine's Blast rule picks the centre.
      if (enhancedReady(ctx.self)) return { slot: 'enhancedBasic' };
      if (ctx.api.sp >= 4) return { slot: 'skill' };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: () => true,
  },
};
