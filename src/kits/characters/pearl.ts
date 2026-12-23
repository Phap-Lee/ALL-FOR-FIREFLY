/**
 * Pearl — 5★ Elation, Ice, DEF scaling. Archetype: sustain and support of the Elation Path. She heals, blocks part of the damage with
 * Repellency (paid with her own Certified Banger), and her Ultimate makes one teammate the "Aesthetic Archetype", who acts sooner or gets an
 * extra turn. 4.6. No rework and no EX Eidolon (nanoka 4.7 = 4.8).
 *
 * Shows (4.6 engine additions, see docs/ENGINE.md 5ze):
 *  - Blocking part of a hit before Shields (`damageIncoming`), and paying for it with a resource.
 *  - An extra turn with something that only lasts as long as it does (`queueExtraTurn` with `onStart` / `onEnd`).
 *  - Elation DMG calculated with a teammate's stats (`dealElation` with `statsFrom`).
 *  - Certified Banger without a duration but with a maximum (`CharacterKit.certifiedBanger`).
 *  - One Enhanced Basic ATK slot that is two abilities, depending on the Archetype's Path (`displayName`).
 */
import { basic, flat, skill } from '../../core/scaling';
import type { AbilityContext, BuffDef, BuffInstance, CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { isDeparted } from '../../core/types';
import { ascension, byAscension, certifiedBanger, dealElation, elationCharacters, isCertifiedBanger } from '../elation';
import { attackedEnemies, attackerOf, canBeSelected, hpPct, isTeamUnit, needsHeal } from '../helpers';
import { totalWithoutConversions } from '../runtime';

const NAME = 'Pearl';
/** Buff ids */
export const DEEP_LEARNING = 'pearl.deepLearning'; // on the Aesthetic Archetype; its stacks are the Charge
export const NEXT_ATTACK = 'pearl.elationSkill'; // on every ally: the extra Elation DMG after their next attack
/** self.data key: the ally whose next Ultimate gives her 90 Energy (A6). */
export const FIREWALL = 'pearlFirewall';
/** Damage and survival labels */
export const STARRY_NIGHT = 'Brushstroke: Imagenate the Starry Night';
export const GREAT_WAVE = 'Brushstroke: Render the Great Wave';
export const EXTRA_DMG = `${NAME} Dissolve Reason into Elation`;
export const REPELLENCY = `${NAME} Repellency`;

const MAX_BANGER = 50;
/** Faces of Elation ★ Leaping Off the Page (4.7) */
const MAX_PARTY_TRICK = 75;

type Ctx = Pick<KitContext, 'api' | 'self'>;

const team = (ctx: Ctx): UnitState[] => ctx.api.allies(ctx.self).filter((u) => isTeamUnit(u) && canBeSelected(u));
const isElation = (u: UnitState): boolean => u.path === 'elation';
const deepLearning = (ctx: Ctx, u: UnitState): BuffInstance | undefined => u.buffs.find((b) => b.def.id === DEEP_LEARNING && b.sourceId === ctx.self.id);

/** The ally in "Deep Learning", if any. One who is off the field for a while still is. */
export function archetype(ctx: Ctx): UnitState | undefined {
  return ctx.api.allies(ctx.self, { includeDeparted: true }).find((u) => deepLearning(ctx, u));
}

/**
 * Who becomes the Aesthetic Archetype: the ally in data.skillTargetId (picked in the team planner), else the Elation teammate with the highest
 * Participant ID (the damage dealers have the high ones), else the teammate with the highest ATK. Never Pearl herself.
 */
export function archetypePick(ctx: KitContext): UnitState | undefined {
  const { api, self } = ctx;
  const others = api.allies(self).filter((u) => u.id !== self.id && u.kind === 'character');
  const highest = (list: UnitState[], value: (u: UnitState) => number) => list.reduce<UnitState | undefined>((b, u) => (!b || value(u) > value(b) ? u : b), undefined);
  const preferred = self.data.skillTargetId as string | undefined;
  return others.find((u) => u.id === preferred) ?? highest(others.filter(isElation), (u) => u.participantId ?? 0) ?? highest(others, (u) => api.total(u, 'atk'));
}

/** Puts `target` in Deep Learning with exactly `charge` Charge. There is only one Aesthetic Archetype. */
function startDeepLearning(ctx: KitContext, target: UnitState, charge: number): void {
  const { api, self } = ctx;
  const old = archetype(ctx);
  if (old) api.removeBuff(old, DEEP_LEARNING);
  const def: BuffDef = { id: DEEP_LEARNING, name: 'Aesthetic Archetype (Deep Learning)', kind: 'buff', dispellable: false, maxStacks: 3 };
  api.addBuff(target, def, { source: self, stacks: charge });
  // A6: one waiting effect at most, always for the current Archetype.
  if (ctx.traces.a6) self.data[FIREWALL] = isElation(target) ? target.id : undefined;
}

/** A2: +32% Elation at 2400 DEF, +3% for every full 100 DEF above it (at most 3600 of them count). */
function elationFromDef(ctx: KitContext): number {
  const def = totalWithoutConversions(ctx.api, ctx.self, 'def');
  if (def < 2400 - 1e-6) return 0;
  return 0.32 + 0.03 * Math.min(36, Math.floor((def - 2400) / 100 + 1e-9));
}

/** Pays Certified Banger, the oldest first. */
function spendBanger(ctx: KitContext, amount: number): void {
  for (const b of ctx.self.buffs.filter(isCertifiedBanger)) {
    const paid = Math.min(amount, b.data.punchline ?? 0);
    b.data.punchline = (b.data.punchline ?? 0) - paid;
    if (b.data.punchline <= 1e-9) ctx.api.removeBuff(ctx.self, b.def.id);
    amount -= paid;
    if (amount <= 1e-9) return;
  }
}

/** A4: "When using Enhanced Basic ATK or Skill, dispels 1 debuff", so before anything else the ability does (a DEF debuff on her is gone in time). */
function dispelTeam(a: AbilityContext): void {
  if (a.traces.a4) for (const u of team(a)) a.api.dispel(u, 'debuff', 1);
}

/** A heal for every ally target, and the same heal once more for the one with the lowest HP %. */
function healTeam(a: AbilityContext, slot: 'skill' | 'enhancedBasic'): void {
  const { api, self } = a;
  const label = `${NAME} ${slot === 'skill' ? "Relume Life's Light" : brushstroke(a)}`;
  const amount = a.param(slot, 'heal') * api.total(self, 'def') + a.param(slot, 'healFlat');
  for (const u of team(a)) api.heal(self, u, amount, label);
  const low = team(a).filter((u) => !isDeparted(u)).reduce<UnitState | undefined>((l, u) => (!l || hpPct(api, u) < hpPct(api, l) ? u : l), undefined);
  if (low) api.heal(self, low, amount, label);
}

/** Which Enhanced Basic ATK it is right now. */
function brushstroke(ctx: Ctx): string {
  const aa = archetype(ctx);
  return aa && isElation(aa) ? STARRY_NIGHT : GREAT_WAVE;
}

/** Enhanced Basic ATK as long as there is Charge, else Skill only when somebody needs the heal, else Basic ATK. Ultimate as soon as it is ready. */
const pearlPolicy: RotationPolicy = {
  chooseAction: (ctx) => ({ slot: archetype(ctx) ? 'enhancedBasic' : ctx.api.sp > 0 && needsHeal(ctx, 0.5) ? 'skill' : 'basic' }),
  wantsUlt: (ctx) => archetypePick(ctx) ?? false,
};

export const pearl: CharacterKit = {
  id: 'pearl',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'colors-for-tomorrow',
  buffTarget: { uses: 'Ultimate and Technique', auto: 'Elation damage dealer first, else highest ATK' },
  path: 'elation',
  element: 'ice',
  participantId: 104,
  certifiedBanger: { max: MAX_BANGER, maxNow: (ctx) => (ascension(ctx.api, ctx.self) > 0 ? MAX_PARTY_TRICK : MAX_BANGER) },
  meta: {
    gameVersion: '4.8',
    releasedIn: '4.6',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1503',
      'https://static.nanoka.cc/hsr/4.8/en/character/1503.json',
      'https://honkai-star-rail.fandom.com/wiki/Pearl',
      "https://honkai-star-rail.fandom.com/wiki/Appraise_Soul's_Ground",
      'https://honkai-star-rail.fandom.com/wiki/Dissolve_Reason_into_Elation',
      'https://www.prydwen.gg/star-rail/characters/pearl',
      'https://www.gbyhn.com.tw/blog/post/%E3%80%90%E5%B4%A9%E5%A3%9E%E6%98%9F%E7%A9%B9%E9%90%B5%E9%81%93%E3%80%91%F0%9F%9A%80-%E7%9C%9F%E7%8F%A0-%E5%9F%B9%E9%A4%8A%E5%85%A8%E6%94%BB%E7%95%A5%E2%9D%84%EF%B8%8F%E2%96%B800%E5%B0%B1%E8%83%BD',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 and 4.8 have the same numbers.',
      'Energy (nanoka sp_base): Basic ATK 20, Enhanced Basic ATK 30, Skill 30, Ultimate 5, Elation Skill 5. Max Energy 180. The 90 Energy of A6 are fixed (wiki list).',
      'Toughness: Basic ATK 10, Enhanced Basic ATK 30 to all enemies. Everything else takes none.',
      'Participant ID 104 (nanoka, wiki): she goes first in an Aha Instant, before Yao Guang (116).',
      '"Calculated with the Aesthetic Archetype\'s stats" (wiki): only their CRIT Rate, CRIT DMG, Elation and RES PEN. DEF ignore, merrymake and the Certified Banger stay Pearl\'s. The guide on gbyhn.com.tw (4.6) says the same: Certified Banger, DEF reduction and DMG increases come from Pearl herself.',
      'Elation Skill (wiki, corrected there on 2026-11-03, and the guide on gbyhn.com.tw): the extra Elation DMG uses the attacker\'s own Certified Banger, not the Punchline of the Elation Skill or of the Aha Instant.',
      'Her Innate Trace "Faces of Elation ★ Leaping Off the Page" works while Aeon ★ Aha (4.7) holds "Faces of Elation", with higher numbers from Aeon ★ Aha\'s E2 on.',
      'Confirmed by lee 2026-12-23: Talent, Repellency: it counts after DEF, RES and DMG reductions and before Shields, so a Shield only takes what is left.',
      'Confirmed by lee 2026-12-23: Talent, Repellency: she pays exactly what was blocked, also parts of a point (600 blocked DMG = 3 points), the oldest Certified Banger first. If her points do not cover the whole 60%, they block as much as they can.',
      'Confirmed by lee 2026-12-23: Talent, Repellency: when one attack hits several allies, they are served in the order they are hit, so the last ones may get nothing.',
      'Confirmed by lee 2026-12-23: Talent, Repellency: it protects every ally: Pearl herself, memosprites, and the DMG that Fu Xuan\'s Matrix moves to her. It does not pay for HP costs, and it does nothing while Pearl is off the field.',
      'Confirmed by lee 2026-12-23: Talent, limit of 50: what goes over it is lost. Evanescia\'s A2 takes half of what Pearl really gained, and points spent on Repellency give Evanescia\'s A6 nothing.',
      'Confirmed by lee 2026-12-23: Talent, 30% less DMG: it looks at the HP before the hit (50% or lower), and it reaches Pearl and memosprites too.',
      'Confirmed by lee 2026-12-23: Ultimate: Elation characters "on the team" include Pearl herself and characters who are off the field for a while.',
      'Confirmed by lee 2026-12-23: Ultimate with 4 or more Elation characters: the Archetype gets both, the 30% advance and the extra turn.',
      'Confirmed by lee 2026-12-23: Ultimate, extra turn: it joins the back of the action queue like every extra turn. If the Archetype is off the field, it waits for them.',
      'Confirmed by lee 2026-12-23: Ultimate, extra turn: the 30 Certified Banger and 60 Punchline are really gained. Silver Wolf LV.999 gets 60 Hidden MMR, Evanescia turns the Certified Banger into Energy when she is the Archetype, and takes half of it (A2) when it goes to somebody with a lower Participant ID.',
      'Confirmed by lee 2026-12-23: Ultimate, end of the extra turn: exactly that Certified Banger and 60 Punchline go away (never below 0). What others made of them stays (Hidden MMR, Evanescia\'s Energy and her share), and Evanescia\'s A6 takes half of the Certified Banger that ends.',
      'Confirmed by lee 2026-12-23: Ultimate while "Deep Learning" is still going on: the Charge is 3 again, it does not add up. With another target the old Archetype loses the state.',
      'Confirmed by lee 2026-12-23: Deep Learning: the Charge is paid after the Enhanced Basic ATK is over, so the last one still has everything (E6 RES PEN too).',
      'Confirmed by lee 2026-12-23: Enhanced Basic ATK: the 60% Elation DMG with the Archetype\'s stats belongs only to "Imagenate the Starry Night" (Archetype on the Path of Elation). The English text can be read both ways, the Chinese one cannot.',
      'Confirmed by lee 2026-12-23: Enhanced Basic ATK: the 15%, the 60% and the 240% of E6 hit every enemy and use Pearl\'s Certified Banger. Without Certified Banger only the 15% is gone, the others still land with 0 Punchline.',
      'Confirmed by lee 2026-12-23: Enhanced Basic ATK: the order is dispel ("when using"), Ice DMG, heals, 15%, 60%, 240%. The Elation DMG is no Basic ATK DMG, so "Basic ATK DMG" bonuses do not raise it.',
      'Confirmed by lee 2026-12-23: Heals (Skill and Enhanced Basic ATK): the ally with the lowest HP percentage is picked after the heal for everybody. It can be a memosprite or Pearl. Skill: the 15 Certified Banger come before the heals.',
      'Confirmed by lee 2026-12-23: A2: full steps of 100 DEF count, with her DEF during the fight (buffs included). DEF that a teammate converts from another stat does not, as for the other Elation characters.',
      'Confirmed by lee 2026-12-23: A2: the Outgoing Healing follows all her Elation during the fight, but not Elation that is itself converted (Yao Guang\'s Zone).',
      'Confirmed by lee 2026-12-23: A4: "an ally target\'s turn" = real turns of characters (Pearl too) and memosprites. No extra turns, no Aha, no other summons.',
      'Confirmed by lee 2026-12-23: A4: the "at most 50" is a budget from one of her turns to the next. It is reset right before the 5 points of her own turn. Points that do not fit under her limit of 50 use up the budget too.',
      'Confirmed by lee 2026-12-23: A6: one effect waits at most, always for the current Archetype. It stays when "Deep Learning" runs out, and a new Ultimate on somebody else moves it (on a character of another Path: it is gone).',
      'Confirmed by lee 2026-12-23: A6: the 90 Energy arrive when the Archetype\'s Ultimate starts. A Technique before the fight already prepares it ("after entering combat").',
      'Confirmed by lee 2026-12-23: Technique: the "active character" is the buff target picked in the team planner, else the same ally auto-play picks for the Ultimate. No advance and no extra turn.',
      'Confirmed by lee 2026-12-23: Elation Skill: the effect stays on every ally (Pearl and memosprites too) until their next attack, without a turn limit. A second one does not add up. The number of Elation characters is read when she uses it.',
      'Confirmed by lee 2026-12-23: Elation Skill: every enemy that attack hit and that is still alive takes the extra Elation DMG once, however often it was hit. An attack that defeats all its targets uses the effect up.',
      'Confirmed by lee 2026-12-23: Elation Skill: Elation Skills are attacks too, so the ones right after hers in the same Aha Instant already use it up.',
      'Confirmed by lee 2026-12-23: Elation Skill: the extra DMG counts for the attacker in the results. It is no attack and no Elation Skill DMG (Yao Guang\'s E4 does not raise it), and both halves of a joint attack use their own.',
      'Confirmed by lee 2026-12-23: Elation Skill: a memosprite has no Certified Banger, so its extra DMG counts 0 Punchline.',
      'Confirmed by lee 2026-12-23: E1, fatal damage: a flat restore of 50% Max HP like Huohuo\'s E2: no Outgoing Healing, no "healed" effects. It saves memosprites that can die too. One attack that would defeat two allies uses both triggers.',
      'Confirmed by lee 2026-12-23: E2: the other Elation characters get the same 10% / 15% / 30% as the Archetype, but no extra turn. The merrymake reaches Pearl and memosprites.',
      'Confirmed by lee 2026-12-23: E6: the RES PEN is there whenever somebody is in "Deep Learning", from the Technique too, for all allies, Pearl and memosprites included. The 240% also comes when the Archetype is not on the Path of Elation.',
      'Confirmed by lee 2026-12-23: Auto-play: Ultimate as soon as it is ready. Waiting until the 3 Charge are used up cost 2% to 9% damage over long test fights in teams with other Elation characters.',
      'Confirmed by lee 2026-12-23: Auto-play: Enhanced Basic ATK whenever there is Charge. Otherwise Skill only when an ally is at 50% HP or lower (a memosprite below 60%) and there is a Skill Point, else Basic ATK. With other Elation characters she nearly always has Charge.',
      'Confirmed by lee 2026-12-23: Auto-play, Archetype without a pick in the team planner: the Elation teammate with the highest Participant ID (Silver Wolf LV.999, then Evanescia, Sparxie), else the highest ATK. The guides name the damage dealer too, but in most test fights Yao Guang was 2% to 17% better, because her own Ultimate comes back faster.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Leaping Off the Page: when the state ends while she holds more than 50 Certified Banger, she keeps them, but gains no more until she is below 50.',
      'Confirmed by lee 2026-12-23: Faces of Elation ★ Leaping Off the Page: of the 30 Certified Banger and 60 Punchline for the extra turn 3 and 6 stay (E2 of Aeon ★ Aha: 6 and 12; double with her own E2). The kept Certified Banger is a normal one with 2 turns, so only the other 27 end with the extra turn (Evanescia\'s A6 gets half of 27, not of 30).',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1203.048, atk: 465.696, def: 727.65, spd: 99 },
  ultResource: { key: 'energy', label: 'Energy', cost: 180, max: 180 },

  abilities: {
    basic: {
      name: 'Brushstroke: Trace the Severed Stream',
      text: "Deals Ice DMG equal to 90% of Pearl's DEF to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(0.9) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { scaling: 'def', toughness: 10 });
      },
    },
    enhancedBasic: {
      name: STARRY_NIGHT,
      text:
        "Replaces the Basic ATK during \"Deep Learning\". Deals Ice DMG equal to 100% of Pearl's DEF to all enemies, heals all allies for 8% of her DEF + 160 and the ally with the lowest HP percentage once more for the same amount. " +
        'If the "Aesthetic Archetype" is an Elation character ("Imagenate the Starry Night"): while holding "Certified Banger" it also deals 15% Ice Elation DMG, and after attacking 60% Ice Elation DMG calculated with the Archetype\'s stats. ' +
        'Otherwise it is "Render the Great Wave" without the Elation DMG. Regenerates 30 Energy and consumes 1 Charge.',
      tags: ['basic'],
      target: 'allEnemies',
      energy: 30,
      toughness: { main: 30, all: 30 },
      // `elation` follows the Skill curve, read at the Basic ATK's level (10% at Lv1, 15% at Lv6, 16.25% at Lv7).
      params: { dmg: basic(1), heal: basic(0.08), healFlat: basic(160), elation: skill(0.2) },
      canUse: (ctx) => !!archetype(ctx),
      displayName: brushstroke,
      run(a) {
        const { api, self } = a;
        const aa = archetype(a);
        const label = `${NAME} ${brushstroke(a)}`;
        dispelTeam(a);
        for (const t of api.enemies(self)) a.hit(t, a.param('enhancedBasic', 'dmg'), { scaling: 'def', toughness: 30 });
        healTeam(a, 'enhancedBasic');
        if (!aa) return;
        const elation = (multiplier: number, text: string, statsFrom?: UnitState) => {
          for (const t of api.enemies(self)) dealElation(a, t, multiplier, { label: `${label}${text}`, punchline: certifiedBanger(self), ...(statsFrom ? { statsFrom } : {}) });
        };
        if (isElation(aa)) {
          if (certifiedBanger(self) > 0) elation(a.param('enhancedBasic', 'elation'), '');
          elation(a.param('ult', 'elation'), ` (${aa.name}'s stats)`, aa);
        }
        if (a.eidolon >= 6) elation(2.4, ` (E6, ${aa.name}'s stats)`, aa);
      },
    },
    skill: {
      name: "Relume Life's Light",
      text: 'Gains 15 "Certified Banger", heals all allies for 12% of Pearl\'s DEF + 240, and the ally with the lowest HP percentage once more for the same amount.',
      tags: [],
      target: 'allAllies',
      energy: 30,
      params: { banger: flat(15), heal: skill(0.12), healFlat: skill(240) },
      run(a) {
        dispelTeam(a);
        a.api.gainCertifiedBanger(a.self, a.param('skill', 'banger'));
        healTeam(a, 'skill');
      },
    },
    ult: {
      name: "Appraise Soul's Ground",
      text:
        'Gains 20 "Certified Banger" and uses "Deep Learning" on one ally character other than herself, who becomes the "Aesthetic Archetype". With 1/2/3 or more Elation characters in the team their action advances by 10%/15%/30%. ' +
        'With 4 or more they also gain 1 extra turn: at its start they gain 30 "Certified Banger" and 60 Punchline, which are removed at its end. "Deep Learning" has 3 Charge: Pearl\'s Basic ATK is enhanced and each use consumes 1.',
      tags: [],
      target: 'singleAlly',
      excludesSelf: true,
      energy: 5,
      params: { banger: flat(20), charge: flat(3), elation: skill(0.6), advance1: flat(0.1), advance2: flat(0.15), advance3: flat(0.3), turnBanger: flat(30), turnPunchline: flat(60) },
      run(a) {
        const { api, self, target } = a;
        api.gainCertifiedBanger(self, a.param('ult', 'banger'));
        if (target.id === self.id) return;
        startDeepLearning(a, target, a.param('ult', 'charge'));

        const count = elationCharacters(api, self).length;
        const advance = a.param('ult', `advance${Math.min(3, count)}`);
        api.advanceAction(target, advance, self);
        if (a.eidolon >= 2) for (const u of api.allies(self)) if (u.kind === 'character' && isElation(u) && u.id !== self.id && u.id !== target.id) api.advanceAction(u, advance, self);

        if (count < 4) return;
        const times = a.eidolon >= 2 ? 2 : 1;
        const punchline = times * a.param('ult', 'turnPunchline');
        let banger: BuffInstance | undefined;
        // Faces of Elation ★ Leaping Off the Page (4.7): this share of both stays. It is given as a Certified Banger of its own.
        let kept = 0;
        api.queueExtraTurn(target, {
          label: "Appraise Soul's Ground",
          allowUlt: false,
          onStart: () => {
            kept = byAscension(api, self, 0.1, 0.2);
            const amount = times * a.param('ult', 'turnBanger');
            banger = api.gainCertifiedBanger(target, (1 - kept) * amount);
            if (kept > 0) api.gainCertifiedBanger(target, kept * amount);
            api.gainPunchline(punchline, self);
          },
          onEnd: () => {
            if (banger) api.removeBuff(target, banger.def.id);
            api.gainPunchline(-Math.min((1 - kept) * punchline, api.punchline), self);
          },
        });
      },
    },
    talent: {
      name: 'Grow Grace from Grit',
      text:
        '"Certified Banger" works as Repellency: 1 point is worth 200. When an ally takes DMG, Pearl consumes Repellency to offset 60% of it. Her "Certified Banger" lasts indefinitely, up to 50. Allies at 50% HP or lower take 30% less DMG.',
      tags: [],
      target: 'none',
      params: { below: flat(0.5), block: flat(0.6), worth: flat(200), reduction: skill(0.3) },
    },
    elationSkill: {
      name: 'Dissolve Reason into Elation',
      text:
        "With 1/2/3/4 or more Elation characters in the team: after every ally's next attack, they also deal 10%/15%/20%/40% Elation DMG of their own Type to the targets they attacked.",
      tags: [],
      target: 'allAllies',
      energy: 5,
      params: { dmg1: skill(0.1), dmg2: skill(0.15), dmg3: skill(0.2), dmg4: skill(0.4) },
      run(a) {
        const { api, self } = a;
        const count = Math.min(4, elationCharacters(api, self).length);
        const multiplier = a.param('elationSkill', `dmg${count}`) * (a.eidolon >= 4 ? 2 : 1);
        const def: BuffDef = { id: NEXT_ATTACK, name: 'Dissolve Reason into Elation', kind: 'buff', dispellable: false };
        for (const u of api.allies(self)) if (isTeamUnit(u)) api.addBuff(u, def, { source: self, data: { multiplier } });
      },
    },
    technique: {
      name: 'Recast Masterwork in Nacre',
      text: 'At the start of the next battle, gains 20 "Certified Banger" and uses "Deep Learning" with 2 Charge on the active character (not on Pearl herself).',
      tags: [],
      target: 'none',
      params: { banger: flat(20), charge: flat(2) },
    },
  },

  traces: {
    minor: { defPct: 0.225, spdFlat: 9, effectRes: 0.1, elation: 0.1 },
    a2: { name: 'Panoptic Vision', text: "At 2400 DEF or more, Pearl's Elation +32%, and +3% more for every 100 DEF above it (up to 3600). Outgoing Healing increases by 20% of her Elation." },
    a4: {
      name: 'Sensory Latitude',
      text:
        'While Pearl holds "Certified Banger", all allies\' Effect RES +50%. When an ally\'s turn begins, she gains 5 "Certified Banger", at most 50 until her own next turn starts. Her Enhanced Basic ATK and Skill dispel 1 debuff from all allies.',
    },
    a6: {
      name: 'Aesthetic Firewall',
      text: 'After entering combat or using the Ultimate, if the "Aesthetic Archetype" is an Elation character, their next Ultimate regenerates a fixed 90 Energy for Pearl. This effect cannot stack.',
    },
  },

  eidolons: {
    1: {
      name: 'Nestle That Pearl in Uninked Tides',
      text: "With 2/3/4 or more Elation characters in the team, all allies' Elation +10%/20%/60%. An ally who takes fatal damage is not knocked down and restores 50% of their Max HP instead, 2 times per battle.",
    },
    2: {
      name: 'Crop That Dappled Dawn',
      text:
        'All allies\' Elation DMG merrymakes by 15%. The Ultimate also advances the action of the other Elation characters (not Pearl). The "Certified Banger" and Punchline at the start of the extra turn increase by 100%.',
    },
    3: { name: 'Sketch That Suspended Wave', text: 'Ultimate +2, Basic ATK +1, Elation Skill +1.', levelBoosts: { ult: 2, basic: 1, elationSkill: 1 } },
    4: { name: 'Study That Veiled Smile', text: 'The Elation DMG that the Elation Skill gives to allies has its multiplier increased by 100% of the original.' },
    5: { name: 'Render Those Starlit Swirls', text: 'Skill +2, Talent +2, Elation Skill +1.', levelBoosts: { skill: 2, talent: 2, elationSkill: 1 } },
    6: { name: 'Compute Life From One Shell', text: "During \"Deep Learning\", all allies' All-Type RES PEN +20%. The Enhanced Basic ATK also deals 240% Ice Elation DMG calculated with the Archetype's stats." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const ally = (u: UnitState) => u.side === self.side && isTeamUnit(u);

    // Talent: Repellency, and less DMG taken at low HP.
    ctx.on('damageIncoming', ({ target, remaining, block }) => {
      const points = certifiedBanger(self);
      if (!ally(target) || !self.alive || isDeparted(self) || points <= 0) return;
      const worth = ctx.param('talent', 'worth');
      spendBanger(ctx, block(self, Math.min(ctx.param('talent', 'block') * remaining(), points * worth), REPELLENCY) / worth);
    });
    api.addAura(self, 'pearl.talent', (u) => ally(u) && hpPct(api, u) <= ctx.param('talent', 'below') + 1e-9, [{ stat: 'dmgReduction', value: ctx.param('talent', 'reduction') }]);

    // Deep Learning loses its Charge after the Enhanced Basic ATK, so that attack still has all of it (E6).
    ctx.on('afterAction', ({ unit, slot }) => {
      const aa = me(unit) && slot === 'enhancedBasic' ? archetype(ctx) : undefined;
      if (!aa) return;
      const buff = deepLearning(ctx, aa)!;
      buff.stacks -= 1;
      if (buff.stacks <= 0) api.removeBuff(aa, DEEP_LEARNING);
    });

    // Elation Skill: used up by the holder's next attack, whether or not a target of it is still alive.
    ctx.on('afterAttack', ({ unit, hits }) => {
      const attacker = attackerOf(unit, hits);
      const multiplier = api.getBuff(attacker, NEXT_ATTACK)?.data.multiplier;
      const struck = attackedEnemies(attacker, hits);
      if (attacker.side !== self.side || multiplier === undefined || struck.length === 0) return;
      api.removeBuff(attacker, NEXT_ATTACK);
      for (const target of struck) if (target.alive) dealElation(ctx, target, multiplier, { label: EXTRA_DMG, source: attacker, punchline: certifiedBanger(attacker), notAnAttack: true });
    });

    if (ctx.traces.a2) {
      api.addAura(self, 'pearl.a2.elation', me, [{ stat: 'elation', value: () => elationFromDef(ctx) }]);
      api.addAura(self, 'pearl.a2.heal', me, [{ stat: 'healBoost', conversion: true, value: () => 0.2 * api.getStat(self, 'elation', undefined, { excludeConversion: true }) }]);
    }
    if (ctx.traces.a4) {
      api.addAura(self, 'pearl.a4', (u) => ally(u) && certifiedBanger(self) > 0, [{ stat: 'effectRes', value: 0.5 }]);
      let gained = 0;
      ctx.on('turnStart', ({ unit }) => {
        if (me(unit)) gained = 0;
        if (!ally(unit) || gained >= 50) return;
        gained += 5;
        api.gainCertifiedBanger(self, 5);
      });
    }
    if (ctx.traces.a6) {
      ctx.on('ultUsed', ({ unit }) => {
        if (self.data[FIREWALL] !== unit.id) return;
        self.data[FIREWALL] = undefined;
        api.gainEnergy(self, 90, { fixed: true });
      });
    }

    if (ctx.eidolon >= 1) {
      api.addAura(self, 'pearl.e1', ally, [{ stat: 'elation', value: () => [0, 0.1, 0.2, 0.6][Math.min(4, elationCharacters(api, self).length) - 1] ?? 0 }]);
      let left = 2;
      const rescue = (unit: UnitState) => {
        // Somebody else's rescue (Huohuo's E2) may have answered the same blow already.
        if (!ally(unit) || left <= 0 || unit.hp > 1 + 1e-9) return;
        left -= 1;
        // A flat restore, not a heal: no Outgoing Healing, as for Huohuo's E2 (lee 2026-12-19).
        api.setHp(unit, unit.hp + 0.5 * api.maxHp(unit), `${NAME} Nestle That Pearl in Uninked Tides`);
      };
      ctx.on('hpReduced', ({ unit, wouldKill, cause }) => { if (wouldKill && cause !== 'cost') rescue(unit); });
      // At 1 HP already: the sim's floor takes nothing away, so there is no hpReduced.
      ctx.on('attacked', ({ target, hpLost, wouldKill }) => { if (wouldKill && hpLost === 0) rescue(target); });
    }
    if (ctx.eidolon >= 2) api.addAura(self, 'pearl.e2', ally, [{ stat: 'merrymake', value: 0.15 }]);
    if (ctx.eidolon >= 6) api.addAura(self, 'pearl.e6', (u) => ally(u) && !!archetype(ctx), [{ stat: 'resPen', value: 0.2 }]);

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      api.gainCertifiedBanger(self, ctx.param('technique', 'banger'));
      const target = archetypePick(ctx);
      if (target) startDeepLearning(ctx, target, ctx.param('technique', 'charge'));
    });
  },

  policy: pearlPolicy,
};
