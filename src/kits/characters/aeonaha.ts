/**
 * Aeon ★ Aha — 5★ Elation, Quantum. Archetype: enabler of the Elation Path. THEY make one teammate the "Emanator of Elation", push Aha
 * forward, and while "Faces of Elation" is up every Elation character gets an extra Trace of their own (see `ascension` in ../elation.ts).
 * No ATK scaling at all: everything is Elation DMG. 4.7. No rework and no EX Eidolon (nanoka 4.7 = 4.8).
 *
 * "Aeon ★ Aha" is this character. "Aha" alone is the unit on the Action Order that starts the Aha Instants (engine, docs/ENGINE.md 5z).
 *
 * Shows (4.7 engine additions, see docs/ENGINE.md 5zf):
 *  - An Elation Skill that always comes last (`elationSkillLast`) and Aha's base SPD taken from this kit (`setsAhaBaseSpd`).
 *  - Moving Aha on the Action Order (`api.advanceAha`) and reading what an Aha Instant used (`ahaInstantEnd` with `taken`).
 *  - A state other kits react to (`FACES_OF_ELATION`).
 * And, with tools that were already there:
 *  - An Ultimate paid with a counter that may overflow (Wishpower: `ultResource` cost 8, max 10).
 *  - True DMG made from everything the team dealt in an Aha Instant (`damageDealt`).
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { isDeparted } from '../../core/types';
import { FACES_OF_ELATION, TRUE_DMG_BASE, byAscension, certifiedBanger, dealElation, elationSkillPunchline, hasElationSkill } from '../elation';
import { isTeamUnit, pickRandom } from '../helpers';
import { totalWithoutConversions } from '../runtime';

const NAME = 'Aeon ★ Aha';
/** self.resources key */
export const WISHPOWER = 'wishpower';
/** Buff ids */
export const EMANATOR = 'aeonaha.emanator';
export const LAUGHTER_CRIT = 'aeonaha.workWonders';
/** Damage labels */
export const CERTIFIED = `${NAME} This Emanator Was Certified by Aha™`;
export const FULL_MOON = `${NAME} Yes Aha At Full Moon`;
/** data key on an enemy: its Elation Debt in HP. */
export const DEBT = 'elationDebt';
/** self.data keys: non-True DMG of the team in this Aha Instant, A4 triggers since the last Ultimate, Ultimates used (E6). */
const INSTANT_DMG = 'ahaInstantDmg';
const A4_USED = 'ahaA4Used';
const ULTS = 'ahaUlts';

/** The Aeonic Authority "The True Story of Aha": it has no level and no slot of its own. */
const DEBT_SHARE = 0.25;
const DEBT_CAP = 0.1;
const DEBT_FLOOR_E6 = 0.2;

type Ctx = Pick<KitContext, 'api' | 'self'>;

/** The ally in "Emanator of Elation", if any. One who is off the field for a while still is. */
export function emanator(ctx: Ctx): UnitState | undefined {
  return ctx.api.allies(ctx.self, { includeDeparted: true }).find((u) => u.buffs.some((b) => b.def.id === EMANATOR && b.sourceId === ctx.self.id));
}

/**
 * Who becomes the Emanator: the ally in data.skillTargetId (picked in the team planner), else the Elation teammate with the highest Participant
 * ID (the damage dealers have the high ones), else the teammate with the highest ATK.
 */
export function emanatorPick(ctx: Ctx): UnitState | undefined {
  const { api, self } = ctx;
  const others = api.allies(self).filter((u) => u.id !== self.id && u.kind === 'character');
  const highest = (list: UnitState[], value: (u: UnitState) => number) => list.reduce<UnitState | undefined>((b, u) => (!b || value(u) > value(b) ? u : b), undefined);
  const preferred = self.data.skillTargetId as string | undefined;
  return others.find((u) => u.id === preferred) ?? highest(others.filter(hasElationSkill), (u) => u.participantId!) ?? highest(others, (u) => api.total(u, 'atk'));
}

/** E4: "an additional 100% of the total Certified Banger held by teammates" on top of what the hit takes into account anyway. */
function teammatesBanger(ctx: KitContext): number {
  if (ctx.eidolon < 4) return 0;
  return ctx.api.allies(ctx.self, { includeDeparted: true }).reduce((sum, u) => sum + (u.id === ctx.self.id ? 0 : certifiedBanger(u)), 0);
}

/** Basic ATK, Skill and Ultimate always take Certified Banger into account (wiki), also when there is none. */
const heldBanger = (ctx: KitContext): number => certifiedBanger(ctx.self) + teammatesBanger(ctx);

const wish = (ctx: Ctx, n: number): void => ctx.api.gainResource(ctx.self, WISHPOWER, n);

/** The Skill's Follow-Up ATK, with A2's DMG of the Emanator's Type. */
function certifiedAttack(ctx: KitContext): void {
  const { api, self } = ctx;
  const foes = api.enemies(self);
  for (const t of foes) dealElation(ctx, t, ctx.param('skill', 'dmg'), { label: CERTIFIED, punchline: heldBanger(ctx), toughness: 10, followUp: true });
  if (!ctx.traces.a2) return;
  const element = emanator(ctx)?.element;
  if (element) for (const t of foes) if (t.alive) dealElation(ctx, t, 0.2, { label: `${NAME} A Prank on Aeons`, punchline: heldBanger(ctx), element, followUp: true, notAnAttack: true });
  api.gainSP(1, self);
}

/**
 * Elation Debt claims Max HP from the full end of the HP bar: whatever current HP the claimed part still holds is lost. It is no DMG, so it
 * shows up in no damage result; an enemy that is already below the claimed part loses nothing.
 */
function setDebt(ctx: Ctx, enemy: UnitState, amount: number): void {
  const { api } = ctx;
  enemy.data[DEBT] = amount;
  const left = api.maxHp(enemy) - amount;
  if (enemy.hp > left) api.setHp(enemy, left, 'Elation Debt');
}

/** Skill whenever there is a Skill Point (A2 gives it back), else Basic ATK. Ultimate as soon as it is ready. */
const ahaPolicy: RotationPolicy = {
  chooseAction: (ctx) => {
    const target = ctx.api.sp > 0 ? emanatorPick(ctx) : undefined;
    return target ? { slot: 'skill', target } : { slot: 'basic' };
  },
  wantsUlt: () => true,
};

export const aeonAha: CharacterKit = {
  id: 'aeonaha',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'upon-the-first-echo-of-aha',
  buffTarget: { uses: 'Skill', auto: 'Elation damage dealer first, else highest ATK' },
  path: 'elation',
  element: 'quantum',
  participantId: 0,
  elationSkillLast: true,
  setsAhaBaseSpd: true,
  meta: {
    gameVersion: '4.8',
    releasedIn: '4.7',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1511',
      'https://static.nanoka.cc/hsr/4.8/en/character/1511.json',
      'https://honkai-star-rail.fandom.com/wiki/Aeon_%E2%98%85_Aha',
      'https://honkai-star-rail.fandom.com/wiki/Aha_Instant',
      'https://www.prydwen.gg/star-rail/characters/aeon-aha',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 and 4.8 have the same numbers.',
      'No Energy: the Ultimate costs 8 Wishpower, up to 10 can be held.',
      'Toughness: Basic ATK 10, Skill 10 to all, Ultimate 20 to all and 5 per random hit, Elation Skill 10 to all.',
      'Participant ID 0 (nanoka, wiki), but the Elation Skill always comes last in an Aha Instant.',
      'The Elation DMG of Basic ATK, Skill and Ultimate always takes Certified Banger into account (wiki).',
      'Aha Instant Incoming: with Aeon ★ Aha in the team, Aha\'s base SPD is Aeon ★ Aha\'s base SPD (94, or 106 with the S1 light cone) instead of 80.',
      'Confirmed by lee 2026-12-23: Elation Debt: it claims Max HP from the full end of the HP bar, and only current HP that is still in the claimed part is lost. So against an enemy with one HP bar (all enemies in the sim) it does nothing below E6, because the hit that made it already took more HP. It would count when a new phase starts, which the sim does not have.',
      'Confirmed by lee 2026-12-23: Elation Debt: a respawned enemy is a new enemy without the old one\'s Debt.',
      'Confirmed by lee 2026-12-23: Elation Debt, E6: every enemy, respawned ones too, loses 20% of its Max HP as soon as it is there. That is an HP loss and no DMG: the fight gets shorter, but it shows in no damage number.',
      'Confirmed by lee 2026-12-23: Elation Debt: all DMG of allies, memosprites and summons counts, True DMG and DoTs too; HP past 0 does not.',
      'Confirmed by lee 2026-12-23: Aha\'s base SPD: only with Aeon ★ Aha in the team. "Owned, but not in the team" also gives it in the game; the sim cannot know what you own, so other teams keep 80. It stays while Aeon ★ Aha is off the field.',
      'Confirmed by lee 2026-12-23: Skill: it is a buff on one ally, and the Follow-Up ATK is an attack of its own right after it, ahead of everything that waits. So effects see one Skill and one Follow-Up ATK, and the attack itself costs no Skill Point (1 Great Boon, not 2).',
      'Confirmed by lee 2026-12-23: Skill: its DMG counts as Elation DMG and Follow-Up ATK DMG, A2\'s DMG too.',
      'Confirmed by lee 2026-12-23: Skill: the 1 Wishpower for using it comes before the Follow-Up ATK, the Skill Point from A2 after it. With 0 Skill Points it cannot be used, although A2 would give the point back.',
      'Confirmed by lee 2026-12-23: Emanator of Elation: only characters, no memosprites. "Start of their turn" = real turns, no extra turns.',
      'Confirmed by lee 2026-12-23: Ultimate: order is Aha\'s advance, Faces of Elation, DMG, so its own DMG already has the CRIT Rate and DEF ignore. Using it again restarts the 3 turns, it does not add up.',
      'Confirmed by lee 2026-12-23: Ultimate: 2 Wishpower above 8 are kept for the next one. What would go over 10 is lost. A fight starts with 0.',
      'Confirmed by lee 2026-12-23: Talent, 40 Punchline: works again only after Aha\'s own turn, not after an extra turn of Aha (Technique, Yao Guang). If 40 are there right after that turn, it triggers at once.',
      'Confirmed by lee 2026-12-23: Talent, 40 Punchline: the CRIT DMG reaches memosprites too, and a new one restarts the 3 turns.',
      'Confirmed by lee 2026-12-23: Elation Skill, True DMG: "all non-True DMG dealt by allies during this Aha Instant" is everything between its start and the True DMG: all Elation Skills, Great Boon and Pearl\'s extra DMG on them, Break DMG, summons, and the 60% of this Elation Skill itself. Overkill counts too.',
      'Confirmed by lee 2026-12-23: Elation Skill, True DMG: split over the enemies that are still alive after the 60%.',
      'Confirmed by lee 2026-12-23: Elation Skill: Yao Guang\'s E4 (150% DMG in her extra turn of Aha) raises the 60%, and the True DMG only because the total it is based on is higher.',
      'Confirmed by lee 2026-12-23: Elation Skill outside an Aha Instant (Trailblazer (Elation)\'s Ultimate): deals the 60%, but no True DMG, because there is no Aha Instant to take a share of. With Faces of Elation ★ Plot Armor there is.',
      'Confirmed by lee 2026-12-23: Evanescia\'s A2 leaves Aeon ★ Aha\'s Certified Banger alone, although Participant ID 0 is lower than 146 (player testing). Only her A6 takes half of it when it ends.',
      'Confirmed by lee 2026-12-23: Faces of Elation: the 10% Bliss come back only after Aha\'s own turn (an extra turn consumes none), are not rounded, and count as gained (Hidden MMR). They come after the 1 per Elation character.',
      'Confirmed by lee 2026-12-23: Faces of Elation: the Traces of the others work as long as the state is there, also while Aeon ★ Aha is off the field.',
      'Confirmed by lee 2026-12-23: Faces of Elation: Bliss and Party Trick are only new names here. The amounts, the turns and every effect of Punchline and Certified Banger stay the same.',
      'Confirmed by lee 2026-12-23: A2: the 20% use Aeon ★ Aha\'s own stats and Certified Banger, only the Type is the Emanator\'s. They reduce no Toughness and come after the 50%, on every enemy still alive.',
      'Confirmed by lee 2026-12-23: A4: only a heal or Shield that Aeon ★ Aha receives. Any heal counts, also at full HP, and any new or renewed Shield. A memosprite of a teammate counts as a teammate. It is ready again once the Ultimate is over.',
      'Confirmed by lee 2026-12-23: A6: follows SPD live. At 150 it is 150% instead of 120%, not both. SPD that a teammate converts from another stat does not count, as for the other Elation characters.',
      'Confirmed by lee 2026-12-23: Technique: this Aha Instant comes at the start of the battle, before the first turn. It hands out Certified Banger for the 20 Punchline like every extra turn of Aha.',
      'Confirmed by lee 2026-12-23: E1: "is present" = on the field. The merrymake reaches memosprites.',
      'Confirmed by lee 2026-12-23: E4: the Certified Banger of all teammates is added for every hit of Elation DMG, on top of the Punchline for the Elation Skill too. A teammate off the field counts. The True DMG becomes 25% (20% x 1.25).',
      'Confirmed by lee 2026-12-23: E6: the 100% advance and the 100 Punchline come after the first Ultimate is over, once per battle. The 100 Punchline can set off the Talent (1 Wishpower, CRIT DMG) if it is ready.',
      'Confirmed by lee 2026-12-23: Auto-play: Skill every turn when there is a Skill Point, else Basic ATK. Skill only once and then Basic ATK was 1% to 12% worse in 22 of 24 test fights and equal in the other 2 (Sparxie, one enemy).',
      'Confirmed by lee 2026-12-23: Auto-play: Ultimate as soon as there are 8 Wishpower. Waiting until Faces of Elation has run out was 5% to 17% worse in 23 of 24 test fights (5% better in one short fight with Silver Wolf LV.999), waiting for its last turn 0% to 9% worse in 23 of 24.',
      'Confirmed by lee 2026-12-23: Auto-play, Emanator without a pick in the team planner: the Elation teammate with the highest Participant ID (Silver Wolf LV.999, then Aventurine • Waveflair, Evanescia, Sparxie), else the highest ATK. It is what the guides say, and it was the best or within 6% of the best in all test fights.',
      'Confirmed by lee 2026-12-23: The app starts with an HP% Planar Sphere: no main stat of a Sphere raises the DMG, and guides say HP% or DEF%.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1047.816, atk: 679.14, def: 509.355, spd: 94 },
  ultResource: { key: WISHPOWER, label: 'Wishpower', cost: 8, max: 10, start: 0 },

  abilities: {
    basic: {
      name: 'Starfrost, Showtime!',
      text: 'Deals 50% Quantum Elation DMG to one designated enemy.',
      tags: ['elation'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 10 },
      params: { dmg: basic(0.5) },
      run(a) {
        dealElation(a, a.target, a.param('basic', 'dmg'), { label: `${NAME} Starfrost, Showtime!`, slot: 'basic', punchline: heldBanger(a), toughness: 10 });
      },
    },
    skill: {
      name: 'This Emanator Was Certified by Aha™',
      text:
        'One ally character other than Aeon ★ Aha becomes the "Emanator of Elation" for the whole battle, until the state goes to somebody else: Elation +20%, and at the start of their turn Aeon ★ Aha gains 1 "Wishpower". ' +
        'Then immediately launches a Follow-Up ATK: 50% Quantum Elation DMG to all enemies.',
      tags: [],
      target: 'singleAlly',
      excludesSelf: true,
      energy: 0,
      toughness: { main: 10, all: 10 },
      params: { elation: skill(0.2), dmg: skill(0.5), wish: flat(1) },
      run(a) {
        const { api, self, target } = a;
        const old = emanator(a);
        if (old && old.id !== target.id) api.removeBuff(old, EMANATOR);
        if (target.id !== self.id) {
          const def: BuffDef = { id: EMANATOR, name: 'Emanator of Elation', kind: 'buff', dispellable: false, modifiers: [{ stat: 'elation', value: a.param('skill', 'elation') }] };
          api.addBuff(target, def, { source: self });
        }
        // No `slot`: this is the Follow-Up ATK, not a second use of the Skill.
        api.queueFollowUp(self, { label: CERTIFIED, tags: ['followUp'], run: () => certifiedAttack(a) }, { front: true });
      },
    },
    ult: {
      name: 'Aha! Let There Be Laughter',
      text:
        'Aha\'s action advances by 20%. Gains "Faces of Elation" for 3 turns, counted at the start of Aeon ★ Aha\'s turns. Deals 200% Quantum Elation DMG to all enemies, then 5 instances of 60% Quantum Elation DMG to random enemies.',
      tags: ['elation'],
      target: 'allEnemies',
      energy: 0,
      toughness: { main: 20, all: 20 },
      params: { advance: flat(0.2), turns: flat(3), dmg: ult(2), bounce: ult(0.6), hits: flat(5) },
      run(a) {
        const { api, self } = a;
        api.advanceAha(a.param('ult', 'advance'), self);
        const faces: BuffDef = { id: FACES_OF_ELATION, name: 'Faces of Elation', kind: 'buff', dispellable: false, tick: 'holderTurnStart' };
        api.addBuff(self, faces, { source: self, duration: a.param('ult', 'turns'), data: { level: a.eidolon >= 2 ? 2 : 1 } });
        const hit = (target: UnitState, key: 'dmg' | 'bounce', toughness: number) =>
          dealElation(a, target, a.param('ult', key), { label: `${NAME} Aha! Let There Be Laughter`, slot: 'ult', punchline: heldBanger(a), toughness });
        for (const t of api.enemies(self)) hit(t, 'dmg', 20);
        for (let i = 0; i < a.param('ult', 'hits'); i++) {
          const target = pickRandom(api, api.enemies(self));
          if (target) hit(target, 'bounce', 5);
        }
      },
    },
    talent: {
      name: 'Work Wonders with THEM',
      text:
        'Can use the Ultimate at 8 "Wishpower", up to 10 can be held. Gains 1 after using Basic ATK, Skill or Elation Skill. When the team\'s Punchline reaches 40 for the first time, gains 1 "Wishpower", then all allies\' CRIT DMG +40% for 3 turns. ' +
        "Can trigger again after Aha's turn ends.",
      tags: [],
      target: 'none',
      params: { need: flat(40), wish: flat(1), critDmg: skill(0.4), turns: flat(3) },
    },
    elationSkill: {
      name: 'Yes Aha At Full Moon',
      text:
        'Always comes last in an Aha Instant. Deals 60% Quantum Elation DMG to all enemies, and True DMG equal to 20% of all non-True DMG the team dealt during this Aha Instant, split evenly among all enemies.',
      tags: ['elation'],
      target: 'allEnemies',
      energy: 0,
      toughness: { main: 10, all: 10 },
      params: { dmg: skill(0.6), share: flat(0.2) },
      run(a) {
        const { api, self } = a;
        for (const t of api.enemies(self)) {
          dealElation(a, t, a.param('elationSkill', 'dmg'), { label: FULL_MOON, slot: 'elationSkill', punchline: elationSkillPunchline(api) + teammatesBanger(a), toughness: 10 });
        }
        // Outside an Aha Instant there is nothing to take a share of, unless Trailblazer (Elation) left something (Faces of Elation ★ Plot Armor).
        const base = Number((api.ahaInstant ? self.data[INSTANT_DMG] : self.data[TRUE_DMG_BASE]) ?? 0);
        self.data[TRUE_DMG_BASE] = undefined;
        const share = a.param('elationSkill', 'share') * (a.eidolon >= 4 ? 1.25 : 1);
        const foes = api.enemies(self);
        if (base <= 0) return;
        for (const t of foes) {
          api.dealDamage({ source: self, target: t, label: `${FULL_MOON} (True DMG)`, slot: 'elationSkill', tags: ['trueDmg'], element: 'quantum', scaling: 'atk', multiplier: 0, fixedDamage: (share * base) / foes.length });
        }
      },
    },
    technique: {
      name: 'ABRACADABRA!',
      text: 'After entering combat, Aha immediately gains 1 extra turn that takes a fixed 20 Punchline into account and consumes none.',
      tags: [],
      target: 'none',
      params: { fixed: flat(20) },
    },
  },

  traces: {
    minor: { critDmg: 0.373, critRate: 0.12, spdFlat: 5 },
    a2: { name: 'A Prank on Aeons', text: "The Skill's Follow-Up ATK also deals 20% Elation DMG of the \"Emanator of Elation\"'s Type (not an attack of its own) and recovers 1 Skill Point." },
    a4: { name: 'A Carnival in Whimsy', text: 'When a teammate heals or shields Aeon ★ Aha, gains 1 "Wishpower". Once, and again after each Ultimate.' },
    a6: { name: 'A Box of Everything', text: 'At 125 / 150 SPD or more, Elation +120% / +150%. At the start of the battle, own action advances by 30%.' },
  },

  eidolons: {
    1: { name: 'Who Giggled at the Primordial Hush?', text: 'Gains 5 "Wishpower" when entering combat. While Aeon ★ Aha is on the field, all allies\' Elation DMG merrymakes by 15%.' },
    2: { name: 'Between THEIR Eyes and Yours', text: 'The effects of "Faces of Elation" are stronger, for every Elation character.' },
    3: { name: 'A Stacked Deck of Sorrow and Joy', text: 'Ultimate +2, Basic ATK +1, Elation Skill +1.', levelBoosts: { ult: 2, basic: 1, elationSkill: 1 } },
    4: { name: "A Joke's Fate Boxed in Black", text: 'The True DMG multiplier of the Elation Skill increases by 25% of the original. Aeon ★ Aha\'s Elation DMG also takes 100% of the "Certified Banger" of all teammates into account.' },
    5: { name: 'Moi Onstage and Me Offstage', text: 'Skill +2, Talent +2, Elation Skill +1.', levelBoosts: { skill: 2, talent: 2, elationSkill: 1 } },
    6: { name: 'For THEY Said: You Are Elation', text: 'Enemies always have an "Elation Debt" of at least 20% of their Max HP. After the first Ultimate, Aha\'s action advances by 100% and the team gains 100 Punchline.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const team = (u: UnitState) => u.side === self.side && isTeamUnit(u);

    // Talent and Skill: Wishpower.
    ctx.on('afterAction', ({ unit, slot }) => {
      if (me(unit) && (slot === 'basic' || slot === 'skill' || slot === 'elationSkill')) wish(ctx, ctx.param('talent', 'wish'));
    });
    ctx.on('turnStart', ({ unit }) => {
      if (emanator(ctx)?.id === unit.id) wish(ctx, ctx.param('skill', 'wish'));
    });

    // Talent: 40 Punchline, once until Aha's next own turn is over.
    let armed = true;
    const checkPunchline = () => {
      if (!armed || api.punchline + 1e-9 < ctx.param('talent', 'need')) return;
      armed = false;
      wish(ctx, 1);
      const def: BuffDef = { id: LAUGHTER_CRIT, name: 'Work Wonders with THEM', kind: 'buff', modifiers: [{ stat: 'critDmg', value: ctx.param('talent', 'critDmg') }] };
      for (const u of api.allies(self)) if (isTeamUnit(u)) api.addBuff(u, def, { source: self, duration: ctx.param('talent', 'turns') });
    };
    ctx.on('punchlineChanged', checkPunchline);

    // Elation Skill: what the team deals in an Aha Instant.
    ctx.on('ahaInstantStart', () => { self.data[INSTANT_DMG] = 0; });
    ctx.on('damageDealt', ({ result }) => {
      const { source, target, tags } = result.request;
      if (source.side !== self.side || target.side === self.side) return;
      if (api.ahaInstant && !tags.includes('trueDmg')) self.data[INSTANT_DMG] = Number(self.data[INSTANT_DMG] ?? 0) + result.damage;
      // Aeonic Authority: Elation Debt.
      if (!target.alive || !result.hpLost) return;
      const held = Number(target.data[DEBT] ?? 0);
      const cap = Math.max(held, DEBT_CAP * api.maxHp(target));
      setDebt(ctx, target, Math.min(cap, held + DEBT_SHARE * result.hpLost));
    });

    ctx.on('ahaInstantEnd', (instant) => {
      if (instant.fixedPunchline !== undefined) return;
      armed = true;
      // Innate Trace: 10% of the Bliss that was consumed comes back.
      const back = byAscension(api, self, 0.1, 0.1) * (instant.taken ?? 0);
      if (back > 0) api.gainPunchline(back, self);
      checkPunchline();
    });

    // Innate Trace "Faces of Elation ★ Ex Nihilo".
    api.addAura(self, 'aeonaha.faces', me, [
      { stat: 'critRate', value: () => byAscension(api, self, 0.12, 0.2) },
      { stat: 'defIgnore', value: () => byAscension(api, self, 0.3, 0.6) },
    ]);

    if (ctx.traces.a4) {
      const cared = (by: UnitState | undefined, to: string) => {
        if (to !== self.id || !by || by.side !== self.side || me(by) || self.data[A4_USED]) return;
        self.data[A4_USED] = true;
        wish(ctx, 1);
      };
      ctx.on('healed', ({ source, target }) => cared(source, target.id));
      ctx.on('buffApplied', ({ buff }) => {
        if (buff.def.flags?.includes('shield') && (buff.data.shield ?? 0) > 0) cared(api.unit(buff.sourceId), buff.holderId);
      });
    }
    ctx.on('afterAction', ({ unit, slot }) => {
      if (!me(unit) || slot !== 'ult') return;
      self.data[A4_USED] = false;
      const used = Number(self.data[ULTS] ?? 0);
      self.data[ULTS] = used + 1;
      if (ctx.eidolon < 6 || used > 0) return;
      api.advanceAha(1, self);
      api.gainPunchline(100, self);
    });

    if (ctx.traces.a6) {
      const fromSpd = () => {
        const spd = totalWithoutConversions(api, self, 'spd') + 1e-9;
        return spd >= 150 ? 1.5 : spd >= 125 ? 1.2 : 0;
      };
      api.addAura(self, 'aeonaha.a6', me, [{ stat: 'elation', value: fromSpd }]);
    }
    if (ctx.eidolon >= 1) api.addAura(self, 'aeonaha.e1', (u) => team(u) && !isDeparted(self), [{ stat: 'merrymake', value: 0.15 }]);
    if (ctx.eidolon >= 6) {
      const claim = (e: UnitState) => setDebt(ctx, e, Math.max(Number(e.data[DEBT] ?? 0), DEBT_FLOOR_E6 * api.maxHp(e)));
      ctx.on('battleStart', () => api.enemies(self).forEach(claim));
      ctx.on('unitSpawned', ({ unit }) => { if (unit.side !== self.side) claim(unit); });
    }

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 1) wish(ctx, 5);
      if (ctx.traces.a6) api.advanceAction(self, 0.3, self);
      if (ctx.techniqueUsed) api.queueAhaExtraTurn(self, ctx.param('technique', 'fixed'));
    });
  },

  policy: ahaPolicy,
};
