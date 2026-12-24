/**
 * Phainon — 5★ Destruction, Physical. Archetype: solo hypercarry who turns into Khaslana. 3.4.
 * No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (3.4 engine additions):
 *  - A Territory that sends the whole team away (api.departTeammates / returnTeammates): teammates cannot act and
 *    their gauges, summons and countdowns are frozen until he transforms back.
 *  - Khaslana has no turns of his own. EIGHT countdowns stand on the Action Order at once, evenly spaced; each one
 *    gives him an extra turn and the last one plays the final hit. They are summons with `liveSpd` (60% of his base
 *    SPD) and `takesOwnerAdvance` (Action Advance on him moves only the next one).
 *  - A resource that is not Energy and is filled by being TARGETED (Coreflame), so support abilities charge him.
 *  - Making every enemy act at once and answering with a Counter (Calamity: Soulscorch Edict).
 *  - A queued action that is Ultimate DMG but not a new Ultimate (QueuedAction.slot / kind): the final hit.
 */
import { basic, flat, skill } from '../../core/scaling';
import type { CharacterKit, DamageTag, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { isTeamUnit, permanentTerritory, pickRandom } from '../helpers';
import { odeScale, onOde } from '../odes';
import { autoTargetEnemy, openingHit } from '../runtime';
import { addFieldWeakness, dropFieldWeakness } from '../weakness';
import { NETHERWING } from './castorice';

const NAME = 'Phainon';
/** self.resources keys */
export const COREFLAME = 'coreflame';
export const SCOURGE = 'scourge';
const COREFLAME_COST = 12;
const SCOURGE_MAX = 7;
/** Buff ids */
export const KHASLANA = 'phainon.khaslana';
export const SOULSCORCH = 'phainon.soulscorch';
export const TALENT_CD = 'phainon.talentCritDmg';
export const A4_DMG = 'phainon.bideInFlames';
export const A6_ATK = 'phainon.shineWithValor';
export const RETURN_SPD = 'phainon.returnSpd';
const E1_CD = 'phainon.e1';
const E1_KILLS = 'phainon.e1Kills';
const COUNTDOWN = 'phainon.countdown';
/** Timeline labels */
export const FINAL_HIT = 'Khaslana He Who Bears the World Must Burn (final hit)';
export const COUNTER = 'Khaslana Calamity: Soulscorch Edict (Counter)';
const COUNTER_TAGS: DamageTag[] = ['skill', 'followUp', 'counter'];
/** self.data keys */
const KILLS = 'phainonKills';
const A4_USED = 'phainonA4Used';
const WAITING_FOR = 'phainonWaitingFor';
const FINAL_DUE = 'phainonFinalDue';
const ENDING = 'phainonEnding';
/** Ode to Worldbearing (Cyrene, 3.7): "Eternal Ignition" for this transformation, and the refresh that follows the final hit. */
export const IGNITION = 'phainon.eternalIgnition';
const REFRESH = 'phainonRefresh';

/** Hit split of Creation: Bloodthorn Ferry (wiki). */
const FERRY_SPLIT = [0.3, 0.7];

export const isKhaslana = (self: UnitState): boolean => self.buffs.some((b) => b.def.id === KHASLANA);
export const scourgeOf = (self: UnitState): number => self.resources[SCOURGE] ?? 0;
export const coreflameOf = (self: UnitState): number => self.resources[COREFLAME] ?? 0;

/** The countdowns still on the Action Order = Khaslana's extra turns that have not started yet. */
export function countdownsOf(ctx: KitContext): UnitState[] {
  return ctx.api.turnOrder().filter((u) => u.kind === 'summon' && u.ownerId === ctx.self.id && u.defId === COUNTDOWN);
}

/**
 * Coreflame: 12 for the Ultimate plus up to 3 overflow points (E6: no limit). The overflow simply stays on the
 * counter: it cannot be used while he is Khaslana, so he has it when the transformation ends. Khaslana gains none.
 */
function gainCoreflame(ctx: KitContext, n: number): void {
  const { self } = ctx;
  if (isKhaslana(self)) return;
  const max = ctx.eidolon >= 6 ? Infinity : COREFLAME_COST + ctx.param('talent', 'overflow');
  self.resources[COREFLAME] = Math.min(max, coreflameOf(self) + n);
}

function gainScourge(ctx: KitContext, n: number): void {
  ctx.self.resources[SCOURGE] = Math.min(SCOURGE_MAX, scourgeOf(ctx.self) + n);
}

/** SPD of the countdowns: 60% of his base SPD (light cone "base SPD +X" included); E1: 66% + 1.5% per kill, max 84%. */
export function countdownSpd(ctx: KitContext): number {
  const { api, self } = ctx;
  const ratio = ctx.eidolon >= 1 ? Math.min(0.84, 0.66 + 0.015 * Number(self.data[KILLS] ?? 0)) : ctx.param('ult', 'spdRatio');
  return ratio * (phainon.baseStats.spd + api.getStat(self, 'spdBase'));
}

/** Another Territory is up (Castorice's Lost Netherland, while Netherwing is on the field, or Himeko • Nova's). */
function otherTerritory(ctx: KitContext): boolean {
  return permanentTerritory(ctx) || ctx.api.allies(ctx.self, { includeDeparted: true }).some((u) => u.defId === NETHERWING);
}

/** The Ultimate: Khaslana, the Territory and the 8 countdowns. */
function transform(ctx: KitContext): void {
  const { api, self } = ctx;
  api.addBuff(
    self,
    {
      id: KHASLANA, name: 'Divine Vessel', kind: 'buff', dispellable: false,
      modifiers: [
        { stat: 'atkPct', value: ctx.param('talent', 'atk') },
        { stat: 'hpPct', value: ctx.param('talent', 'maxHp') },
        ...(ctx.eidolon >= 2 ? [{ stat: 'physicalResPen' as const, value: 0.2 }] : []),
      ],
    },
    { source: self },
  );
  self.data[FINAL_DUE] = false;
  self.data[ENDING] = false;
  gainScourge(ctx, ctx.param('talent', 'scourge'));
  api.departTeammates(self);
  for (const e of api.enemies(self)) addFieldWeakness(e, 'physical');
  const ode = odeScale(ctx);
  if (ode > 0) {
    // The Ultimate already took its 12, so what is left is the excess.
    const modifiers: StatModifier[] = [
      { stat: 'critRate', value: 0.16 * ode },
      { stat: 'critDmg', value: ode * Math.min(0.72, 0.12 * coreflameOf(self)) },
    ];
    api.addBuff(self, { id: IGNITION, name: 'Eternal Ignition', kind: 'buff', dispellable: false }, { source: self, modifiers });
  }
  addExtraTurns(ctx);
}

/** Puts all 8 of Khaslana's extra turns on the Action Order. */
function addExtraTurns(ctx: KitContext): void {
  const { api, self } = ctx;
  const turns = ctx.param('ult', 'turns');
  for (let i = 1; i <= turns; i++) {
    const marker = api.addSummon(self, {
      id: COUNTDOWN, name: "Khaslana's Extra Turn", label: "Khaslana's Extra Turn", spd: countdownSpd(ctx), liveSpd: () => countdownSpd(ctx),
      takesOwnerAdvance: true, countdown: true, noTurnMark: true, canAct: () => false, onTurn: () => {},
    });
    // Evenly spaced over one full gauge: 1/8, 2/8, ... 8/8.
    api.advanceAction(marker, 1 - i / turns, self);
  }
}

/** Back to Phainon: Territory over, teammates back, the "when the transformation ends" effects. */
function revert(ctx: KitContext): void {
  const { api, self } = ctx;
  for (const m of countdownsOf(ctx)) api.removeSummon(m);
  api.removeBuff(self, SOULSCORCH);
  self.data[WAITING_FOR] = undefined;
  api.removeBuff(self, KHASLANA);
  api.removeBuff(self, IGNITION);
  const max = api.maxHp(self);
  if (self.hp > max) api.setHp(self, max, `${NAME} transforms back`);
  for (const e of api.enemies(self)) dropFieldWeakness(e, 'physical');
  api.returnTeammates(self);
  for (const u of api.allies(self)) {
    if (!isTeamUnit(u)) continue;
    api.addBuff(u, { id: RETURN_SPD, name: 'Fate: Divine Vessel', kind: 'buff', duration: 1, modifiers: [{ stat: 'spdPct', value: ctx.param('talent', 'spd') }] }, { source: self });
  }
  if (ctx.traces.a2) gainCoreflame(ctx, 3);
  if (ctx.traces.a6) addValor(ctx);
}

/** A6 Shine with Valor: ATK +50%, up to 2 stacks, for the whole battle. */
function addValor(ctx: KitContext): void {
  ctx.api.addBuff(ctx.self, { id: A6_ATK, name: 'Shine with Valor', kind: 'buff', dispellable: false, maxStacks: 2, modifiers: [{ stat: 'atkPct', value: 0.5 }] }, { source: ctx.self });
}

/**
 * The final hit: 960% split evenly across all enemies. `turnsLeft` = extra turns that never started (only when a
 * killing blow ended the transformation early): -12.5% of the multiplier for each. He turns back right after it.
 * With Eternal Ignition (Ode to Worldbearing) only a killing blow ends the transformation: after the final hit of the last
 * extra turn he stays Khaslana, gets all 8 extra turns back and 4 Scourge.
 */
function queueFinalHit(ctx: KitContext, turnsLeft: number, killed = false): void {
  const { api, self } = ctx;
  if (self.data[FINAL_DUE]) return;
  self.data[FINAL_DUE] = true;
  for (const m of countdownsOf(ctx)) api.removeSummon(m);
  api.queueFollowUp(self, {
    label: FINAL_HIT, tags: ['ult'], slot: 'ult', kind: 'extraTurn',
    run: () => {
      self.data[!killed && api.getBuff(self, IGNITION) ? REFRESH : ENDING] = true;
      const foes = api.enemies(self);
      const mult = (ctx.param('ult', 'finalHit') * Math.max(0, 1 - ctx.param('talent', 'turnCut') * turnsLeft)) / Math.max(1, foes.length);
      for (const t of foes) api.dealDamage({ source: self, target: t, label: FINAL_HIT, slot: 'ult', tags: ['ult'], element: 'physical', scaling: 'atk', multiplier: mult, toughness: 20 });
    },
  });
}

/** The Counter of Calamity: Soulscorch Edict. Skill DMG that is also Follow-Up ATK DMG; ends Soulscorch. */
function queueCounter(ctx: KitContext): void {
  const { api, self } = ctx;
  self.data[WAITING_FOR] = undefined;
  api.queueFollowUp(self, {
    label: COUNTER, tags: COUNTER_TAGS,
    run: () => {
      const stacks = api.getBuff(self, SOULSCORCH)?.stacks ?? 0;
      if (stacks <= 0) return;
      const boost = 1 + ctx.param('enhancedSkill', 'perStack') * stacks;
      const hit = (target: UnitState, multiplier: number, toughness: number) =>
        api.dealDamage({ source: self, target, label: COUNTER, tags: COUNTER_TAGS, element: 'physical', scaling: 'atk', multiplier: multiplier * boost, toughness });
      for (const t of api.enemies(self)) hit(t, ctx.param('enhancedSkill', 'counter'), 5);
      for (let i = 0; i < ctx.param('enhancedSkill', 'counterBounces'); i++) {
        const t = pickRandom(api, api.enemies(self));
        if (t) hit(t, ctx.param('enhancedSkill', 'counterBounce'), 10);
      }
      api.removeBuff(self, SOULSCORCH);
    },
  });
}

/** 1 stack of Soulscorch (E4: 5 from the ability itself). */
function addSoulscorch(ctx: KitContext, stacks: number): void {
  // Its DMG taken -75% is an aura in setup(), because it does not grow with the stacks.
  ctx.api.addBuff(ctx.self, { id: SOULSCORCH, name: 'Soulscorch', kind: 'buff', dispellable: false, maxStacks: 999 }, { source: ctx.self, stacks });
}

/** Calamity: every enemy acts right now; the Counter comes once all of them are done. */
function calamity(ctx: KitContext): void {
  const { api, self } = ctx;
  const foes = api.enemies(self);
  gainScourge(ctx, foes.length);
  addSoulscorch(ctx, 1 + (ctx.eidolon >= 4 ? 4 : 0));
  self.data[WAITING_FOR] = new Set(foes.map((e) => e.id));
  // 200%: an enemy that was just delayed (Weakness Break) can have more than one full gauge left, and it still acts now.
  for (const e of foes) api.advanceAction(e, 2, self);
}

/** Foundation: up to 4 Scourge, 4 random hits each; at 4 also 450% split across all enemies. */
function foundation(ctx: KitContext): void {
  const { api, self } = ctx;
  const label = 'Khaslana Foundation: Stardeath Verdict';
  api.dispel(self, 'debuff', 99);
  const spent = Math.min(ctx.param('enhancedSkill', 'maxScourge'), scourgeOf(self));
  // The free copy of a Coup de Main (Cerydra, 3.5) hits with the same Scourge but keeps it, and so gives no E2 extra turn.
  const copy = api.isCopy(self);
  if (!copy) self.resources[SCOURGE] = scourgeOf(self) - spent;
  let dealt = 0;
  const hit = (target: UnitState, multiplier: number, toughness: number): void => {
    dealt += api.dealDamage({ source: self, target, label, slot: 'enhancedSkill', tags: ['skill'], element: 'physical', scaling: 'atk', multiplier, toughness }).damage;
  };
  for (let i = 0; i < spent * ctx.param('enhancedSkill', 'bouncesPerScourge'); i++) {
    const t = pickRandom(api, api.enemies(self));
    if (t) hit(t, ctx.param('enhancedSkill', 'bounce'), 10 / 3);
  }
  const foes = spent >= 4 ? api.enemies(self) : [];
  for (const t of foes) hit(t, ctx.param('enhancedSkill', 'split') / foes.length, 20);
  // E6: True DMG equal to 36% of the whole attack to the enemy with the highest HP.
  const top = ctx.eidolon >= 6 ? api.enemies(self).reduce<UnitState | undefined>((best, e) => (!best || e.hp > best.hp ? e : best), undefined) : undefined;
  if (top) api.dealDamage({ source: self, target: top, label: 'Khaslana Embers of Old, Rise Still (True DMG)', tags: ['trueDmg'], element: 'physical', scaling: 'atk', multiplier: 0, fixedDamage: 0.36 * dealt });
  // E2: a 4-point Foundation gives 1 more extra turn, right away.
  if (ctx.eidolon >= 2 && spent >= 4 && !copy) api.queueExtraTurn(self, { label: 'Khaslana Sky and Earth Churn Mortal Froth', front: true });
}

/** Which of the two Enhanced Skills he would use now: Foundation once 4 Scourge are there, else Calamity. */
const wantsFoundation = (ctx: KitContext): boolean => scourgeOf(ctx.self) >= 4;

/**
 * Phainon: Skill when there is a Skill Point, else Basic ATK. Khaslana: Foundation at 4+ Scourge; otherwise whatever
 * gives more Scourge: Calamity (1 per enemy) with 3 or more enemies (E4: 2 or more), else his Enhanced Basic ATK (2).
 */
const phainonPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const target = autoTargetEnemy(ctx);
    if (!isKhaslana(ctx.self)) return ctx.api.sp > 0 ? { slot: 'skill', target } : { slot: 'basic', target };
    if (wantsFoundation(ctx)) return { slot: 'enhancedSkill' };
    const foes = ctx.api.enemies(ctx.self).length;
    if (foes >= (ctx.eidolon >= 4 ? 2 : 3)) return { slot: 'enhancedSkill' };
    return { slot: 'enhancedBasic' };
  },
  // With Cyrene (3.7) the first transformation waits for Ode to Worldbearing: his Territory would stop her from collecting Recollection.
  wantsUlt: (ctx) => odeScale(ctx) > 0 || !ctx.api.allies(ctx.self).some((u) => u.defId === 'cyrene'),
};

export const phainon: CharacterKit = {
  id: 'phainon',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'thus-burns-the-dawn',
  path: 'destruction',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1408',
      'https://static.nanoka.cc/hsr/4.7/en/character/1408.json',
      'https://honkai-star-rail.fandom.com/wiki/He_Who_Bears_the_World_Must_Burn',
      'https://honkai-star-rail.fandom.com/wiki/Fate:_Divine_Vessel',
      'https://honkai-star-rail.fandom.com/wiki/Calamity:_Soulscorch_Edict',
      'https://honkai-star-rail.fandom.com/wiki/Foundation:_Stardeath_Verdict',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'He has no Energy at all: the Ultimate costs 12 Coreflame, and none of his abilities regenerates Energy (nanoka lists none).',
      'Toughness (nanoka show_stance_list / 3, wiki): Basic 10; Skill 20 + 10 adjacent; Enhanced Basic 30 + 20 adjacent; Counter 5 to all + 10 per bounce; Foundation 3.33 per bounce + 20 to all; final hit 20 to all. The Technique\'s 20 belongs to the hit that starts the fight: every enemy loses it when he is the one who starts (lee 2026-12-22); the wave-start DMG itself reduces none.',
      'Hit split (wiki): Enhanced Basic ATK 30% + 70%. The wiki gives no split for the Skill, so it is one hit.',
      "Khaslana's three abilities neither use nor recover Skill Points (wiki).",
      'Territory rule (nanoka): only one Territory at a time, so he cannot use his Ultimate while Castorice\'s Netherwing (Lost Netherland) is on the field.',
      'Crowd Control immunity does nothing here: enemies in the sim do not use Crowd Control.',
      'Confirmed by lee 2026-12-22: Policy: Phainon uses his Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as he has 12 Coreflame. Khaslana uses Foundation at 4 or more Scourge; below that Calamity with 3 or more enemies (E4: 2 or more), else the Enhanced Basic ATK.',
      'Confirmed by lee 2026-12-22: "Khaslana\'s extra turns, with a SPD set at 60% of his base SPD": the 8 countdowns are spread evenly over ONE full gauge at that SPD (10000 / (0.6 x 94) = 177 AV without a light cone, 157 AV with Thus Burns the Dawn S1), at 1/8, 2/8 ... 8/8. So the first extra turn comes 22 AV after the Ultimate, not right away.',
      'Confirmed by lee 2026-12-22: The 8th countdown is only the final hit: 7 extra turns with an action, then the final hit ends the transformation. The final hit is Ultimate DMG but does not count as using an Ultimate again.',
      'Confirmed by lee 2026-12-22: Base SPD for the countdowns = 94 + "base SPD +X" effects (Thus Burns the Dawn). His +5 SPD trace, relic SPD and SPD buffs do not count.',
      'Confirmed by lee 2026-12-22: Action Advance or Delay on Khaslana moves only the next countdown; the ones behind it keep their place.',
      'Confirmed by lee 2026-12-22: While he is Khaslana his own Action Gauge is frozen; when he turns back he continues from where it was (no free turn, no full reset).',
      'Confirmed by lee 2026-12-22: Teammates\' gauges are frozen too, and so are their summons and countdowns (Lightning-Lord, Numby, Fuyuan, Robin\'s Concerto, Complete Combustion). Their buffs do not count down, because they take no turns.',
      'Confirmed by lee 2026-12-22: A follow-up or Ultimate of a teammate that was already waiting in line, or that is triggered while they are away, plays when they are back (at most one waiting follow-up per ability).',
      'Confirmed by lee 2026-12-22: Departed teammates still do everything that is not an action: team auras, buffs he already has, heals when he attacks (Gallagher\'s Besotted), Additional DMG when an ally attacks (Tribbie\'s Zone, Robin\'s Concerto), Cipher\'s tally.',
      'Confirmed by lee 2026-12-22: He loses no buff duration as Khaslana: extra turns are not real turns (the standing rule), so buffs that count on his turns last through the whole transformation.',
      'Confirmed by lee 2026-12-22: "If this happens during an ally target\'s turn, that target\'s buffs last 1 turn longer and the turn ends": his Ultimate is pressed as soon as it is ready in an ally\'s real turn, before the turn-end countdowns (AbilityDef.pressedInTurn). That includes his own turn (his Skill reaches 12 Coreflame), a teammate\'s or memosprite\'s turn, the middle of Archer\'s chain, and Boothill between Skill and Enhanced Basic ATK.',
      'Confirmed by lee 2026-12-22: When the Ultimate ends a turn like that, Ultimates and follow-ups already waiting in front of it play first, still inside that turn. Every buff that counts that ally\'s own turns gets 1 more turn, also ones gained during the turn itself; buffs that count their caster\'s turns (Robin\'s Aria) do not.',
      'Confirmed by lee 2026-12-22: Boothill loses the Enhanced Basic ATK of a turn cut off like that but keeps his Standoff, so he uses it on his next turn. If the Standoff target is Broken or defeated while he is away, the Standoff ends.',
      'Confirmed by lee 2026-12-22: Heals that bounce to random allies (Bailu\'s Skill) only count as targeting him when he is the chosen target, but any of them counts as a teammate\'s heal for Bide in Flames (A4).',
      'Confirmed by lee 2026-12-22: Physical Weakness inside the Territory is a field effect, not a debuff (it does not count for "debuffed enemy" effects), it does not lower Physical RES, and enemies that arrive late get it too.',
      'Confirmed by lee 2026-12-22: "Targeted by an ability from any other target" = every enemy attack that hits him (AoE too, 1 per attack), and every teammate or memosprite ability aimed at one ally (him) or at all allies, whatever it does. An ability that splashes onto him counts too (Huohuo\'s Skill on the ally next to him). Passive Talent heals, follow-ups and light cone or relic effects do not count, and neither do abilities the data marks as self / field only (Skill and Ultimate of Ruan Mei and Robin, Fu Xuan\'s Skill).',
      'Confirmed by lee 2026-12-22: Coreflame: 1 per ability, however many effects it has. Khaslana gains none (the Talent belongs to Phainon), so the 3 overflow points and the +3 from March to Oblivion are what he starts over with. March to Oblivion also gives 1 when the battle starts.',
      'Confirmed by lee 2026-12-22: Bide in Flames (A4), Energy: +1 Coreflame each time a teammate\'s effect would give him Energy, even though he has no Energy bar. Light cones and Techniques count as well. So the Ultimates of Tingyun, Huohuo and Sunday give 2 (targeted + Energy). His own Technique does not count.',
      'Confirmed by lee 2026-12-22: Bide in Flames (A4), healing or Shield: any teammate\'s heal or Shield, passive ones included, also at full HP. "Not repeatedly within one turn" = once per turn of any unit; it refreshes the 4 turns and never stacks.',
      'Confirmed by lee 2026-12-22: Shine with Valor (A6): 1 stack when the battle starts, the 2nd when the first transformation ends; both stay for the whole battle.',
      'Confirmed by lee 2026-12-22: Max HP +270% is a normal Max HP % bonus on his base HP. Current HP stays the same number when he transforms, and is cut to the new Max HP when he turns back, which is not an HP loss.',
      'Confirmed by lee 2026-12-22: Heal "after using an attack" (20% Max HP): after each Enhanced Basic ATK, Foundation, Counter and also the final hit, before he turns back. Calamity itself is not an attack; its Counter is.',
      'Confirmed by lee 2026-12-22: Killing blow (HP stops at 1 in the sim): he heals 25% of his Max HP and queues the final hit at once, at -12.5% of its multiplier for each extra turn that had not started yet (the final one included), so 0% if it happens before the first one.',
      'Confirmed by lee 2026-12-22: Calamity: every enemy goes to the front (also one that a Weakness Break delay had pushed back more than a full turn) and takes a REAL turn, one after the other (their debuffs, DoTs and Break recovery tick, and their gauge restarts). Soulscorch +1 after each enemy action, so 1 + number of enemies at the Counter. A frozen enemy that loses its turn gives no stack but does not hold up the Counter.',
      'Confirmed by lee 2026-12-22: The Counter\'s +20% per Soulscorch stack counts every stack, the first one included (3 enemies: 4 stacks = +80%), on the main part and the 4 bounces.',
      'Confirmed by lee 2026-12-22: DMG taken -75% during Soulscorch is one value, not per stack.',
      'Confirmed by lee 2026-12-22: Foundation: the bounces come first, then the split hit. 450% and the 960% of the final hit are divided by the number of enemies alive at that moment; the 20 Toughness is not divided. With fewer than 4 Scourge there is no split hit.',
      'Confirmed by lee 2026-12-22: Scourge is kept between transformations and counts the 2 points of the Technique.',
      'Confirmed by lee 2026-12-22: E1: the countdowns run at 66% of his base SPD instead of 60%, +1.5% for every enemy defeated in the battle by anyone, 84% at most (12 enemies); the running countdowns speed up at once. CRIT DMG +50% for 3 of his own turns, so it lasts through the transformation.',
      'Confirmed by lee 2026-12-22: E2: the extra turn comes right after the Foundation, does not use up one of the 8, and can chain into another one. The +20% Physical RES PEN only while he is Khaslana.',
      'Confirmed by lee 2026-12-22: E6: the True DMG is 36% of all the damage that Foundation dealt (whatever Scourge it used), on the enemy with the most HP left.',
      'Confirmed by lee 2026-12-22: Technique on: 25 Energy for every ally, raised by their Energy Regeneration Rate, +2 Scourge, +1 Skill Point, and 200% to all enemies at the start of the wave, which reduces no Toughness and gives no Energy.',
      'Confirmed by lee 2026-12-22: Boothill still gets his Pocket Trickshot (A6 Energy and E2 included) from a Standoff that ends while he is off the field during Phainon\'s Territory.',
      'Ode to Worldbearing (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1435.896, atk: 582.12, def: 703.395, spd: 94 },
  ultResource: { key: COREFLAME, label: 'Coreflame', cost: COREFLAME_COST, max: COREFLAME_COST + 3, start: 0 },

  abilities: {
    basic: {
      name: 'Stride to Deliverance',
      text: "Deals Physical DMG equal to 100% of Phainon's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
      canUse: (ctx) => !isKhaslana(ctx.self),
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    skill: {
      name: 'Let There Be Light',
      text: 'Gains 2 Coreflame. Deals Physical DMG equal to 300% of Phainon\'s ATK to one designated enemy and 120% to adjacent targets.',
      tags: ['skill'],
      target: 'blast',
      energy: 0,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(3), adj: skill(1.2), coreflame: flat(2) },
      canUse: (ctx) => !isKhaslana(ctx.self),
      run(a) {
        gainCoreflame(a, a.param('skill', 'coreflame'));
        const adjacent = a.api.adjacent(a.target);
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        for (const t of adjacent) if (t.alive) a.hit(t, a.param('skill', 'adj'), { toughness: 10 });
      },
    },
    enhancedBasic: {
      name: 'Creation: Bloodthorn Ferry',
      text: "Khaslana only. Gains 2 Scourge. Deals Physical DMG equal to 250% of Khaslana's ATK to one designated enemy and 75% to adjacent targets.",
      tags: ['basic'],
      target: 'blast',
      sp: 0,
      energy: 0,
      toughness: { main: 30, adjacent: 20 },
      params: { dmg: basic(2.5), adj: basic(0.75), scourge: flat(2) },
      canUse: (ctx) => isKhaslana(ctx.self),
      run(a) {
        gainScourge(a, a.param('enhancedBasic', 'scourge'));
        const adjacent = a.api.adjacent(a.target);
        for (const part of FERRY_SPLIT) {
          if (a.target.alive) a.hit(a.target, a.param('enhancedBasic', 'dmg') * part, { toughness: 30 * part });
          for (const t of adjacent) if (t.alive) a.hit(t, a.param('enhancedBasic', 'adj') * part, { toughness: 20 * part });
        }
      },
    },
    enhancedSkill: {
      name: 'Calamity: Soulscorch Edict / Foundation: Stardeath Verdict',
      displayName: (ctx) => (wantsFoundation(ctx) ? 'Foundation: Stardeath Verdict' : 'Calamity: Soulscorch Edict'),
      text:
        'Khaslana only, two abilities. Calamity: Soulscorch Edict: gains Scourge equal to the number of enemies and 1 Soulscorch (DMG taken -75%), then all enemies act at once, each adding 1 Soulscorch. ' +
        "Afterward he Counters: 40% of his ATK to all enemies and 4 hits of 30% to random enemies, each Soulscorch stack raising both by 20% of the original multiplier. It is Skill DMG. " +
        'Foundation: Stardeath Verdict: dispels his debuffs and uses up to 4 Scourge; each one deals 4 hits of 45% to random enemies, and with 4 also 450% split evenly across all enemies.',
      tags: ['skill'],
      target: 'allEnemies',
      sp: 0,
      energy: 0,
      toughness: { main: 20, all: 20 },
      params: {
        counter: skill(0.4), counterBounce: skill(0.3), counterBounces: flat(4), perStack: flat(0.2), dmgCut: flat(0.75),
        split: skill(4.5), bounce: skill(0.45), bouncesPerScourge: flat(4), maxScourge: flat(4),
      },
      canUse: (ctx) => isKhaslana(ctx.self),
      isAttack: wantsFoundation,
      run(a) {
        if (wantsFoundation(a)) foundation(a);
        else calamity(a);
      },
    },
    ult: {
      name: 'He Who Bears the World Must Burn',
      text:
        'Costs 12 Coreflame. Transforms into Khaslana and deploys the Territory "Ruinous Irontomb": teammates depart and cannot act, all enemies have Physical Weakness. ' +
        "He takes no turns of his own but has 8 extra turns at 60% of his base SPD. When the last one starts, he deals a final hit of 960% of his ATK, split evenly across all enemies (Ultimate DMG), and transforms back.",
      tags: [],
      target: 'self',
      energy: 0,
      toughness: { main: 20, all: 20 },
      params: { finalHit: skill(9.6), spdRatio: flat(0.6), turns: flat(8) },
      canUse: (ctx) => !isKhaslana(ctx.self) && !otherTerritory(ctx),
      pressedInTurn: true,
      run(a) {
        transform(a);
        // E1: "When using Ultimate, CRIT DMG +50% for 3 turns".
        if (a.eidolon >= 1) a.api.addBuff(a.self, { id: E1_CD, name: 'Fire and Light Bind Virtue and Vice', kind: 'buff', duration: 3, modifiers: [{ stat: 'critDmg', value: 0.5 }] }, { source: a.self });
      },
    },
    talent: {
      name: 'Pyric Corpus / Fate: Divine Vessel',
      text:
        'Can hold 3 Coreflame past 12. When targeted by an ability from any other target, gains 1 Coreflame; if a teammate used it, CRIT DMG +30% for 3 turns. ' +
        'Transforming gives 4 Scourge (max 7). As Khaslana: ATK +80%, Max HP +270%, after an attack restores 20% of his Max HP. A killing blow instead restores 25% and launches the final hit at once, ' +
        '12.5% weaker per remaining extra turn. When the transformation ends, all allies\' SPD +15% for 1 turn.',
      tags: [],
      target: 'none',
      params: {
        critDmg: skill(0.3), turns: flat(3), overflow: flat(3),
        scourge: flat(4), atk: skill(0.8), maxHp: skill(2.7), heal: flat(0.2), rescue: flat(0.25), turnCut: flat(0.125), spd: flat(0.15),
      },
    },
    technique: {
      name: 'Beginning of the End',
      text: "All allies regenerate 25 Energy; gains 2 Scourge and 1 Skill Point. Deals Physical DMG equal to 200% of Phainon's ATK to all enemies at the start of each wave.",
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(2), energy: flat(25), scourge: flat(2), sp: flat(1) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { critDmg: 0.373, critRate: 0.12, spdFlat: 5 },
    a2: { name: 'March to Oblivion', text: 'When the battle starts, gains 1 Coreflame. When the transformation ends, gains 3 Coreflame.' },
    a4: {
      name: 'Bide in Flames',
      text: "When receiving healing or a Shield from a teammate, DMG +45% for 4 turns (not repeatedly within one turn). When receiving Energy from a teammate's ability, gains 1 Coreflame.",
    },
    a6: { name: 'Shine with Valor', text: 'When entering combat or ending the transformation, ATK +50%, up to 2 stacks.' },
  },

  eidolons: {
    1: {
      name: 'Fire and Light Bind Virtue and Vice',
      text: "Khaslana's extra turns use 66% of his base SPD, +1.5% per enemy defeated in the battle (max 84%). Using the Ultimate gives CRIT DMG +50% for 3 turns.",
    },
    2: { name: 'Sky and Earth Churn Mortal Froth', text: 'Khaslana\'s Physical RES PEN +20%. A Foundation: Stardeath Verdict that uses 4 Scourge gives 1 extra turn.' },
    3: { name: 'Depths of Quiet, Entombed in Ruin', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Faces of Titans, Blurred by Time', text: 'Calamity: Soulscorch Edict gives 4 more Soulscorch.' },
    5: { name: 'The Wheel Spins Forevermore', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: {
      name: 'Embers of Old Rise Still',
      text: 'No limit on overflow Coreflame; 6 Coreflame when the battle starts. After Foundation: Stardeath Verdict, True DMG equal to 36% of its total DMG to the enemy with the highest HP.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isTeammate = (u: UnitState) => u.side === self.side && u.id !== self.id && isTeamUnit(u);
    self.resources[SCOURGE] = 0;
    self.data[KILLS] = 0;
    api.addAura(self, 'phainon.soulscorch', (u) => u.id === self.id, [
      { stat: 'dmgReduction', value: () => (api.getBuff(self, SOULSCORCH) ? ctx.param('enhancedSkill', 'dmgCut') : 0) },
    ]);

    ctx.on('battleStart', () => {
      if (ctx.traces.a2) gainCoreflame(ctx, 1);
      if (ctx.eidolon >= 6) gainCoreflame(ctx, 6);
      if (ctx.traces.a6) addValor(ctx);
      if (!ctx.techniqueUsed) return;
      openingHit(ctx);
      gainScourge(ctx, ctx.param('technique', 'scourge'));
      api.gainSP(ctx.param('technique', 'sp'), self);
      for (const u of api.allies(self)) if (u.kind === 'character') api.gainEnergy(u, ctx.param('technique', 'energy'), { by: self });
    });
    ctx.on('waveStart', () => {
      if (!ctx.techniqueUsed) return;
      for (const t of api.enemies(self)) {
        api.dealDamage({ source: self, target: t, label: `${NAME} Beginning of the End`, tags: ['technique'], element: 'physical', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
      }
    });

    // ── Phainon: Coreflame from being targeted ──
    ctx.on('attacked', ({ target, wouldKill }) => {
      if (target.id !== self.id) return;
      gainCoreflame(ctx, 1);
      // ── Khaslana: a killing blow ends the transformation early ──
      if (!wouldKill || !isKhaslana(self) || self.data[FINAL_DUE]) return;
      const left = countdownsOf(ctx).length;
      api.heal(self, self, ctx.param('talent', 'rescue') * api.maxHp(self), 'Khaslana Fate: Divine Vessel');
      queueFinalHit(ctx, left, true);
    });
    ctx.on('afterAction', ({ unit, targets, targetType }) => {
      if (!isTeammate(unit) || (targetType !== 'singleAlly' && targetType !== 'allAllies') || !targets.some((t) => t.id === self.id)) return;
      gainCoreflame(ctx, 1);
      api.addBuff(self, { id: TALENT_CD, name: 'Pyric Corpus', kind: 'buff', duration: ctx.param('talent', 'turns'), modifiers: [{ stat: 'critDmg', value: ctx.param('talent', 'critDmg') }] }, { source: self });
    });

    // ── A4 Bide in Flames ──
    if (ctx.traces.a4) {
      const bide = () => {
        if (self.data[A4_USED]) return;
        self.data[A4_USED] = true;
        api.addBuff(self, { id: A4_DMG, name: 'Bide in Flames', kind: 'buff', duration: 4, modifiers: [{ stat: 'dmgBoost', value: 0.45 }] }, { source: self });
      };
      // "Within one turn": the turn of whichever unit is acting.
      ctx.on('turnStart', () => { self.data[A4_USED] = false; });
      ctx.on('healed', ({ source, target }) => {
        if (target.id === self.id && isTeammate(source)) bide();
      });
      ctx.on('buffApplied', ({ buff }) => {
        const from = api.unit(buff.sourceId);
        if (buff.holderId === self.id && buff.def.flags?.includes('shield') && from && isTeammate(from)) bide();
      });
      ctx.on('energyReceived', ({ unit }) => {
        if (unit.id === self.id) gainCoreflame(ctx, 1);
      });
    }

    // ── Khaslana: countdowns, Soulscorch, healing, the end ──
    ctx.on('summonTurnStart', ({ unit }) => {
      if (unit.ownerId !== self.id || unit.defId !== COUNTDOWN || !isKhaslana(self)) return;
      api.removeSummon(unit);
      // "If Soulscorch is still active at the start of Khaslana's extra turn, immediately launches Counter."
      if (api.getBuff(self, SOULSCORCH)) queueCounter(ctx);
      if (countdownsOf(ctx).length === 0) queueFinalHit(ctx, 0);
      else api.queueExtraTurn(self, { label: "Khaslana's Extra Turn" });
    });
    ctx.on('enemyActionEnd', () => {
      if (api.getBuff(self, SOULSCORCH) && self.data[WAITING_FOR]) addSoulscorch(ctx, 1);
    });
    const enemyDone = (u: UnitState) => {
      const waiting = self.data[WAITING_FOR] as Set<string> | undefined;
      if (!waiting?.delete(u.id) || waiting.size > 0) return;
      queueCounter(ctx);
    };
    ctx.on('turnEnd', ({ unit }) => enemyDone(unit));
    ctx.on('unitDefeated', ({ unit }) => {
      if (unit.side === self.side) return;
      self.data[KILLS] = Number(self.data[KILLS]) + 1;
      // The countdowns read their SPD again on any buff change, so the kill counter is a (neutral) buff at E1.
      if (ctx.eidolon >= 1) api.addBuff(self, { id: E1_KILLS, name: 'Enemies defeated', kind: 'neutral', dispellable: false, maxStacks: 12 }, { source: self });
      enemyDone(unit);
    });
    ctx.on('afterAttack', ({ unit }) => {
      if (unit.id === self.id && isKhaslana(self)) api.heal(self, self, ctx.param('talent', 'heal') * api.maxHp(self), 'Khaslana Fate: Divine Vessel');
    });
    ctx.on('afterAction', ({ unit }) => {
      if (unit.id === self.id && self.data[ENDING] && isKhaslana(self)) revert(ctx);
      if (unit.id !== self.id || !self.data[REFRESH]) return;
      self.data[REFRESH] = false;
      self.data[FINAL_DUE] = false;
      addExtraTurns(ctx);
      gainScourge(ctx, 4);
    });

    // ── Ode to Worldbearing (Cyrene, 3.7) ──
    onOde(ctx, () => gainCoreflame(ctx, 6));
    ctx.on('extraTurnStart', ({ unit }) => {
      if (unit.id === self.id && api.getBuff(self, IGNITION)) api.consumeHp(self, 0.15 * self.hp, 'Khaslana Eternal Ignition', self, { ofCurrentHp: true });
    });
    ctx.on('afterAttack', ({ unit }) => {
      if (unit.id !== self.id || !api.getBuff(self, IGNITION)) return;
      for (let i = 0; i < 5; i++) {
        const t = pickRandom(api, api.enemies(self));
        if (t) api.dealDamage({ source: self, target: t, label: 'Khaslana Eternal Ignition', tags: ['additional'], element: 'fire', scaling: 'atk', multiplier: 0.1 * odeScale(ctx) });
      }
    });
    ctx.on('unitSpawned', ({ unit }) => {
      if (unit.side !== self.side && isKhaslana(self)) addFieldWeakness(unit, 'physical');
    });
  },

  policy: phainonPolicy,
};
