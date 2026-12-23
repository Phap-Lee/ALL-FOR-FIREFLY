/**
 * Firefly — 5★ Destruction, Fire. Archetype: Break DPS who turns into a mech ("Complete Combustion")
 * and converts her Toughness damage on Broken enemies into Super Break DMG. 2.3.
 * Live kit = her 4.2 Novaflare upgrade (nanoka `enhanced["1"]`, wiki "Enhanced" tab):
 *   - Enhanced Skill gives Fire Weakness to the main target AND the enemies next to it (was: main only).
 *   - A2 is now "+25% Break Effect in Complete Combustion, Weakness Break delays the countdown by 10%
 *     (3 times per state)". The old A2 (55% Toughness damage to non-Fire-weak enemies) is gone.
 *   - A4 Super Break now needs 150% / 300% Break Effect and deals 100% / 150% (was 200%/360% for 35%/50%).
 *   - E2 extra turn is once per turn, reset at the start of her turn (was: every other turn).
 *
 * Shows:
 *  - A transformation with a countdown on the Action Order: a summon with a FIXED SPD of 70 that does
 *    nothing on its turn; when its turn starts, the state ends (same idea as Robin's Concerto countdown).
 *  - Action Advance by 100% on the Ultimate, so she acts right after it.
 *  - "For this attack only" buffs (Break Efficiency, Break DMG): added at beforeAction, removed at afterAction.
 *  - A multiplier that grows with Break Effect (Enhanced Skill: 0.2 x BE + 200%, BE capped at 360%).
 *  - Super Break from her own attacks on Broken enemies (A4), one instance per enemy per attack, like the
 *    Harmony Trailblazer's Backup Dancer.
 *  - ATK -> Break Effect conversion (A6), HP cost + fixed Energy on the Skill, HP-based DMG Reduction.
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, DamageResult, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { superBreakToughness } from '../helpers';
import { autoTargetEnemy, hpPct, oncePerTurn, openingToughness } from '../runtime';
import { implantWeakness, trackImplants } from '../weakness';

const NAME = 'Firefly';
const COMBUSTION = 'firefly.completeCombustion';
const ATTACK_BOOST = 'firefly.combustionAttack';
const COUNTDOWN = 'firefly.countdown';
const IMPLANT = 'firefly.fireWeakness';
const TECH_IMPLANT = 'firefly.techniqueFireWeakness';
/** self.data keys */
const COUNTDOWN_ID = 'fireflyCountdownId';
const A2_LEFT = 'fireflyA2Left';

/** 5-hit split of the Enhanced Basic ATK and Enhanced Skill (wiki). */
const ENHANCED_SPLIT = [0.15, 0.15, 0.15, 0.15, 0.4];
/** 2-hit split of the normal Skill (wiki). */
const SKILL_SPLIT = [0.4, 0.6];

export const inCombustion = (self: UnitState): boolean => self.buffs.some((b) => b.def.id === COMBUSTION);

/** Complete Combustion: Enhanced Skill when there is a Skill Point (always at E1), else Enhanced Basic ATK. */
const fireflyPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const target = autoTargetEnemy(ctx);
    if (inCombustion(ctx.self)) {
      if (ctx.eidolon >= 1 || ctx.api.sp > 0) return { slot: 'enhancedSkill', target };
      return { slot: 'enhancedBasic', target };
    }
    if (ctx.api.sp > 0) return { slot: 'skill', target };
    return { slot: 'basic', target };
  },
  wantsUlt: (ctx) => !inCombustion(ctx.self),
};

/** Fire Weakness from the Enhanced Skill (2 turns). Counts as a debuff, so it can be dispelled. */
function implantFire(ctx: KitContext, target: UnitState, id: string, turns: number): void {
  const def: BuffDef = { id, name: `Fire Weakness (${NAME})`, kind: 'debuff', duration: turns };
  implantWeakness(ctx, target, 'fire', def);
}

/** The Complete Combustion state ends: the countdown goes away. */
function endCombustion(ctx: KitContext): void {
  const { api, self } = ctx;
  const id = self.data[COUNTDOWN_ID] as string | undefined;
  self.data[COUNTDOWN_ID] = undefined;
  const countdown = id ? api.unit(id) : undefined;
  if (countdown) api.removeSummon(countdown);
  api.removeBuff(self, COMBUSTION);
}

export const firefly: CharacterKit = {
  id: 'firefly',
  name: 'Firefly',
  rarity: 5,
  signatureLightCone: 'whereabouts-should-dreams-rest',
  path: 'destruction',
  element: 'fire',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.3',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1310',
      'https://static.nanoka.cc/hsr/4.7/en/character/1310.json',
      'https://honkai-star-rail.fandom.com/wiki/Fyrefly_Type-IV:_Complete_Combustion',
      'https://honkai-star-rail.fandom.com/wiki/Firefly/Change_History',
    ],
    notes: [
      'Live kit = the 4.2 Novaflare upgrade (nanoka enhanced["1"], same in 4.7 live and 4.7.55 beta). Base stats, minor traces and ability numbers did not change; the Enhanced Skill Weakness, A2, A4 and E2 did.',
      'Wiki hit splits: Skill 40% + 60%; Enhanced Basic ATK and Enhanced Skill 15% + 15% + 15% + 15% + 40% (Toughness split the same way).',
      'The Skill\'s Energy (60% of Max Energy) is fixed: Energy Regeneration Rate does not change it (wiki). The Enhanced Basic ATK and Enhanced Skill give no Energy (nanoka lists none).',
      'The countdown has a fixed SPD of 70 (142.9 AV) that no SPD buff changes. Firefly cannot use her Ultimate while in Complete Combustion.',
      'The +50% Weakness Break Efficiency and the Break DMG bonus of the Ultimate only count during the Enhanced Basic ATK and Enhanced Skill (until that attack ends), so they also boost the A4 Super Break at the end of the attack.',
      'A4 Super Break: Toughness that hits on an already Broken enemy would have removed (after Break Efficiency) is added up per enemy and dealt as one Super Break hit per enemy at the end of the attack. Only Fire-weak enemies count, since only they take Toughness damage.',
      'A6: +0.8% Break Effect for every full 10 ATK above 1800.',
      'Confirmed by lee 2026-12-18: Talent DMG Reduction grows in a straight line from 0% at full HP to the maximum at 20% HP.',
      'Confirmed by lee 2026-12-18: A2: every enemy Broken by an Enhanced Basic ATK / Enhanced Skill counts as one of the 3 countdown delays (one attack Breaking 2 enemies uses 2).',
      'Confirmed by lee 2026-12-18: A4: the hit that Breaks an enemy does not count toward Super Break; later hits of the same attack do.',
      'Confirmed by lee 2026-12-19: Default policy: Ultimate whenever ready; in Complete Combustion Enhanced Skill when there is a Skill Point (always at E1), else Enhanced Basic ATK; outside it Skill when there is a Skill Point, else Basic ATK.',
    ],
  },
  baseStats: { hp: 814.968, atk: 523.908, def: 776.16, spd: 104 },
  ultResource: { key: 'energy', label: 'Energy', cost: 240, max: 240 },

  abilities: {
    basic: {
      name: 'Order: Flare Propulsion',
      text: "Deals Fire DMG equal to 100% of SAM's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      canUse: (ctx) => !inCombustion(ctx.self),
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    enhancedBasic: {
      name: 'Fyrefly Type-IV: Pyrogenic Decimation',
      text: "Restores HP equal to 20% of this unit's Max HP. Deals Fire DMG equal to 200% of SAM's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 0,
      sp: 1,
      toughness: { main: 15 },
      params: { dmg: basic(2.0), heal: flat(0.2) },
      canUse: (ctx) => inCombustion(ctx.self),
      run(a) {
        const { api, self } = a;
        api.heal(self, self, a.param('enhancedBasic', 'heal') * api.maxHp(self), 'Firefly Pyrogenic Decimation');
        const dmg = a.param('enhancedBasic', 'dmg');
        for (const part of ENHANCED_SPLIT) {
          if (!a.target.alive) break;
          a.hit(a.target, dmg * part, { toughness: 15 * part });
        }
      },
    },
    skill: {
      name: 'Order: Aerial Bombardment',
      text:
        "Consumes HP equal to 40% of this unit's Max HP and regenerates a fixed amount of Energy equal to 60% of this unit's Max Energy. Deals Fire DMG equal to 200% of SAM's ATK " +
        'to one designated enemy. If the current HP is not sufficient, reduces HP to 1. Advances this unit\'s next Action by 25%.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 20 },
      params: { dmg: skill(2.0), hpCost: flat(0.4), energy: table([0.5, 0.51, 0.52, 0.53, 0.54, 0.55, 0.5625, 0.575, 0.5875, 0.6, 0.61, 0.62, 0.63, 0.64, 0.65]), advance: flat(0.25) },
      canUse: (ctx) => !inCombustion(ctx.self),
      run(a) {
        const { api, self } = a;
        api.consumeHp(self, a.param('skill', 'hpCost') * api.maxHp(self), 'Firefly Aerial Bombardment', self);
        api.gainEnergy(self, a.param('skill', 'energy') * api.maxEnergy(self), { fixed: true });
        const dmg = a.param('skill', 'dmg');
        for (const part of SKILL_SPLIT) {
          if (!a.target.alive) break;
          a.hit(a.target, dmg * part, { toughness: 20 * part });
        }
        api.advanceAction(self, a.param('skill', 'advance'), self);
      },
    },
    enhancedSkill: {
      name: 'Fyrefly Type-IV: Deathstar Overload',
      text:
        "Restores HP equal to 25% of this unit's Max HP. Applies Fire Weakness to one designated enemy and its adjacent targets for 2 turns. Deals Fire DMG equal to " +
        "(0.2 x Break Effect + 200%) of SAM's ATK to the target and (0.1 x Break Effect + 100%) to adjacent targets. Break Effect counted is capped at 360%.",
      tags: ['skill'],
      target: 'blast',
      energy: 0,
      // Paid in run(), so E1 can make it free.
      sp: 0,
      toughness: { main: 30, adjacent: 15 },
      params: {
        dmg: skill(2.0),
        adj: skill(1.0),
        beMain: flat(0.2),
        beAdj: flat(0.1),
        beCap: flat(3.6),
        heal: flat(0.25),
        turns: flat(2),
      },
      canUse: (ctx) => inCombustion(ctx.self) && (ctx.eidolon >= 1 || ctx.api.sp > 0),
      run(a) {
        const { api, self } = a;
        if (a.eidolon < 1) api.gainSP(-1, self);
        api.heal(self, self, a.param('enhancedSkill', 'heal') * api.maxHp(self), 'Firefly Deathstar Overload');
        const main = a.target.side !== self.side ? a.target : autoTargetEnemy(a);
        if (!main) return;
        const adjacent = api.adjacent(main);
        const turns = a.param('enhancedSkill', 'turns');
        for (const t of [main, ...adjacent]) implantFire(a, t, IMPLANT, turns);
        // Break Effect read per hit (it can change mid-attack, e.g. Forge of the Kalpagni Lantern).
        const be = () => Math.min(a.param('enhancedSkill', 'beCap'), Math.max(0, api.getStat(self, 'breakEffect')));
        for (const part of ENHANCED_SPLIT) {
          if (main.alive) a.hit(main, (a.param('enhancedSkill', 'beMain') * be() + a.param('enhancedSkill', 'dmg')) * part, { toughness: 30 * part });
          for (const adj of adjacent) {
            if (adj.alive) a.hit(adj, (a.param('enhancedSkill', 'beAdj') * be() + a.param('enhancedSkill', 'adj')) * part, { toughness: 15 * part });
          }
        }
      },
    },
    ult: {
      name: 'Fyrefly Type-IV: Complete Combustion',
      text:
        'Enters Complete Combustion, advances this unit\'s Action by 100% and gains Enhanced Basic ATK and Enhanced Skill. While in it, SPD +60, and the Enhanced Basic ATK and Enhanced Skill ' +
        'get +50% Weakness Break Efficiency and +20% Break DMG until the attack ends. A countdown with a fixed SPD of 70 ends the state when its turn starts. No Ultimate while in it.',
      tags: [],
      target: 'self',
      energy: 5,
      params: { breakDmg: skill(0.2), breakEff: flat(0.5), spd: skill(60), countdownSpd: flat(70) },
      canUse: (ctx) => !inCombustion(ctx.self),
      run(a) {
        const { api, self } = a;
        endCombustion(a);
        const modifiers = [{ stat: 'spdFlat' as const, value: a.param('ult', 'spd') }];
        api.addBuff(self, { id: COMBUSTION, name: 'Complete Combustion', kind: 'buff', dispellable: false, modifiers }, { source: self });
        self.data[A2_LEFT] = 3;
        const countdown = api.addSummon(self, {
          id: COUNTDOWN,
          name: 'Complete Combustion',
          spd: a.param('ult', 'countdownSpd'),
          fixedSpd: true,
          countdown: true,
          label: 'Firefly Complete Combustion ends',
          canAct: () => false,
          onTurn: () => {},
        });
        self.data[COUNTDOWN_ID] = countdown.id;
        api.advanceAction(self, 1, self);
      },
    },
    talent: {
      name: 'Chrysalid Pyronexus',
      text:
        'The lower the HP, the less DMG received, up to 40% at 20% HP or lower. In Complete Combustion the DMG Reduction stays at its maximum and Effect RES +30%. ' +
        'If Energy is under 50% when the battle starts, regenerates Energy to 50%. When Energy reaches its maximum, dispels all debuffs on this unit.',
      tags: [],
      target: 'none',
      params: {
        reduction: skill(0.4),
        startEnergy: flat(0.5),
        lowHp: flat(0.2),
        effectRes: table([0.1, 0.12, 0.14, 0.16, 0.18, 0.2, 0.225, 0.25, 0.275, 0.3, 0.32, 0.34, 0.36, 0.38, 0.4]),
      },
    },
    technique: {
      name: 'Δ Order: Meteoric Incineration',
      text: "At the start of each wave, applies Fire Weakness to all enemies for 2 turns, then deals Fire DMG equal to 200% of SAM's ATK to all enemies.",
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(2), turns: flat(2) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { breakEffect: 0.373, effectRes: 0.18, spdFlat: 5 },
    a2: {
      name: 'Module α: Antilag Outburst',
      text:
        'In Complete Combustion, Break Effect +25%. When the Enhanced Basic ATK or Enhanced Skill Weakness Breaks a target, the Complete Combustion countdown is delayed by 10% ' +
        '(up to 3 times per Complete Combustion).',
    },
    a4: {
      name: 'Module β: Autoreactive Armor',
      text:
        'In Complete Combustion with Break Effect of at least 150% / 300%, attacking a Weakness Broken enemy converts the Toughness reduction of the attack into 1 instance of 100% / 150% Super Break DMG.',
    },
    a6: { name: 'Module γ: Core Overload', text: 'For every 10 ATK above 1800, Break Effect +0.8%.' },
  },

  eidolons: {
    1: { name: 'In Reddened Chrysalis, I Once Rest', text: "The Enhanced Skill ignores 15% of the target's DEF and does not consume Skill Points." },
    2: {
      name: 'From Shattered Sky, I Free Fall',
      text:
        'In Complete Combustion, defeating an enemy or Breaking its Weakness with the Enhanced Basic ATK or Enhanced Skill grants 1 extra turn. Once per turn (resets at the start of her turn).',
    },
    3: { name: 'Amidst Silenced Stars, I Deep Sleep', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Upon Lighted Fyrefly, I Soon Gaze', text: 'In Complete Combustion, Effect RES +50%.' },
    5: { name: 'From Undreamt Night, I Thence Shine', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: {
      name: 'In Finalized Morrow, I Full Bloom',
      text: 'In Complete Combustion, Fire RES PEN +20%. The Enhanced Basic ATK and Enhanced Skill get +50% Weakness Break Efficiency.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const burning = () => inCombustion(self);
    trackImplants(ctx, IMPLANT);
    trackImplants(ctx, TECH_IMPLANT);

    // Talent: DMG Reduction from missing HP (max at 20% HP or lower, and always max in Complete Combustion).
    api.addAura(self, 'firefly.talent', me, [
      {
        stat: 'dmgReduction',
        value: () => {
          const max = ctx.param('talent', 'reduction');
          if (burning()) return max;
          const low = ctx.param('talent', 'lowHp');
          const t = (1 - hpPct(ctx, self)) / (1 - low);
          return max * Math.min(1, Math.max(0, t));
        },
      },
      { stat: 'effectRes', value: () => (burning() ? ctx.param('talent', 'effectRes') + (ctx.eidolon >= 4 ? 0.5 : 0) : 0) },
      // E6: Fire RES PEN +20% in Complete Combustion.
      ...(ctx.eidolon >= 6 ? [{ stat: 'fireResPen' as const, value: () => (burning() ? 0.2 : 0) }] : []),
      // A2: Break Effect +25% in Complete Combustion.
      ...(ctx.traces.a2 ? [{ stat: 'breakEffect' as const, value: () => (burning() ? 0.25 : 0) }] : []),
    ]);

    // A6: ATK above 1800 -> Break Effect.
    if (ctx.traces.a6) {
      api.addAura(self, 'firefly.a6', me, [
        { stat: 'breakEffect', value: () => Math.max(0, Math.floor((api.total(self, 'atk') - 1800) / 10)) * 0.008, conversion: true },
      ]);
    }

    // Ultimate: +Break Efficiency and +Break DMG during the enhanced attacks only (E6: more Break
    // Efficiency, E1: DEF ignore on the Enhanced Skill). On at beforeAction, off at afterAction, so the
    // Weakness Break hit and the A4 Super Break at the end of the attack both count it.
    let currentSlot: string | undefined;
    const isEnhanced = (slot?: string) => slot === 'enhancedBasic' || slot === 'enhancedSkill';
    ctx.on('beforeAction', ({ unit, slot }) => {
      if (!me(unit)) return;
      currentSlot = slot;
      if (!isEnhanced(slot)) return;
      const modifiers: StatModifier[] = [
        { stat: 'breakEfficiency', value: ctx.param('ult', 'breakEff') + (ctx.eidolon >= 6 ? 0.5 : 0) },
        { stat: 'breakDmgBoost', value: ctx.param('ult', 'breakDmg') },
      ];
      if (slot === 'enhancedSkill' && ctx.eidolon >= 1) modifiers.push({ stat: 'defIgnore', value: 0.15 });
      api.addBuff(self, { id: ATTACK_BOOST, name: 'Complete Combustion (attack)', kind: 'buff', dispellable: false, modifiers }, { source: self });
    });
    ctx.on('afterAction', ({ unit }) => {
      if (!me(unit)) return;
      if (isEnhanced(currentSlot)) api.removeBuff(self, ATTACK_BOOST);
      currentSlot = undefined;
    });

    // Talent: Energy up to 50% when the battle starts. Technique at the start of each wave.
    ctx.on('battleStart', () => {
      const floor = ctx.param('talent', 'startEnergy') * api.maxEnergy(self);
      if (self.energy < floor) api.gainEnergy(self, floor - self.energy, { fixed: true });
    });
    ctx.on('waveStart', () => {
      if (!ctx.techniqueUsed) return;
      const foes = api.enemies(self);
      for (const e of foes) implantFire(ctx, e, TECH_IMPLANT, ctx.param('technique', 'turns'));
      for (const e of foes) {
        if (!e.alive) continue;
        api.dealDamage({ source: self, target: e, label: 'Firefly Meteoric Incineration', tags: ['technique'], element: 'fire', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx) });
      }
    });

    // Talent: at max Energy, dispel all debuffs.
    ctx.on('energyChanged', ({ unit, delta }) => {
      if (me(unit) && delta > 0 && unit.energy >= api.maxEnergy(self) - 1e-9) api.dispel(self, 'debuff', 99);
    });

    // The countdown's turn: Complete Combustion ends.
    ctx.on('summonTurnStart', ({ unit }) => {
      if (unit.id === self.data[COUNTDOWN_ID]) endCombustion(ctx);
    });

    // Weakness Break by an enhanced attack: A2 countdown delay, E2 extra turn.
    const e2Once = oncePerTurn(ctx, 'fireflyE2');
    const enhancedNow = () => burning() && isEnhanced(currentSlot);
    const tryE2 = () => {
      if (ctx.eidolon >= 2 && e2Once()) api.queueExtraTurn(self, { label: 'Firefly From Shattered Sky, I Free Fall', allowUlt: false });
    };
    ctx.on('weaknessBreak', ({ breaker }) => {
      if (!me(breaker) || !enhancedNow()) return;
      if (ctx.traces.a2 && Number(self.data[A2_LEFT] ?? 0) > 0) {
        self.data[A2_LEFT] = Number(self.data[A2_LEFT]) - 1;
        const countdown = api.unit(self.data[COUNTDOWN_ID] as string);
        if (countdown) api.delayAction(countdown, 0.1, self);
      }
      tryE2();
    });
    ctx.on('unitDefeated', ({ killer }) => {
      if (killer && me(killer) && enhancedNow()) tryE2();
    });

    // A4: Super Break on Broken enemies, one instance per enemy per attack.
    if (ctx.traces.a4) {
      const onBroken = new WeakSet<DamageResult>();
      ctx.on('afterHit', ({ result }) => {
        const { source, target, tags } = result.request;
        if (!me(source) || !burning() || target.side === self.side) return;
        if (tags.some((t) => t === 'dot' || t === 'break' || t === 'superBreak' || t === 'technique')) return;
        if (superBreakToughness(api, result) <= 0) return;
        onBroken.add(result);
      });
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (!me(unit) || !burning()) return;
        const be = api.getStat(self, 'breakEffect');
        const mult = be >= 3 - 1e-9 ? 1.5 : be >= 1.5 - 1e-9 ? 1 : 0;
        if (mult === 0) return;
        const totals = new Map<UnitState, number>();
        for (const h of hits) if (onBroken.has(h)) totals.set(h.request.target, (totals.get(h.request.target) ?? 0) + h.toughnessDealt);
        for (const [target, toughness] of totals) {
          if (!target.alive) continue;
          api.dealDamage({
            source: self, target, label: 'Firefly Autoreactive Armor Super Break', tags: ['superBreak'], element: 'fire',
            scaling: 'atk', multiplier: mult, toughness,
          });
        }
      });
    }
  },

  policy: fireflyPolicy,
};
