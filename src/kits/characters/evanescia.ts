/**
 * Evanescia — 5★ Elation, Physical. Archetype: main DPS who turns Energy into Certified Banger and back. She takes a share of her
 * teammates' Certified Banger, Ultimates very often, and "Master Fox" attacks for every 240 Energy she gains. 4.2. No rework and no EX
 * Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (4.2 engine additions, see docs/ENGINE.md 5za):
 *  - An Ultimate that costs half the Energy bar (`ultResource` cost 240, max 480).
 *  - Two resources that feed each other without an endless loop (`gainEnergy` <-> `gainCertifiedBanger`, the `converting` flag).
 *  - Reacting to a teammate's Certified Banger that arrives (`buffApplied`) or ends (`buffRemoved`), by Participant ID.
 *  - An Elation Skill without Aha (E1, `api.queueElationSkill`).
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { BuffDef, BuffInstance, CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { AEON_AHA, ascension, byAscension, certifiedBanger, dealElation, elationSkillPunchline, hasElationSkill, isCertifiedBanger } from '../elation';
import { pickRandom } from '../helpers';
import { multiHit, openingToughness } from '../runtime';

const NAME = 'Evanescia';
const PARTICIPANT_ID = 146;
const MAX_ENERGY = 480;
/** Buff ids */
export const FOX_VULN = 'evanescia.weighAllTruths';
/** Damage and action label */
export const MASTER_FOX = `${NAME} Master Fox`;
/** self.data keys: Energy counted toward the next Master Fox attack, Ultimates used. */
export const ACCUMULATED = 'evanesciaAccumulated';
const ULTS = 'evanesciaUlts';
/** Faces of Elation ★ Pages to Petals (4.7): overflow Energy kept, Party Trick counted toward the next 480, bonus of the next Ultimate. */
export const OVERFLOW = 'evanesciaOverflow';
export const PARTY_TRICK = 'evanesciaPartyTrick';
export const NEXT_ULT = 'evanesciaNextUlt';
const PARTY_TRICK_NEED = 480;

const SKILL_SPLIT = [0.2, 0.2, 0.2, 0.4];

/** Elation DMG on every one of `targets` that is still alive. */
function elationOn(ctx: KitContext, targets: readonly UnitState[], multiplier: number, ability: string, punchline: number): void {
  for (const t of targets) if (t.alive) dealElation(ctx, t, multiplier, { label: `${NAME} ${ability} (Elation)`, punchline });
}

/** Master Fox's Follow-Up ATK. */
function foxAttack(ctx: KitContext): void {
  const { api, self } = ctx;
  const foes = api.enemies(self);
  if (ctx.traces.a4) {
    const def: BuffDef = { id: FOX_VULN, name: 'Weigh All Truths', kind: 'debuff', duration: 3, modifiers: [{ stat: 'vulnerability', value: 0.12 }] };
    for (const t of foes) api.addBuff(t, def, { source: self });
  }
  for (const t of foes) {
    api.dealDamage({ source: self, target: t, label: MASTER_FOX, slot: 'talent', tags: ['followUp'], element: 'physical', scaling: 'atk', multiplier: ctx.param('talent', 'fox'), toughness: 10 });
  }
  if (certifiedBanger(self) > 0) elationOn(ctx, foes, ctx.param('talent', 'foxElation'), 'Master Fox', certifiedBanger(self));
  api.gainEnergy(self, ctx.param('talent', 'foxEnergy'));
  if (ctx.eidolon >= 1) api.queueElationSkill(self);
}

/** Skill whenever there is a Skill Point. Ultimate as soon as it is ready (240 Energy). */
const evanesciaPolicy: RotationPolicy = {
  chooseAction: (ctx) => ({ slot: ctx.api.sp > 0 ? 'skill' : 'basic' }),
  wantsUlt: () => true,
};

export const evanescia: CharacterKit = {
  id: 'evanescia',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'until-the-flowers-bloom-again',
  path: 'elation',
  element: 'physical',
  participantId: PARTICIPANT_ID,
  meta: {
    gameVersion: '4.7',
    releasedIn: '4.2',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1505',
      'https://static.nanoka.cc/hsr/4.7/en/character/1505.json',
      'https://honkai-star-rail.fandom.com/wiki/Evanescia',
      'https://honkai-star-rail.fandom.com/wiki/Energy',
      'https://honkai-star-rail.fandom.com/wiki/Certified_Banger',
      'https://www.hoyolab.com/article/45004878',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Max Energy 480, the Ultimate costs 240 (wiki "Energy", HoYoLAB guide). She starts a battle with half the bar like everyone, so with one Ultimate ready.',
      'Energy (nanoka sp_base): Basic 20, Skill 30, Ultimate 5, Elation Skill 5, Master Fox 10.',
      'Toughness: Basic 10, Skill 20 / 10, Ultimate 20 to all and 5 per bounce, Master Fox 10 to all, Elation Skill 20 to all, Technique 20.',
      'Hit split (wiki): Skill, main target 20% + 20% + 20% + 40%.',
      'Energy Regeneration Rate does not change the 120 Energy of E6 (wiki list). Energy from Certified Banger is not on that list, and the HoYoLAB guide says it does count there.',
      'Participant ID 146 (wiki): Yao Guang (116), Trailblazer (Elation) (120) and Sparxie (144) are lower, Silver Wolf LV.999 (999) is not. Aeon ★ Aha (0) is left out of A2.',
      'E1 (wiki): the additional Elation Skill is an extra turn and uses the team\'s Punchline for its damage.',
      'Her Innate Trace "Faces of Elation ★ Pages to Petals" works while Aeon ★ Aha (4.7) holds "Faces of Elation", with higher numbers from Aeon ★ Aha\'s E2 on.',
      'Confirmed by lee 2026-12-23: Talent: Certified Banger that came from Energy gives no Energy back, and Energy that came from Certified Banger gives no Certified Banger back.',
      'Confirmed by lee 2026-12-23: Talent: the 100 point limit is only for Certified Banger turning into Energy. Energy Regeneration Rate then applies on top (at 20%, 100 points give 120 Energy). Energy turns into Certified Banger without a limit.',
      'Confirmed by lee 2026-12-23: Talent: Energy counts after Energy Regeneration Rate, and only what fits under 480. Energy that overflows gives no Certified Banger and does not count for Master Fox.',
      'Confirmed by lee 2026-12-23: Talent: every Energy gain is its own Certified Banger state with its own 2 turns. Fractions are kept (19.4 Energy = 19.4 points).',
      'Confirmed by lee 2026-12-23: Talent: the 20 Certified Banger from the start of the battle and from the Technique already give Energy. The half bar she starts with is no "gain": no Certified Banger, no count toward Master Fox.',
      'Confirmed by lee 2026-12-23: Talent: every Energy gain counts toward Master Fox, also Energy from Certified Banger and Master Fox\'s own 10. Points above 240 carry over to the next one.',
      'Confirmed by lee 2026-12-23: Talent: Elation = 20% of her CRIT DMG, read live. CRIT DMG that a teammate converts from a stat (Bronya\'s, Sunday\'s, Sparkle\'s buffs) does not count, as for the Traces of Yao Guang and Sparxie. Flat CRIT DMG buffs do.',
      'Confirmed by lee 2026-12-23: Talent: Master Fox\'s attack waits at the back of the action queue like every Follow-Up ATK.',
      'Confirmed by lee 2026-12-23: Talent: the Elation DMG comes right after the ATK damage it belongs to, inside the same attack, and is only Elation DMG (not Skill, Ultimate or Follow-Up ATK DMG).',
      'Confirmed by lee 2026-12-23: Skill: the adjacent enemies are hit together with the last hit on the main target. The 10 Punchline come after the damage.',
      'Confirmed by lee 2026-12-23: Ultimate: every bounce is an ATK hit followed by its 28% Elation DMG on the same enemy. She has to hold some Certified Banger for the 480 minimum to work.',
      'Confirmed by lee 2026-12-23: A2: the number of bounces is set when the Ultimate starts (enemies on the field at that moment), not after kills.',
      'Confirmed by lee 2026-12-23: A2: "converts 50%" takes it away: the teammate keeps only half of the Certified Banger just gained (live player testing). It counts who receives the Certified Banger, not who gives it, and every source counts. Teammates with a higher Participant ID keep all of theirs. Her share has her own fresh turns (2, at E6 3), and arrives before anything else reads the totals. What she gets from A2 and A6 also gives her Energy.',
      'Confirmed by lee 2026-12-23: A2: also for the 20 Certified Banger every Elation character gets at the start of the battle.',
      'Confirmed by lee 2026-12-23: A6: counts every way a teammate\'s Certified Banger can end, for every Participant ID, and takes the amount it still had: after A2 that is half of the original.',
      'Confirmed by lee 2026-12-23: A4: the Vulnerability lands before the damage of the same attack and always lands (the text names no chance).',
      'Confirmed by lee 2026-12-23: E1: the additional Elation Skill joins the back of the queue. It takes the team\'s Punchline into account without using it up, gives no Certified Banger beyond its own 15, and counts as using an Elation Skill (her light cone).',
      'Confirmed by lee 2026-12-23: E2: "additionally 50% / 100% of the Certified Banger gained this time" is a separate gain that costs the teammate nothing. For a lower Participant ID: 50% + 25% of the original on gain, then 25% + 25% when it ends (125% in total, 75% without E2). For a higher one: 50% + 50% when it ends.',
      'Confirmed by lee 2026-12-23: E6: the merrymake grows in full steps of 100 Certified Banger (250 held = +4%). The 120 Energy come after the 1st, 5th, 9th ... Ultimate.',
      'Confirmed by lee 2026-12-23: Technique: 100% ATK to all enemies, 20 Toughness if she starts the fight, then the 20 Certified Banger.',
      'Confirmed by lee 2026-12-23: Auto-play: Ultimate as soon as she has 240 Energy, Skill whenever there is a Skill Point, else Basic ATK.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Pages to Petals: overflow Energy is counted after Energy Regeneration Rate and only collected during Faces of Elation. It comes back after her Ultimate if the state is up then, else it waits for a later Ultimate. It counts toward Master Fox.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Pages to Petals: "every 480 Party Trick accumulated" adds up everything she gains during Faces of Elation, over several of them. What is above 480 carries over. While the bonus waits, a second one is lost.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Pages to Petals: once she has the bonus it stays until her next Ultimate, also when Faces of Elation is over. It is for all hits of that Ultimate, the ATK part and the Elation part.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1047.816, atk: 737.352, def: 460.845, spd: 104 },
  ultResource: { key: 'energy', label: 'Energy', cost: 240, max: MAX_ENERGY },

  abilities: {
    basic: {
      name: 'Syllabus: Pop Quiz',
      text: "Deals Physical DMG equal to 100% of Evanescia's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
    },
    skill: {
      name: 'Discipline: Final Verdict',
      text: "Deals Physical DMG equal to 300% of Evanescia's ATK to one designated enemy and 150% to adjacent targets. The team gains 10 Punchline.",
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(3), adj: skill(1.5), punchline: flat(10) },
      run(a) {
        const { api, self } = a;
        const adjacent = api.adjacent(a.target);
        multiHit(a, a.target, a.param('skill', 'dmg'), SKILL_SPLIT, { toughness: 20 });
        for (const t of adjacent) a.hit(t, a.param('skill', 'adj'), { toughness: 10 });
        if (certifiedBanger(self) > 0) elationOn(a, [a.target, ...adjacent], a.param('talent', 'skill'), 'Discipline: Final Verdict', certifiedBanger(self));
        api.gainPunchline(a.param('skill', 'punchline'), self);
      },
    },
    ult: {
      name: 'Swordsong: Absolution Denied',
      text: "Deals Physical DMG equal to 160% of Evanescia's ATK to all enemies, then 5 instances of 120% to random enemies.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(1.6), bounce: ult(1.2), hits: flat(5) },
      run(a) {
        const { api, self } = a;
        const name = 'Swordsong: Absolution Denied';
        const foes = api.enemies(self);
        // "The amount taken into account is at least equal to Max Energy", while she holds any.
        const punchline = () => (certifiedBanger(self) > 0 ? Math.max(MAX_ENERGY, certifiedBanger(self)) : 0);
        const boost = 1 + Number(self.data[NEXT_ULT] ?? 0);
        self.data[NEXT_ULT] = 0;
        const more = a.traces.a2 ? (foes.length >= 3 ? 1 : foes.length === 2 ? 2 : 4) : 0;
        for (const t of foes) a.hit(t, a.param('ult', 'dmg') * boost, { toughness: 20 });
        if (punchline() > 0) elationOn(a, foes, a.param('talent', 'ult') * boost, name, punchline());
        for (let i = 0; i < a.param('ult', 'hits') + more; i++) {
          const target = pickRandom(api, api.enemies(self));
          if (!target) break;
          a.hit(target, a.param('ult', 'bounce') * boost, { toughness: 5 });
          if (punchline() > 0) elationOn(a, [target], a.param('talent', 'bounce') * boost, name, punchline());
        }
      },
    },
    talent: {
      name: 'Youth: Halcyon Evermore',
      text:
        'Gains Elation equal to 20% of her CRIT DMG. Gaining Energy also gives as much "Certified Banger", and gaining "Certified Banger" as much Energy (up to 100 points each time). Every 240 Energy gained, "Master Fox" launches a Follow-Up ATK: 100% ATK Physical DMG to all enemies and 10 Energy. ' +
        'While she holds "Certified Banger": the Skill deals 16% Physical Elation DMG to the enemies hit, the Ultimate 24% to all and 28% to the target of each random hit (counting at least her Max Energy as "Certified Banger"), Master Fox 25% to all.',
      tags: ['followUp'],
      target: 'allEnemies',
      toughness: { main: 10, all: 10 },
      params: { share: skill(0.2), fox: skill(1), foxElation: skill(0.25), foxEnergy: flat(10), per: flat(240), cap: flat(100), skill: skill(0.16), ult: skill(0.24), bounce: skill(0.28) },
    },
    elationSkill: {
      name: 'Scarlet: Elation or Execution',
      text: 'Deals 110% Physical Elation DMG to all enemies and gains 5 "Certified Banger".',
      tags: ['elation'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(1.1), banger: flat(5) },
      run(a) {
        const { api, self } = a;
        for (const t of api.enemies(self)) {
          dealElation(a, t, a.param('elationSkill', 'dmg'), { label: `${NAME} Scarlet: Elation or Execution`, slot: 'elationSkill', punchline: elationSkillPunchline(api), toughness: 20 });
        }
        api.gainCertifiedBanger(self, a.param('elationSkill', 'banger') + (a.eidolon >= 1 ? 10 : 0));
      },
    },
    technique: {
      name: 'Petalfall: Floral Reminiscence',
      text: "After entering combat, deals Physical DMG equal to 100% of Evanescia's ATK to all enemies and gains 20 \"Certified Banger\".",
      tags: ['technique'],
      target: 'allEnemies',
      toughness: { main: 20, all: 20 },
      params: { dmg: flat(1), banger: flat(20) },
    },
  },

  traces: {
    minor: { critRate: 0.187, elation: 0.18, spdFlat: 5 },
    a2: {
      name: 'Watch All Revels',
      text: 'CRIT Rate +30%. With 3 or more / 2 / 1 enemies on the field, the Ultimate has 1 / 2 / 4 more random hits. When a teammate with a lower Participant ID gains "Certified Banger", 50% of it goes to Evanescia instead.',
    },
    a4: { name: 'Weigh All Truths', text: 'Master Fox\'s attack makes its targets take 12% more DMG for 3 turns.' },
    a6: { name: 'Best All Blooms', text: 'When a teammate\'s "Certified Banger" ends, Evanescia gains 50% of it.' },
  },

  eidolons: {
    1: { name: 'Home: A Prayer in Dance', text: 'All-Type RES PEN +20%. After Master Fox attacks, she uses her Elation Skill 1 more time. The Elation Skill gives her 10 more "Certified Banger".' },
    2: { name: 'Voyage: A Wish for Everbloom', text: 'CRIT DMG +36%. "Watch All Revels" / "Best All Blooms" give another 50% / 100% of the "Certified Banger" gained.' },
    3: { name: 'Blade: A Feast on Evils', text: 'Ultimate +2, Basic ATK +1, Elation Skill +1.', levelBoosts: { ult: 2, basic: 1, elationSkill: 1 } },
    4: { name: 'Meadow: A Ruin by Vice', text: "Her DMG ignores 15% of the target's DEF." },
    5: { name: 'Arcadia: A Glimpse of Fates', text: 'Skill +2, Talent +2, Elation Skill +1.', levelBoosts: { skill: 2, talent: 2, elationSkill: 1 } },
    6: {
      name: 'Maiden: A Step into Dreams',
      text: 'Her "Certified Banger" lasts 1 turn longer. Her Elation DMG merrymakes by 15%, and 2% more for every 100 "Certified Banger" held (up to 1000). After the first Ultimate and every 4 more, regenerates a fixed 120 Energy.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    self.data[ACCUMULATED] = 0;

    api.addAura(self, 'evanescia.talent', me, [
      { stat: 'elation', conversion: true, value: () => ctx.param('talent', 'share') * api.getStat(self, 'critDmg', undefined, { excludeConversion: true }) },
    ]);

    // Energy <-> Certified Banger. `converting`: this gain is itself the result of a conversion, so it does not turn back.
    let converting = false;
    const convert = (gain: () => void) => {
      converting = true;
      gain();
      converting = false;
    };
    ctx.on('energyChanged', ({ unit, delta }) => {
      if (!me(unit) || delta <= 0) return;
      if (!converting) convert(() => api.gainCertifiedBanger(self, delta));
      const per = ctx.param('talent', 'per');
      let total = Number(self.data[ACCUMULATED]) + Math.min(per, delta);
      while (total + 1e-9 >= per) {
        total -= per;
        api.queueFollowUp(self, { label: MASTER_FOX, slot: 'talent', tags: ['followUp'], run: () => foxAttack(ctx) });
      }
      self.data[ACCUMULATED] = Math.max(0, total);
    });
    ctx.on('buffApplied', ({ buff }) => {
      if (buff.holderId !== self.id || !isCertifiedBanger(buff)) return;
      if (ctx.eidolon >= 6 && buff.remaining !== undefined) buff.remaining += 1;
      if (!converting) convert(() => api.gainEnergy(self, Math.min(ctx.param('talent', 'cap'), buff.data.punchline ?? 0)));
    });

    // A2 / A6: half of the teammates' Certified Banger. It is taken away from them (lee 2026-12-23), so after A2 only the other half is
    // left for A6. `again` (E2) comes on top and costs them nothing.
    const takeShare = (buff: BuffInstance, again: number) => {
      const amount = 0.5 * (buff.data.punchline ?? 0);
      buff.data.punchline = amount;
      api.gainCertifiedBanger(self, amount);
      if (ctx.eidolon >= 2) api.gainCertifiedBanger(self, again * amount);
    };
    const teammateOf = (buff: BuffInstance): UnitState | undefined => {
      const holder = isCertifiedBanger(buff) && buff.holderId !== self.id ? api.unit(buff.holderId) : undefined;
      return holder?.side === self.side ? holder : undefined;
    };
    if (ctx.traces.a2) {
      api.addAura(self, 'evanescia.a2', me, [{ stat: 'critRate', value: 0.3 }]);
      ctx.on('buffApplied', ({ buff }) => {
        const mate = teammateOf(buff);
        // Not Aeon ★ Aha's, although THEIR Participant ID is 0 (lee 2026-12-23, from player testing).
        if (mate && mate.defId !== AEON_AHA && hasElationSkill(mate) && mate.participantId! < PARTICIPANT_ID) takeShare(buff, 0.5);
      });
    }
    if (ctx.traces.a6) {
      ctx.on('buffRemoved', ({ buff }) => {
        if (teammateOf(buff)) takeShare(buff, 1);
      });
    }

    // Faces of Elation ★ Pages to Petals (4.7).
    api.addAura(self, 'evanescia.faces', me, [{ stat: 'defIgnore', value: () => byAscension(api, self, 0.1, 0.24) }]);
    ctx.on('energyOverflow', ({ unit, amount }) => {
      const cap = byAscension(api, self, 60, 240);
      const held = Number(self.data[OVERFLOW] ?? 0);
      if (me(unit) && cap > held) self.data[OVERFLOW] = Math.min(cap, held + amount);
    });
    ctx.on('buffApplied', ({ buff }) => {
      if (buff.holderId !== self.id || !isCertifiedBanger(buff) || ascension(api, self) === 0) return;
      const total = Number(self.data[PARTY_TRICK] ?? 0) + (buff.data.punchline ?? 0);
      self.data[PARTY_TRICK] = total % PARTY_TRICK_NEED;
      if (total + 1e-9 >= PARTY_TRICK_NEED) self.data[NEXT_ULT] = byAscension(api, self, 0.75, 1.5);
    });
    ctx.on('afterAction', ({ unit, slot }) => {
      const stored = Number(self.data[OVERFLOW] ?? 0);
      if (!me(unit) || slot !== 'ult' || stored <= 0 || ascension(api, self) === 0) return;
      self.data[OVERFLOW] = 0;
      convert(() => api.gainEnergy(self, stored, { fixed: true }));
    });

    if (ctx.eidolon >= 1) api.addAura(self, 'evanescia.e1', me, [{ stat: 'resPen', value: 0.2 }]);
    if (ctx.eidolon >= 2) api.addAura(self, 'evanescia.e2', me, [{ stat: 'critDmg', value: 0.36 }]);
    if (ctx.eidolon >= 4) api.addAura(self, 'evanescia.e4', me, [{ stat: 'defIgnore', value: 0.15 }]);
    if (ctx.eidolon >= 6) {
      api.addAura(self, 'evanescia.e6', me, [{ stat: 'merrymake', value: () => 0.15 + 0.02 * Math.floor(Math.min(1000, certifiedBanger(self)) / 100 + 1e-9) }]);
      ctx.on('afterAction', ({ unit, slot }) => {
        if (!me(unit) || slot !== 'ult') return;
        const used = Number(self.data[ULTS] ?? 0);
        self.data[ULTS] = used + 1;
        if (used % 4 === 0) api.gainEnergy(self, 120, { fixed: true });
      });
    }

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      const toughness = openingToughness(ctx);
      for (const target of api.enemies(self)) {
        api.dealDamage({ source: self, target, label: `${NAME} Petalfall: Floral Reminiscence`, tags: ['technique'], element: 'physical', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness });
      }
      api.gainCertifiedBanger(self, ctx.param('technique', 'banger'));
    });
  },

  policy: evanesciaPolicy,
};
