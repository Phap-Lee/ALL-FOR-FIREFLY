/**
 * Trailblazer (Elation) — 5★ Elation, Lightning. The male Trailblazer's fifth Path (4.2). Archetype: support of the Elation Path. The
 * Ultimate gives one ally CRIT DMG and lets them use their Elation Skill right away; the Skill turns the team's highest Certified Banger
 * into damage. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (4.2 engine additions, see docs/ENGINE.md 5za):
 *  - A teammate's Elation Skill without Aha, with a fixed Punchline (`api.queueElationSkill`).
 *  - Giving somebody Certified Banger from a kit (`api.gainCertifiedBanger`).
 *
 * The Trailblazer's Eidolons come free with the story, so the UI starts this kit at E6 (`defaultEidolon: 6`).
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { AEON_AHA, TRUE_DMG_BASE, ascension, byAscension, certifiedBanger, dealElation, elationSkillPunchline, hasElationSkill } from '../elation';
import { isTeamUnit, pickRandom } from '../helpers';
import { multiHit, rolls, totalWithoutConversions } from '../runtime';

const NAME = 'Trailblazer (Elation)';
/** Buff ids */
export const ULT_CRIT = 'trailblazer-elation.ult';
export const E2_ELATION = 'trailblazer-elation.e2';
export const E4_VULN = 'trailblazer-elation.e4';
export const E6_CRIT = 'trailblazer-elation.e6';
export const LAUGHTER = 'trailblazer-elation.technique';
/** self.data keys: Certified Banger waiting for the next Skill (A6) and Skills waiting for the next Ultimate (E1). */
export const NEXT_SKILL = 'tbeNextSkill';
export const E1_STACKS = 'tbeE1Stacks';
/** self.data keys, Faces of Elation ★ Plot Armor (4.7): multiplier of the extra Elation Skill while it plays, and the DMG it dealt. */
const PLOT_ARMOR = 'tbePlotArmor';
const PLOT_ARMOR_DMG = 'tbePlotArmorDmg';

/** The Technique's "low chance" of the 30% version. The game names no number. */
export const HEARTY_LAUGHTER_CHANCE = 0.2;

const count = (u: UnitState, key: string): number => Number(u.data[key] ?? 0);

/** A2: +10% Elation for every full 200 ATK above 1000, at most 60%. */
function elationFromAtk(ctx: KitContext): number {
  const over = totalWithoutConversions(ctx.api, ctx.self, 'atk') - 1000;
  return Math.min(0.6, 0.1 * Math.max(0, Math.floor(over / 200 + 1e-9)));
}

/**
 * Ultimate target: the ally in data.skillTargetId (picked in the team planner), else Aeon ★ Aha while "Faces of Elation" is up (4.7), else the Elation teammate with the highest Participant ID
 * (the damage dealers have the high ones), else the teammate with the highest ATK, else the Trailblazer.
 */
export function ultTarget(ctx: KitContext): UnitState {
  const { api, self } = ctx;
  const others = api.allies(self).filter((u) => u.id !== self.id && u.kind === 'character');
  const preferred = self.data.skillTargetId as string | undefined;
  const highest = (list: UnitState[], value: (u: UnitState) => number) => list.reduce<UnitState | undefined>((b, u) => (!b || value(u) > value(b) ? u : b), undefined);
  const aeon = ascension(api, self) > 0 ? others.find((u) => u.defId === AEON_AHA) : undefined;
  return others.find((u) => u.id === preferred) ?? aeon ?? highest(others.filter(hasElationSkill), (u) => u.participantId!) ?? highest(others, (u) => api.total(u, 'atk')) ?? self;
}

/**
 * Faces of Elation ★ Plot Armor (4.7): before the Ultimate lets Aeon ★ Aha use the Elation Skill, the Trailblazer uses the own one, stronger and
 * with the highest Party Trick of the team. Its DMG is what Aeon ★ Aha's True DMG is based on.
 */
function queuePlotArmor(ctx: KitContext, aeon: UnitState): void {
  const { api, self } = ctx;
  const bonus = byAscension(api, self, 2, 3);
  api.queueElationSkill(self, {
    fixedPunchline: () => Math.max(...api.allies(self).map(certifiedBanger)),
    before: () => Object.assign(self.data, { [PLOT_ARMOR]: bonus, [PLOT_ARMOR_DMG]: 0 }),
    after: () => {
      aeon.data[TRUE_DMG_BASE] = count(self, PLOT_ARMOR_DMG);
      self.data[PLOT_ARMOR] = 0;
    },
  });
}

/** Skill whenever there is a Skill Point (20 Certified Banger), else Basic ATK. Ultimate as soon as it is ready. */
const trailblazerPolicy: RotationPolicy = {
  chooseAction: (ctx) => ({ slot: ctx.api.sp > 0 ? 'skill' : 'basic' }),
  wantsUlt: (ctx) => ultTarget(ctx),
};

export const trailblazerElation: CharacterKit = {
  id: 'trailblazer-elation',
  name: NAME,
  rarity: 5,
  defaultEidolon: 6,
  buffTarget: { uses: 'Ultimate', auto: 'Aeon ★ Aha during Faces of Elation, else Elation damage dealer, else highest ATK' },
  path: 'elation',
  element: 'lightning',
  participantId: 120,
  meta: {
    gameVersion: '4.7',
    releasedIn: '4.2',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/8009',
      'https://static.nanoka.cc/hsr/4.7/en/character/8009.json',
      'https://honkai-star-rail.fandom.com/wiki/Trailblazer_(Elation)',
      'https://honkai-star-rail.fandom.com/wiki/Aha_Instant',
      'https://www.prydwen.gg/star-rail/characters/trailblazer-elation',
    ],
    notes: [
      'Male Trailblazer, nanoka id 8009. No rework ("enhanced") kit and no EX Eidolon; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Energy (nanoka sp_base): Basic 20, Skill 30, Ultimate 5, Elation Skill 5. Max Energy 160. The Talent\'s 10 Energy are fixed (wiki list).',
      'Toughness: Basic 10, Skill 20 to all, Elation Skill 20 split over all enemies with the last instance (wiki). The Ultimate takes none.',
      'Hit split (wiki): Basic ATK 50% + 50%.',
      'Participant ID 120 (wiki): after Yao Guang (116), before Sparxie (144) in an Aha Instant.',
      'The Ultimate\'s Elation Skill is an extra turn (wiki). If no enemy is left it waits for new ones (kit text).',
      'The Ultimate also dispels Crowd Control, which no enemy in the sim uses.',
      'Starts at E6 like the other Trailblazer kits.',
      'The Innate Trace "Faces of Elation ★ Plot Armor" works while Aeon ★ Aha (4.7) holds "Faces of Elation", with higher numbers from Aeon ★ Aha\'s E2 on.',
      'Confirmed by lee 2026-12-23: Skill: order is the 60% ATK damage, then the 20 Certified Banger, then the Talent\'s 30% Elation DMG, which already counts them.',
      'Confirmed by lee 2026-12-23: Talent: "the highest Certified Banger among all allies" is the biggest total of one ally, the Trailblazer included. The Trailblazer\'s own Elation and CRIT are used. It is only Elation DMG, not Skill DMG.',
      'Confirmed by lee 2026-12-23: Talent: "after using an attack" = Basic ATK, Skill and Elation Skill, 10 Energy and 3 Punchline each. The Ultimate is no attack.',
      'Confirmed by lee 2026-12-23: Ultimate: the target gets the 10 Certified Banger from the text and nothing more: the fixed 20 Punchline only count for the damage and are not handed out as Certified Banger, unlike in an extra turn of Aha.',
      'Confirmed by lee 2026-12-23: Ultimate: order is 5 Punchline, CRIT DMG (and E2 Elation), Certified Banger. The target\'s Elation Skill then waits at the back of the action queue, so the buffs already count for it.',
      'Confirmed by lee 2026-12-23: Ultimate: it can also be used on the Trailblazer, who does have an Elation Skill, but auto-play does that only without teammates.',
      'Confirmed by lee 2026-12-23: Ultimate: the Elation Skill is no Aha Instant: Sneering, Sparxie\'s E1 / E2 and Yao Guang\'s E4 do not react. Effects for "using an Elation Skill" do.',
      'Confirmed by lee 2026-12-23: A2: full steps of 200 ATK count (1,399 ATK = 1 step). ATK that a teammate converts from another stat does not, as for Sparxie\'s Trace.',
      'Confirmed by lee 2026-12-23: A4: the Skill Point comes when the Ultimate is over.',
      'Confirmed by lee 2026-12-23: A6: it adds up: every Elation Skill any ally used since the last Skill (the Trailblazer\'s own too) gives 2 more Certified Banger, without a maximum. The text names no limit. If live testing ever shows that it does not add up, cap NEXT_SKILL at 2 (setup, A6).',
      'Confirmed by lee 2026-12-23: E1: the bonus is used up by the next Ultimate, also when the target has no Elation Skill. "By 2" is points, not percent.',
      'Confirmed by lee 2026-12-23: E4 and E6: both land before the damage of the same Elation Skill. E4 always lands (the text names no chance) and raises all DMG taken.',
      'Confirmed by lee 2026-12-23: Technique: the game only says "low" and "high" chance. Built as 20% for the 30% Elation and 80% for the 20% Elation (HEARTY_LAUGHTER_CHANCE), rolled once per battle. It reaches memosprites.',
      'Confirmed by lee 2026-12-23: Auto-play: Ultimate as soon as it is ready, Skill whenever there is a Skill Point, else Basic ATK. Without a pick in the team planner the Ultimate goes to the Elation teammate with the highest Participant ID (Silver Wolf LV.999, then Evanescia, Sparxie, Yao Guang), else to the teammate with the highest ATK.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Plot Armor: every ally gets the whole CRIT DMG of the Ultimate, memosprites too: the value of its level (50% at Lv. 10, 54% at Lv. 12) + 20%. E2\'s Elation stays with the target.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Plot Armor: the extra Elation Skill only comes when the target is Aeon ★ Aha. +200% of the original = 3 times the DMG (E2 of Aeon ★ Aha: 4 times). It takes the highest Party Trick of one ally at that moment, the Trailblazer included.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Plot Armor: the extra Elation Skill counts as a used one (A6, E4, E6, the Talent\'s Energy and Punchline). Great Boon on it does not count for the True DMG. E4 of Aeon ★ Aha raises that True DMG too.',
      'Confirmed by lee 2026-12-23: Auto-play: while Faces of Elation is up the Ultimate goes to Aeon ★ Aha. In test fights that was up to 37% better than the damage dealer (one short fight with Sparxie: 1% worse).',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1086.624, atk: 465.696, def: 630.63, spd: 106 },
  ultResource: { key: 'energy', label: 'Energy', cost: 160, max: 160 },

  abilities: {
    basic: {
      name: 'Make Some Noise',
      text: "Deals Lightning DMG equal to 100% of the Trailblazer's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.5, 0.5], { toughness: 10 });
      },
    },
    skill: {
      name: 'Let the Storm Rage On',
      text: "Deals Lightning DMG equal to 60% of the Trailblazer's ATK to all enemies and gains 20 \"Certified Banger\".",
      tags: ['skill'],
      target: 'allEnemies',
      energy: 30,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(0.6), banger: flat(20) },
      run(a) {
        const { api, self } = a;
        const foes = api.enemies(self);
        for (const t of foes) a.hit(t, a.param('skill', 'dmg'), { toughness: 20 });
        api.gainCertifiedBanger(self, a.param('skill', 'banger') + count(self, NEXT_SKILL));
        self.data[NEXT_SKILL] = 0;
        if (a.eidolon >= 1) self.data[E1_STACKS] = Math.min(3, count(self, E1_STACKS) + 1);
        const punchline = Math.max(...api.allies(self).map(certifiedBanger));
        for (const t of foes) if (t.alive) dealElation(a, t, a.param('talent', 'dmg'), { label: `${NAME} That Smile Hits Different`, punchline });
      },
    },
    ult: {
      name: 'May the Trailblaze Fly You Starward',
      text:
        "The team gains 5 Punchline. One designated ally's CRIT DMG +50% for 3 turns, and Crowd Control debuffs on them are dispelled. If they have an Elation Skill, they gain 10 \"Certified Banger\" and immediately use it once, taking a fixed 20 Punchline into account. Otherwise their action advances by 50%.",
      tags: [],
      target: 'singleAlly',
      energy: 5,
      params: { critDmg: ult(0.5), turns: flat(3), advance: flat(0.5), banger: flat(10), fixed: flat(20), punchline: flat(5) },
      run(a) {
        const { api, self, target } = a;
        api.gainPunchline(a.param('ult', 'punchline'), self);
        // Faces of Elation ★ Plot Armor (4.7): more CRIT DMG, and for the whole team.
        const ascended = ascension(api, self) > 0;
        const critDmg = a.param('ult', 'critDmg') + byAscension(api, self, 0.2, 0.3);
        for (const u of ascended ? api.allies(self).filter(isTeamUnit) : [target]) {
          api.addBuff(u, { id: ULT_CRIT, name: 'May the Trailblaze Fly You Starward', kind: 'buff', duration: a.param('ult', 'turns'), modifiers: [{ stat: 'critDmg', value: critDmg }] }, { source: self });
        }
        if (a.eidolon >= 2) api.addBuff(target, { id: E2_ELATION, name: 'History in the Making...', kind: 'buff', duration: 2, modifiers: [{ stat: 'elation', value: 0.12 }] }, { source: self });
        const more = 2 * count(self, E1_STACKS);
        self.data[E1_STACKS] = 0;
        if (hasElationSkill(target)) {
          api.gainCertifiedBanger(target, a.param('ult', 'banger') + more);
          if (ascended && target.defId === AEON_AHA) queuePlotArmor(a, target);
          api.queueElationSkill(target, { fixedPunchline: a.param('ult', 'fixed') });
        } else {
          api.advanceAction(target, a.param('ult', 'advance'), self);
        }
      },
    },
    talent: {
      name: 'That Smile Hits Different',
      text:
        'After using an attack, regenerates a fixed 10 Energy and the team gains 3 Punchline. While the Trailblazer holds "Certified Banger", the Skill also deals 30% Lightning Elation DMG to all enemies, counting the highest "Certified Banger" among all allies.',
      tags: ['elation'],
      target: 'none',
      params: { dmg: skill(0.3), energy: flat(10), punchline: flat(3) },
    },
    elationSkill: {
      name: 'I Said "Elation," Did I Stutter?',
      text: 'Deals 8 instances of 20% Lightning Elation DMG to random enemies, then 60% Lightning Elation DMG split evenly among all enemies.',
      tags: ['elation'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { hits: flat(8), bounce: skill(0.2), final: skill(0.6) },
      run(a) {
        const { api, self } = a;
        if (a.eidolon >= 4) {
          const def: BuffDef = { id: E4_VULN, name: 'Save the World. Just Because.', kind: 'debuff', duration: 2, modifiers: [{ stat: 'vulnerability', value: 0.1 }] };
          for (const e of api.enemies(self)) api.addBuff(e, def, { source: self });
        }
        if (a.eidolon >= 6) api.addBuff(self, { id: E6_CRIT, name: 'The Cosmic Legend Cometh!', kind: 'buff', duration: 3, modifiers: [{ stat: 'critDmg', value: 1 }] }, { source: self });
        const hit = (target: UnitState, multiplier: number, toughness = 0) =>
          dealElation(a, target, multiplier * (1 + count(self, PLOT_ARMOR)), { label: `${NAME} I Said "Elation," Did I Stutter?`, slot: 'elationSkill', punchline: elationSkillPunchline(api), toughness });
        for (let i = 0; i < a.param('elationSkill', 'hits'); i++) {
          const target = pickRandom(api, api.enemies(self));
          if (target) hit(target, a.param('elationSkill', 'bounce'));
        }
        const foes = api.enemies(self);
        for (const t of foes) hit(t, a.param('elationSkill', 'final') / foes.length, 20 / foes.length);
      },
    },
    technique: {
      name: 'We Are So Back!',
      text: "At the start of the next battle, all allies' Elation +30% (low chance) or +20% (high chance) for 3 turns.",
      tags: [],
      target: 'none',
      params: { low: flat(0.3), high: flat(0.2), turns: flat(3) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, critRate: 0.12, critDmg: 0.133 },
    a2: { name: 'On Cloud Nine', text: "For every 200 of the Trailblazer's ATK above 1000, their Elation +10%, up to +60%." },
    a4: { name: 'Screw It, We Ball', text: 'CRIT Rate +15%. After the Ultimate, recovers 1 Skill Point.' },
    a6: { name: "Aha, Sic 'Em!", text: 'After an ally uses an Elation Skill, the Trailblazer\'s next Skill gives 2 more "Certified Banger".' },
  },

  eidolons: {
    1: { name: 'Believe In the Light', text: 'After the Skill, the next Ultimate gives its target 2 more "Certified Banger". Stacks up to 3 times.' },
    2: { name: 'History in the Making...', text: 'The Ultimate also gives its target Elation +12% for 2 turns.' },
    3: { name: 'Into the Spotlight', text: 'Skill +2, Talent +2, Elation Skill +1.', levelBoosts: { skill: 2, talent: 2, elationSkill: 1 } },
    4: { name: 'Save the World. Just Because.', text: 'Using the Elation Skill makes enemies take 10% more DMG for 2 turns.' },
    5: { name: 'Love & Courage: Always in Style', text: 'Ultimate +2, Basic ATK +1, Elation Skill +1.', levelBoosts: { ult: 2, basic: 1, elationSkill: 1 } },
    6: { name: 'The Cosmic Legend Cometh!', text: "Using the Elation Skill raises the Trailblazer's CRIT DMG by 100% for 3 turns." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;

    ctx.on('afterAttack', ({ unit }) => {
      if (!me(unit)) return;
      api.gainEnergy(self, ctx.param('talent', 'energy'), { fixed: true });
      api.gainPunchline(ctx.param('talent', 'punchline'), self);
    });

    ctx.on('damageDealt', ({ result }) => {
      if (count(self, PLOT_ARMOR) > 0 && me(result.request.source) && result.request.slot === 'elationSkill') self.data[PLOT_ARMOR_DMG] = count(self, PLOT_ARMOR_DMG) + result.damage;
    });

    if (ctx.traces.a2) api.addAura(self, 'trailblazer-elation.a2', me, [{ stat: 'elation', value: () => elationFromAtk(ctx) }]);
    if (ctx.traces.a4) {
      api.addAura(self, 'trailblazer-elation.a4', me, [{ stat: 'critRate', value: 0.15 }]);
      ctx.on('afterAction', ({ unit, slot }) => {
        if (me(unit) && slot === 'ult') api.gainSP(1, self);
      });
    }
    if (ctx.traces.a6) {
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.side === self.side && slot === 'elationSkill') self.data[NEXT_SKILL] = count(self, NEXT_SKILL) + 2;
      });
    }

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      const value = rolls(ctx, HEARTY_LAUGHTER_CHANCE) ? ctx.param('technique', 'low') : ctx.param('technique', 'high');
      const def: BuffDef = { id: LAUGHTER, name: 'We Are So Back!', kind: 'buff', duration: ctx.param('technique', 'turns'), modifiers: [{ stat: 'elation', value }] };
      for (const u of api.allies(self)) if (isTeamUnit(u)) api.addBuff(u, def, { source: self });
    });
  },

  policy: trailblazerPolicy,
};
