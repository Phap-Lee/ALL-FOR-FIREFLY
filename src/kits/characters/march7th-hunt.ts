/**
 * March 7th (The Hunt) — 4★ Hunt, Imaginary. Archetype: sub-DPS / support that follows one ally, her
 * "Shifu". 2.4 (no rework; same kit in 4.7 live and 4.7.55 beta). A different character from the 1.0
 * Preservation March 7th (id 'march7th'), so this one is 'march7th-hunt'.
 *
 * Shows:
 *  - A designated ally (Shifu, a buff on that ally) whose Path changes what March's Basic ATK hits do:
 *    Erudition / Destruction / Hunt / Remembrance / Elation -> Additional DMG of the Shifu's element;
 *    Harmony / Nihility / Preservation / Abundance / Finality (5.0) -> double Toughness reduction on that hit.
 *  - A Charge counter fed by the Shifu's attacks and Ultimates. Reaching 7 makes March act right away
 *    (100% Action Advance) with an Enhanced Basic ATK and a DMG bonus.
 *  - A multi-hit attack with a "fixed chance of one more hit" chain (rolled with the battle's RNG).
 *  - Toughness reduction against an enemy that is not weak to her element (A4: weak to the Shifu's
 *    element instead) with DamageRequest.ignoreWeakness, still triggering the Imaginary Break effect.
 *  - Reading other characters' Technique toggles (api.usedTechnique) for her Technique passive.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, DamageRequest, KitContext, Path, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { isDeparted } from '../../core/types';
import { additionalDamage, oncePerTurn, randomEnemy, splitHits } from '../runtime';

const SHIFU = 'march7thHunt.shifu';
const A6 = 'march7thHunt.a6';
/** self.data keys */
const CHARGE = 'm7hCharge';
const ENHANCED = 'm7hEnhanced';
const ULT_BONUS = 'm7hUltBonus';
const E6_PENDING = 'm7hE6';
const SHIFU_COUNTED = 'm7hShifuCounted';

const CHARGE_CAP = 10;
/** Paths whose Shifu gives Additional DMG; the others give double Toughness reduction. */
const DPS_PATHS: Path[] = ['erudition', 'destruction', 'hunt', 'remembrance', 'elation'];

export const m7hCharge = (self: UnitState): number => Number(self.data[CHARGE] ?? 0);
export const m7hEnhanced = (self: UnitState): boolean => !!self.data[ENHANCED];

/** March's current Shifu (the ally holding her Shifu buff), if alive. A Departed Moze keeps the buff, so he stays the Shifu. */
export function shifuOf(api: KitContext['api'], self: UnitState): UnitState | undefined {
  for (const u of api.allies(self, { includeDeparted: true })) if (u.buffs.some((b) => b.def.id === SHIFU && b.sourceId === self.id)) return u;
  return undefined;
}

/** The Shifu if he is on the field: E1 asks for that, and A6's one-time buff misses a Departed ally (lee 2026-12-22). */
function shifuOnField(ctx: KitContext): UnitState | undefined {
  const shifu = shifuOf(ctx.api, ctx.self);
  return shifu && !isDeparted(shifu) ? shifu : undefined;
}

/** Who to make Shifu: the ally in data.skillTargetId (picked in the team planner), else the other character with the highest ATK. */
function pickShifu(ctx: KitContext): UnitState | undefined {
  const { api, self } = ctx;
  const others = api.allies(self).filter((u) => u.id !== self.id && u.kind === 'character');
  const preferred = self.data.skillTargetId as string | undefined;
  return others.find((u) => u.id === preferred) ?? others.reduce<UnitState | undefined>((b, u) => (!b || api.total(u, 'atk') > api.total(b, 'atk') ? u : b), undefined);
}

/**
 * Enhanced Basic ATK once she has 7 Charge; Skill when there is no Shifu (and a Skill Point); else Basic ATK. The Shifu buff
 * never runs out, so when the picked buff target could not be targeted at first (a Departed Moze), she re-casts on it later.
 */
const marchHuntPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const { api, self } = ctx;
    if (m7hEnhanced(self)) return { slot: 'enhancedBasic' };
    if (api.sp > 0) {
      const target = pickShifu(ctx);
      const shifu = shifuOf(api, self);
      if (target && (!shifu || (shifu !== target && target.id === self.data.skillTargetId))) return { slot: 'skill', target };
    }
    return { slot: 'basic' };
  },
  wantsUlt: () => true,
};

function addCharge(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  if (!self.alive || n <= 0) return;
  const before = m7hCharge(self);
  self.data[CHARGE] = Math.min(CHARGE_CAP, before + n);
  if (!m7hEnhanced(self) && m7hCharge(self) >= ctx.param('talent', 'need')) {
    self.data[ENHANCED] = true;
    api.note(self, 'March 7th: 7 Charge, takes action now');
    api.advanceAction(self, 1, self);
  }
}

/**
 * One hit of March's Basic ATK / Enhanced Basic ATK / E2 Follow-up with the Shifu effect:
 * Additional DMG after the hit (DPS-Path Shifu) or double Toughness on the hit (support-Path Shifu).
 * `split`: a multi-hit Basic ATK or E2 triggers the Shifu effect once per attack; the Enhanced Basic ATK calls this
 * once per hit, so every one of its hits triggers it (lee 2026-12-22).
 * A4 Filigree: she also reduces Toughness of enemies weak to the Shifu's element.
 */
function shifuHit(ctx: KitContext, req: Omit<DamageRequest, 'source' | 'element' | 'scaling'>, split: readonly number[] = [1]): void {
  const { api, self } = ctx;
  const shifu = shifuOf(api, self);
  const dps = !!shifu && !!shifu.path && DPS_PATHS.includes(shifu.path);
  const support = !!shifu && !dps;
  const toughness = (req.toughness ?? 0) * (support ? 1 + ctx.param('skill', 'toughness') : 1);
  const filigree = ctx.traces.a4 && !!shifu?.element && req.target.weaknesses.includes(shifu.element);
  splitHits([{ target: req.target, multiplier: req.multiplier, toughness, split }], (target, multiplier, opts) =>
    api.dealDamage({ ...req, source: self, target, element: 'imaginary', scaling: 'atk', multiplier, ...(filigree ? { ignoreWeakness: true } : {}), ...opts }));
  if (dps && shifu && req.target.alive) {
    additionalDamage(ctx, req.target, ctx.param('skill', 'additional'), 'March 7th (The Hunt) Shifu Additional DMG', { element: shifu.element ?? 'imaginary' });
  }
}

export const march7thHunt: CharacterKit = {
  id: 'march7th-hunt',
  name: 'March 7th (The Hunt)',
  rarity: 4,
  path: 'hunt',
  element: 'imaginary',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1224',
      'https://static.nanoka.cc/hsr/4.7/en/character/1224.json',
      "https://honkai-star-rail.fandom.com/wiki/Master,_It's_Tea_Time!",
    ],
    notes: [
      'No rework and no EX Eidolon: 4.7 live and 4.7.55 beta have the same kit.',
      'Enhanced Basic ATK: 3 hits (5 Toughness each), then a 60% fixed chance of 1 more hit after the last one, up to 3 more. After her Ultimate: 5 hits and 80%. Every extra hit is rolled with the battle\'s RNG, also in "expected" crit mode.',
      'Enhanced Basic ATK gives 30 Energy (not per hit) and no Skill Points.',
      'Wiki: E2\'s Follow-up also triggers the Shifu effect.',
      'A4: against an enemy weak to the Shifu\'s element (and not to Imaginary) she still reduces Toughness, and a Break from her is an Imaginary Break.',
      'Technique passive: +1 Charge for every OTHER character whose Technique toggle is on (max 3), whether or not her own is on. Her own toggle gives 30 Energy.',
      'Confirmed by lee 2026-12-19: "After Shifu uses an attack or Ultimate": every attack of the Shifu counts (Follow-ups and Counters too), 1 Charge per action at most.',
      'Confirmed by lee 2026-12-19: The Talent DMG bonus lasts while she has 7+ Charge, until her Enhanced Basic ATK ends (her Ultimate in between gets it too).',
      'Confirmed by lee 2026-12-19: If the Enhanced Basic ATK\'s target dies, the remaining hits are lost (no new target).',
      'Confirmed by lee 2026-12-19: E2: "once per turn" resets at the start of March\'s own turns (lee\'s rule for "once per turn"). 5 Toughness and 5 Energy (nanoka hidden values 15 / 5).',
      'Confirmed by lee 2026-12-19: Technique Energy (30) is boosted by Energy Regeneration Rate (like lee\'s light cone ruling).',
      'Confirmed by lee 2026-12-22: a Departed Shifu (Moze) stays the Shifu. His Follow-ups and his Ultimate give 1 Charge each; the Additional DMG on Prey is not an attack and gives none. E2 does not react to them (neither is a Basic ATK or Skill).',
      'Confirmed by lee 2026-12-22: E1 (Shifu "on the field"): no SPD while he is Departed. A6 is applied once, so an Enhanced Basic ATK used while he is Departed misses him; it is not kept for his return. An A6 he already had stays and does not count down.',
      'Confirmed by lee 2026-12-22: when the picked buff target could not be targeted at first (Departed), she casts her Skill on it as soon as she can.',
      'Confirmed by lee 2026-12-19: Default policy: Enhanced Basic ATK when ready; Skill on the highest-ATK teammate (or self.data.skillTargetId) when there is no Shifu and a Skill Point; else Basic ATK. Ultimate whenever ready.',
    ],
  },
  baseStats: { hp: 1058.4, atk: 564.48, def: 441, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },
  buffTarget: { uses: 'Skill', auto: 'highest ATK' },

  abilities: {
    basic: {
      name: 'My Sword Zaps Demons',
      text: "Deals Imaginary DMG equal to 100% of March 7th's ATK to one designated enemy and gains 1 Charge.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0), charge: flat(1) },
      run(a) {
        shifuHit(a, { target: a.target, label: 'March 7th (The Hunt) My Sword Zaps Demons', slot: 'basic', tags: ['basic'], multiplier: a.param('basic', 'dmg'), toughness: 10 }, [0.4, 0.6]);
        addCharge(a, a.param('basic', 'charge'));
      },
    },
    enhancedBasic: {
      name: 'Brows Be Smitten, Heart Be Bitten',
      text:
        "Deals 3 hits of Imaginary DMG, each equal to 80% of March 7th's ATK, to one designated enemy. After the last hit, 60% fixed chance of 1 more hit, up to 3 more. " +
        'Gives 30 Energy in total and no Skill Points. Uses up 7 Charge.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 30,
      sp: 0,
      toughness: { main: 5 },
      params: { dmg: basic(0.8), hits: flat(3), chance: flat(0.6), maxExtra: flat(3) },
      canUse: (ctx) => m7hEnhanced(ctx.self),
      run(a) {
        const { api, self } = a;
        const target = a.target;
        const bonus = !!self.data[ULT_BONUS];
        const hits = a.param('enhancedBasic', 'hits') + (bonus ? a.param('ult', 'hits') : 0);
        const chance = a.param('enhancedBasic', 'chance') + (bonus ? a.param('ult', 'chance') : 0);
        const extraModifiers: StatModifier[] = self.data[E6_PENDING] ? [{ stat: 'critDmg', value: 0.5 }] : [];
        const one = () =>
          shifuHit(a, {
            target, label: 'March 7th (The Hunt) Brows Be Smitten, Heart Be Bitten', slot: 'enhancedBasic', tags: ['basic'],
            multiplier: a.param('enhancedBasic', 'dmg'), toughness: 5, extraModifiers,
          });
        for (let i = 0; i < hits && target.alive; i++) one();
        for (let i = 0; i < a.param('enhancedBasic', 'maxExtra') && target.alive; i++) {
          if (api.rng() >= chance) break;
          one();
        }
        self.data[CHARGE] = Math.max(0, m7hCharge(self) - a.param('talent', 'need'));
        self.data[ENHANCED] = false;
        self.data[ULT_BONUS] = false;
        self.data[E6_PENDING] = false;
        const shifu = shifuOnField(a);
        if (a.traces.a6 && shifu) {
          api.addBuff(shifu, {
            id: A6, name: 'Tide Tamer', kind: 'buff', duration: 2,
            modifiers: [{ stat: 'critDmg', value: 0.6 }, { stat: 'breakEffect', value: 0.36 }],
          }, { source: self });
        }
      },
    },
    skill: {
      name: "Master, It's Tea Time!",
      text:
        'Makes one ally (not March 7th) her "Shifu" and increases their SPD by 10%. Only the latest target is the Shifu. Her Basic ATK and every hit of her Enhanced Basic ATK then also: ' +
        "with an Erudition / Destruction / Hunt / Remembrance / Elation Shifu, deal Additional DMG of the Shifu's element equal to 20% of March 7th's ATK; " +
        'with a Harmony / Nihility / Preservation / Abundance / Finality Shifu, reduce 100% more Toughness. Cannot be used with 7+ Charge.',
      tags: [],
      target: 'singleAlly',
      // "Designates one ally (except this unit)": never on herself.
      excludesSelf: true,
      energy: 30,
      params: {
        spd: table([0.06, 0.064, 0.068, 0.072, 0.076, 0.08, 0.085, 0.09, 0.095, 0.1, 0.104, 0.108, 0.112, 0.116, 0.12]),
        additional: skill(0.2),
        toughness: flat(1),
      },
      canUse: (ctx) => !m7hEnhanced(ctx.self),
      run(a) {
        const { api, self } = a;
        const target = a.target.side === self.side && a.target.id !== self.id ? a.target : pickShifu(a);
        if (!target) return;
        for (const u of api.allies(self)) {
          const b = api.getBuff(u, SHIFU);
          if (b && b.sourceId === self.id && u.id !== target.id) api.removeBuff(u, SHIFU);
        }
        const def: BuffDef = { id: SHIFU, name: 'Shifu', kind: 'buff', dispellable: false, modifiers: [{ stat: 'spdPct', value: a.param('skill', 'spd') }] };
        api.addBuff(target, def, { source: self });
      },
    },
    ult: {
      name: 'March 7th, the Apex Heroine',
      text: "Deals Imaginary DMG equal to 240% of March 7th's ATK to one designated enemy. The next Enhanced Basic ATK starts with 2 more hits and its chance of more hits is 20% higher.",
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: { dmg: ult(2.4), hits: flat(2), chance: flat(0.2) },
      run(a) {
        const { self } = a;
        a.api.dealDamage({
          source: self, target: a.target, label: 'March 7th (The Hunt) March 7th, the Apex Heroine', slot: 'ult', tags: ['ult'], element: 'imaginary', scaling: 'atk',
          multiplier: a.param('ult', 'dmg'), toughness: 30,
          ...(a.traces.a4 && shifuElementWeak(a, a.target) ? { ignoreWeakness: true } : {}),
        });
        self.data[ULT_BONUS] = true;
        if (a.eidolon >= 6) self.data[E6_PENDING] = true;
      },
    },
    talent: {
      name: "Master, I've Ascended!",
      text:
        'After the Shifu uses an attack or Ultimate, March 7th gains 1 Charge (at most 1 each time). At 7 or more Charge she takes action right away and deals 80% more DMG; ' +
        'her Basic ATK becomes the Enhanced Basic ATK and her Skill cannot be used. The Enhanced Basic ATK uses up 7 Charge. Charge is capped at 10.',
      tags: [],
      target: 'self',
      params: { need: flat(7), dmg: skill(0.8) },
    },
    technique: {
      name: 'Feast in One Go',
      text: 'With March 7th on the team, she gains 1 Charge at the start of battle for every teammate who used their Technique (up to 3). After using her own Technique, she regenerates 30 Energy when the battle starts.',
      tags: [],
      target: 'self',
      params: { maxCharge: flat(3), energy: flat(30) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, critDmg: 0.24, defPct: 0.125 },
    a2: { name: 'Swan Soar', text: "When the battle starts, March 7th's action advances by 25%." },
    a4: {
      name: 'Filigree',
      text: "March 7th can reduce the Toughness of enemies whose Weakness is the Shifu's Combat Type. Breaking their Weakness triggers the Imaginary Weakness Break effect.",
    },
    a6: { name: 'Tide Tamer', text: "After using the Enhanced Basic ATK, the Shifu's CRIT DMG +60% and Break Effect +36% for 2 turns." },
  },

  eidolons: {
    1: { name: 'My Sword Stirs Starlight', text: "While the Shifu is on the field, March 7th's SPD +10%." },
    2: {
      name: "Blade Dances on Waves' Fight",
      text:
        "After the Shifu uses Basic ATK or Skill to attack, March 7th launches a Follow-up ATK: Imaginary DMG equal to 60% of her ATK to the attack's main target, with the Shifu effect, and gains 1 Charge. Once per turn.",
    },
    3: { name: 'Sharp Wit in Martial Might', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Being Fabulous Never Frights', text: 'At the start of her turn, regenerates 5 Energy.' },
    5: { name: 'Sword Delights, Sugar Blights', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Me, the Best Girl in Sight', text: 'After using her Ultimate, the next Enhanced Basic ATK has +50% CRIT DMG.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const isShifu = (u: UnitState) => shifuOf(api, self)?.id === u.id;

    api.addAura(self, 'march7thHunt.talent', me, [{ stat: 'dmgBoost', value: () => (m7hEnhanced(self) ? ctx.param('talent', 'dmg') : 0) }]);
    if (ctx.eidolon >= 1) api.addAura(self, 'march7thHunt.e1', me, [{ stat: 'spdPct', value: () => (shifuOnField(ctx) ? 0.1 : 0) }]);

    ctx.on('battleStart', () => {
      self.data[CHARGE] = 0;
      self.data[ENHANCED] = false;
      self.data[ULT_BONUS] = false;
      self.data[E6_PENDING] = false;
      if (ctx.traces.a2) api.advanceAction(self, 0.25, self);
      if (ctx.techniqueUsed) api.gainEnergy(self, ctx.param('technique', 'energy'));
      const others = api.allies(self).filter((u) => !me(u) && u.kind === 'character' && api.usedTechnique(u)).length;
      addCharge(ctx, Math.min(ctx.param('technique', 'maxCharge'), others));
    });

    // Talent: 1 Charge per Shifu action that attacked, or that was an Ultimate.
    ctx.on('afterAttack', ({ unit }) => {
      if (!isShifu(unit) || self.data[SHIFU_COUNTED]) return;
      self.data[SHIFU_COUNTED] = true;
      addCharge(ctx, 1);
    });
    ctx.on('afterAction', ({ unit, kind }) => {
      if (!isShifu(unit)) return;
      if (kind === 'ult' && !self.data[SHIFU_COUNTED]) addCharge(ctx, 1);
      self.data[SHIFU_COUNTED] = false;
    });

    if (ctx.eidolon >= 2) {
      const once = oncePerTurn(ctx, 'm7h.e2');
      ctx.on('afterAttack', ({ unit, slot, targets }) => {
        if (!self.alive || !isShifu(unit) || !slot || !['basic', 'enhancedBasic', 'skill', 'enhancedSkill'].includes(slot)) return;
        if (!once()) return;
        const primary = targets.find((t) => t.side !== self.side);
        api.queueFollowUp(self, {
          label: "March 7th (The Hunt) Blade Dances on Waves' Fight",
          tags: ['followUp'],
          run: () => {
            const t = primary?.alive ? primary : randomEnemy(ctx);
            if (!t) return;
            shifuHit(ctx, { target: t, label: "March 7th (The Hunt) Blade Dances on Waves' Fight", slot: 'eidolon', tags: ['followUp'], multiplier: 0.6, toughness: 5 }, [0.4, 0.6]);
            api.gainEnergy(self, 5);
            addCharge(ctx, 1);
          },
        });
      });
    }

    if (ctx.eidolon >= 4) {
      ctx.on('turnStart', ({ unit }) => {
        if (me(unit)) api.gainEnergy(self, 5);
      });
    }
  },

  policy: marchHuntPolicy,
};

/** A4: is the target weak to the Shifu's element? */
function shifuElementWeak(ctx: KitContext, target: UnitState): boolean {
  const shifu = shifuOf(ctx.api, ctx.self);
  return !!shifu?.element && target.weaknesses.includes(shifu.element);
}
