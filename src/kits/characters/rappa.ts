/**
 * Rappa — 5★ Erudition, Imaginary. Archetype: Break DPS who enters "Sealform" with her Ultimate and
 * clears the field with a 3-hit Enhanced Basic ATK that breaks Toughness of ANY Weakness Type. 2.6.
 * No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (2.6 engine additions):
 *  - An extra turn that cuts the line: the Ultimate's extra turn plays right after the Ultimate, in front
 *    of everything else waiting (api.queueExtraTurn opts.front).
 *  - "Break DMG ... that can ignore Weakness Type to reduce X Toughness" (Talent, Technique): a Break DMG
 *    hit that also reduces Toughness (DamageRequest.reduceToughness).
 *  - Toughness damage against enemies WITHOUT the right Weakness at a reduced rate (Enhanced Basic ATK:
 *    50% of the normal amount, with ignoreWeakness).
 *  - A per-hit Super Break conversion (A4 Sea Echo): every hit of the Enhanced Basic ATK and the Talent hit
 *    on an already Broken enemy deals its own 60% Super Break.
 *  - A Charge counter fed by EVERY Weakness Break in the fight (any ally, any enemy), spent all at once.
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, DamageResult, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { superBreakToughness } from '../helpers';
import { autoTargetEnemy, totalWithoutConversions } from '../runtime';

const NAME = 'Rappa';
const SEALFORM = 'rappa.sealform';
const INK = 'rappa.chromaInk';
const CHARGE = 'rappa.charge';
const WITHERED_LEAF = 'rappa.witheredLeaf';

/** Hit splits (wiki): Basic ATK 50% + 50%, Skill 50% + 50% (Toughness split the same way). */
const SPLIT = [0.5, 0.5];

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

function addCharge(ctx: KitContext, n: number): void {
  setCounter(ctx, CHARGE, 'Charge (Endurance Gauge)', Math.min(maxCharge(ctx), rappaCharge(ctx) + n));
}

/** Enter Sealform: Weakness Break Efficiency +50%, Break Effect +X% (E1: DEF ignore 15%), 3 Chroma Ink. */
function enterSealform(ctx: KitContext): void {
  const { api, self } = ctx;
  const modifiers: StatModifier[] = [
    { stat: 'breakEfficiency', value: ctx.param('ult', 'breakEff') },
    { stat: 'breakEffect', value: ctx.param('ult', 'be') },
  ];
  if (ctx.eidolon >= 1) modifiers.push({ stat: 'defIgnore', value: 0.15 });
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
 * The Talent's extra hit on the 3rd hit of the Enhanced Basic ATK: Break DMG (60% + 50% per Charge of her
 * Imaginary Break DMG) to all enemies, reducing (2 + 1 per Charge) Toughness regardless of Weakness Type.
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
  wantsUlt: (ctx) => !inSealform(ctx.self),
};

export const rappa: CharacterKit = {
  id: 'rappa',
  name: 'Rappa',
  rarity: 5,
  signatureLightCone: 'ninjutsu-inscription-dazzling-evilbreaker',
  path: 'erudition',
  element: 'imaginary',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.6',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1317',
      'https://static.nanoka.cc/hsr/4.7/en/character/1317.json',
      'https://honkai-star-rail.fandom.com/wiki/Nindō_Supreme:_Aishiteru',
      'https://honkai-star-rail.fandom.com/wiki/Ningu:_Demonbane_Petalblade',
      'https://honkai-star-rail.fandom.com/wiki/Ninjutsu_Inscription:_Sea_Echo',
      'https://honkai-star-rail.fandom.com/wiki/Ninjutsu_Inscription:_Withered_Leaf',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Toughness (nanoka show_stance_list / 3): Basic ATK 10, Skill 10 to all enemies, Ultimate 0. Enhanced Basic ATK: hits 1 and 2 deal 10 to the main target and 5 to adjacent targets, hit 3 deals 5 to all enemies (25 main / 15 adjacent in total).',
      'Energy (nanoka + wiki): Basic ATK 20, Skill 30, Ultimate 5; Enhanced Basic ATK 5 + 5 + 10 = 20. Max Energy 140. The Enhanced Basic ATK recovers no Skill Point.',
      'Wiki hit splits: Basic ATK 50% + 50%, Skill 50% + 50%.',
      'Wiki: the Ultimate\'s extra turn plays right after the Ultimate, even ahead of other actions already in the queue; Ultimates pressed during that extra turn join the back of the queue. The extra turn does not tick her status effects down (extra turns are never real turns here).',
      'Wiki: A4 Sea Echo deals one Super Break per hit: each of the 3 Enhanced Basic ATK hits and the Talent hit on a Broken enemy deals its own 60% Super Break DMG, from the Toughness that hit would have reduced.',
      'Wiki: A6 Withered Leaf cannot be dispelled. ATK that comes from another character\'s stats (Robin\'s Ultimate) does not count toward it (ATK read without conversion buffs).',
      'The Talent and Technique hits are Break DMG (tag \'break\'): Break DMG bonuses and Break DMG taken (Befog, Withered Leaf) apply; DMG Boost and CRIT do not.',
      'Not modelled: Crowd Control that forces a Basic ATK (Dominated, Outrage) making her use her normal Basic ATK in Sealform (no enemy here does that).',
      'Confirmed by lee 2026-12-20: every Weakness Break of any enemy, by anyone (her own Talent and Technique included), gives 1 Charge (max 10, 15 at E6); A2 adds +1 Charge and 10 Energy (ERR-boosted) for elite and boss enemies.',
      'Confirmed by lee 2026-12-20: Charge is read and cleared when the Talent hit launches, so enemies that hit Breaks give fresh Charge for the next Enhanced Basic ATK.',
      'Confirmed by lee 2026-12-20: the Talent hit comes after hit 3 of every Enhanced Basic ATK, even at 0 Charge (60%, 2 Toughness at Talent Lv10). Its (2 + Charge) Toughness ignores Weakness Type at FULL value (not halved like hits 1-3).',
      'Confirmed by lee 2026-12-20: Sealform\'s +50% Weakness Break Efficiency applies to the Talent hit ((2 + Charge) x (1 + WBE)). The Technique happens at battle start, before Sealform, so only other Break Efficiency active by then (Ruan Mei\'s Technique Skill) boosts it.',
      'Confirmed by lee 2026-12-20: off-Weakness Toughness x0.5; E2 x1.5 on hits 1-2 against the main target only, multiplying with the 0.5 and with Break Efficiency (10 -> 15 -> 7.5); not adjacent targets or hit 3.',
      'Confirmed by lee 2026-12-20: A4: the hit that Breaks an enemy does not convert; each later hit (and the Talent hit) on an already Broken enemy gives its own 60% Super Break right after it lands, from its Break-Efficiency-scaled Toughness.',
      'Confirmed by lee 2026-12-20: A6 goes on after the Weakness Break hit (that hit does not get it): 2% + min(8%, floor(max(0, ATK - 2400) / 100) x 1%), ATK at the moment of the Break, 2 enemy turns, ignores Effect RES, is a debuff, a new Break overwrites it. It boosts Break and Super Break DMG, not Break DoTs.',
      'Confirmed by lee 2026-12-20: "elite-level or higher" = elite and boss enemies. E1 DEF ignore covers all her Sealform DMG (Break and Super Break included); ERR boosts E1\'s 20 Energy.',
      'Confirmed by lee 2026-12-20: E4 +12% SPD (of base SPD) for every team character while she is in Sealform, not summons. E6 +5 Charge comes after the Talent hit spent the old Charge (cap 15).',
      'Confirmed by lee 2026-12-20: Technique hits EVERY enemy: each takes 30 Toughness (any Weakness) and 200% Imaginary Break DMG, and splashes 180% (no Toughness) on each of its neighbours. In [A, B, C]: A and C take 200% + 180%, B takes 200% + 180% + 180%. 10 Energy, ERR-boosted.',
      'Confirmed by lee 2026-12-23: Technique: all of it (Toughness, Break DMG, Energy) needs Rappa to start the fight. After a teammate\'s attack Technique nothing of it happens, like Ellen\'s.',
      'Confirmed by lee 2026-12-20: Default policy: Ultimate whenever ready outside Sealform; in Sealform Enhanced Basic ATK; outside it Skill when there is a Skill Point, else Basic ATK.',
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
        'Recovers no Skill Point. Enemies without Imaginary Weakness also take Toughness damage, at 50% of the normal amount. Uses 1 Chroma Ink.',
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
      },
      canUse: (ctx) => inSealform(ctx.self),
      run(a) {
        const { api, self } = a;
        const main = a.target.side !== self.side ? a.target : autoTargetEnemy(a);
        if (!main) return;
        const toughnessOn = (t: UnitState, amount: number) => (t.weaknesses.includes('imaginary') ? amount : amount * a.param('enhancedBasic', 'nonWeak'));
        const strike = (t: UnitState, mult: number, tough: number) => {
          if (t.alive) a.hit(t, mult, { toughness: toughnessOn(t, tough), ignoreWeakness: true });
        };
        // Hits 1 and 2: Blast. E2: +50% Toughness on the main target.
        const mainTough = 10 * (a.eidolon >= 2 ? 1.5 : 1);
        for (let i = 0; i < 2; i++) {
          const adjacent = main.alive ? api.adjacent(main) : [];
          strike(main, a.param('enhancedBasic', 'dmg'), mainTough);
          for (const adj of adjacent) strike(adj, a.param('enhancedBasic', 'adj'), 5);
        }
        // Hit 3: all enemies, then the Talent's Break DMG (E6: +5 Charge after it).
        for (const e of api.enemies(self)) strike(e, a.param('enhancedBasic', 'aoe'), 5);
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
        'Each time an enemy is Weakness Broken, gains 1 Charge (max 10). On the 3rd hit of the Enhanced Basic ATK, additionally deals Break DMG equal to 60% of her Imaginary Break DMG ' +
        'to all enemies, reducing 2 Toughness regardless of Weakness Type, and uses all Charge: each Charge adds 50% to the multiplier and 1 Toughness. Triggers the Imaginary Weakness Break effect.',
      tags: ['break'],
      target: 'allEnemies',
      toughness: { main: 2, all: 2 },
      params: { max: flat(10), dmg: skill(0.6), toughness: flat(2), perCharge: skill(0.5), toughPerCharge: flat(1) },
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
    a2: { name: 'Ninjutsu Inscription: Sky High', text: 'When the Weakness of an elite-level or higher enemy is broken, additionally gains 1 Charge and regenerates 10 Energy.' },
    a4: {
      name: 'Ninjutsu Inscription: Sea Echo',
      text: 'In Sealform, after the Enhanced Basic ATK deals DMG to a Weakness Broken enemy, converts the Toughness reduction of that hit into 1 instance of 60% Super Break DMG.',
    },
    a6: {
      name: 'Ninjutsu Inscription: Withered Leaf',
      text:
        "When an enemy becomes Weakness Broken, it takes 2% more Break DMG for 2 turns. If Rappa's ATK is above 2400, each 100 excess ATK adds 1% more (max +8%).",
    },
  },

  eidolons: {
    1: { name: 'Returned Is the Revenant With No Ferry Toll', text: "In Sealform, her DMG ignores 15% of the target's DEF. After Sealform ends, regenerates 20 Energy." },
    2: { name: 'Free Is the Mind Enlightened by Haikus', text: "The Enhanced Basic ATK's first 2 hits reduce 50% more Toughness on the main target." },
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

    // Talent: +1 Charge per Weakness Break. A2: +1 more and 10 Energy for elite / boss enemies.
    // A6: Break DMG taken +2% (+1% per full 100 ATK above 2400, max +8%) for 2 turns.
    ctx.on('weaknessBreak', ({ target }) => {
      if (target.side === self.side) return;
      addCharge(ctx, 1);
      if (ctx.traces.a2 && (target.rank === 'elite' || target.rank === 'boss')) {
        addCharge(ctx, 1);
        api.gainEnergy(self, 10);
      }
      if (ctx.traces.a6 && target.alive) {
        // ATK without buffs converted from other characters' stats (Robin's Ultimate).
        const ownAtk = totalWithoutConversions(api, self, 'atk');
        const extra = Math.min(0.08, Math.max(0, Math.floor((ownAtk - 2400) / 100)) * 0.01);
        const def: BuffDef = {
          id: WITHERED_LEAF,
          name: 'Break DMG Vulnerability (Withered Leaf)',
          kind: 'debuff',
          dispellable: false,
          duration: 2,
          modifiers: [{ stat: 'vulnerability', value: 0.02 + extra, when: { tags: ['break', 'superBreak'] } }],
        };
        api.addBuff(target, def, { source: self });
      }
    });

    // E4: SPD +12% for all allies while she is in Sealform.
    if (ctx.eidolon >= 4) {
      api.addAura(self, 'rappa.e4', (u) => u.side === self.side && (u.kind === 'character' || u.kind === 'memosprite'), [{ stat: 'spdPct', value: () => (inSealform(self) ? 0.12 : 0) }]);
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
