/**
 * Hearthlorn — 5★ Harmony, Physical (5.0 BETA). Archetype: supporter for one teammate, the "First Mate", who also attacks a lot. What the First Mate gets
 * depends on the "Filmset": buffs for Skill DMG without a Finality character in the team, for Contra-Time and Contra-Break DMG with one.
 *
 * Shows (5.0 engine additions, see docs/ENGINE.md 5zh):
 *  - A unit that only its own effects can advance (`CANNOT_BE_ADVANCED_FLAG`, Voyage).
 *  - A character outside the Path of Finality with a Finality state and a "Contra-Time Overture" (`finalityChorusStart`).
 * And, with tools that were already there:
 *  - An Enhanced Skill that also comes as a Follow-Up ATK (`queueFollowUp` with `uses`), one function for both (`joinMyVoyage`).
 *  - Buffs for "whoever is the First Mate now", as auras that ask for them live.
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { CharacterKit, DamageTag, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { CANNOT_BE_ADVANCED_FLAG, DIRECT_UPGRADE_FLAG, isDeparted } from '../../core/types';
import { finalityState, FINALITY_TRACE, hasFinalityCharacter, setFinalityState } from '../finality';
import { combatStarter, isTeamUnit, onTeamAttack } from '../helpers';
import { autoTargetEnemy } from '../runtime';

const NAME = 'Hearthlorn';
/** Buff ids */
export const FIRST_MATE = 'hearthlorn.firstMate';
export const VOYAGE = 'hearthlorn.voyage';
export const OVERTURE = 'hearthlorn.overture';
export const RES_PEN = 'hearthlorn.ult';
export const DEF_DOWN = 'hearthlorn.e1';
const UPGRADE = 'hearthlorn.upgrade';
/** self.data keys: Course, and how often each Follow-Up ATK trigger was used since its last reset. */
export const COURSE = 'hearthlornCourse';
const A2_USED = 'hearthlornA2Used';
const ULT_USED = 'hearthlornUltUsed';
const OVERTURES = 'hearthlornOvertures';

const count = (u: UnitState, key: string): number => Number(u.data[key] ?? 0);
const inVoyage = (u: UnitState): boolean => u.buffs.some((b) => b.def.id === VOYAGE);

/** The ally who is the First Mate now, also while Departed. */
export function firstMateOf(ctx: Pick<KitContext, 'api' | 'self'>): UnitState | undefined {
  return ctx.api.allies(ctx.self, { includeDeparted: true }).find((u) => u.buffs.some((b) => b.def.id === FIRST_MATE && b.sourceId === ctx.self.id));
}

/** Who should be the First Mate: the ally picked in the team planner, else a Finality teammate (not the Trailblazer, if there is another), else the highest ATK. */
export function firstMateTarget(ctx: KitContext): UnitState | undefined {
  const { api, self } = ctx;
  const others = api.allies(self).filter((u) => u.id !== self.id && u.kind === 'character');
  const preferred = self.data.skillTargetId as string | undefined;
  const finality = others.filter((u) => u.path === 'finality');
  return others.find((u) => u.id === preferred)
    ?? finality.find((u) => !u.defId.startsWith('trailblazer')) ?? finality[0]
    ?? others.reduce<UnitState | undefined>((b, u) => (!b || api.total(u, 'atk') > api.total(b, 'atk') ? u : b), undefined);
}

function gainCourse(ctx: KitContext, n: number): void {
  const max = ctx.param('skill', 'maxCourse') + (ctx.eidolon >= 2 ? 10 : 0);
  ctx.self.data[COURSE] = Math.min(max, count(ctx.self, COURSE) + n);
}

/** The Enhanced Skill, in his own turn or as a Follow-Up ATK. */
function joinMyVoyage(ctx: KitContext, tags: DamageTag[]): void {
  const { api, self } = ctx;
  gainCourse(ctx, ctx.param('enhancedSkill', 'course'));
  const label = `${NAME} ${hearthlorn.abilities.enhancedSkill!.name}`;
  const hit = (target: UnitState, multiplier: number, toughness: number) =>
    api.dealDamage({ source: self, target, label, slot: 'enhancedSkill', tags, element: 'physical', scaling: 'atk', multiplier, toughness });
  const foes = api.enemies(self);
  if (ctx.eidolon >= 1) {
    for (const t of foes) {
      api.addBuff(t, { id: DEF_DOWN, name: 'Call Me Mikhail', kind: 'debuff', duration: 3, modifiers: [{ stat: 'defReduction', value: 0.15 }] }, { source: self });
    }
  }
  for (const t of foes) if (t.alive) hit(t, ctx.param('enhancedSkill', 'dmg'), 10);
  for (let i = 0; ctx.eidolon >= 6 && i < 3; i++) {
    const alive = api.enemies(self);
    if (alive.length > 0) hit(alive[Math.floor(api.rng() * alive.length)]!, 1.2, 0);
  }
}

function queueVoyageAttack(ctx: KitContext, cause: string): void {
  const { api, self } = ctx;
  const tags: DamageTag[] = ['skill', 'followUp'];
  api.queueFollowUp(self, {
    label: `${NAME} ${hearthlorn.abilities.enhancedSkill!.name} (${cause})`, tags, uses: 'enhancedSkill',
    run: () => {
      joinMyVoyage(ctx, tags);
      api.gainEnergy(self, 30);
    },
  });
}

/** Skill, then the Enhanced Skill for as long as Voyage lasts. Basic ATK only without a Skill Point. Ultimate as soon as it is ready. */
const hearthlornPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (inVoyage(ctx.self)) return { slot: 'enhancedSkill' };
    const mate = firstMateTarget(ctx);
    return ctx.api.sp > 0 && mate ? { slot: 'skill', target: mate } : { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const hearthlorn: CharacterKit = {
  id: 'hearthlorn',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'into-the-next-storm',
  buffTarget: { uses: 'Skill, First Mate', auto: 'Finality teammate, else highest ATK' },
  path: 'harmony',
  element: 'physical',
  meta: {
    gameVersion: '5.0 beta (4.8.51)',
    releasedIn: '5.0',
    status: 'beta',
    sources: ['https://hsr.nanoka.cc/character/1602', 'https://static.nanoka.cc/hsr/4.8.51/en/character/1602.json'],
    guesses: [
      'Voyage: "his own sources" = every effect he wears or has himself, not only the two lee named: also Shine Bright Like Her and Sprightly Vonwacq (with his Technique he is already in Voyage when the battle starts).',
      'Voyage: the Dance! Dance! Dance! or Shine Bright Like Her of a teammate still does nothing for him, the other allies get it. His own one advances him and them.',
    ],
    notes: [
      'BETA: numbers from nanoka build 4.8.51 (2026-12-25), they can change until release.',
      'Confirmed by lee 2026-12-25: the Skill\'s 350 Finality Energy are fixed and always count, whoever leads.',
      'Confirmed by lee 2026-12-25: E1: Course is no longer deducted when Voyage ends.',
      'Energy (nanoka sp_base): Basic ATK 20, Skill 30, Enhanced Skill 30, Ultimate 5.',
      'Confirmed by lee 2026-12-25: Course comes when an attack of the First Mate begins, so it already counts for that attack. Every attack of the First Mate counts, Follow-Up ATKs too, attacks of their memosprite do not.',
      'Confirmed by lee 2026-12-25: Voyage lasts 3 of his turns and loses 1 at the start of each: Skill, Enhanced Skill, Enhanced Skill, and at the start of the third turn it ends, so he can use the Skill again. With E1 it is Skill, Enhanced Skill, Skill.',
      'Confirmed by lee 2026-12-25: The end of Voyage deducts 75% of Course, rounded down: 20 becomes 5, 10 becomes 3.',
      'From lee 2026-12-30 (beta change, replaces "nothing can advance him"): in Voyage teammates cannot advance him, but his own sources can: his own Dance! Dance! Dance! and Eagle of Twilight Line. nanoka 4.8.52 says it the same way: no advance "from ally targets".',
      'Confirmed by lee 2026-12-25: Enhanced Skill as a Follow-Up ATK: counts as using a Skill and as a Follow-Up ATK, its DMG is both, and it gives 30 Energy. It gives 1 Course and has E1 and E6 like the normal one. It can be used outside Voyage.',
      'Confirmed by lee 2026-12-25: Trailblaze Filmset: "outside of their turn" = not between the start and the end of a turn or extra turn of the First Mate. The 30% come on top of the 60%.',
      'Confirmed by lee 2026-12-25: Trailblaze Filmset: the Follow-Up ATK comes after the First Mate\'s Ultimate is over.',
      'Confirmed by lee 2026-12-25: Finality Filmset: the 15% for all allies\' base Contra-Time DMG is always on, also outside Finality Chorus.',
      'Confirmed by lee 2026-12-25: Finality Filmset: the First Mate\'s DMG is upgraded for as long as Hearthlorn is in his state. A new First Mate gets it at once and the old one loses it.',
      'Confirmed by lee 2026-12-25: Overture: comes once per Finality Chorus. It is used up after 4 times without a turn of his own in between. The 15% last 3 turns of the First Mate and stay with whoever got them.',
      'Confirmed by lee 2026-12-25: A4: a Departed First Mate is not "on the field". The CRIT Rate also counts for the 100% itself, so anything above is wasted.',
      'Confirmed by lee 2026-12-25: A6: whole points of SPD above 120, checked live with all SPD buffs. With E4 everything doubles, the first 30% too.',
      'Confirmed by lee 2026-12-25: E1: the DEF reduction comes before the DMG of the same Enhanced Skill and cannot be resisted.',
      'Confirmed by lee 2026-12-25: E6: "continuous buff effects" = the Talent\'s, E2\'s and E6\'s bonuses, for Hearthlorn himself too. The Energy or Finality Energy of the Skill is not doubled, the CRIT DMG neither.',
      'Confirmed by lee 2026-12-25: E6: the 3 extra hits are Skill DMG of the same Enhanced Skill and take no Toughness (nanoka lists none).',
      'Confirmed by lee 2026-12-25: E6 in the Trailblaze Filmset: 120% of the original DMG is a multiplier of its own, only for DMG that counts as Skill DMG.',
      'Confirmed by lee 2026-12-25: Technique: the ally who starts the fight becomes the First Mate: the one picked in the team planner, else the first one whose attack Technique starts it, else the one with the highest Break Effect (the same rule as The Dahlia). The Skill gives its 30 Energy.',
      'Confirmed by lee 2026-12-25: The Ultimate takes 20 Toughness from every enemy. nanoka also lists 5 for a single target, but the text has no single hit.',
      'Confirmed by lee 2026-12-25: Hit split: the beta names none, so every attack is one hit per enemy.',
      'Confirmed by lee 2026-12-25: Himeko • Nova: he is a Trailblaze Companion and starts Companion Protocol: Decimation.',
      'Confirmed by lee 2026-12-25: Auto-play: Skill whenever Voyage is over and there is a Skill Point, Enhanced Skill during Voyage, Ultimate as soon as it is ready. The First Mate is the ally picked in the team planner, else a Finality teammate other than the Trailblazer, else the Trailblazer (Finality), else the highest ATK.',
      'Confirmed by lee 2026-12-25: The CRIT DMG only works while there is a First Mate, for both of them. The First Mate keeps everything after Voyage ends, until the Skill names somebody else.',
      'Confirmed by lee 2026-12-25: A2: the First Mate\'s Skill, Enhanced Skill and Assist Skill all count. The Follow-Up ATK comes after that Skill is over. It is ready from the start of the battle.',
      'Confirmed by lee 2026-12-25: E6: the Overture\'s 15% go to Hearthlorn too. For HoYoverse "continuous buff effects" may not include a timed buff, so compare it with the next beta version.',
    ],
  },
  baseStats: { hp: 1164.24, atk: 620.928, def: 485.1, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 220, max: 220 },

  abilities: {
    basic: {
      name: 'Rod Cast at Tides',
      text: "Deals Physical DMG equal to 100% of Hearthlorn's ATK to one enemy. Cannot be used during Voyage.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
      canUse: ({ self }) => !inVoyage(self),
    },
    skill: {
      name: 'Be My Lighthouse',
      text:
        'Makes one other ally character the "First Mate" (only the newest one). Without a Finality character in the team they regenerate a fixed 20 Energy, with one the team gains a fixed 350 Finality Energy. ' +
        'Then Hearthlorn enters "Voyage" for 3 turns: his Skill is enhanced, he cannot use his Basic ATK, and allies cannot advance him. Every attack of the First Mate gives him 1 "Course" (max 20). ' +
        'CRIT DMG of both +20% and +3% per "Course". When Voyage ends he loses 75% of his "Course".',
      tags: [],
      target: 'singleAlly',
      excludesSelf: true,
      energy: 30,
      params: {
        energy: flat(20), finalityEnergy: flat(350), turns: flat(3), maxCourse: flat(20), critDmg: skill(0.2),
        perCourse: table([0.01, 0.012, 0.014, 0.016, 0.018, 0.02, 0.0225, 0.025, 0.0275, 0.03, 0.032, 0.034, 0.036, 0.038, 0.04]),
      },
      canUse: ({ self }) => !inVoyage(self),
      run(a) {
        const { api, self, target } = a;
        if (!target || target.side !== self.side) return;
        const old = firstMateOf(a);
        if (old && old.id !== target.id) api.removeBuff(old, FIRST_MATE);
        api.addBuff(target, { id: FIRST_MATE, name: 'First Mate', kind: 'buff', dispellable: false }, { source: self });
        if (hasFinalityCharacter(api, self)) api.gainFinalityEnergy(self, a.param('skill', 'finalityEnergy'), { fixed: true });
        else api.gainEnergy(target, a.param('skill', 'energy'), { fixed: true, by: self });
        const duration = a.param('skill', 'turns') - (a.eidolon >= 1 ? 1 : 0);
        api.addBuff(self, { id: VOYAGE, name: 'Voyage', kind: 'buff', dispellable: false, duration, tick: 'holderTurnStart', flags: [CANNOT_BE_ADVANCED_FLAG] }, { source: self });
        if (a.eidolon >= 1) queueVoyageAttack(a, 'E1');
      },
    },
    enhancedSkill: {
      name: 'Join My Voyage',
      text: "Gains 1 \"Course\" and deals Physical DMG equal to 200% of Hearthlorn's ATK to all enemies. Costs no Skill Point.",
      tags: ['skill'],
      target: 'allEnemies',
      sp: 0,
      energy: 30,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(2), course: flat(1) },
      canUse: ({ self }) => inVoyage(self),
      run: (a) => joinMyVoyage(a, ['skill']),
    },
    ult: {
      name: 'A New Era Roars for You!',
      text: "Gains 3 \"Course\" and all allies' All-Type RES PEN +25% for 3 turns. Then deals Physical DMG equal to 300% of Hearthlorn's ATK to all enemies.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      // nanoka: grows like a Skill (150% at Lv1); the RES PEN starts at 15%.
      params: { dmg: skill(3), resPen: table([0.15, 0.16, 0.17, 0.18, 0.19, 0.2, 0.2125, 0.225, 0.2375, 0.25, 0.26, 0.27, 0.28, 0.29, 0.3]), turns: flat(3), course: flat(3) },
      run(a) {
        const { api, self } = a;
        gainCourse(a, a.param('ult', 'course'));
        for (const u of api.allies(self).filter(isTeamUnit)) {
          api.addBuff(u, { id: RES_PEN, name: 'A New Era Roars for You!', kind: 'buff', duration: a.param('ult', 'turns'), modifiers: [{ stat: 'resPen', value: a.param('ult', 'resPen') }] }, { source: self });
        }
        for (const t of api.enemies(self)) a.hit(t, a.param('ult', 'dmg'), { toughness: 20 });
        if (a.traces.a4) api.gainSP(1, self);
      },
    },
    talent: {
      name: 'Star by Star, the Clockhand Runs',
      text:
        "Trailblaze Filmset (no Finality character in the team): the First Mate's Skill DMG +60%, and 30% more outside of their turn. After the First Mate's Ultimate Hearthlorn uses the Enhanced Skill as a Follow-Up ATK, " +
        "once per turn of his. Finality Filmset: the First Mate has a 25% Contra-Time DMG Boost, and their Direct DMG is upgraded to Contra-Time DMG while Hearthlorn is in Finality: Contra-Time. " +
        'Contra-Time Overture: Hearthlorn uses the Enhanced Skill as a Follow-Up ATK, and the First Mate gets 15% more Contra-Time DMG Boost for 3 turns, up to 4 times until his next turn.',
      tags: [],
      target: 'none',
      params: {
        skillDmg: table([0.4, 0.42, 0.44, 0.46, 0.48, 0.5, 0.525, 0.55, 0.575, 0.6, 0.62, 0.64, 0.66, 0.68, 0.7]), offTurn: flat(0.3),
        boost: table([0.15, 0.16, 0.17, 0.18, 0.19, 0.2, 0.2125, 0.225, 0.2375, 0.25, 0.26, 0.27, 0.28, 0.29, 0.3]), overture: flat(0.15), overtureTurns: flat(3), overtures: flat(4),
      },
    },
    technique: {
      name: 'Forsaken of the Shore',
      text: 'Hearthlorn starts the battle with 5 "Course" and uses the Skill once on the ally who starts the fight, without Skill Points.',
      tags: [],
      target: 'none',
      params: { course: flat(5) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, hpPct: 0.18, spdFlat: 5 },
    a2: { name: 'The Course Through Fog', text: 'After the First Mate uses their Skill, Hearthlorn uses the Enhanced Skill as a Follow-Up ATK. Works once, and again after Voyage ends.' },
    a4: { name: 'The Stride Without Rest', text: 'While the First Mate is on the field, CRIT Rate +100%. The Ultimate recovers 1 Skill Point.' },
    a6: { name: 'The Dream From Youth', text: 'At 120 SPD or more, DMG +30%, and 1% more for every point of SPD above it (at most 200 points).' },
  },

  eidolons: {
    1: { name: 'Call Me Mikhail', text: 'After the Skill, uses the Enhanced Skill as a Follow-Up ATK, and Voyage is 1 turn shorter. "Course" is no longer lost. The Enhanced Skill reduces the DEF of enemies by 15% for 3 turns.' },
    2: {
      name: 'From Golden Harbor, I Sailed Anew',
      text: 'SPD +20%, maximum "Course" +10, and 10 "Course" at the start of the battle. The First Mate also gets 2% Skill DMG per "Course" (Trailblaze Filmset) or a 1% Contra-Time DMG Boost per "Course" (Finality Filmset).',
    },
    3: { name: 'Yet Reefs of Dark Beset My Tale', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'Afar Stood Hearth and Home Forlorn', text: 'The DMG bonus of The Dream From Youth is doubled.' },
    5: { name: 'I Dwelt Not On the Wreck of Yore', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: {
      name: 'No Stranger to This Unmoored Voyage',
      text:
        "The First Mate's Skill DMG is 120% of the original (Trailblaze Filmset), or their Contra-Time DMG has 15% Final Amplification (Finality Filmset). Hearthlorn has the First Mate's lasting bonuses too. " +
        "The Course Through Fog is ready again at the start of each of his turns. The Enhanced Skill deals 3 more hits of 120% of his ATK on random enemies.",
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.data[FINALITY_TRACE] = true;
    const me = (u: UnitState) => u.id === self.id;
    const isMate = (u: UnitState) => u.buffs.some((b) => b.def.id === FIRST_MATE && b.sourceId === self.id);
    const finality = () => hasFinalityCharacter(api, self);
    /** Who has the bonuses of the First Mate: E6 gives them to Hearthlorn as well, while there is a First Mate. */
    const crew = (u: UnitState) => isMate(u) || (ctx.eidolon >= 6 && me(u) && !!firstMateOf(ctx));

    // Innate Trace: the Filmset for the whole team.
    api.addAura(self, 'hearthlorn.innate', (u) => u.side === self.side && isTeamUnit(u), [
      { stat: 'critDmg', value: () => (finality() ? 0 : 0.35) },
      { stat: 'contraTimeBase', value: () => (finality() ? 0.15 : 0) },
    ]);

    // Skill: CRIT DMG for both.
    const course = () => count(self, COURSE);
    api.addAura(self, 'hearthlorn.skill', (u) => isMate(u) || (me(u) && !!firstMateOf(ctx)), [
      { stat: 'critDmg', value: () => ctx.param('skill', 'critDmg') + ctx.param('skill', 'perCourse') * course() },
    ]);
    onTeamAttack(ctx, ({ unit }) => { if (isMate(unit) && self.alive) gainCourse(ctx, 1); });

    // Talent, E2 and E6: what the First Mate gets.
    const acting = new Set<string>();
    ctx.on('turnStart', ({ unit }) => { acting.add(unit.id); });
    ctx.on('extraTurnStart', ({ unit }) => { acting.add(unit.id); });
    ctx.on('turnEnd', ({ unit }) => { acting.delete(unit.id); });
    ctx.on('extraTurnEnd', ({ unit }) => { acting.delete(unit.id); });
    const perCourse = (value: number) => (ctx.eidolon >= 2 ? value * course() : 0);
    const bonuses: StatModifier[] = [
      { stat: 'dmgBoost', value: (q) => (finality() ? 0 : ctx.param('talent', 'skillDmg') + (acting.has(q.holder.id) ? 0 : ctx.param('talent', 'offTurn')) + perCourse(0.02)), when: { tags: ['skill'] } },
      { stat: 'contraTimeBoost', value: () => (finality() ? ctx.param('talent', 'boost') + perCourse(0.01) : 0) },
    ];
    if (ctx.eidolon >= 6) bonuses.push({ stat: 'finalAmplification', value: () => (finality() ? 0.15 : 0), when: { tags: ['contraTime'] } });
    api.addAura(self, 'hearthlorn.talent', crew, bonuses);
    if (ctx.eidolon >= 6) {
      ctx.on('beforeHit', ({ req }) => {
        if (self.alive && !finality() && req.tags.includes('skill') && crew(req.source)) req.finalMultiplier = (req.finalMultiplier ?? 1) * 1.2;
      });
    }

    // Finality: Contra-Time, for him during Finality Chorus and for the First Mate as long as he is in it.
    const syncUpgrade = () => {
      const on = self.alive && finalityState(self) === 'contraTime';
      for (const u of api.allies(self, { includeDeparted: true })) {
        const has = !!api.getBuff(u, UPGRADE);
        if (on && isMate(u) && !has) api.addBuff(u, { id: UPGRADE, name: hearthlorn.abilities.talent!.name, kind: 'neutral', dispellable: false, flags: [DIRECT_UPGRADE_FLAG] }, { source: self });
        else if (has && !(on && isMate(u))) api.removeBuff(u, UPGRADE);
      }
    };
    const mateMoved = ({ buff }: { buff: { def: { id: string } } }) => { if (buff.def.id === FIRST_MATE) syncUpgrade(); };
    ctx.on('buffApplied', mateMoved);
    ctx.on('buffRemoved', mateMoved);
    ctx.on('unitDefeated', ({ unit }) => { if (me(unit)) syncUpgrade(); });
    ctx.on('finalityChorusStart', () => {
      if (!self.alive) return;
      setFinalityState(ctx, 'contraTime');
      syncUpgrade();
      overture();
    });
    ctx.on('finalityChorusEnd', () => {
      setFinalityState(ctx, undefined);
      syncUpgrade();
    });
    const overture = () => {
      if (count(self, OVERTURES) >= ctx.param('talent', 'overtures')) return;
      self.data[OVERTURES] = count(self, OVERTURES) + 1;
      queueVoyageAttack(ctx, 'Contra-Time Overture');
      for (const u of api.allies(self).filter(crew)) {
        api.addBuff(u, { id: OVERTURE, name: 'Contra-Time Overture', kind: 'buff', duration: ctx.param('talent', 'overtureTurns'), modifiers: [{ stat: 'contraTimeBoost', value: ctx.param('talent', 'overture') }] }, { source: self });
      }
    };

    // Follow-Up ATKs behind the First Mate's Skill (A2) and Ultimate (Talent).
    ctx.on('afterAction', ({ unit, slot }) => {
      if (!isMate(unit) || !self.alive) return;
      if (ctx.traces.a2 && (slot === 'skill' || slot === 'enhancedSkill') && !self.data[A2_USED]) {
        self.data[A2_USED] = true;
        queueVoyageAttack(ctx, hearthlorn.traces.a2!.name);
      }
      if (slot === 'ult' && !finality() && !self.data[ULT_USED]) {
        self.data[ULT_USED] = true;
        queueVoyageAttack(ctx, hearthlorn.abilities.talent!.name);
      }
    });
    ctx.on('turnStart', ({ unit }) => {
      if (!me(unit)) return;
      self.data[ULT_USED] = false;
      self.data[OVERTURES] = 0;
      if (ctx.eidolon >= 6) self.data[A2_USED] = false;
    });
    ctx.on('buffRemoved', ({ buff }) => {
      if (buff.def.id !== VOYAGE || buff.holderId !== self.id) return;
      self.data[A2_USED] = false;
      if (ctx.eidolon < 1) self.data[COURSE] = course() - Math.floor(0.75 * course() + 1e-9);
    });

    if (ctx.traces.a4) {
      const mateOnField = () => {
        const mate = firstMateOf(ctx);
        return !!mate && mate.alive && !isDeparted(mate);
      };
      api.addAura(self, 'hearthlorn.a4', me, [{ stat: 'critRate', value: () => (mateOnField() ? 1 : 0) }]);
    }
    if (ctx.traces.a6) {
      const dream = () => {
        const over = Math.floor(api.total(self, 'spd') - 120 + 1e-9);
        return over < 0 ? 0 : (0.3 + 0.01 * Math.min(200, over)) * (ctx.eidolon >= 4 ? 2 : 1);
      };
      api.addAura(self, 'hearthlorn.a6', me, [{ stat: 'dmgBoost', value: dream }]);
    }
    if (ctx.eidolon >= 2) api.addAura(self, 'hearthlorn.e2', me, [{ stat: 'spdPct', value: 0.2 }]);

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 2) gainCourse(ctx, 10);
      if (!ctx.techniqueUsed) return;
      gainCourse(ctx, ctx.param('technique', 'course'));
      const mate = combatStarter(ctx);
      if (mate) api.useAbility(self, 'skill', mate);
    });
  },

  policy: hearthlornPolicy,
};
