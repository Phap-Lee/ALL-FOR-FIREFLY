/**
 * Castorice — 5★ Remembrance, Quantum. Archetype: HP-scaling memosprite DPS fed by the team losing HP. Every
 * point of HP the team loses fills "Newbud" (her Ultimate bar, no Energy). Her Ultimate summons the memosprite
 * Netherwing (Pollux), which breathes fire with its own HP, soaks the team's HP losses past 1 HP, and explodes
 * ("Wings Sweep the Ruins") when it leaves. 3.2. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (3.2 engine additions):
 *  - A memosprite whose HP can reach 0 (`MemospriteDef.diesAtZeroHp`): enemy hits and
 *    `consumeHp(..., { canDeplete: true })` take it to 0 and it leaves the field.
 *  - `hpOverflow`: HP loss the 1 HP floor stopped. Netherwing takes it at 500% ("Mooncocoon Shrouds the Form").
 *  - `DamageRequest.scalingFrom`: Netherwing's hits keep Netherwing as the attacker but scale on Castorice's
 *    Max HP ("Quantum DMG equal to X% of Castorice's Max HP").
 *  - `consumeHp(..., { ofCurrentHp: true })`: her Skills cost X% of CURRENT HP, so they never overflow.
 *  - `enemyActionEnd`: with `afterAction`, "after any unit takes action" (Contained Dark Tide reset).
 *  - An Ultimate paid with a resource that only fills from HP loss (`ultResource` key 'newbud').
 *  - HP-loss packets (`api.asOneHpLoss`, `hpReduced.packet`, lee 2026-12-22): her Skill drains 4 allies at once
 *    = 1 Talent stack; each Breath, each enemy attack and each separate HP cost is its own packet.
 */
import { flat, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, MemospriteAction, MemospriteDef, RotationPolicy, UnitState } from '../../core/types';
import { isTeamUnit, permanentTerritory, pickRandom } from '../helpers';
import { odeScale } from '../odes';
import { autoTargetEnemy, multiHit } from '../runtime';

const NAME = 'Castorice';
export const NETHERWING = 'castorice.netherwing';
export const NEWBUD = 'newbud';
export const TALENT_BUFF = 'castorice.desolation';
export const ROAR = 'castorice.roar';
export const A4_SPD = 'castorice.invertedTorch';
export const A4_NW_SPD = 'castorice.invertedTorch.netherwing';
export const A6_BUFF = 'castorice.westWind';
export const ARDENT_WILL = 'castorice.ardentWill';
/** self.data keys. */
const E2_NEWBUD = 'castoriceE2Newbud';
const A2_TALLY = 'castoriceA2Tally';
/** The last HP-loss packet that gave a Talent stack. */
const LAST_PACKET = 'castoriceLastPacket';
/** Netherwing unit.data keys. */
const NW_TURNS = 'turns';
const NW_BREATHS = 'breaths';
const NW_ENDING = 'ending';
/** Ode to Life and Death (Cyrene, 3.7): extra multiplier of this Netherwing's Wings Sweep the Ruins. */
const NW_ODE = 'odeWings';
/** True while Netherwing's own turn is running. */
const NW_ACTING = 'acting';

/**
 * Max "Newbud" (wiki, Desolation Across Palms gameplay notes): 5.3125 x (highest ally level)^2, at least 2000,
 * and 34000 at Equilibrium Level 5-6. The sim's characters are Lv80, so 34000. Netherwing's Max HP = 100% of it.
 */
export const maxNewbud = (highestLevel = 80): number => Math.max(2000, Math.min(34000, 5.3125 * highestLevel * highestLevel));
export const MAX_NEWBUD = maxNewbud(80);

export const newbud = (u: UnitState): number => u.resources[NEWBUD] ?? 0;
/** Netherwing on the field, if any. */
export const netherwingOf = (ctx: KitContext): UnitState | undefined => {
  const m = ctx.api.memospriteOf(ctx.self);
  return m && m.defId === NETHERWING ? m : undefined;
};
const isNetherwing = (u: UnitState, owner: UnitState) => u.kind === 'memosprite' && u.ownerId === owner.id && u.defId === NETHERWING;

/** E1: "the DMG dealt to it by these abilities is 120% / 140% of the original DMG". */
const E1_ABILITIES = ["Boneclaw, Doomdrake's Embrace", 'Claw Splits the Veil', 'Breath Scorches the Shadow', 'Wings Sweep the Ruins'];

/** One hit of Netherwing: Netherwing attacks, the damage scales on Castorice's Max HP. */
function netherwingHit(ctx: KitContext, nw: UnitState, target: UnitState, ability: string, slot: 'memoSkill' | 'memoTalent' | 'enhancedSkill', multiplier: number, toughness: number): void {
  const { api, self } = ctx;
  if (!target.alive) return;
  api.dealDamage({
    source: nw,
    scalingFrom: self,
    target,
    label: `Netherwing ${ability}`,
    slot,
    tags: slot === 'enhancedSkill' ? ['skill'] : ['memosprite'],
    element: 'quantum',
    scaling: 'hp',
    multiplier,
    toughness,
    // E6: "During Netherwing's attacks, can reduce enemy Toughness regardless of Weakness Types."
    ...(ctx.eidolon >= 6 ? { ignoreWeakness: true } : {}),
  });
}

/**
 * Talent DMG stacks (lee 2026-12-21 / 12-22): one stack per HP-loss PACKET, on Castorice and on Netherwing (each
 * has its own copy and its own 3-turn countdown, refreshed by each new stack). A packet = what is lost at the same
 * moment: one drain of the whole team, one enemy attack, one HP cost (each Breath), with what Mooncocoon passes on.
 */
function teamLostHp(ctx: KitContext, packet: number): void {
  const { api, self } = ctx;
  if (self.data[LAST_PACKET] === packet) return;
  self.data[LAST_PACKET] = packet;
  api.addBuff(self, talentBuff(ctx), { source: self });
  const nw = netherwingOf(ctx);
  if (nw) api.addBuff(nw, talentBuff(ctx), { source: self });
}

/** Netherwing's HP goes up by `amount` (Talent and A2 conversions). Not a heal: no healing effects. */
function feedNetherwing(ctx: KitContext, nw: UnitState, amount: number, label: string): void {
  if (amount > 0) ctx.api.setHp(nw, nw.hp + amount, label);
}

/**
 * "Wings Sweep the Ruins": the bounces and the team heal while Netherwing and Lost Netherland are still there, then
 * Netherwing leaves (lee 2026-12-22: so Contained Dark Tide makes no Newbud from that heal). Only once per
 * Netherwing. Outside Netherwing's own turn (Mooncocoon emptied it in an enemy's turn) it is a memosprite action of
 * its own, so ally-attack and "after any unit takes action" effects see it.
 */
function endNetherwing(ctx: KitContext, nw: UnitState, reason: string): void {
  const { api, self } = ctx;
  if (!nw.alive || nw.data[NW_ENDING]) return;
  nw.data[NW_ENDING] = true;
  const bounces = ctx.param('memoTalent', 'bounces') + (ctx.eidolon >= 6 ? 3 : 0);
  let healed = false;
  const teamHeal = (): void => {
    healed = true;
    const heal = ctx.param('memoTalent', 'healPct') * api.maxHp(self) + ctx.param('memoTalent', 'healFlat');
    for (const u of api.allies(self)) if (isTeamUnit(u) && !isNetherwing(u, self)) api.heal(self, u, heal, 'Netherwing Wings Sweep the Ruins');
  };
  const wings = (): void => {
    for (let i = 0; i < bounces; i++) {
      const t = pickRandom(api, api.enemies(self));
      if (!t) break;
      netherwingHit(ctx, nw, t, 'Wings Sweep the Ruins', 'memoTalent', ctx.param('memoTalent', 'wingsDmg') + Number(nw.data[NW_ODE] ?? 0), 5);
    }
    teamHeal();
  };
  if (nw.data[NW_ACTING]) wings();
  else api.memospriteAct(nw, { label: 'Netherwing Wings Sweep the Ruins', tags: ['memosprite'], target: 'allEnemies', energy: 0, slot: 'memoTalent', run: wings });
  // No enemy left (the action did not run): the heal still happens.
  if (!healed) teamHeal();
  api.removeMemosprite(nw, reason);
}

/** One "Breath Scorches the Shadow" while Netherwing is above 25% HP. */
function breath(ctx: KitContext, nw: UnitState): void {
  const { api, self } = ctx;
  const will = api.getBuff(self, ARDENT_WILL);
  if (will && will.stacks > 0) {
    // E2: Ardent Will pays the HP cost and advances Castorice's action by 100%.
    if (will.stacks <= 1) api.removeBuff(self, ARDENT_WILL);
    else will.stacks -= 1;
    api.advanceAction(self, 1, self);
  } else {
    api.consumeHp(nw, ctx.param('memoSkill', 'breathCost') * api.maxHp(nw), 'Netherwing Breath Scorches the Shadow', nw);
  }
  if (!nw.alive) return;
  // A6: +30% DMG per Breath this turn (applies to this Breath already).
  if (ctx.traces.a6) api.addBuff(nw, { id: A6_BUFF, name: 'Where the West Wind Dwells', kind: 'buff', dispellable: false, maxStacks: 6, modifiers: [{ stat: 'dmgBoost', value: 0.3 }] }, { source: self });
  const n = Number(nw.data[NW_BREATHS] ?? 0);
  nw.data[NW_BREATHS] = n + 1;
  const mult = ctx.param('memoSkill', n === 0 ? 'breath1' : n === 1 ? 'breath2' : 'breath3');
  // 10 hits of 10% (wiki). The HP cost, the A6 stack and the Talent stack above stay once per Breath (lee 2026-12-22).
  const foes = api.enemies(self);
  for (let i = 0; i < 10; i++) for (const e of foes) netherwingHit(ctx, nw, e, 'Breath Scorches the Shadow', 'memoSkill', mult / 10, 1);
}

const lowHp = (ctx: KitContext, nw: UnitState) => nw.hp <= ctx.param('memoSkill', 'threshold') * ctx.api.maxHp(nw) + 1e-9;

/**
 * Netherwing's turn (policy, see meta.notes): on its 1st and 2nd turns it breathes while above 25% HP, then
 * ends the turn with Claw Splits the Veil (the wiki: the turn only ends with Claw, Wings Sweep the Ruins, or when
 * Breath killed every enemy). On its 3rd turn it must breathe until Wings Sweep the Ruins (wiki).
 */
function netherwingTurn(ctx: KitContext, nw: UnitState, forced: boolean): void {
  nw.data[NW_ACTING] = true;
  try {
    netherwingMoves(ctx, nw, forced);
  } finally {
    nw.data[NW_ACTING] = false;
  }
}
function netherwingMoves(ctx: KitContext, nw: UnitState, forced: boolean): void {
  const { api, self } = ctx;
  // Every Breath and the Claw is a Memosprite Skill of its own (lee 2026-12-22, Evernight's A4). The action itself counts as the first.
  let used = 0;
  const usesSkill = () => {
    if (used++ > 0) api.anotherMemospriteSkill(nw);
  };
  for (let guard = 0; guard < 100 && nw.alive; guard++) {
    if (!forced && api.enemies(self).length === 0) break;
    if (lowHp(ctx, nw)) {
      if (!forced) break;
      usesSkill();
      // "Back to the Black": HP down to 1, then the Talent "Wings Sweep the Ruins"; it consumes all HP and leaves.
      api.consumeHp(nw, nw.hp - 1, 'Netherwing Breath Scorches the Shadow (Back to the Black)', nw);
      endNetherwing(ctx, nw, 'Wings Sweep the Ruins');
      break;
    }
    usesSkill();
    breath(ctx, nw);
    // A4: Breath killed every enemy on the field: Netherwing's SPD +100% for 1 turn.
    if (ctx.traces.a4 && nw.alive && api.enemies(self).length === 0) {
      api.addBuff(nw, { id: A4_NW_SPD, name: 'Inverted Torch (Netherwing)', kind: 'buff', duration: 1, modifiers: [{ stat: 'spdPct', value: 1 }] }, { source: self });
      if (!forced) return finishTurn(ctx, nw);
    }
  }
  if (nw.alive && !forced && api.enemies(self).length > 0) {
    usesSkill();
    for (const e of api.enemies(self)) netherwingHit(ctx, nw, e, 'Claw Splits the Veil', 'memoSkill', ctx.param('memoSkill', 'claw'), 10);
  }
  finishTurn(ctx, nw);
}
function finishTurn(ctx: KitContext, nw: UnitState): void {
  // A6 lasts "until the end of this turn".
  if (nw.alive) ctx.api.removeBuff(nw, A6_BUFF);
}

function netherwingDef(ctx: KitContext): MemospriteDef {
  return {
    id: NETHERWING,
    name: 'Netherwing',
    spd: ctx.param('ult', 'spd'),
    // "A set Max HP equal to 100% of max Newbud."
    maxHp: ctx.param('ult', 'hpPct') * MAX_NEWBUD,
    fixedMaxHp: true,
    taunt: 100,
    diesAtZeroHp: true,
    action: (nw): MemospriteAction => {
      const forced = Number(nw.data[NW_TURNS] ?? 0) >= ctx.param('ult', 'turns');
      const label = forced
        ? 'Netherwing Breath Scorches the Shadow until Wings Sweep the Ruins'
        : lowHp(ctx, nw)
          ? 'Netherwing Claw Splits the Veil'
          : 'Netherwing Breath Scorches the Shadow + Claw Splits the Veil';
      return { label, tags: ['memosprite'], target: 'allEnemies', energy: 0, run: (memo) => netherwingTurn(ctx, memo, forced) };
    },
  };
}

/** The Ultimate (or Technique) summons Netherwing. */
function summonNetherwing(ctx: KitContext): UnitState {
  const { api, self } = ctx;
  const nw = api.summonMemosprite(self, netherwingDef(ctx));
  api.advanceAction(nw, 1, self);
  return nw;
}

/** Always the (Enhanced) Skill: neither costs a Skill Point. Ultimate whenever Newbud is full. */
const castoricePolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (netherwingOf(ctx)) return { slot: 'enhancedSkill' };
    return { slot: 'skill', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

function talentBuff(ctx: KitContext): BuffDef {
  return {
    id: TALENT_BUFF, name: 'Desolation Across Palms', kind: 'buff', duration: ctx.param('talent', 'turns'), maxStacks: ctx.param('talent', 'stacks'),
    modifiers: [{ stat: 'dmgBoost', value: ctx.param('talent', 'dmg') }],
  };
}

/**
 * "Consumes X% of the current HP of all allies (except Netherwing)." If HP is short, down to 1. One HP-loss packet
 * (1 Talent stack), and never an overflow for Mooncocoon: X% of current HP is 0 at 1 HP (lee 2026-12-21).
 */
function drainTeam(ctx: KitContext, pct: number, label: string): void {
  const { api, self } = ctx;
  api.asOneHpLoss(() => {
    for (const u of api.allies(self)) {
      if (!isTeamUnit(u) || isNetherwing(u, self)) continue;
      api.consumeHp(u, pct * u.hp, label, self, { ofCurrentHp: true });
    }
  });
}

export const castorice: CharacterKit = {
  id: 'castorice',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'make-farewells-more-beautiful',
  path: 'remembrance',
  element: 'quantum',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.2',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1407',
      'https://static.nanoka.cc/hsr/4.7/en/character/1407.json',
      'https://honkai-star-rail.fandom.com/wiki/Desolation_Across_Palms',
      'https://honkai-star-rail.fandom.com/wiki/Breath_Scorches_the_Shadow',
      "https://honkai-star-rail.fandom.com/wiki/Boneclaw,_Doomdrake's_Embrace",
      'https://honkai-star-rail.fandom.com/wiki/Wings_Sweep_the_Ruins',
    ],
    notes: [
      'Confirmed by lee 2026-12-22: each Breath (also the last one that sets off Wings) and the Claw is a Memosprite Skill of its own for "when an ally memosprite uses an ability" with no limit per turn (Evernight\'s A4).',
      'Confirmed by lee 2026-12-22: a Joint ATK is 2 attacks inside 1 action, Castorice first, then Netherwing. "After an ally attacks" effects fire twice (Robin, Tribbie, The Herta, Moze, Feixiao, Super Break, ...); buffs on only one of the two, "uses a Basic ATK / Skill / Ultimate" effects and "takes action" effects count it once.',
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers. Wiki Change History: no kit changes since 3.2.',
      'Max Newbud (wiki): 5.3125 x highest ally level squared, at least 2000, 34000 at Equilibrium Level 5-6. All characters are Lv80 here, so 34000 = Netherwing\'s Max HP.',
      'Confirmed by lee 2026-12-22: Netherwing\'s Max HP is fixed at 34,000: no Max HP buff raises it (Fu Xuan\'s Knowledge, Hyacine\'s After Rain and Technique, Lynx\'s Survival Response, Bailu\'s A2). It still gets everything else they give. Only Netherwing: Garmentmaker, Mem and Little Ica get all of these.',
      'Neither Skill costs a Skill Point (wiki gameplay notes; nanoka bp_need -1). Basic ATK recovers 1. No Energy at all: the Ultimate costs the full Newbud bar.',
      'Toughness (nanoka show_stance_list / 3, wiki): Basic 10; Skill 20 main + 10 adjacent; Enhanced Skill 10 + 10 to all (Castorice, then Netherwing, wiki); Claw 10 and each Breath 10 to all; Wings 5 per bounce.',
      'Netherwing (nanoka memosprite): SPD 165, aggro 100, Max HP 100% of max Newbud. Memosprite Skill and Talent max Lv6 (E3 Memosprite Talent +1, E5 Memosprite Skill +1).',
      'Breath Scorches the Shadow (wiki): 10 hits of 10% each (DMG and Toughness split per hit; the HP cost, the A6 stack and the Talent stack once per Breath, lee 2026-12-22); the multiplier goes 24% / 28% / 34% at Lv6 and stays at the top until Netherwing leaves.',
      'Sanctuary of Mooncocoon (her exclusive effect) does nothing here: allies are never downed (HP stops at 1).',
      'Wiki: Breath "does not count as an attack" for Titankin War Armor only; it is a normal attack for everything in the sim.',
      'Confirmed by lee 2026-12-21: Policy: always her Skill (Enhanced Skill while Netherwing is out), never Basic ATK (neither Skill costs SP); Ultimate as soon as Newbud is full.',
      'Confirmed by lee 2026-12-21: Netherwing policy: on its 1st and 2nd turns Breath Scorches the Shadow while its HP is above 25%, then Claw Splits the Veil ends the turn; on its 3rd turn it breathes until Wings Sweep the Ruins.',
      'Confirmed by lee 2026-12-21: The Ultimate cannot be used while Netherwing is on the field.',
      'Confirmed by lee 2026-12-21: Talent DMG stack: one stack per HP-loss EVENT (her Skill drains the team in one event = 1 stack); Netherwing\'s own HP losses (Breath) count. The summon copies her current stacks onto Netherwing; after that both get each new stack and count down on their own turns.',
      'Confirmed by lee 2026-12-22: Talent stacks count HP-loss PACKETS: one drain of the whole team at once (her Skills and Technique, Jingliu) = 1, one enemy attack on several allies = 1, and every separate HP cost is its own (each Breath, Back to the Black, a light cone cost then a Skill cost in the same action = 2). What Mooncocoon passes on belongs to the packet that caused it.',
      'Confirmed by lee 2026-12-22: Netherwing\'s copy of her Talent stacks keeps the turns she has left on hers; each new stack then refreshes each copy\'s 3 turns on its own.',
      'Confirmed by lee 2026-12-21: Netherwing\'s own HP losses never become Newbud or Netherwing HP; other memosprites\' losses do.',
      'Confirmed by lee 2026-12-21: Mooncocoon Shrouds the Form: the part of an enemy hit or HP cost that the 1 HP floor stopped is taken by Netherwing at 500%; it can empty Netherwing and set off Wings Sweep the Ruins. Costs of X% of current HP (her Skills) never overflow.',
      'Confirmed by lee 2026-12-22: Wings Sweep the Ruins: the bounces and the team heal (healed by Castorice) while Netherwing and Lost Netherland are still there, then both leave. Contained Dark Tide makes NO Newbud from that heal. It plays only once per Netherwing (Back to the Black plays only Wings).',
      'Confirmed by lee 2026-12-22: Wings Sweep the Ruins outside Netherwing\'s own turn (Mooncocoon emptied it in an enemy\'s turn) is its own memosprite action, logged under Castorice: ally-attack effects and "after any unit takes action" resets see it.',
      'Confirmed by lee 2026-12-21: Where the West Wind Dwells (A6): each Breath adds +30% before it hits (max 6), boosting every Netherwing hit until its turn ends (Breath, Claw, Wings).',
      'Confirmed by lee 2026-12-21: Inverted Torch (A4): Castorice\'s +40% SPD is re-checked whenever her HP changes; Netherwing\'s +100% SPD for 1 turn when a Breath leaves no enemy alive.',
      'Confirmed by lee 2026-12-21: Contained Dark Tide (A2) converts 100% of the heal, overheal included, capped at 12% of max Newbud per ally; every ally\'s tally resets after any unit\'s action (allies, memosprites and enemies).',
      'Confirmed by lee 2026-12-21: Roar Rumbles the Realm: +10% DMG on every character and memosprite (Netherwing too) at the summon, counting down on each holder\'s own turns.',
      'Confirmed by lee 2026-12-21: Lost Netherland is a Territory (field aura), not a debuff: -20% All-Type RES on every enemy while Netherwing is out, late arrivals too.',
      'Confirmed by lee 2026-12-21 / 12-22: E2: the summon (Ultimate or Technique) also advances Castorice 100%, and she acts before Netherwing. Ardent Will stacks are spent automatically by the first Breaths (each pays that Breath\'s HP cost and advances Castorice 100%). The 30% Newbud comes from the first Enhanced Skill after the summon, even though Netherwing is out.',
      'Confirmed by lee 2026-12-21: E1 checks the target\'s HP as each hit lands (Enhanced Skill: both halves; Claw, Breath and Wings too).',
      'Confirmed by lee 2026-12-21: E6: +20% Quantum RES PEN on all of Castorice\'s and Netherwing\'s damage; Netherwing\'s half of the Enhanced Skill ignores Weakness Type for Toughness (hers does not); Wings bounces 9 times.',
      'Confirmed by lee 2026-12-21: Technique on: Netherwing starts summoned with 50% of max Newbud as HP; the 40% drain of the other allies happens right away, before Netherwing\'s first (100% advanced) turn, so it feeds Netherwing first. Off: nothing.',
      'Ode to Life and Death (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1629.936, atk: 523.908, def: 485.1, spd: 95 },
  ultResource: { key: NEWBUD, label: 'Newbud', cost: MAX_NEWBUD, max: MAX_NEWBUD, start: 0, maxNow: (ctx) => (odeScale(ctx) > 0 ? 2 : 1) * MAX_NEWBUD },
  maxLevels: { memoSkill: 6, memoTalent: 6 },

  abilities: {
    basic: {
      name: "Lament, Nethersea's Ripple",
      text: "Deals Quantum DMG equal to 50% of Castorice's Max HP to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 10 },
      params: { dmg: table([0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7]) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.2, 0.8], { toughness: 10, scaling: 'hp' });
      },
    },
    skill: {
      name: "Silence, Wraithfly's Caress",
      text:
        "Consumes 30% of all allies' current HP. Deals Quantum DMG equal to 50% of Castorice's Max HP to one designated enemy and 30% to adjacent targets. " +
        'If the current HP is insufficient, reduces it down to 1. Becomes "Boneclaw, Doomdrake\'s Embrace" while Netherwing is on the field.',
      tags: ['skill'],
      target: 'blast',
      sp: 0,
      energy: 0,
      toughness: { main: 20, adjacent: 10 },
      params: {
        cost: flat(0.3),
        dmg: table([0.25, 0.275, 0.3, 0.325, 0.35, 0.375, 0.40625, 0.4375, 0.46875, 0.5, 0.525, 0.55, 0.575, 0.6, 0.625]),
        adj: table([0.15, 0.165, 0.18, 0.195, 0.21, 0.225, 0.24375, 0.2625, 0.28125, 0.3, 0.315, 0.33, 0.345, 0.36, 0.375]),
      },
      canUse: (ctx) => !netherwingOf(ctx),
      run(a) {
        drainTeam(a, a.param('skill', 'cost'), "Castorice Silence, Wraithfly's Caress");
        const adj = a.api.adjacent(a.target);
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20, scaling: 'hp' });
        for (const t of adj) if (t.alive) a.hit(t, a.param('skill', 'adj'), { toughness: 10, scaling: 'hp' });
      },
    },
    enhancedSkill: {
      name: "Boneclaw, Doomdrake's Embrace",
      text:
        "Consumes 40% of the current HP of all allies (except Netherwing). Castorice and Netherwing launch a Joint ATK, dealing Quantum DMG equal to 30% and 50% of Castorice's Max HP to all enemies.",
      tags: ['skill'],
      target: 'allEnemies',
      sp: 0,
      energy: 0,
      toughness: { main: 20, all: 20 },
      params: {
        cost: flat(0.4),
        dmg: table([0.15, 0.165, 0.18, 0.195, 0.21, 0.225, 0.24375, 0.2625, 0.28125, 0.3, 0.315, 0.33, 0.345, 0.36, 0.375]),
        memoDmg: table([0.25, 0.275, 0.3, 0.325, 0.35, 0.375, 0.40625, 0.4375, 0.46875, 0.5, 0.525, 0.55, 0.575, 0.6, 0.625]),
      },
      canUse: (ctx) => !!netherwingOf(ctx),
      run(a) {
        const { api, self } = a;
        drainTeam(a, a.param('enhancedSkill', 'cost'), "Castorice Boneclaw, Doomdrake's Embrace");
        // E2: the first Enhanced Skill after the summon gives 30% of max Newbud.
        if (self.data[E2_NEWBUD]) {
          self.data[E2_NEWBUD] = false;
          api.gainResource(self, NEWBUD, 0.3 * MAX_NEWBUD);
        }
        // Joint ATK: Castorice first, then Netherwing (wiki), 10 Toughness each.
        for (const e of api.enemies(self)) a.hit(e, a.param('enhancedSkill', 'dmg'), { toughness: 10, scaling: 'hp' });
        const nw = netherwingOf(a);
        if (!nw) return;
        api.memospriteHalf(nw, () => api.enemies(self), (foes) => {
          for (const e of foes) netherwingHit(a, nw, e, "Boneclaw, Doomdrake's Embrace", 'enhancedSkill', a.param('enhancedSkill', 'memoDmg'), 10);
        });
      },
    },
    ult: {
      name: "Doomshriek, Dawn's Chime",
      text:
        'Summons the memosprite Netherwing and advances its action by 100%. Deploys the Territory "Lost Netherland": all enemies\' All-Type RES -20%. ' +
        'Netherwing has SPD 165 and a set Max HP equal to 100% of max Newbud. After 3 of its turns or when its HP is 0, it disappears and the Territory ends.',
      tags: [],
      target: 'self',
      energy: 0,
      params: {
        spd: flat(165),
        turns: flat(3),
        hpPct: flat(1),
        res: table([0.1, 0.11, 0.12, 0.13, 0.14, 0.15, 0.1625, 0.175, 0.1875, 0.2, 0.21, 0.22, 0.23, 0.24, 0.25]),
      },
      // Only one Territory at a time (Himeko • Nova's is always up, 4.4).
      canUse: (ctx) => !netherwingOf(ctx) && !permanentTerritory(ctx),
      run(a) {
        const nw = summonNetherwing(a);
        // Ode to Life and Death: what is left after the Ultimate's cost is the overflow above 100%.
        const ode = odeScale(a);
        if (ode <= 0) return;
        const percent = (100 * newbud(a.self)) / MAX_NEWBUD;
        a.self.resources[NEWBUD] = 0;
        nw.data[NW_ODE] = percent * ode * (0.0024 + (a.api.enemies(a.self).length <= 2 ? 0.0048 : 0));
      },
    },
    talent: {
      name: 'Desolation Across Palms',
      text:
        'For every 1 HP lost by all allies, Castorice gains 1 Newbud; at max Newbud the Ultimate can be used. When allies lose HP, Castorice\'s and Netherwing\'s DMG dealt +20%, ' +
        'stacking up to 3 times, for 3 turns. While Netherwing is on the field, HP lost by allies (except Netherwing) becomes Netherwing\'s HP instead of Newbud.',
      tags: [],
      target: 'none',
      params: {
        dmg: table([0.1, 0.11, 0.12, 0.13, 0.14, 0.15, 0.1625, 0.175, 0.1875, 0.2, 0.21, 0.22, 0.23, 0.24, 0.25]),
        stacks: flat(3),
        turns: flat(3),
      },
    },
    memoSkill: {
      name: 'Claw Splits the Veil / Breath Scorches the Shadow',
      text:
        "Claw Splits the Veil: Quantum DMG equal to 40% of Castorice's Max HP to all enemies. Breath Scorches the Shadow: consumes 25% of Netherwing's Max HP to deal Quantum DMG " +
        'equal to 24% of Castorice\'s Max HP to all enemies, repeatable in one turn with the multiplier rising to 28% / 34%. At 25% HP or lower, it reduces HP to 1 and triggers Wings Sweep the Ruins.',
      tags: ['memosprite'],
      target: 'allEnemies',
      energy: 0,
      toughness: { main: 10, all: 10 },
      params: {
        claw: table([0.2, 0.24, 0.28, 0.32, 0.36, 0.4, 0.44, 0.48, 0.52, 0.56]),
        breathCost: flat(0.25),
        breath1: table([0.12, 0.144, 0.168, 0.192, 0.216, 0.24, 0.264, 0.288, 0.312, 0.336]),
        breath2: table([0.14, 0.168, 0.196, 0.224, 0.252, 0.28, 0.308, 0.336, 0.364, 0.392]),
        breath3: table([0.17, 0.204, 0.238, 0.272, 0.306, 0.34, 0.374, 0.408, 0.442, 0.476]),
        threshold: flat(0.25),
      },
    },
    memoTalent: {
      name: 'Wings Sweep the Ruins',
      text:
        "When Netherwing disappears, deals 6 instances of Quantum DMG, each equal to 40% of Castorice's Max HP, to random enemies, and restores HP equal to 6% of Castorice's Max HP + 800 to all allies. " +
        'Mooncocoon Shrouds the Form: allies\' HP can drop to 1, then Netherwing takes the rest at 500%. Roar Rumbles the Realm: when summoned, all allies\' DMG dealt +10% for 3 turns.',
      tags: [],
      target: 'none',
      params: {
        wingsDmg: table([0.2, 0.24, 0.28, 0.32, 0.36, 0.4, 0.44, 0.48, 0.52, 0.56]),
        bounces: flat(6),
        healPct: table([0.03, 0.036, 0.042, 0.048, 0.054, 0.06, 0.066, 0.072, 0.078, 0.084]),
        healFlat: table([400, 480, 560, 640, 720, 800, 880, 960, 1040, 1120]),
        backup: flat(5),
        roarDmg: flat(0.1),
        roarTurns: flat(3),
      },
    },
    technique: {
      name: "Wail, Death's Herald",
      text:
        'Summons Netherwing at the start of battle with HP equal to 50% of max Newbud and advances its action by 100%, deploying Lost Netherland. Then consumes 40% of all allies\' current HP (except Netherwing).',
      tags: ['technique'],
      target: 'none',
      params: { hpPct: flat(0.5), cost: flat(0.4) },
    },
  },

  traces: {
    minor: { critRate: 0.187, quantumDmgBoost: 0.144, critDmg: 0.133 },
    a2: {
      name: 'Contained Dark Tide',
      text: 'After allies (except Netherwing) are healed, 100% of the healed amount becomes Newbud (Netherwing\'s HP while it is out), up to 12% of max Newbud per ally between two actions.',
    },
    a4: {
      name: 'Inverted Torch',
      text: "At 50% HP or more, Castorice's SPD +40%. When a Breath leaves no enemy alive, Netherwing's SPD +100% for 1 turn.",
    },
    a6: { name: 'Where the West Wind Dwells', text: 'Each Breath Scorches the Shadow increases Netherwing\'s DMG dealt by 30%, stacking up to 6 times, until the end of its turn.' },
  },

  eidolons: {
    1: { name: 'Snowbound Maiden, Memory to Tomb', text: 'Vs enemies at 80% / 50% HP or lower, the Enhanced Skill, Claw, Breath and Wings Sweep the Ruins deal 120% / 140% of the original DMG.' },
    2: {
      name: 'Crown on Wings of Bloom',
      text: 'After summoning Netherwing, gains 2 "Ardent Will": each pays one Breath\'s HP cost and advances Castorice 100%. The next Enhanced Skill gives 30% of max Newbud.',
    },
    3: { name: 'Pious Pilgrim, Dance in Doom', text: 'Ultimate +2, Basic ATK +1, Memosprite Talent +1.', levelBoosts: { ult: 2, basic: 1, memoTalent: 1 } },
    4: { name: 'Rest in Songs of Gloom', text: 'While Castorice is on the field, all allies\' incoming healing +20%.' },
    5: { name: 'Pristine Pages, Prophecy as Plume', text: 'Skill +2, Talent +2, Memosprite Skill +1.', levelBoosts: { skill: 2, talent: 2, memoSkill: 1 } },
    6: {
      name: 'Await for Years to Loom',
      text: 'Castorice and Netherwing: Quantum RES PEN +20%. Netherwing\'s attacks reduce Toughness regardless of Weakness. Wings Sweep the Ruins bounces 3 more times.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const nwOf = () => netherwingOf(ctx);
    const isNw = (u: UnitState) => isNetherwing(u, self);

    // Newbud / Netherwing HP from HP loss, Talent DMG stacks, Netherwing at 0 HP.
    ctx.on('hpReduced', ({ unit, amount, packet }) => {
      if (unit.side !== self.side || amount <= 0 || !self.alive) return;
      teamLostHp(ctx, packet);
      if (unit.id === self.id) checkA4();
      if (isNw(unit)) {
        if (unit.hp <= 0) endNetherwing(ctx, unit, 'HP 0');
        return;
      }
      const nw = nwOf();
      if (nw) feedNetherwing(ctx, nw, amount, 'Desolation Across Palms');
      else api.gainResource(self, NEWBUD, amount);
    });

    // Mooncocoon Shrouds the Form: Netherwing takes what the 1 HP floor stopped, at 500%.
    ctx.on('hpOverflow', ({ unit, amount }) => {
      const nw = nwOf();
      if (!nw || unit.side !== self.side || isNw(unit)) return;
      api.consumeHp(nw, ctx.param('memoTalent', 'backup') * amount, 'Netherwing Mooncocoon Shrouds the Form', unit, { canDeplete: true });
    });

    // Netherwing's turns: after its 3rd it would leave (its 3rd turn always ends in Wings Sweep the Ruins).
    ctx.on('turnStart', ({ unit }) => {
      if (isNw(unit)) unit.data[NW_TURNS] = Number(unit.data[NW_TURNS] ?? 0) + 1;
      if (unit.id === self.id) checkA4();
    });
    ctx.on('turnEnd', ({ unit }) => {
      if (isNw(unit) && unit.alive && Number(unit.data[NW_TURNS] ?? 0) >= ctx.param('ult', 'turns')) endNetherwing(ctx, unit, 'turns used up');
    });


    // Summoned (Ultimate or Technique): Netherwing copies her Talent stacks, Roar Rumbles the Realm, E2 Ardent Will.
    ctx.on('memospriteSummoned', ({ unit, owner }) => {
      if (owner.id !== self.id || unit.defId !== NETHERWING) return;
      const mine = api.getBuff(self, TALENT_BUFF);
      if (mine) {
        const copy = api.addBuff(unit, talentBuff(ctx), { source: self, stacks: mine.stacks });
        copy.remaining = mine.remaining;
      }
      const roar: BuffDef = { id: ROAR, name: 'Roar Rumbles the Realm', kind: 'buff', duration: ctx.param('memoTalent', 'roarTurns'), modifiers: [{ stat: 'dmgBoost', value: ctx.param('memoTalent', 'roarDmg') }] };
      for (const u of api.allies(self)) if (isTeamUnit(u)) api.addBuff(u, roar, { source: self });
      if (ctx.eidolon >= 2) {
        api.removeBuff(self, ARDENT_WILL);
        api.addBuff(self, { id: ARDENT_WILL, name: 'Ardent Will', kind: 'neutral', dispellable: false, maxStacks: 2 }, { source: self, stacks: 2 });
        self.data[E2_NEWBUD] = true;
        // lee 2026-12-21 / 12-22: the summon also advances Castorice 100%; on the tie with Netherwing (also
        // advanced 100%) she acts first (lineup order: a memosprite sits right after its owner).
        api.advanceAction(self, 1, self);
      }
    });

    // Lost Netherland lowers every enemy's All-Type RES while Netherwing is out.
    const territoryRes = ctx.param('ult', 'res');
    api.addAura(self, 'castorice.lostNetherland', (u) => u.side !== self.side && !!nwOf(), [{ stat: 'resReduction', value: territoryRes }]);

    // A2: heals (overheal included, lee 2026-12-21) become Newbud (or Netherwing HP), capped per ally; every
    // ally resets "after any unit takes action" (allies, memosprites and enemies).
    if (ctx.traces.a2) {
      const cap = 0.12 * MAX_NEWBUD;
      const reset = () => (self.data[A2_TALLY] = {});
      reset();
      ctx.on('healed', ({ target, amount: healed }) => {
        if (target.side !== self.side || !isTeamUnit(target) || isNw(target) || healed <= 0 || !self.alive) return;
        // The Wings Sweep the Ruins heal lands while Netherwing is leaving: no Newbud from it (lee 2026-12-22).
        if (nwOf()?.data[NW_ENDING]) return;
        const tally = self.data[A2_TALLY] as Record<string, number>;
        const amount = Math.min(healed, Math.max(0, cap - (tally[target.id] ?? 0)));
        if (amount <= 0) return;
        tally[target.id] = (tally[target.id] ?? 0) + amount;
        const nw = nwOf();
        if (nw) feedNetherwing(ctx, nw, amount, 'Contained Dark Tide');
        else api.gainResource(self, NEWBUD, amount);
      });
      ctx.on('afterAction', reset);
      ctx.on('enemyActionEnd', reset);
    }

    // A4: +40% SPD at 50% HP or more (re-checked when her HP changes).
    function checkA4(): void {
      if (!ctx.traces.a4 || !self.alive) return;
      const want = self.hp >= 0.5 * api.maxHp(self) - 1e-9;
      const has = !!api.getBuff(self, A4_SPD);
      if (want && !has) api.addBuff(self, { id: A4_SPD, name: 'Inverted Torch', kind: 'buff', dispellable: false, modifiers: [{ stat: 'spdPct', value: 0.4 }] }, { source: self });
      else if (!want && has) api.removeBuff(self, A4_SPD);
    }
    ctx.on('healed', ({ target }) => {
      if (target.id === self.id) checkA4();
    });

    // E1: final DMG multiplier vs low-HP enemies for the listed abilities.
    if (ctx.eidolon >= 1) {
      ctx.on('beforeHit', ({ req }) => {
        if (req.source.id !== self.id && !isNw(req.source)) return;
        if (!E1_ABILITIES.some((n) => req.label.endsWith(n))) return;
        const pct = req.target.hp / api.maxHp(req.target);
        const m = pct <= 0.5 ? 1.4 : pct <= 0.8 ? 1.2 : 1;
        // "X% of the original DMG" bucket: bonuses add up (lee 2026-12-22).
        if (m > 1) req.finalMultiplier = (req.finalMultiplier ?? 1) + (m - 1);
      });
    }
    // E4: incoming healing +20% for all allies while she is on the field.
    if (ctx.eidolon >= 4) api.addAura(self, 'castorice.e4', (u) => u.side === self.side && isTeamUnit(u), [{ stat: 'incomingHealBoost', value: 0.2 }]);
    // E6: Quantum RES PEN +20% for Castorice and Netherwing.
    if (ctx.eidolon >= 6) api.addAura(self, 'castorice.e6', (u) => u.id === self.id || isNw(u), [{ stat: 'quantumResPen', value: 0.2 }]);

    ctx.on('battleStart', () => {
      checkA4();
      if (!ctx.techniqueUsed) return;
      const nw = summonNetherwing(ctx);
      api.setHp(nw, ctx.param('technique', 'hpPct') * MAX_NEWBUD, "Castorice Wail, Death's Herald");
      drainTeam(ctx, ctx.param('technique', 'cost'), "Castorice Wail, Death's Herald");
    });
  },

  policy: castoricePolicy,
};
