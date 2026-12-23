/**
 * Aventurine • Waveflair — 5★ Elation, Quantum. Archetype: main DPS fed by the team. Attacks of his teammates give him Fervor and Punchline; at 10
 * Fervor he uses his Elation Skill on his own, and his next one in an Aha Instant is a stronger version that spends all Fervor. Works
 * with other Elation characters (Elation for the team) or as the only one (Follow-Up ATKs and a faster Aha). 4.5. No EX Eidolon.
 *
 * Shows (4.5 engine additions, see docs/ENGINE.md 5zd):
 *  - A trace with two versions, chosen once at the start of the battle (A4: `self.data[ALONE]`).
 *  - `api.addAhaSpd`: more SPD for Aha until the next Aha Instant is over.
 *  - Elation DMG that is also Follow-Up ATK DMG (`dealElation(..., { followUp: true })`).
 * And, with tools that were already there:
 *  - A counter with thresholds (`gainFervor`): crossing 10 upwards queues one Elation Skill with a fixed Punchline.
 *  - Two versions of one ability slot (`allInNow`, `displayName`).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { isDeparted } from '../../core/types';
import { AEON_AHA, ascension, byAscension, certifiedBanger, dealElation, elationCharacters, elationSkillPunchline, isCertifiedBanger } from '../elation';
import { isTeamUnit, pickRandom } from '../helpers';
import { BASIC_SLOTS, SKILL_SLOTS } from '../lightcones/common';
import { multiHit, openingToughness, totalWithoutConversions } from '../runtime';

const NAME = 'Aventurine • Waveflair';
/** Ultimate SPD per level (nanoka 4.8): none of the usual curves. */
const ULT_SPD_PCT = [0.12, 0.138, 0.156, 0.174, 0.192, 0.21, 0.2325, 0.255, 0.2775, 0.3, 0.318, 0.336, 0.354, 0.372, 0.39];
/** self.resources key */
export const FERVOR = 'fervor';
/** Buff ids */
export const ULT_SPD = 'aventurinewaveflair.highTide';
export const A6_CRIT = 'aventurinewaveflair.gildedDreams';
export const E4_DEF = 'aventurinewaveflair.sunlight';
/** self.data keys */
/** His Talent has used an Elation Skill: the next Elation Skill in one is "All In!". */
export const NEXT_ALL_IN = 'awNextAllIn';
/** He was the only Elation character at the start of the battle (A4). */
export const ALONE = 'awAlone';
/** Aeon ★ Aha was his only Elation teammate at the start of the battle (Faces of Elation ★ Three-Card Monte, 4.7). */
export const WITH_AHA = 'awWithAha';
/** Elation Skills used (E6). */
const USES = 'awElationSkills';
/** A6 triggers since his last Skill. */
const A6_COUNT = 'awGildedDreams';

const CHEERS = "Cheers! To Summer's Blaze";
const ALL_IN = "All In! To Summer's Blaze";

export const fervor = (u: UnitState): number => u.resources[FERVOR] ?? 0;
/** Faces of Elation ★ Three-Card Monte (4.7) is on: A4's version for the only Elation character works too, and better. */
const threeCardMonte = (ctx: KitContext): boolean => !!ctx.self.data[WITH_AHA] && ascension(ctx.api, ctx.self) > 0;
const alone = (ctx: KitContext): boolean => ctx.traces.a4 && (!!ctx.self.data[ALONE] || threeCardMonte(ctx));

/** Is the Elation Skill used right now "All In!"? */
function allInNow(ctx: KitContext): boolean {
  if (ctx.eidolon >= 6 && Number(ctx.self.data[USES] ?? 0) >= 2) return true;
  return !!ctx.api.ahaInstant && !!ctx.self.data[NEXT_ALL_IN];
}

/** Every gain of Fervor goes through here: each threshold it crosses upwards queues one Elation Skill. */
function gainFervor(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  const before = fervor(self);
  const after = Math.min(ctx.eidolon >= 2 ? 50 : ctx.param('talent', 'max'), before + n);
  self.resources[FERVOR] = after;
  const first = ctx.param('talent', 'need');
  const thresholds = ctx.eidolon >= 2 ? [10, 20, 30, 40, 50] : ctx.eidolon >= 1 ? [10, 20, 30] : [first];
  // "After this use, the next Elation Skill in the Aha Instant": only the Talent's own ones, not one a teammate gives him (Trailblazer (Elation)).
  const enhance = () => void (self.data[NEXT_ALL_IN] = true);
  for (const t of thresholds) if (before < t && after >= t) api.queueElationSkill(self, { fixedPunchline: ctx.param('talent', 'fixed'), after: enhance });
}

/** Skill and Ultimate while he holds Certified Banger: Elation DMG to all enemies. */
function bangerDamage(ctx: KitContext, key: 'skill' | 'ult', ability: string): void {
  const punchline = certifiedBanger(ctx.self);
  if (punchline <= 0) return;
  for (const t of ctx.api.enemies(ctx.self)) dealElation(ctx, t, ctx.param('talent', key), { label: `${NAME} ${ability} (Elation)`, punchline });
}

/** Skill whenever there is a Skill Point (it also resets A6). Ultimate as soon as it is ready. */
const waveflairPolicy: RotationPolicy = {
  chooseAction: (ctx) => ({ slot: ctx.api.sp > 0 ? 'skill' : 'basic' }),
  wantsUlt: () => true,
};

export const aventurineWaveflair: CharacterKit = {
  id: 'aventurinewaveflair',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'summer-rides-the-surf',
  path: 'elation',
  element: 'quantum',
  participantId: 156,
  attackTechnique: true,
  meta: {
    gameVersion: '4.8',
    releasedIn: '4.5',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1513',
      'https://static.nanoka.cc/hsr/4.8/en/character/1513.json',
      'https://honkai-star-rail.fandom.com/wiki/Aventurine_%E2%80%A2_Waveflair',
      'https://www.hoyolab.com/article/46712423',
    ],
    notes: [
      'Numbers from nanoka 4.8 (the same as in 4.7). Hit split of the Basic ATK, and no Toughness from the extra Fervor hits: wiki.',
      'A4 as the only Elation character: the 25 SPD for Aha adds up with every teammate attack until an Aha Instant ends (HoYoLAB guide 46712423, tested by its author).',
      'His Innate Trace "Faces of Elation ★ Three-Card Monte" works while Aeon ★ Aha (4.7) holds "Faces of Elation", with higher numbers from Aeon ★ Aha\'s E2 on.',
      'Confirmed by lee 2026-12-23: Fervor: "Cheers!" comes when Fervor crosses 10 upwards (E1: 20 and 30, E2: 40 and 50 too), once for each number. It can come again only after "All In!" has taken Fervor back below that number. Fervor past the maximum is lost.',
      'Confirmed by lee 2026-12-23: "Cheers!" waits in line behind Ultimates, Follow-Up ATKs and extra turns that were ready before it. It is no Aha Instant: no Certified Banger for the team, and the team\'s Punchline stays.',
      'Confirmed by lee 2026-12-23: "All In!" is prepared once a "Cheers!" from his Talent is over, and it stays ready until his next Elation Skill in an Aha Instant (extra ones, Yao Guang\'s Ultimate, included). An Elation Skill that a teammate lets him use (Trailblazer (Elation)) neither prepares nor uses it up.',
      'Confirmed by lee 2026-12-23: "All In!": the Fervor is consumed at the start of the extra hits, and the extra hits come after the 10 normal ones. Fervor gained after that stays. Each random hit picks its target anew.',
      'Confirmed by lee 2026-12-23: "All In!" gives the same 5 Energy as "Cheers!".',
      'Confirmed by lee 2026-12-23: "Teammate" includes memosprites (Little Ica, the Songbirds), and attacks of summons count for their owner. Every attack counts, also Elation Skills of others, Follow-Up ATKs and both halves of a joint attack.',
      'Confirmed by lee 2026-12-23: Talent: the extra turn applies to every Certified Banger he gets, also the 20 at the start, from the Technique and from A4.',
      'Confirmed by lee 2026-12-23: Talent: the Elation DMG of Skill and Ultimate comes after the normal hits and before the new Punchline and Fervor. It takes all his Certified Banger into account and only counts as Elation DMG.',
      'Confirmed by lee 2026-12-23: Ultimate: the SPD bonus comes after the hits. A second Ultimate restarts the 4 turns, it does not add up.',
      'Confirmed by lee 2026-12-23: A2: whole points of SPD above 140 count. SPD converted from another stat by a teammate does not (as confirmed for Silver Wolf LV.999).',
      'Confirmed by lee 2026-12-23: A4, with other Elation characters: his own bonus is 20% + 80% = 100%. It reaches memosprites. Which version he has is settled at the start of the battle; the bonus pauses while he is off the field.',
      'Confirmed by lee 2026-12-23: A4, alone: only the Elation Skills ("Cheers!" and "All In!") count as Follow-Up ATKs, with both tags, so they get every Follow-Up ATK bonus except DMG bonuses, which never work for Elation DMG. They count as one Follow-Up ATK per use.',
      "Confirmed by lee 2026-12-23: A4, alone: the 1 Punchline is on top of the Talent's 1, so 2 per teammate attack. Each 2 Certified Banger has its own turns.",
      'Confirmed by lee 2026-12-23: A4, alone: any Aha Instant ends the SPD bonus of Aha, extra ones included. It is flat SPD and has no maximum.',
      'Confirmed by lee 2026-12-23: A6: the 48% for all allies is one buff that restarts its 3 turns, it does not add up. With his own 48% he has 96%. It reaches memosprites.',
      'Confirmed by lee 2026-12-23: A6: what counts is an action of a teammate: Basic ATK, Skill, Ultimate (Enhanced versions and Assist Skills included, attack or not) and Follow-Up ATKs of characters, memosprites or summons. Elation Skills and Memosprite Skills do not. A Follow-Up ATK that uses the Skill (the extra Skill of Mortenax Blade, the automatic Skill of Seele) counts once.',
      'Confirmed by lee 2026-12-23: A6: the 6 triggers start again at the beginning of his Skill.',
      'Confirmed by lee 2026-12-23: Technique: it is an attack Technique (20 Toughness if he starts the fight), and its 2 Fervor count toward the first 10.',
      'Confirmed by lee 2026-12-23: E2: the 4 Fervor come after every Elation Skill and can trigger the next "Cheers!".',
      "Confirmed by lee 2026-12-23: E4: the DEF ignore comes before the Skill's hits, reaches memosprites, and does not add up.",
      'Confirmed by lee 2026-12-23: E6: "2 Elation Skills" counts every one in this battle, in an Aha Instant or not. Outside an Aha Instant "All In!" still deals its extra hits for all Fervor and keeps it.',
      'Confirmed by lee 2026-12-23: Auto-play: Skill whenever there is a Skill Point, else Basic ATK. Saving the Skill until the 6 triggers of A6 are used up was 5% better in one test team against 3 enemies and 2% to 20% worse everywhere else.',
      'Confirmed by lee 2026-12-23: Auto-play: Ultimate as soon as it is ready. Holding it until its SPD bonus runs out was between equal and 5% worse.',
      'Confirmed by lee 2026-12-23: The app keeps the DMG Boost Planar Sphere for him (nanoka recommends it): it helps the normal DMG of Skill and Ultimate, no main stat of a Sphere helps his Elation DMG.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Three-Card Monte: who is in the team is settled at the start of the battle. It needs his A4, and he keeps A4\'s version for teams with other Elation characters as well.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Three-Card Monte: the SPD reaches memosprites. The extra Fervor and Punchline come with every teammate attack, on top of the Talent and A4 (3 Punchline and 2 Fervor in total, at E2 of Aeon ★ Aha 4 and 3).',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1164.24, atk: 485.1, def: 606.375, spd: 107 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },

  abilities: {
    basic: {
      name: 'Dead Center, the Torrent Hits',
      text: "Deals Quantum DMG equal to 100% of Aventurine • Waveflair's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
      run: (a) => void multiHit(a, a.target, a.param('basic', 'dmg'), [0.25, 0.25, 0.25, 0.25], { toughness: 10 }),
    },
    skill: {
      name: 'Kill Shot, the Sands Boil',
      text: "Deals Quantum DMG equal to 240% of Aventurine • Waveflair's ATK to all enemies. Gains 4 Punchline and 4 Fervor.",
      tags: ['skill'],
      target: 'allEnemies',
      energy: 30,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(2.4), punchline: flat(4), fervor: flat(4) },
      run(a) {
        const { api, self } = a;
        self.data[A6_COUNT] = 0;
        if (a.eidolon >= 4) {
          const def: BuffDef = { id: E4_DEF, name: 'Sunlight Runs No Tab', kind: 'buff', duration: 3, modifiers: [{ stat: 'defIgnore', value: 0.18 }] };
          for (const u of api.allies(self)) if (isTeamUnit(u)) api.addBuff(u, def, { source: self });
        }
        for (const t of api.enemies(self)) a.hit(t, a.param('skill', 'dmg'), { toughness: 10 });
        bangerDamage(a, 'skill', 'Kill Shot, the Sands Boil');
        api.gainPunchline(a.param('skill', 'punchline'), self);
        gainFervor(a, a.param('skill', 'fervor'));
      },
    },
    ult: {
      name: 'Grand Slam, Crest That High Tide',
      text: "Deals Quantum DMG equal to 400% of Aventurine • Waveflair's ATK to all enemies. Gains 6 Punchline and 8 Fervor. His SPD +30% for 4 turns.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(4), punchline: flat(6), fervor: flat(8), spd: table(ULT_SPD_PCT), turns: flat(4) },
      run(a) {
        const { api, self } = a;
        for (const t of api.enemies(self)) a.hit(t, a.param('ult', 'dmg'), { toughness: 20 });
        bangerDamage(a, 'ult', 'Grand Slam, Crest That High Tide');
        api.gainPunchline(a.param('ult', 'punchline'), self);
        gainFervor(a, a.param('ult', 'fervor'));
        api.addBuff(self, { id: ULT_SPD, name: 'Grand Slam, Crest That High Tide', kind: 'buff', duration: a.param('ult', 'turns'), modifiers: [{ stat: 'spdPct', value: a.param('ult', 'spd') }] }, { source: self });
      },
    },
    talent: {
      name: 'Ante Up, the Abyss Answers',
      text:
        'His "Certified Banger" lasts 1 turn longer. After a teammate uses an attack, he gains 1 Fervor (up to 30) and 1 Punchline. When Fervor reaches 10, he uses "Cheers! To Summer\'s Blaze" once with a fixed 20 Punchline, and his next Elation ' +
        'Skill in an Aha Instant becomes "All In! To Summer\'s Blaze". While he holds "Certified Banger", the Skill deals 40% and the Ultimate 72% Quantum Elation DMG to all enemies on top.',
      tags: ['elation'],
      target: 'none',
      params: { skill: skill(0.4), ult: skill(0.72), need: flat(10), fixed: flat(20), max: flat(30) },
    },
    elationSkill: {
      name: `${CHEERS} / ${ALL_IN}`,
      displayName: (ctx) => (allInNow(ctx) ? ALL_IN : CHEERS),
      text:
        'Cheers!: deals 60% Quantum Elation DMG to all enemies, then 10 instances of 18% to random enemies. All In!: the same, and consumes all Fervor: 1 more instance of 21% to a random enemy for every point.',
      tags: ['elation'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 10, all: 10 },
      params: { all: skill(0.6), bounce: skill(0.18), bounces: flat(10), perFervor: skill(0.21) },
      run(a) {
        const { api, self } = a;
        const allIn = allInNow(a);
        const inInstant = !!api.ahaInstant;
        const opts = { label: `${NAME} ${allIn ? ALL_IN : CHEERS}`, slot: 'elationSkill' as const, punchline: elationSkillPunchline(api), followUp: alone(a) };
        for (const t of api.enemies(self)) dealElation(a, t, a.param('elationSkill', 'all'), { ...opts, toughness: allIn ? 20 : 10 });
        const bounce = (key: 'bounce' | 'perFervor', times: number, toughness: number) => {
          for (let i = 0; i < times; i++) {
            const target = pickRandom(api, api.enemies(self));
            if (target) dealElation(a, target, a.param('elationSkill', key), { ...opts, toughness });
          }
        };
        bounce('bounce', a.param('elationSkill', 'bounces'), allIn ? 5 : 10 / 3);
        if (allIn) {
          const points = fervor(self);
          // E6: outside an Aha Instant the Fervor stays.
          if (inInstant || a.eidolon < 6) self.resources[FERVOR] = 0;
          bounce('perFervor', points, 0);
        }
        if (inInstant) self.data[NEXT_ALL_IN] = false;
        self.data[USES] = Number(self.data[USES] ?? 0) + 1;
        if (a.eidolon >= 2) gainFervor(a, 4);
      },
    },
    technique: {
      name: 'Make Waves in Still Waters',
      text: "Attacks the enemy. After entering combat, deals Quantum DMG equal to 100% of Aventurine • Waveflair's ATK to all enemies and gains 2 Fervor and 20 \"Certified Banger\".",
      tags: ['technique'],
      target: 'allEnemies',
      toughness: { main: 20, all: 20 },
      params: { dmg: flat(1), fervor: flat(2), banger: flat(20) },
    },
  },

  traces: {
    minor: { critRate: 0.187, spdFlat: 9, elation: 0.1 },
    a2: { name: 'Party in Perfect Paradise', text: 'At 140 SPD or more, Elation +30%, and +1% for every 1 SPD above it (up to 200 SPD).' },
    a4: {
      name: 'Revel in Raging Tides',
      text:
        'With other Elation characters in the team at the start of the battle: while he is on the field, all allies\' Elation +20% and his own +80% more. As the only one: his Elation Skill counts as a Follow-Up ATK, and after a teammate uses an ' +
        'attack he gains 2 "Certified Banger" and 1 Punchline, and Aha\'s SPD +25 until the end of the Aha Instant.',
    },
    a6: {
      name: 'Sift Through Gilded Dreams',
      text: 'CRIT DMG +48%. After a teammate uses a Basic ATK, Skill, Follow-Up ATK or Ultimate, all allies\' CRIT DMG +48% for 3 turns and he gains 2 Fervor. Up to 6 times, reset by his Skill.',
    },
  },

  eidolons: {
    1: { name: 'A Holiday on the Line', text: 'All-Type RES PEN +24%. The Talent uses "Cheers! To Summer\'s Blaze" at 10, 20 and 30 Fervor.' },
    2: { name: 'Idle as the Turning Tide', text: 'Holds up to 50 Fervor, and 40 and 50 also trigger the Talent. After an Elation Skill he gains 4 Fervor.' },
    3: { name: 'A Rendezvous Served Chilled', text: 'Skill +2, Talent +2, Elation Skill +1.', levelBoosts: { skill: 2, talent: 2, elationSkill: 1 } },
    4: { name: 'Sunlight Runs No Tab', text: "When he uses the Skill, all allies' DMG ignores 18% of DEF for 3 turns." },
    5: { name: 'Into the Eye of the Jackpot', text: 'Ultimate +2, Basic ATK +1, Elation Skill +1.', levelBoosts: { ult: 2, basic: 1, elationSkill: 1 } },
    6: {
      name: 'The Past in Fast Lane',
      text: 'His Elation DMG merrymakes by 25%. After 2 Elation Skills, all later ones are "All In! To Summer\'s Blaze", which consumes no Fervor outside an Aha Instant.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const team = (u: UnitState) => u.side === self.side && isTeamUnit(u);
    const teammate = (u: UnitState) => team(u) && !me(u);
    self.resources[FERVOR] = 0;

    // Talent: his Certified Banger lasts 1 turn longer.
    ctx.on('buffApplied', ({ buff }) => {
      if (buff.holderId === self.id && isCertifiedBanger(buff) && buff.remaining !== undefined) buff.remaining += 1;
    });

    const A6_BUFF: BuffDef = { id: A6_CRIT, name: 'Sift Through Gilded Dreams', kind: 'buff', duration: 3, modifiers: [{ stat: 'critDmg', value: 0.48 }] };
    const gildedDreams = () => {
      const used = Number(self.data[A6_COUNT] ?? 0);
      if (!ctx.traces.a6 || used >= 6) return;
      self.data[A6_COUNT] = used + 1;
      for (const u of api.allies(self)) if (isTeamUnit(u)) api.addBuff(u, A6_BUFF, { source: self });
      gainFervor(ctx, 2);
    };
    const listed = (slot?: string) => !!slot && (BASIC_SLOTS.includes(slot) || SKILL_SLOTS.includes(slot) || slot === 'ult');

    ctx.on('afterAttack', ({ unit, kind, slot, tags }) => {
      if (!teammate(unit)) return;
      gainFervor(ctx, 1);
      api.gainPunchline(1, self);
      if (alone(ctx)) {
        api.gainCertifiedBanger(self, 2);
        api.gainPunchline(1, self);
        api.addAhaSpd(25);
      }
      if (ctx.traces.a4 && threeCardMonte(ctx)) {
        gainFervor(ctx, byAscension(api, self, 1, 2));
        api.gainPunchline(byAscension(api, self, 1, 2), self);
      }
      // A6, Follow-Up ATKs. One that uses the Skill (Seele) is counted as a Skill below.
      if (kind === 'followUp' && tags.includes('followUp') && !listed(slot)) gildedDreams();
    });
    ctx.on('afterAction', ({ unit, slot }) => {
      if (teammate(unit) && listed(slot)) gildedDreams();
    });

    if (ctx.traces.a2) {
      api.addAura(self, 'aventurinewaveflair.a2', me, [
        {
          stat: 'elation',
          value: () => {
            const spd = totalWithoutConversions(api, self, 'spd');
            return spd < 140 - 1e-9 ? 0 : 0.3 + 0.01 * Math.min(200, Math.floor(spd - 140 + 1e-9));
          },
        },
      ]);
    }
    if (ctx.traces.a4) {
      const together = () => self.data[ALONE] === false && !isDeparted(self);
      api.addAura(self, 'aventurinewaveflair.a4', team, [{ stat: 'elation', value: () => (together() ? 0.2 : 0) }]);
      api.addAura(self, 'aventurinewaveflair.a4.self', me, [{ stat: 'elation', value: () => (together() ? 0.8 : 0) }]);
      api.addAura(self, 'aventurinewaveflair.faces', team, [{ stat: 'spdPct', value: () => (threeCardMonte(ctx) ? byAscension(api, self, 0.15, 0.25) : 0) }]);
    }
    if (ctx.traces.a6) api.addAura(self, 'aventurinewaveflair.a6', me, [{ stat: 'critDmg', value: 0.48 }]);
    if (ctx.eidolon >= 1) api.addAura(self, 'aventurinewaveflair.e1', me, [{ stat: 'resPen', value: 0.24 }]);
    if (ctx.eidolon >= 6) api.addAura(self, 'aventurinewaveflair.e6', me, [{ stat: 'merrymake', value: 0.25 }]);

    ctx.on('battleStart', () => {
      const elation = elationCharacters(api, self);
      self.data[ALONE] = elation.length === 1;
      self.data[WITH_AHA] = elation.length === 2 && elation.some((u) => u.defId === AEON_AHA);
      if (!ctx.techniqueUsed) return;
      const toughness = openingToughness(ctx);
      for (const target of api.enemies(self)) {
        api.dealDamage({ source: self, target, label: `${NAME} Make Waves in Still Waters`, tags: ['technique'], element: 'quantum', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness });
      }
      gainFervor(ctx, ctx.param('technique', 'fervor'));
      api.gainCertifiedBanger(self, ctx.param('technique', 'banger'));
    });
  },

  policy: waveflairPolicy,
};
