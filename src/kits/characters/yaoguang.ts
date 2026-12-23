/**
 * Yao Guang — 5★ Elation, Physical. Archetype: support of the Elation Path. Her Zone shares her Elation, her Ultimate gives Aha an
 * extra turn, and "Great Boon" adds Elation DMG to every attack of the team. 4.0. No rework and no EX Eidolon (nanoka 4.7 live =
 * 4.7.55 beta).
 *
 * Shows (4.0 engine additions, see docs/ENGINE.md 5z):
 *  - An Elation Skill (`abilities.elationSkill` + `participantId`): the engine plays it in every Aha Instant.
 *  - `api.queueAhaExtraTurn` (Ultimate) and reading `api.ahaInstant` to know whose Instant is going on (E4).
 *  - Elation DMG dealt by whoever attacks, with somebody else's Elation if that is higher (`elationFrom`, Great Boon).
 *  - Changing a buff right when it arrives: Certified Banger lasts 1 turn longer (A6, `buffApplied`).
 */
import { basic, flat, skill } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { ascension, byAscension, certifiedBanger, dealElation, elationSkillPunchline, isCertifiedBanger } from '../elation';
import { attackedEnemies, attackerOf, isTeamUnit, pickRandom } from '../helpers';
import { splitHits, totalWithoutConversions } from '../runtime';

const NAME = 'Yao Guang';
/** Buff ids */
export const ZONE = 'yaoguang.zone';
export const RES_PEN = 'yaoguang.hexagram';
export const WOE = 'yaoguang.woesWhisper';
/** Damage label */
export const GREAT_BOON = `${NAME} Great Boon`;

const BASIC_SPLIT = [0.25, 0.25, 0.25, 0.25];

const zoneIsUp = (ctx: Pick<KitContext, 'api' | 'self'>): boolean => !!ctx.api.getBuff(ctx.self, ZONE);
/** Her Elation without bonuses that are themselves converted from someone's stat (so the Zone never feeds itself). */
const ownElation = (ctx: Pick<KitContext, 'api' | 'self'>): number => ctx.api.getStat(ctx.self, 'elation', undefined, { excludeConversion: true });

/** A2: +30% Elation at 120 SPD, +1% for every SPD above it (at most 200). */
function elationFromSpd(ctx: KitContext): number {
  const spd = totalWithoutConversions(ctx.api, ctx.self, 'spd');
  if (spd < 120 - 1e-9) return 0;
  return 0.3 + 0.01 * Math.min(200, Math.floor(spd - 120 + 1e-9));
}

/** Skill when the Zone is gone, else Basic ATK (30 Energy and a Skill Point). */
const yaoGuangPolicy: RotationPolicy = {
  chooseAction: (ctx) => ({ slot: ctx.api.sp > 0 && !zoneIsUp(ctx) ? 'skill' : 'basic' }),
  wantsUlt: () => true,
};

export const yaoGuang: CharacterKit = {
  id: 'yaoguang',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'when-she-decided-to-see',
  path: 'elation',
  element: 'physical',
  participantId: 116,
  meta: {
    gameVersion: '4.7',
    releasedIn: '4.0',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1502',
      'https://static.nanoka.cc/hsr/4.7/en/character/1502.json',
      'https://honkai-star-rail.fandom.com/wiki/Yao_Guang',
      'https://honkai-star-rail.fandom.com/wiki/Aha_Instant',
      'https://honkai-star-rail.fandom.com/wiki/Elation_DMG',
      'https://honkai-star-rail.fandom.com/wiki/Certified_Banger',
      'https://www.prydwen.gg/star-rail/characters/yao-guang',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Energy (nanoka sp_base): Basic 30, Skill 30, Ultimate 5, Elation Skill 5. Max Energy 180.',
      'Toughness: Basic 10 / 5, Elation Skill 20 to all and 5 per bounce. Skill, Ultimate and Great Boon take none.',
      'Hit split (wiki): Basic ATK 4 x 25%.',
      'Participant ID 116 (wiki): she goes before Sparxie (144) in an Aha Instant.',
      'A2 (wiki): SPD that a teammate converts from another stat (Hanya\'s Ultimate) does not count for the Elation.',
      'Her Innate Trace "Faces of Elation ★ Mind Reading" works while Aeon ★ Aha (4.7) holds "Faces of Elation", with higher numbers from Aeon ★ Aha\'s E2 on.',
      'Confirmed by lee 2026-12-23: Skill, "After Yao Guang uses Basic ATK or Skill, gains 3 Punchline": always, also when the Zone is not up.',
      'Confirmed by lee 2026-12-23: Zone: the Elation follows hers live (relics, A2, light cones and flat Elation buffs count; Elation somebody converts from a stat does not). It reaches every ally, herself and memosprites too.',
      'Confirmed by lee 2026-12-23: Zone: counts down at the start of her turns, so a Skill covers 3 of her turns (cast, next, next) and runs out as the 4th begins.',
      'Confirmed by lee 2026-12-23: Ultimate: order is 5 Punchline, then RES PEN for all allies (memosprites too), then Aha\'s extra turn joins the back of the action queue. An Ultimate that was already full (Sparxie\'s) goes first.',
      'Confirmed by lee 2026-12-23: Talent, Great Boon: the attacker deals it: their Type, CRIT, RES PEN and DEF ignore, their Elation or Yao Guang\'s if that is higher. It counts for the attacker in the results.',
      'Confirmed by lee 2026-12-23: Talent, Great Boon: the Punchline multiplier uses Yao Guang\'s Certified Banger, because she has to hold it.',
      'Confirmed by lee 2026-12-23: Talent, Great Boon: answers every attack of every ally character and memosprite: Basic ATK, Skill, Ultimate, Follow-Up ATK, Elation Skills and her own. Both halves of a joint attack count as an attack each.',
      'Confirmed by lee 2026-12-23: Talent, Great Boon: the target is a random enemy among those the attack hit that are still alive. The second one rolls again. No enemy left = no Great Boon.',
      'Confirmed by lee 2026-12-23: Talent, Great Boon, "consumes Skill Points": the attack itself has to cost Skill Points. Sparxie\'s Enhanced Basic ATK counts, because her livestream paid for it (2 Great Boons). Of a Coup de Main only the original does (2), the free copy does not (1).',
      'Confirmed by lee 2026-12-23: Elation Skill: "Woe\'s Whisper" lands before the damage and always lands (the text names no chance). It raises all DMG taken, not only Elation DMG.',
      'Confirmed by lee 2026-12-23: Elation Skill: each of the 5 instances picks its own random enemy.',
      'Confirmed by lee 2026-12-23: Elation Skill: it is an attack, so "after an ally attacks" effects react to it.',
      'Confirmed by lee 2026-12-23: A2: whole SPD points above 120 count (150.9 SPD = 30 points).',
      'Confirmed by lee 2026-12-23: A4: the Skill Point comes right after her Elation Skill, so after every Aha Instant, extra turns of Aha included.',
      'Confirmed by lee 2026-12-23: A6: every instance of Certified Banger lasts 3 turns on her, the 20 from the start of the battle too.',
      'Confirmed by lee 2026-12-23: Technique: a real use of the Skill: Zone, 3 Punchline and 30 Energy at the start of the battle.',
      'Confirmed by lee 2026-12-23: E1, E6: "all ally targets" = all characters and memosprites; the DEF ignore and merrymake count for every Elation DMG they deal, Great Boon included.',
      'Confirmed by lee 2026-12-23: E4: 150% of the original DMG only for the Elation Skills in that extra turn, not for Great Boon after them.',
      'Confirmed by lee 2026-12-23: E6: both multipliers of the Elation Skill double (100% to 200%, 20% to 40%).',
      'Confirmed by lee 2026-12-23: Auto-play: Skill only when the Zone is not up and there is a Skill Point, else Basic ATK. Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Mind Reading: the 12 / 30 Energy and 10 Punchline come after her Ultimate is over, before the extra turn of Aha it gives.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1241.856, atk: 465.696, def: 654.885, spd: 101 },
  ultResource: { key: 'energy', label: 'Energy', cost: 180, max: 180 },

  abilities: {
    basic: {
      name: 'Whistlebolt Sings Joy',
      text: "Deals Physical DMG equal to 90% of Yao Guang's ATK to one designated enemy and 30% to adjacent targets. Regenerates 30 Energy.",
      tags: ['basic'],
      target: 'blast',
      energy: 30,
      toughness: { main: 10, adjacent: 5 },
      params: { dmg: basic(0.9), adj: basic(0.3) },
      run(a) {
        splitHits(
          [
            { target: a.target, multiplier: a.param('basic', 'dmg'), toughness: 10, split: BASIC_SPLIT },
            ...a.api.adjacent(a.target).map((target) => ({ target, multiplier: a.param('basic', 'adj'), toughness: 5, split: BASIC_SPLIT })),
          ],
          a.hit,
        );
      },
    },
    skill: {
      name: 'Decalight Unveils All',
      text:
        "Deploys a Zone for 3 turns, counted at the start of her turns. While it is up, all allies' Elation increases by 20% of Yao Guang's Elation. After she uses Basic ATK or Skill, the team gains 3 Punchline.",
      tags: [],
      target: 'self',
      energy: 30,
      params: { turns: flat(3), share: skill(0.2), punchline: flat(3) },
      run(a) {
        const def: BuffDef = { id: ZONE, name: 'Decalight Unveils All (Zone)', kind: 'buff', dispellable: false, tick: 'holderTurnStart' };
        a.api.addBuff(a.self, def, { source: a.self, duration: a.param('skill', 'turns') });
      },
    },
    ult: {
      name: 'Hexagram of Feathered Fortune',
      text:
        "The team gains 5 Punchline. Aha immediately gains 1 extra turn that takes a fixed 20 Punchline into account and consumes none. All allies' All-Type RES PEN +20% for 3 turns.",
      tags: [],
      target: 'allAllies',
      energy: 5,
      params: { punchline: flat(5), resPen: skill(0.2), turns: flat(3), fixed: flat(20) },
      run(a) {
        const { api, self } = a;
        api.gainPunchline(a.param('ult', 'punchline'), self);
        const def: BuffDef = { id: RES_PEN, name: 'Hexagram of Feathered Fortune', kind: 'buff', modifiers: [{ stat: 'resPen', value: a.param('ult', 'resPen') }] };
        for (const u of api.allies(self)) if (isTeamUnit(u)) api.addBuff(u, def, { source: self, duration: a.param('ult', 'turns') });
        api.queueAhaExtraTurn(self, a.eidolon >= 1 ? 40 : a.param('ult', 'fixed'));
      },
    },
    talent: {
      name: 'Behold Wherever Light Unfolds',
      text:
        'While Yao Guang holds "Certified Banger": after an ally attacks, triggers "Great Boon": 1 instance of 20% Elation DMG of the corresponding Type to 1 random target hit, and 1 more if the attack consumed Skill Points. ' +
        "If the attacker's Elation is lower than Yao Guang's, hers is used.",
      tags: ['elation'],
      target: 'none',
      params: { dmg: skill(0.2) },
    },
    elationSkill: {
      name: 'Let Thy Fortune Burst in Flames',
      text:
        'Inflicts "Woe\'s Whisper" on all enemies for 3 turns: they take 16% more DMG. Deals 100% Physical Elation DMG to all enemies, then 5 instances of 20% Physical Elation DMG to random enemies.',
      tags: ['elation'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(1), bounce: skill(0.2), hits: flat(5), vulnerability: flat(0.16), turns: flat(3) },
      run(a) {
        const { api, self } = a;
        const woe: BuffDef = { id: WOE, name: "Woe's Whisper", kind: 'debuff', modifiers: [{ stat: 'vulnerability', value: a.param('elationSkill', 'vulnerability') }] };
        for (const e of api.enemies(self)) api.addBuff(e, woe, { source: self, duration: a.param('elationSkill', 'turns') });
        const e6 = a.eidolon >= 6 ? 2 : 1;
        const hit = (target: UnitState, multiplier: number, toughness: number) =>
          dealElation(a, target, multiplier * e6, { label: `${NAME} Let Thy Fortune Burst in Flames`, slot: 'elationSkill', punchline: elationSkillPunchline(api), toughness });
        for (const e of api.enemies(self)) hit(e, a.param('elationSkill', 'dmg'), 20);
        for (let i = 0; i < a.param('elationSkill', 'hits'); i++) {
          const target = pickRandom(api, api.enemies(self));
          if (target) hit(target, a.param('elationSkill', 'bounce'), 5);
        }
      },
    },
    technique: {
      name: 'Untethered Glimmer Sails Far',
      text: 'Automatically uses the Skill once at the start of the next battle without consuming Skill Points.',
      tags: [],
      target: 'none',
      params: {},
    },
  },

  traces: {
    minor: { critRate: 0.187, spdFlat: 9, elation: 0.1 },
    a2: { name: 'Amaze-In Grace', text: "When Yao Guang's SPD is 120 or higher, her Elation +30%, and +1% more for every 1 SPD above it (up to 200 SPD)." },
    a4: { name: 'Poised and Sated', text: 'CRIT DMG +60%. After using her Elation Skill, recovers 1 Skill Point.' },
    a6: { name: 'Felicity Ensemble', text: 'When Yao Guang gains "Certified Banger", it lasts 1 turn longer.' },
  },

  eidolons: {
    1: { name: 'Chuckle Chimes Where Jade Falls', text: "Aha's extra turn from the Ultimate takes a fixed 40 Punchline into account. All allies' Elation DMG ignores 20% of the target's DEF." },
    2: { name: 'Blind Arrows Guided by Feathers', text: "While the Zone is up, all allies' SPD +12% and Elation +16%." },
    3: { name: 'Auspices Mirrored In Decalight', text: 'Skill +2, Basic ATK +1, Elation Skill +1.', levelBoosts: { skill: 2, basic: 1, elationSkill: 1 } },
    4: { name: 'Threads of Fate Colored by Plumes', text: "In Aha's extra turn from Yao Guang's Ultimate, all allies' Elation Skills deal 150% of the original DMG." },
    5: { name: 'Bejeweled in Radiant Grace', text: 'Ultimate +2, Talent +2, Elation Skill +1.', levelBoosts: { ult: 2, talent: 2, elationSkill: 1 } },
    6: { name: 'Ferried Along the Astral Arc', text: "All allies' Elation DMG merrymakes by 25%. The DMG multiplier of Yao Guang's Elation Skill increases by 100% of the original." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const team = (u: UnitState) => u.side === self.side && isTeamUnit(u);

    // Zone. `conversion`: Elation made from her Elation is not converted a second time.
    api.addAura(self, `${ZONE}.elation`, (u) => team(u) && zoneIsUp(ctx), [{ stat: 'elation', conversion: true, value: () => ctx.param('skill', 'share') * ownElation(ctx) }]);
    if (ctx.eidolon >= 2) {
      api.addAura(self, `${ZONE}.e2`, (u) => team(u) && zoneIsUp(ctx), [{ stat: 'spdPct', value: 0.12 }, { stat: 'elation', value: 0.16 }]);
    }
    ctx.on('afterAction', ({ unit, slot }) => {
      if (me(unit) && (slot === 'basic' || slot === 'skill')) api.gainPunchline(ctx.param('skill', 'punchline'), self);
      // Faces of Elation ★ Mind Reading (4.7).
      if (me(unit) && slot === 'ult' && ascension(api, self) > 0) {
        api.gainEnergy(self, byAscension(api, self, 12, 30), { fixed: true });
        api.gainPunchline(10, self);
      }
    });

    // Talent: Great Boon. `paid` = who consumed Skill Points for the ability going on. The free copy of a Coup de Main never counts,
    // the original does; so does Sparxie's Enhanced Basic ATK, which her livestream paid for (lee 2026-12-23).
    const paid = new Set<string>();
    ctx.on('spChanged', ({ delta, by }) => {
      if (delta < 0 && by) paid.add(by.id);
    });
    ctx.on('afterAction', ({ unit, copy }) => {
      // A Coup de Main is paid before the copy, for the original.
      if (!copy) paid.delete(unit.id);
    });
    ctx.on('afterAttack', ({ unit, hits, copy, spentSpBefore }) => {
      const punchline = certifiedBanger(self);
      if (unit.side !== self.side || !self.alive || punchline <= 0) return;
      const attacker = attackerOf(unit, hits);
      const struck = attackedEnemies(attacker, hits);
      if (!isTeamUnit(attacker) || struck.length === 0) return;
      const boons = spentSpBefore || (paid.has(attacker.id) && !copy) ? 2 : 1;
      for (let i = 0; i < boons; i++) {
        const target = pickRandom(api, struck.filter((e) => e.alive));
        if (!target) return;
        const elationFrom = api.getStat(attacker, 'elation') < api.getStat(self, 'elation') ? self : attacker;
        dealElation(ctx, target, ctx.param('talent', 'dmg') * (1 + byAscension(api, self, 0.2, 0.4)), { label: GREAT_BOON, source: attacker, elationFrom, punchline, notAnAttack: true });
      }
    });

    if (ctx.traces.a2) api.addAura(self, 'yaoguang.a2', me, [{ stat: 'elation', value: () => elationFromSpd(ctx) }]);
    if (ctx.traces.a4) {
      api.addAura(self, 'yaoguang.a4', me, [{ stat: 'critDmg', value: 0.6 }]);
      ctx.on('afterAction', ({ unit, slot }) => {
        if (me(unit) && slot === 'elationSkill') api.gainSP(1, self);
      });
    }
    if (ctx.traces.a6) {
      ctx.on('buffApplied', ({ buff }) => {
        if (buff.holderId === self.id && isCertifiedBanger(buff) && buff.remaining !== undefined) buff.remaining += 1;
      });
    }

    if (ctx.eidolon >= 1) api.addAura(self, 'yaoguang.e1', team, [{ stat: 'defIgnore', value: 0.2, when: { tags: ['elation'] } }]);
    if (ctx.eidolon >= 4) {
      ctx.on('beforeHit', ({ req }) => {
        if (req.slot !== 'elationSkill' || req.source.side !== self.side || api.ahaInstant?.by?.id !== self.id) return;
        req.finalMultiplier = (req.finalMultiplier ?? 1) + 0.5;
      });
    }
    if (ctx.eidolon >= 6) api.addAura(self, 'yaoguang.e6', team, [{ stat: 'merrymake', value: 0.25 }]);

    ctx.on('waveStart', ({ wave }) => {
      if (wave === 1 && ctx.techniqueUsed) api.useAbility(self, 'skill', self);
    });
  },

  policy: yaoGuangPolicy,
};
