/**
 * Rappa as reworked in the 5.0 BETA — 5★ Erudition, Imaginary. The live kit is in rappa.ts; the "Beta changes" checkbox in the
 * team slot switches between them (BETA_KITS in src/kits/index.ts).
 *
 * New: up to 20 Charge, each one worth 100% Break DMG, and every Charge she gains also raises her Break Effect. During Finality Chorus she is in the state
 * Finality: Contra-Break: the Enhanced Basic ATK deals Contra-Break DMG and the Talent's Break DMG becomes Contra-Break DMG.
 *
 * Shows (docs/kit-format.md 3zh):
 *  - Contra-Break DMG against enemies without the right Weakness: the DMG counts the full Toughness Reduction, the bar loses half (`offWeakness`).
 *  - A counter whose gains count even when it is full (`addCharge`).
 *  - "Contra-Toughness triggers Contra-Break" as an event (`contraBreak`).
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { CharacterKit, DamageResult, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { dealContraBreak, finalityState, FINALITY_TRACE, setFinalityState, SUPER_BREAK_GUESSES, SUPER_BREAK_NOTE } from '../finality';
import { superBreakToughness } from '../helpers';
import { autoTargetEnemy } from '../runtime';

const NAME = 'Rappa';
const SEALFORM = 'rappa-rework.sealform';
const INK = 'rappa-rework.chromaInk';
const CHARGE = 'rappa-rework.charge';
export const GAUGE = 'rappa-rework.enduranceGauge';
export const WITHERED_LEAF = 'rappa-rework.witheredLeaf';

/**
 * To check in the game (lee 2026-12-25): how much of her Enhanced Basic ATK's Contra-Break DMG enemies without Imaginary Weakness take. 1 = all of it,
 * 0.5 = half, like Super Break DMG. The Talent and the Technique always count in full.
 */
const OFF_WEAKNESS_CONTRA_BREAK = 1;

/** Hit splits (wiki): Basic ATK 50% + 50%, Skill 50% + 50% (Toughness split the same way). */
const SPLIT = [0.5, 0.5];

const inState = (u: UnitState): boolean => finalityState(u) === 'contraBreak';
export const inSealform = (self: UnitState): boolean => self.buffs.some((b) => b.def.id === SEALFORM);

/** Talent Charge points (a neutral buff on Rappa, so the UI shows it). */
export function rappaCharge(ctx: KitContext): number {
  return ctx.api.getBuff(ctx.self, CHARGE)?.stacks ?? 0;
}

/** "Chroma Ink" points left in Sealform. */
export function rappaInk(ctx: KitContext): number {
  return ctx.api.getBuff(ctx.self, INK)?.stacks ?? 0;
}

const maxCharge = (ctx: KitContext) => ctx.param('talent', 'max') + (ctx.eidolon >= 6 ? 5 : 0);

function setCounter(ctx: KitContext, id: string, name: string, n: number): void {
  const { api, self } = ctx;
  api.removeBuff(self, id);
  if (n > 0) api.addBuff(self, { id, name, kind: 'neutral', dispellable: false, maxStacks: 99 }, { source: self, stacks: n });
}

/** Every Charge she gains also gives a stack of Break Effect and Contra-Break DMG Boost for the rest of the battle, also when her Charge is full. */
function addCharge(ctx: KitContext, n: number): void {
  ctx.api.addBuff(ctx.self, {
    id: GAUGE, name: 'Endurance Gauge', kind: 'buff', dispellable: false, maxStacks: ctx.param('talent', 'gaugeStacks'),
    modifiers: [{ stat: 'breakEffect', value: ctx.param('talent', 'be') }, { stat: 'contraBreakBoost', value: ctx.param('talent', 'boost') }],
  }, { source: ctx.self, stacks: n });
  setCounter(ctx, CHARGE, 'Charge (Endurance Gauge)', Math.min(maxCharge(ctx), rappaCharge(ctx) + n));
}

/** Enter Sealform: Weakness Break Efficiency +50%, Break Effect +X% (E1: DEF ignore 20%), 3 Chroma Ink. */
function enterSealform(ctx: KitContext): void {
  const { api, self } = ctx;
  const modifiers: StatModifier[] = [
    { stat: 'breakEfficiency', value: ctx.param('ult', 'breakEff') },
    { stat: 'breakEffect', value: ctx.param('ult', 'be') },
  ];
  if (ctx.eidolon >= 1) modifiers.push({ stat: 'defIgnore', value: 0.2 });
  api.addBuff(self, { id: SEALFORM, name: 'Sealform', kind: 'buff', dispellable: false, modifiers }, { source: self });
  setCounter(ctx, INK, 'Chroma Ink', ctx.param('ult', 'ink'));
}

/** Leave Sealform (Chroma Ink at 0). E1: regenerates 20 Energy. */
function exitSealform(ctx: KitContext): void {
  const { api, self } = ctx;
  if (!inSealform(self)) return;
  api.removeBuff(self, SEALFORM);
  setCounter(ctx, INK, 'Chroma Ink', 0);
  if (ctx.eidolon >= 1) api.gainEnergy(self, 20);
}

/**
 * The Talent's extra hit on the 3rd hit of the Enhanced Basic ATK: Break DMG (100% + 100% per Charge of her
 * Imaginary Break DMG) to all enemies, reducing (2 + 1 per Charge) Toughness regardless of Weakness Type. The engine upgrades it in Finality: Contra-Break.
 * Spends all Charge first, so Breaks caused by this hit already count toward the next one.
 */
function talentBreak(ctx: KitContext): void {
  const { api, self } = ctx;
  const charge = rappaCharge(ctx);
  setCounter(ctx, CHARGE, 'Charge (Endurance Gauge)', 0);
  const mult = ctx.param('talent', 'dmg') + ctx.param('talent', 'perCharge') * charge;
  const toughness = ctx.param('talent', 'toughness') + ctx.param('talent', 'toughPerCharge') * charge;
  for (const e of api.enemies(self)) {
    if (!e.alive) continue;
    api.dealDamage({
      source: self, target: e, label: `${NAME} Ninja Tech: Endurance Gauge`, slot: 'talent', tags: ['break'], element: 'imaginary',
      scaling: 'atk', multiplier: mult, toughness, ignoreWeakness: true, reduceToughness: true,
    });
  }
}

/** Sealform: Enhanced Basic ATK. Outside it: Skill when there is a Skill Point, else Basic ATK. */
const rappaPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const target = autoTargetEnemy(ctx);
    if (inSealform(ctx.self)) return { slot: 'enhancedBasic', target };
    if (ctx.api.sp > 0) return { slot: 'skill', target };
    return { slot: 'basic', target };
  },
  // Sealform is worth much more in Finality: Contra-Break, so with a Finality Leader in the team it waits for Finality Chorus (8 to 20% more DMG next to the Trailblazer in tests).
  wantsUlt: (ctx) => !inSealform(ctx.self) && (!ctx.api.finalityLeader || inState(ctx.self)),
};

export const rappaRework: CharacterKit = {
  id: 'rappa',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'ninjutsu-inscription-dazzling-evilbreaker',
  path: 'erudition',
  element: 'imaginary',
  meta: {
    gameVersion: '5.0 beta (4.8.51)',
    releasedIn: '2.6',
    status: 'beta',
    sources: ['https://hsr.nanoka.cc/character/1317', 'https://static.nanoka.cc/hsr/4.8.51/en/character/1317.json'],
    guesses: [...SUPER_BREAK_GUESSES],
    notes: [
      SUPER_BREAK_NOTE,
      'Without Imaginary Weakness the Talent and the Technique still count in full, for DMG and Toughness. Her normal Basic ATK and Skill reduce no Toughness there.',
      'BETA: the 5.0 rework ("enhanced" kit on nanoka, build 4.8.51 of 2026-12-25). Everything the rework does not change follows the live kit and its confirmed rules.',
      'Confirmed by lee 2026-12-25: with E6 she has up to 25 Charge, and Charge above the maximum still gives the Break Effect.',
      'Confirmed by lee 2026-12-25: Break DMG that is upgraded to Contra-Break DMG uses the Max Toughness formula.',
      'Confirmed by lee 2026-12-25: The Break Effect and Contra-Break DMG Boost of the Talent stay for the whole battle. The 5 Charge of E6 at the start of the battle and those of E2 count for them too.',
      'Confirmed by lee 2026-12-25: The 3 Charge of the first hit come before the hit, so all 3 hits have their Break Effect and the Talent\'s DMG of the same attack uses them.',
      'Confirmed by lee 2026-12-25: Enemies without Imaginary Weakness: the Contra-Break DMG of the Enhanced Basic ATK counts the full Toughness Reduction, only their bar loses 50% of it (also Contra-Toughness). To be checked with clips, the switch is OFF_WEAKNESS_CONTRA_BREAK.',
      'Confirmed by lee 2026-12-25: E2 (Toughness Reduction +50% on hits 1 and 2) also makes their Contra-Break DMG 50% higher, because it grows with the Toughness Reduction.',
      'Confirmed by lee 2026-12-25: The CRIT DMG +60% of "this ability" is only for the 3 hits of the Enhanced Basic ATK. The Talent\'s DMG has only the 60% of A4.',
      'Confirmed by lee 2026-12-25: A4: the 60% Super Break DMG also comes in Finality: Contra-Break (since 2026-12-26 as Contra-Break DMG). Without Imaginary Weakness it uses 50% of the Toughness Reduction of the 3 hits, but all of the Talent\'s.',
      'Confirmed by lee 2026-12-25: A2: a boss or elite enemy gives 3 Charge in total. Contra-Break from a full Contra-Toughness bar gives none.',
      'Confirmed by lee 2026-12-25: A6: the Contra-Break or Weakness Break that sets it off does not have the 10% itself. A new one starts the 2 turns again.',
      'Confirmed by lee 2026-12-25: Auto-play: like the live kit, but with a Finality Leader in the team she only uses her Ultimate during Finality Chorus. Without one, as soon as it is ready.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1086.624, atk: 717.948, def: 460.845, spd: 96 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },

  abilities: {
    basic: {
      name: 'Ninjutsu: Rise Above Tumbles',
      text: "Deals Imaginary DMG equal to 100% of Rappa's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      canUse: (ctx) => !inSealform(ctx.self),
      run(a) {
        for (const part of SPLIT) {
          if (!a.target.alive) break;
          a.hit(a.target, a.param('basic', 'dmg') * part, { toughness: 10 * part });
        }
      },
    },
    enhancedBasic: {
      name: 'Ningu: Demonbane Petalblade',
      text:
        "Hits 1 and 2 deal Imaginary DMG equal to 100% of Rappa's ATK to one designated enemy and 50% to adjacent targets; hit 3 deals 100% to all enemies. " +
        'Recovers no Skill Point. Enemies without Imaginary Weakness also take Toughness damage, at 50% of the normal amount. Uses 1 Chroma Ink. ' +
        'Finality: Contra-Break: CRIT DMG +60%, hits 1 and 2 deal 200% Imaginary Contra-Break DMG and 160% to adjacent targets, hit 3 deals 200% to all enemies.',
      tags: ['basic'],
      target: 'blast',
      energy: 20,
      sp: 0,
      toughness: { main: 25, adjacent: 15 },
      params: {
        dmg: table([0.6, 0.68, 0.76, 0.84, 0.92, 1, 1.08, 1.16, 1.24, 1.32]),
        adj: table([0.3, 0.34, 0.38, 0.42, 0.46, 0.5, 0.54, 0.58, 0.62, 0.66]),
        aoe: table([0.6, 0.68, 0.76, 0.84, 0.92, 1, 1.08, 1.16, 1.24, 1.32]),
        nonWeak: flat(0.5),
        contraBreak: table([1.5, 1.6, 1.7, 1.8, 1.9, 2, 2.1, 2.2, 2.3, 2.4]),
        contraBreakAdj: table([1.2, 1.28, 1.36, 1.44, 1.52, 1.6, 1.68, 1.76, 1.84, 1.92]),
        contraBreakAoe: table([1.5, 1.6, 1.7, 1.8, 1.9, 2, 2.1, 2.2, 2.3, 2.4]),
        critDmg: table([0.3, 0.36, 0.42, 0.48, 0.54, 0.6, 0.66, 0.72, 0.78, 0.84]),
      },
      canUse: (ctx) => inSealform(ctx.self),
      run(a) {
        const { api, self } = a;
        const main = a.target.side !== self.side ? a.target : autoTargetEnemy(a);
        if (!main) return;
        // Without Imaginary Weakness 50% of the Toughness Reduction still counts. It does not add up with another effect like it (Fugue's Foxian Prayer).
        const offWeakness: StatModifier = { stat: 'weaknessIgnoreToughness', value: Math.max(0, a.param('enhancedBasic', 'nonWeak') - api.getStat(self, 'weaknessIgnoreToughness')) };
        const contra = inState(self);
        const critDmg: StatModifier = { stat: 'critDmg', value: a.param('enhancedBasic', 'critDmg') };
        const strike = (t: UnitState, dmg: 'dmg' | 'adj' | 'aoe', contraDmg: 'contraBreak' | 'contraBreakAdj' | 'contraBreakAoe', toughness: number) => {
          if (!t.alive) return;
          if (!contra) a.hit(t, a.param('enhancedBasic', dmg), { toughness, extraModifiers: [offWeakness] });
          else dealContraBreak(a, t, a.param('enhancedBasic', contraDmg) * (t.weaknesses.includes('imaginary') ? 1 : OFF_WEAKNESS_CONTRA_BREAK), { label: `${NAME} Ningu: Demonbane Petalblade`, slot: 'enhancedBasic', toughness, extraModifiers: [offWeakness, critDmg] });
        };
        if (contra) addCharge(a, a.param('talent', 'firstHit'));
        // Hits 1 and 2: Blast. E2: +50% Toughness on the main target.
        const mainTough = 10 * (a.eidolon >= 2 ? 1.5 : 1);
        for (let i = 0; i < 2; i++) {
          const adjacent = main.alive ? api.adjacent(main) : [];
          strike(main, 'dmg', 'contraBreak', mainTough);
          for (const adj of adjacent) strike(adj, 'adj', 'contraBreakAdj', 5);
        }
        // Hit 3: all enemies, then the Talent's Break DMG (E6: +5 Charge after it).
        for (const e of api.enemies(self)) strike(e, 'aoe', 'contraBreakAoe', 5);
        talentBreak(a);
        if (a.eidolon >= 6) addCharge(a, 5);
        // Uses 1 Chroma Ink; at 0, Sealform ends.
        const ink = rappaInk(a) - 1;
        setCounter(a, INK, 'Chroma Ink', ink);
        if (ink <= 0) exitSealform(a);
      },
    },
    skill: {
      name: 'Ninja Strike: Rooted Resolute',
      text: "Deals Imaginary DMG equal to 120% of Rappa's ATK to all enemies.",
      tags: ['skill'],
      target: 'allEnemies',
      energy: 30,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(1.2) },
      canUse: (ctx) => !inSealform(ctx.self),
      run(a) {
        const { api, self } = a;
        for (const part of SPLIT) {
          for (const e of api.enemies(self)) {
            if (e.alive) a.hit(e, a.param('skill', 'dmg') * part, { toughness: 10 * part });
          }
        }
      },
    },
    ult: {
      name: 'Nindō Supreme: Aishiteru',
      text:
        'Enters Sealform, immediately gains 1 extra turn and 3 Chroma Ink, Weakness Break Efficiency +50% and Break Effect +30%. In Sealform the Basic ATK is enhanced and ' +
        'the Skill and Ultimate cannot be used; each Enhanced Basic ATK uses 1 Chroma Ink, and Sealform ends at 0.',
      tags: [],
      target: 'self',
      energy: 5,
      params: {
        breakEff: flat(0.5),
        be: table([0.1, 0.12, 0.14, 0.16, 0.18, 0.2, 0.225, 0.25, 0.275, 0.3, 0.32, 0.34, 0.36, 0.38, 0.4]),
        ink: flat(3),
      },
      canUse: (ctx) => !inSealform(ctx.self),
      run(a) {
        enterSealform(a);
        a.api.queueExtraTurn(a.self, { label: `${NAME} Nindō Supreme: Aishiteru (extra turn)`, front: true });
      },
    },
    talent: {
      name: 'Ninja Tech: Endurance Gauge',
      text:
        'Each time an enemy is Weakness Broken, gains 1 Charge (max 20). On the 3rd hit of the Enhanced Basic ATK, additionally deals Break DMG equal to 100% of her Imaginary Break DMG ' +
        'to all enemies, reducing 2 Toughness regardless of Weakness Type, and uses all Charge: each Charge adds 100% to the multiplier and 1 Toughness. Triggers the Imaginary Weakness Break effect. ' +
        'Every Charge she gains, also when it is full, gives Break Effect +4% and a 2% Contra-Break DMG Boost, up to 15 times. Finality: Contra-Break: the 1st hit of the Enhanced Basic ATK gives 3 Charge.',
      tags: ['break'],
      target: 'allEnemies',
      toughness: { main: 2, all: 2 },
      params: { max: flat(20), dmg: skill(1), toughness: flat(2), perCharge: skill(1), toughPerCharge: flat(1), be: skill(0.04), boost: skill(0.02), gaugeStacks: flat(15), firstHit: flat(3) },
    },
    technique: {
      name: 'Ninja Dash: By Leaps and Bounds',
      text:
        'Entering battle by attacking: every enemy takes 30 Toughness reduction regardless of Weakness Type and Break DMG equal to 200% of her Imaginary Break DMG, ' +
        'and each of them splashes 180% Break DMG on its adjacent enemies. Regenerates 10 Energy.',
      tags: ['break', 'technique'],
      target: 'allEnemies',
      toughness: { main: 30, all: 30 },
      params: { dmg: flat(2), adj: flat(1.8), energy: flat(10), toughness: flat(30) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { atkPct: 0.28, breakEffect: 0.133, spdFlat: 9 },
    a2: { name: 'Ninjutsu Inscription: Sky High', text: 'When the Weakness of an elite-level or higher enemy is broken, additionally gains 2 Charge and regenerates 10 Energy.' },
    a4: {
      name: 'Ninjutsu Inscription: Sea Echo',
      text: 'In Sealform, CRIT Rate +50% and CRIT DMG +60%, and after the Enhanced Basic ATK deals DMG to a Weakness Broken enemy, converts the Toughness reduction of that hit into 1 instance of 60% Super Break DMG.',
    },
    a6: {
      name: 'Ninjutsu Inscription: Withered Leaf',
      text: 'When an enemy is Weakness Broken or Contra-Toughness triggers Contra-Break on it, it takes 10% more Break DMG for 2 turns.',
    },
  },

  eidolons: {
    1: { name: 'Returned Is the Revenant With No Ferry Toll', text: "In Sealform, her DMG ignores 20% of the target's DEF. After Sealform ends, regenerates 20 Energy." },
    2: { name: 'Free Is the Mind Enlightened by Haikus', text: "The Enhanced Basic ATK's first 2 hits reduce 50% more Toughness on the main target. Entering Finality: Contra-Break gives 5 Charge." },
    3: { name: 'Many Are the Shrines That Repel No Hell', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'Lost Is the Nindō Devoured by Time', text: 'In Sealform, SPD of all allies +12%.' },
    5: { name: 'Steady Is The Ranger With Unerring Arrows', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: {
      name: 'Righteous Is the Wrath That Spares No Evil',
      text: 'At the start of battle, gains 5 Charge, and max Charge +5. After hit 3 of the Enhanced Basic ATK, gains 5 Charge.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    self.data[FINALITY_TRACE] = true;

    // Innate Trace. E2: 5 Charge with the state.
    ctx.on('finalityChorusStart', () => {
      if (!self.alive) return;
      setFinalityState(ctx, 'contraBreak');
      if (ctx.eidolon >= 2) addCharge(ctx, 5);
    });
    ctx.on('finalityChorusEnd', () => setFinalityState(ctx, undefined));

    // Which of her abilities is being used right now (for A4).
    let currentSlot: string | undefined;
    ctx.on('beforeAction', ({ unit, slot }) => {
      if (me(unit)) currentSlot = slot;
    });
    ctx.on('afterAction', ({ unit }) => {
      if (me(unit)) currentSlot = undefined;
    });

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 6) addCharge(ctx, 5);
      // "After entering combat via attacking enemies": only when Rappa starts the fight, like Ellen (lee 2026-12-23).
      if (!ctx.techniqueUsed || !api.startsFight(self)) return;
      // Every enemy takes 30 Toughness (any Weakness) + 200% Break DMG and splashes 180% Break DMG (no
      // Toughness) on each of its neighbours (lee 2026-12-20): in [A, B, C], B takes 200% + 180% + 180%.
      // Enemy by enemy in line order: its own hit, then its splashes.
      const foes = api.enemies(self);
      const neighbours = new Map(foes.map((e) => [e, api.adjacent(e)] as const));
      const label = `${NAME} Ninja Dash: By Leaps and Bounds`;
      for (const e of foes) {
        if (e.alive) {
          api.dealDamage({
            source: self, target: e, label, tags: ['break', 'technique'], element: 'imaginary',
            scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: ctx.param('technique', 'toughness'), ignoreWeakness: true, reduceToughness: true,
          });
        }
        for (const adj of neighbours.get(e) ?? []) {
          if (!adj.alive) continue;
          api.dealDamage({ source: self, target: adj, label, tags: ['break', 'technique'], element: 'imaginary', scaling: 'atk', multiplier: ctx.param('technique', 'adj') });
        }
      }
      api.gainEnergy(self, ctx.param('technique', 'energy'));
    });

    // A6: Break DMG taken +10% for 2 turns.
    const witheredLeaf = (target: UnitState) => {
      if (!ctx.traces.a6 || !target.alive) return;
      api.addBuff(target, {
        id: WITHERED_LEAF, name: 'Break DMG Vulnerability (Withered Leaf)', kind: 'debuff', dispellable: false, duration: 2,
        modifiers: [{ stat: 'vulnerability', value: 0.1, when: { tags: ['break', 'superBreak'] } }],
      }, { source: self });
    };
    ctx.on('contraBreak', ({ target }) => witheredLeaf(target));

    // Talent: +1 Charge per Weakness Break. A2: +2 more and 10 Energy for elite / boss enemies.
    ctx.on('weaknessBreak', ({ target }) => {
      if (target.side === self.side) return;
      addCharge(ctx, 1);
      if (ctx.traces.a2 && (target.rank === 'elite' || target.rank === 'boss')) {
        addCharge(ctx, 2);
        api.gainEnergy(self, 10);
      }
      witheredLeaf(target);
    });

    // E4: SPD +12% for all allies while she is in Sealform.
    if (ctx.eidolon >= 4) {
      api.addAura(self, 'rappa-rework.e4', (u) => u.side === self.side && (u.kind === 'character' || u.kind === 'memosprite'), [{ stat: 'spdPct', value: () => (inSealform(self) ? 0.12 : 0) }]);
    }

    // A4 Sea Echo: CRIT in Sealform, for Contra-Break DMG.
    if (ctx.traces.a4) {
      api.addAura(self, 'rappa-rework.a4', me, [
        { stat: 'critRate', value: () => (inSealform(self) ? 0.5 : 0) },
        { stat: 'critDmg', value: () => (inSealform(self) ? 0.6 : 0) },
      ]);
    }
    // A4 Sea Echo: each Enhanced Basic ATK hit (and the Talent hit) on an already Broken enemy -> 60% Super Break.
    if (ctx.traces.a4) {
      ctx.on('afterHit', ({ result }: { result: DamageResult }) => {
        const { source, target, tags } = result.request;
        if (!me(source) || currentSlot !== 'enhancedBasic' || !inSealform(self) || target.side === self.side) return;
        if (tags.some((t) => t === 'dot' || t === 'superBreak' || t === 'technique')) return;
        if (!target.alive || superBreakToughness(api, result) <= 0) return;
        api.dealDamage({
          source: self, target, label: `${NAME} Sea Echo Super Break`, tags: ['superBreak'], element: 'imaginary',
          scaling: 'atk', multiplier: 0.6, toughness: result.toughnessDealt,
        });
      });
    }
  },

  policy: rappaPolicy,
};
