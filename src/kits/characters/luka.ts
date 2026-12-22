/**
 * Luka — 4★ Nihility, Physical. Archetype: Bleed (character DoT) and Bleed detonation. 1.2.
 *
 * Shows: a character Bleed (a DoT worth a % of the ENEMY's Max HP, capped at a % of Luka's ATK:
 * BuffDef.dot.maxHpPct), a resource kept as stacks that unlocks an Enhanced Basic ATK
 * ("Fighting Will", 2 stacks per Enhanced Basic), random extra hits (A6, rolled with the seeded
 * RNG), and DoT detonation (api.detonateDots with a filter: only Bleeds go off).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, BuffInstance, CharacterKit, KitContext, UnitState } from '../../core/types';
import { hasStatus } from '../helpers';
import { applyDebuff, autoTargetEnemy, openingHit, randomEnemy, rolls } from '../runtime';

const FW = 'luka.fightingWill';
const BLEED = 'luka.bleed';

/** Luka's Bleed: 24% of the enemy's Max HP per turn, never more than 338% of Luka's ATK. */
function bleedDef(ctx: KitContext): BuffDef {
  return {
    id: BLEED,
    name: 'Bleed (Luka)',
    kind: 'debuff',
    duration: ctx.param('skill', 'turns'),
    tick: 'holderTurnStart',
    flags: ['dot', 'bleed'],
    dot: { element: 'physical', multiplier: ctx.param('skill', 'cap'), scaling: 'atk', maxHpPct: ctx.param('skill', 'hpPct') },
  };
}

const fwStacks = (self: UnitState) => self.buffs.find((b) => b.def.id === FW)?.stacks ?? 0;
const isBleed = (b: BuffInstance) => b.def.id === 'break.bleed' || !!b.def.flags?.includes('bleed');

/** Gain Fighting Will (max 4). A4 Energy and the E4 ATK stack count each stack actually gained. */
function gainFightingWill(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  const before = fwStacks(self);
  const gained = Math.min(4, before + n) - before;
  if (gained <= 0) return;
  api.addBuff(self, { id: FW, name: 'Fighting Will', kind: 'neutral', maxStacks: 4, dispellable: false }, { source: self, stacks: gained });
  if (ctx.traces.a4) api.gainEnergy(self, 3 * gained);
  if (ctx.eidolon >= 4) {
    api.addBuff(
      self,
      { id: 'luka.e4', name: 'Never Turning Back', kind: 'buff', maxStacks: 4, dispellable: false, modifiers: [{ stat: 'atkPct', value: 0.05 }] },
      { source: self, stacks: gained },
    );
  }
}

function spendFightingWill(ctx: KitContext, n: number): void {
  const inst = ctx.api.getBuff(ctx.self, FW);
  if (!inst) return;
  if (inst.stacks > n) inst.stacks -= n;
  else ctx.api.removeBuff(ctx.self, FW);
}

export const luka: CharacterKit = {
  id: 'luka',
  name: 'Luka',
  rarity: 4,
  path: 'nihility',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.2',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1111', 'https://honkai-star-rail.fandom.com/wiki/Luka'],
    notes: [
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework ("enhanced") version and no EX Eidolon, same numbers in both.',
      'Enhanced Basic Toughness 20 (lee 2026-12-17): the 3 Direct Punches share 10 (10/3 each), Rising Uppercut deals 10.',
      'Base-chance effects (Bleed, Ultimate vulnerability) are rolled against Effect Hit Rate and Effect RES with the seeded RNG; the A6 extra punch is a fixed 50% chance, also rolled.',
      'Confirmed by lee 2026-12-17: Fighting Will "obtained" (A4 Energy, E4 ATK) only counts stacks actually gained: at 4/4 a new stack gives nothing.',
      'Confirmed by lee 2026-12-17: The Enhanced Basic ATK (Sky-Shatter Fist) does not give Fighting Will: the Talent names only "Direct Punch" and the Skill.',
      'Confirmed by lee 2026-12-17: A6 extra punches deal damage only, no Toughness.',
      'Confirmed by lee 2026-12-17: Rising Uppercut detonates every Bleed on the target (Luka\'s, the Physical Break Bleed and other allies\' Bleeds) at 85%. E6 adds ONE more detonation of 8% x the number of Direct Punch hits, A6 extra punches included.',
      'Confirmed by lee 2026-12-19: Bleed is worth 24% of the enemy\'s Max HP capped at 338% of Luka\'s ATK (the cap is reached against almost every real enemy). Same % against Elites and Bosses (the text has no lower % for them).',
      'Confirmed by lee 2026-12-19: E1 checks the target for Bleed before the action (lee\'s rule for "hits a debuffed enemy").',
      'Confirmed by lee 2026-12-19: Default policy: Skill if the target has no Bleed from Luka and there is a Skill Point, else Enhanced Basic with 2+ Fighting Will, else Skill if there is a Skill Point, else Basic. Ultimate whenever it is ready.',
    ],
  },
  baseStats: { hp: 917.28, atk: 582.12, def: 485.1, spd: 103 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },

  abilities: {
    basic: {
      name: 'Direct Punch',
      text: 'Deals Physical DMG equal to 100% of Luka\'s ATK to one enemy. Gives 1 Fighting Will.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        gainFightingWill(a, a.param('talent', 'gain'));
      },
    },
    enhancedBasic: {
      name: 'Sky-Shatter Fist',
      text:
        'Needs 2 Fighting Will. "Direct Punch": 3 hits of Physical DMG equal to 20% of Luka\'s ATK each, then "Rising Uppercut": 80% of his ATK. ' +
        'If Rising Uppercut hits a Bleeding enemy, its Bleeds deal 85% of their DMG at once (Talent).',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 20 },
      params: { punch: basic(0.2), uppercut: basic(0.8) },
      canUse: (ctx) => fwStacks(ctx.self) >= 2,
      run(a) {
        const { api, self } = a;
        spendFightingWill(a, 2);
        let punches = 0;
        for (let i = 0; i < 3; i++) {
          if (!a.target.alive) break;
          a.hit(a.target, a.param('enhancedBasic', 'punch'), { toughness: 10 / 3, label: 'Luka Direct Punch' });
          punches++;
          // A6: each of the 3 punches has a 50% fixed chance of 1 extra punch (extras do not roll again).
          if (a.traces.a6 && a.target.alive && rolls(a, 0.5)) {
            a.hit(a.target, a.param('enhancedBasic', 'punch'), { label: 'Luka Direct Punch (extra)' });
            punches++;
          }
        }
        if (!a.target.alive) return;
        a.hit(a.target, a.param('enhancedBasic', 'uppercut'), { toughness: 10, label: 'Luka Rising Uppercut' });
        if (!a.target.alive || !hasStatus(a.target, 'bleed')) return;
        api.detonateDots(a.target, a.param('talent', 'detonate'), { by: self, label: 'Luka Rising Uppercut', filter: isBleed });
        if (a.eidolon >= 6) api.detonateDots(a.target, 0.08 * punches, { by: self, label: 'Luka E6', filter: isBleed });
      },
    },
    skill: {
      name: 'Lacerating Fist',
      text:
        'Deals Physical DMG equal to 120% of Luka\'s ATK to one enemy, with a 100% base chance to inflict Bleed for 3 turns: ' +
        'at the start of each of its turns the enemy takes Physical DoT equal to 24% of its Max HP, up to 338% of Luka\'s ATK. Gives 1 Fighting Will.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: {
        dmg: skill(1.2),
        chance: flat(1),
        hpPct: flat(0.24),
        cap: table([1.3, 1.43, 1.56, 1.69, 1.82, 2.015, 2.275, 2.6, 2.99, 3.38, 3.549, 3.718, 3.887, 4.056, 4.225]),
        turns: flat(3),
      },
      run(a) {
        if (a.traces.a2) a.api.dispel(a.target, 'buff', 1);
        const physWeak = a.target.weaknesses.includes('physical');
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        applyDebuff(a, a.target, bleedDef(a), a.param('skill', 'chance'));
        if (a.eidolon >= 2 && physWeak) gainFightingWill(a, 1);
        gainFightingWill(a, a.param('talent', 'gain'));
      },
    },
    ult: {
      name: 'Coup de Grâce',
      text:
        'Gains 2 Fighting Will, with a 100% base chance to make one enemy take 20% more DMG for 3 turns. ' +
        'Then deals Physical DMG equal to 330% of Luka\'s ATK to it.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: { dmg: ult(3.3), chance: flat(1), vuln: ult(0.2), turns: flat(3), gain: flat(2) },
      run(a) {
        gainFightingWill(a, a.param('ult', 'gain'));
        applyDebuff(
          a,
          a.target,
          {
            id: 'luka.ultVuln', name: 'Coup de Grâce', kind: 'debuff', duration: a.param('ult', 'turns'),
            modifiers: [{ stat: 'vulnerability', value: a.param('ult', 'vuln') }],
          },
          a.param('ult', 'chance'),
        );
        a.hit(a.target, a.param('ult', 'dmg'), { toughness: 30 });
      },
    },
    talent: {
      name: 'Flying Sparks',
      text:
        'After his Basic ATK "Direct Punch" or Skill, Luka gains 1 Fighting Will (max 4). With 2 or more, his Basic ATK becomes "Sky-Shatter Fist". ' +
        'Its "Rising Uppercut" makes the Bleeds on a Bleeding enemy deal 85% of their DMG at once. Luka starts the battle with 1 Fighting Will.',
      tags: [],
      target: 'none',
      params: {
        gain: flat(1),
        detonate: table([0.68, 0.697, 0.714, 0.731, 0.748, 0.765, 0.78625, 0.8075, 0.82875, 0.85, 0.867, 0.884, 0.901, 0.918, 0.935]),
      },
    },
    technique: {
      name: 'Anticipator',
      text: 'At the start of battle, deals Physical DMG equal to 50% of Luka\'s ATK to a random enemy with a 100% base chance to inflict his Skill\'s Bleed, and Luka gains 1 more Fighting Will.',
      tags: ['technique'],
      target: 'singleEnemy',
      params: { dmg: flat(0.5), chance: flat(1) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { atkPct: 0.28, effectHitRate: 0.18, defPct: 0.125 },
    a2: { name: 'Kinetic Overload', text: 'Using his Skill dispels 1 buff from the enemy.' },
    a4: { name: 'Cycle Braking', text: 'Each Fighting Will stack gained regenerates 3 Energy.' },
    a6: { name: 'Crush Fighting Will', text: 'Each "Direct Punch" hit of the Enhanced Basic ATK has a 50% fixed chance of 1 extra hit (extra hits cannot repeat).' },
  },

  eidolons: {
    1: { name: 'Fighting Endlessly', text: 'When Luka takes action against a Bleeding enemy, his DMG +15% for 2 turns.' },
    2: { name: 'The Enemy is Weak, I am Strong', text: 'If the Skill hits an enemy with Physical Weakness, gain 1 more Fighting Will.' },
    3: { name: 'Born for the Ring', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'Never Turning Back', text: 'Each Fighting Will stack gained: ATK +5%, up to 4 times.' },
    5: { name: 'The Spirit of Wildfire', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: {
      name: 'A Champion\'s Applause',
      text: 'When Rising Uppercut hits a Bleeding enemy, its Bleeds also deal 8% of their DMG once for every "Direct Punch" hit of this Enhanced Basic ATK.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      gainFightingWill(ctx, 1);
      if (!ctx.techniqueUsed) return;
      openingHit(ctx);
      const t = randomEnemy(ctx);
      if (t) {
        api.dealDamage({ source: self, target: t, label: 'Luka Anticipator', tags: ['technique'], element: 'physical', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
        applyDebuff(ctx, t, bleedDef(ctx), ctx.param('technique', 'chance'));
      }
      gainFightingWill(ctx, 1);
    });

    // E1: checked before the action, on the main target.
    if (ctx.eidolon >= 1) {
      ctx.on('beforeAction', ({ unit, targets }) => {
        if (unit.id !== self.id || !targets[0] || targets[0].side === self.side) return;
        if (!hasStatus(targets[0], 'bleed')) return;
        api.addBuff(self, { id: 'luka.e1', name: 'Fighting Endlessly', kind: 'buff', duration: 2, modifiers: [{ stat: 'dmgBoost', value: 0.15 }] }, { source: self });
      });
    }
  },

  policy: {
    chooseAction(ctx) {
      const { api, self } = ctx;
      const target = autoTargetEnemy(ctx);
      const hasMyBleed = !!target?.buffs.some((b) => b.def.id === BLEED);
      if (!hasMyBleed && api.sp > 0) return { slot: 'skill', target };
      if (fwStacks(self) >= 2) return { slot: 'enhancedBasic', target };
      if (api.sp > 0) return { slot: 'skill', target };
      return { slot: 'basic', target };
    },
    wantsUlt: () => true,
  },
};
