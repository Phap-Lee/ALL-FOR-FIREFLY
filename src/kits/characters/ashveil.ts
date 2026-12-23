/**
 * Ashveil — 5★ The Hunt, Lightning. Archetype: Follow-up attacker fed by his teammates, 4.1.
 * No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * How he works:
 *  - "Bait": a mark on one enemy. There is always one while an enemy stands: when it falls, the enemy with the lowest HP is next.
 *    While it exists every enemy has less DEF.
 *  - Charge (max 3): every attack of ANOTHER ally on the Bait gives him 8 Energy and, for 1 Charge, launches his Follow-Up ATK.
 *  - "Gluttony" (max 12): each stack makes his Follow-Up ATKs stronger. His Ultimate launches an enhanced Follow-Up ATK that eats
 *    4 stacks per extra instance of DMG.
 *  - His Skill gives its Skill Point back when it is used on the current Bait, so he can use it every turn.
 */
import { flat, table } from '../../core/scaling';
import type { CharacterKit, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { isDeparted } from '../../core/types';
import { attacksOnMark, hpPct, isTeamUnit } from '../helpers';
import { autoTargetEnemy, multiHit } from '../runtime';

export const BAIT = 'ashveil.bait';
/** The debuff every enemy has: less DEF (and with E6 less RES) while a Bait exists. */
export const BAITED_FIELD = 'ashveil.baitedField';
export const E1_VULN = 'ashveil.e1';
export const GLUTTONY = 'ashveil.gluttony';
export const CHARGE = 'ashveil.charge';
export const E6_DMG = 'ashveil.e6';
const E4_ATK = 'ashveil.e4';
/** self.data keys */
const BAIT_ID = 'ashveilBaitId';
const IN_FOLLOW_UP = 'ashveilInFollowUp';

const FOLLOW_UP = 'Ashveil Rancor: Enmity Reprisal';
const ENHANCED_FOLLOW_UP = `${FOLLOW_UP} (Enhanced)`;

/** Hit splits (wiki): Skill 60% + 40%, Follow-Up ATK 10 x 10%, Ultimate 20 x 5%. */
const SPLIT = {
  skill: [0.6, 0.4],
  followUp: Array.from({ length: 10 }, () => 0.1),
  ult: Array.from({ length: 20 }, () => 0.05),
};
const E2_REFUND = 0.35;

// ───────────── Bait ─────────────

/** The living enemy that is the Bait now. */
export function baitOf(ctx: Pick<KitContext, 'api' | 'self'>): UnitState | undefined {
  const id = ctx.self.data[BAIT_ID];
  const u = typeof id === 'string' ? ctx.api.unit(id) : undefined;
  return u?.alive ? u : undefined;
}

/** "The Bait state only takes effect on the most recently applied target": the mark moves to `target`. */
function setBait(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  if (!target.alive) return;
  const old = baitOf(ctx);
  if (old && old !== target) api.removeBuff(old, BAIT);
  self.data[BAIT_ID] = target.id;
  api.addBuff(target, { id: BAIT, name: 'Bait', kind: 'debuff', dispellable: false }, { source: self });
  // The DEF reduction belongs to the Bait, so marking one inflicts it again ("DEF reduction state" of Divine-Querying Master Smith, 4.3).
  const field = api.getBuff(target, BAITED_FIELD);
  if (field) api.addBuff(target, field.def, { source: self });
}

/** No Bait on the field: the enemy with the lowest HP becomes it (first in line on a tie). */
function ensureBait(ctx: KitContext): void {
  if (!ctx.self.alive || baitOf(ctx)) return;
  const next = ctx.api.enemies(ctx.self).reduce<UnitState | undefined>((low, e) => (!low || e.hp < low.hp ? e : low), undefined);
  if (next) setBait(ctx, next);
}

// ───────────── Charge and Gluttony (stacks of neutral buffs, so the UI shows them) ─────────────

const stacksOf = (u: UnitState, id: string): number => u.buffs.find((b) => b.def.id === id)?.stacks ?? 0;
export const chargeOf = (u: UnitState): number => stacksOf(u, CHARGE);
export const gluttonyOf = (u: UnitState): number => stacksOf(u, GLUTTONY);
const maxGluttony = (ctx: KitContext): number => (ctx.eidolon >= 2 ? 18 : ctx.param('talent', 'maxGluttony'));

function setStacks(ctx: KitContext, id: string, name: string, n: number): void {
  ctx.api.removeBuff(ctx.self, id);
  if (n > 0) ctx.api.addBuff(ctx.self, { id, name, kind: 'neutral', dispellable: false, maxStacks: 99 }, { source: ctx.self, stacks: n });
}

function changeCharge(ctx: KitContext, delta: number): void {
  setStacks(ctx, CHARGE, 'Charge', Math.min(ctx.param('talent', 'maxCharge'), chargeOf(ctx.self) + delta));
}

/** Every gain goes through here: the cap, and E6's "+4% DMG for every stack gained". */
export function gainGluttony(ctx: KitContext, amount: number): void {
  const { api, self } = ctx;
  const had = gluttonyOf(self);
  const now = Math.min(maxGluttony(ctx), had + amount);
  if (now <= had) return;
  setStacks(ctx, GLUTTONY, 'Gluttony', now);
  if (ctx.eidolon >= 6) {
    api.addBuff(self, { id: E6_DMG, name: 'Finale: And Then There Were None', kind: 'buff', dispellable: false, maxStacks: 30, modifiers: [{ stat: 'dmgBoost', value: 0.04 }] }, { source: self, stacks: now - had });
  }
}

// ───────────── The Follow-Up ATK ─────────────

/** One instance of the Follow-Up ATK's DMG. Hits left over after the target falls are lost. */
function strike(ctx: KitContext, target: UnitState, multiplier: number, toughness: number, label: string): void {
  for (const part of SPLIT.followUp) {
    if (!target.alive) return;
    ctx.api.dealDamage({
      source: ctx.self, target, label, slot: 'talent', tags: ['followUp'], element: 'lightning', scaling: 'atk', multiplier: multiplier * part, toughness: toughness * part,
    });
  }
}

/**
 * The Talent's Follow-Up ATK on whoever is the Bait when it plays. Enhanced (Ultimate): then, while he has 4 or more Gluttony, he eats 4
 * for one more instance on the current Bait. That is still ONE attack: no more Toughness, no more Energy (wiki).
 */
function followUp(ctx: KitContext, enhanced: boolean): void {
  const { api, self } = ctx;
  const bait = baitOf(ctx);
  if (!bait) {
    // Nobody left to hit: the Charge comes back (the enhanced one used none).
    if (!enhanced) changeCharge(ctx, 1);
    return;
  }
  let eaten = 0;
  self.data[IN_FOLLOW_UP] = true;
  strike(ctx, bait, ctx.param('talent', 'dmg'), 5, enhanced ? ENHANCED_FOLLOW_UP : FOLLOW_UP);
  if (enhanced) {
    const cost = ctx.param('ult', 'cost');
    // A kill moves the Bait (unitDefeated) and gives 1 Gluttony (A2), so both are read again for every instance.
    for (let next = baitOf(ctx); next && gluttonyOf(self) >= cost; next = baitOf(ctx)) {
      setStacks(ctx, GLUTTONY, 'Gluttony', gluttonyOf(self) - cost);
      eaten += cost;
      strike(ctx, next, ctx.param('ult', 'extra'), 0, `${ENHANCED_FOLLOW_UP}, Gluttony`);
    }
  }
  self.data[IN_FOLLOW_UP] = false;
  gainGluttony(ctx, ctx.param('talent', 'gain'));
  if (ctx.eidolon >= 2 && eaten > 0) gainGluttony(ctx, Math.floor(E2_REFUND * eaten + 1e-9));
  api.gainEnergy(self, 5);
}

/**
 * Skill whenever there is a Skill Point (on the Bait it comes back), Ultimate as soon as it is ready. Both are aimed at the enemy the whole
 * team focuses, so the Bait moves to where the teammates attack. Always staying on the current Bait instead: `baitOf(ctx) ?? autoTargetEnemy(ctx)`.
 */
const ashveilPolicy: RotationPolicy = {
  chooseAction(ctx) {
    return { slot: ctx.api.sp > 0 ? 'skill' : 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const ashveil: CharacterKit = {
  id: 'ashveil',
  name: 'Ashveil',
  rarity: 5,
  signatureLightCone: 'the-finale-of-a-lie',
  path: 'hunt',
  element: 'lightning',
  meta: {
    gameVersion: '4.7',
    releasedIn: '4.1',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1504',
      'https://static.nanoka.cc/hsr/4.7/en/character/1504.json',
      'https://honkai-star-rail.fandom.com/wiki/Rancor:_Enmity_Reprisal',
      'https://honkai-star-rail.fandom.com/wiki/Banquet:_Insatiable_Appetite',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Toughness (nanoka show_stance_list / 3): Basic ATK 10, Skill 20, Ultimate 30, Follow-Up ATK 5.',
      'Energy (wiki): Basic ATK 20, Skill 30, Ultimate 5, Follow-Up ATK 5. The 8 Energy of the Talent is fixed (on the wiki list of Energy that ERR does not boost).',
      'Hit splits (wiki): Skill 60/40, Ultimate 20 x 5%, Follow-Up ATK 10 x 10%.',
      'Wiki: the extra instances of the enhanced Follow-Up ATK do not count as more attacks, reduce no Toughness and give no Energy.',
      'Confirmed by lee 2026-12-23: Auto-play policy, Skill: whenever there is at least 1 Skill Point, also when it costs one because the target is not the Bait yet. Basic ATK only at 0 Skill Points.',
      'Confirmed by lee 2026-12-23: Auto-play policy, target: Skill and Ultimate aim at the enemy the whole team focuses (the fight\'s "Single-target focus"), so the Bait moves to where the teammates attack. He does not stay on the current Bait to save the Skill Point.',
      'Confirmed by lee 2026-12-23: Auto-play policy, Ultimate: as soon as it is ready. He does not hold it for more Gluttony or until his Charge is used up.',
      'Confirmed by lee 2026-12-23: "Lowest HP" for the automatic Bait is the amount of HP left, not the HP %. On a tie the first enemy in line.',
      'Confirmed by lee 2026-12-23: A new Bait is picked the moment the old one falls, also in the middle of an attack, and when an enemy enters while there is none.',
      'Confirmed by lee 2026-12-23: The Bait mark, the DEF reduction, E1\'s DMG taken and E6\'s RES reduction are debuffs on the enemies that cannot be dispelled. They count for "debuffed enemy" effects and debuff counts (E1 as Cipher\'s Sleight of Sky, which has the same wording and is an unremovable debuff on the wiki).',
      'Confirmed by lee 2026-12-23: Every Skill and Ultimate puts the mark on again, also on the current Bait, and that counts as inflicting a debuff (Pioneer Diver, Acheron).',
      'Confirmed by lee 2026-12-23: While Ashveil is off the field (Phainon\'s Territory) the Bait, the DEF reduction and E6\'s RES reduction stay, because their text only asks for the Bait. A6 and E1 ("while Ashveil is on the field") stop.',
      'Confirmed by lee 2026-12-23: The 8 Energy comes with every teammate attack on the Bait, also at 0 Charge.',
      'Confirmed by lee 2026-12-23: "Other ally targets" includes memosprites and summons. DoT, Additional DMG and True DMG alone are not an attack on the Bait.',
      'Confirmed by lee 2026-12-23: An attack that defeats the Bait still gives the 8 Energy. The Follow-Up ATK then goes to the new Bait; if no enemy is left there is none (it does not wait for a new enemy), and the Charge is not spent. A hit counts when its target is the Bait at that moment, and one attack counts once, also when it hits the old and the new Bait.',
      'Confirmed by lee 2026-12-23: The Charge is spent when the Follow-Up ATK joins the queue. It hits whoever is the Bait when it plays. If no enemy is left by then it is cancelled and the Charge comes back, no Energy and no Gluttony.',
      'Confirmed by lee 2026-12-23: A joint attack (memomaster + memosprite) is two attacks: 8 Energy twice, but one Follow-Up ATK and one Charge.',
      'Confirmed by lee 2026-12-23: While he is off the field, teammate attacks on the Bait still give him the 8 Energy, and one Follow-Up ATK waits until he is back; Charge is only spent on that one (as for Kafka and Dr. Ratio).',
      'Confirmed by lee 2026-12-23: Skill on the Bait: the extra 100% is Skill DMG inside the same 2 hits (300% split 60/40), not a separate hit. The Toughness stays 20 in total.',
      'Confirmed by lee 2026-12-23: Coup de Main (Cerydra): the free copy of the Skill and the real one both give Gluttony, and each one that hits the Bait gives 1 Skill Point.',
      'Confirmed by lee 2026-12-23: A2: the Gluttony of the Skill and the Ultimate comes before their damage, so the 2 from the Ultimate already count for its own Follow-Up ATK.',
      'Confirmed by lee 2026-12-23: A2: every enemy that falls while his Follow-Up ATK deals damage gives 1 Gluttony, Weakness Break DMG of its hits included. A kill by the Ultimate\'s own 400% gives none.',
      'Confirmed by lee 2026-12-23: Ultimate: the enhanced Follow-Up ATK is an action of its own right after the Ultimate, in front of everything that is already waiting in the queue.',
      'Confirmed by lee 2026-12-23: Ultimate: if its own 400% defeats the last enemy and new ones enter, the enhanced Follow-Up ATK hits the new Bait. If nobody enters, it is lost and he keeps his Gluttony.',
      'Confirmed by lee 2026-12-23: Ultimate: the 3 Charge comes after its 400% and before the enhanced Follow-Up ATK. Charge above 3 is lost.',
      'Confirmed by lee 2026-12-23: Enhanced Follow-Up ATK: the 4 Gluttony are removed before the hits of the extra instance. A4 counts the stacks he still has, so every extra instance has 40% less DMG Boost than the one before.',
      'Confirmed by lee 2026-12-23: Enhanced Follow-Up ATK: it also gives the Talent\'s 2 Gluttony. They come at the very end, after all the extra instances, so they never pay for one.',
      'Confirmed by lee 2026-12-23: Enhanced Follow-Up ATK: every extra instance has 10 hits of 10%, like the normal one. When its target falls, the hits left in that instance are lost and the next instance goes to the new Bait.',
      'Confirmed by lee 2026-12-23: Ultimate: 20 hits of 5% (wiki ability page). The wiki\'s hit table also says 20 hits, but lists 10 x 10%.',
      'Confirmed by lee 2026-12-23: A4 only boosts the Follow-Up ATKs, not the Ultimate\'s own 400%.',
      'Confirmed by lee 2026-12-23: A6 reaches Ashveil himself and memosprites. Follow-Up ATKs get 40% + 80% = 120%.',
      'Confirmed by lee 2026-12-23: E1: 36% replaces the 24%. It is checked before every hit.',
      'Confirmed by lee 2026-12-23: E2: 35% of the consumed stacks is rounded down (16 gives 5, 12 gives 4, 8 gives 2, 4 gives 1). They come back at the end, after the Talent\'s 2.',
      'Confirmed by lee 2026-12-23: E4: the ATK already counts for the Ultimate that gives it. The 3 turns are his own.',
      'Confirmed by lee 2026-12-23: E6: counts every Gluttony he really got, the ones E2 gives back included; what does not fit under the maximum does not count. It boosts all his DMG and stays for the whole battle.',
      'Confirmed by lee 2026-12-23: Technique: the fight always starts on a Dazed enemy (no Toughness reduction, as for Argenti and Mydei). The first Bait is chosen before its damage, so the DEF reduction already counts.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 853.776, atk: 776.16, def: 388.08, spd: 106 },
  ultResource: { key: 'energy', label: 'Energy', cost: 150, max: 150 },

  abilities: {
    basic: {
      name: 'Talons: Inculcate Decorum',
      text: "Deals Lightning DMG equal to 100% of Ashveil's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: table([0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4]) },
    },
    skill: {
      name: 'Flog: Smite Evil',
      text:
        'Makes one enemy the "Bait" and deals Lightning DMG equal to 200% of Ashveil\'s ATK to it. If it already was the "Bait", deals 100% more and recovers 1 Skill Point. ' +
        'While the "Bait" is on the field, all enemies\' DEF is reduced by 40%. With no "Bait" on the field, the enemy with the lowest HP becomes it. Only the latest target is the "Bait".',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: {
        dmg: table([1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.625, 1.75, 1.875, 2, 2.1, 2.2, 2.3, 2.4, 2.5]),
        again: table([0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8125, 0.875, 0.9375, 1, 1.05, 1.1, 1.15, 1.2, 1.25]),
        def: table([0.2, 0.22, 0.24, 0.26, 0.28, 0.3, 0.325, 0.35, 0.375, 0.4, 0.42, 0.44, 0.46, 0.48, 0.5]),
      },
      run(a) {
        if (a.traces.a2) gainGluttony(a, 1);
        const already = baitOf(a) === a.target;
        setBait(a, a.target);
        multiHit(a, a.target, a.param('skill', 'dmg') + (already ? a.param('skill', 'again') : 0), SPLIT.skill, { toughness: 20 });
        if (already) a.api.gainSP(1, a.self);
      },
    },
    ult: {
      name: 'Banquet: Insatiable Appetite',
      text:
        'Makes one enemy the "Bait" and deals Lightning DMG equal to 400% of Ashveil\'s ATK to it, then immediately launches the Talent\'s Follow-Up ATK, enhanced, on the "Bait". Gains 3 Charge. ' +
        'The enhanced Follow-Up ATK uses no Charge. While Ashveil has 4 or more "Gluttony", it consumes 4 for one more instance of Lightning DMG equal to 200% of his ATK, moving on to the new "Bait" when the target falls.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: {
        dmg: table([2, 2.2, 2.4, 2.6, 2.8, 3, 3.25, 3.5, 3.75, 4, 4.2, 4.4, 4.6, 4.8, 5]),
        extra: table([1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.625, 1.75, 1.875, 2, 2.1, 2.2, 2.3, 2.4, 2.5]),
        cost: flat(4),
        charge: flat(3),
      },
      run(a) {
        const { api, self } = a;
        if (a.eidolon >= 4) api.addBuff(self, { id: E4_ATK, name: 'Heed: Swallow Truth Whole', kind: 'buff', duration: 3, modifiers: [{ stat: 'atkPct', value: 0.4 }] }, { source: self });
        if (a.traces.a2) gainGluttony(a, 2);
        setBait(a, a.target);
        multiHit(a, a.target, a.param('ult', 'dmg'), SPLIT.ult, { toughness: 30 });
        changeCharge(a, a.param('ult', 'charge'));
        // "Immediately": in front of everything that is already waiting.
        api.queueFollowUp(self, { label: ENHANCED_FOLLOW_UP, tags: ['followUp'], run: () => followUp(a, true) }, { front: true });
      },
    },
    talent: {
      name: 'Rancor: Enmity Reprisal',
      text:
        'Starts with 2 Charge, max 3. After another ally attacks the "Bait", Ashveil regenerates a fixed 8 Energy, then consumes 1 Charge to launch a Follow-Up ATK on the "Bait" for Lightning DMG equal to 200% of his ATK. ' +
        'Afterwards he gains 2 "Gluttony", max 12.',
      tags: ['followUp'],
      target: 'none',
      energy: 5,
      toughness: { main: 5 },
      params: {
        dmg: table([1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.625, 1.75, 1.875, 2, 2.1, 2.2, 2.3, 2.4, 2.5]),
        energy: flat(8),
        startCharge: flat(2),
        maxCharge: flat(3),
        gain: flat(2),
        maxGluttony: flat(12),
      },
    },
    technique: {
      name: 'Devour: O Loathsome Hand',
      text: "Entering the fight on a Dazed enemy: Lightning DMG equal to 100% of Ashveil's ATK to all enemies and 1 Charge.",
      tags: [],
      target: 'none',
      params: { dmg: flat(1), charge: flat(1) },
    },
  },

  traces: {
    minor: { critDmg: 0.373, lightningDmgBoost: 0.144, atkPct: 0.1 },
    a2: { name: 'Damnation Trail', text: 'Using the Skill / Ultimate gives 1 / 2 "Gluttony". During his Follow-Up ATK, every enemy that falls gives 1.' },
    a4: { name: 'Phantom Limb', text: 'His Follow-Up ATKs deal +80% DMG, and +10% more for every "Gluttony" he has.' },
    a6: { name: 'First Fang', text: "While Ashveil is on the field, all allies' CRIT DMG +40%, and their Follow-Up ATKs' CRIT DMG +80% more." },
  },

  eidolons: {
    1: { name: 'Beware: Venture Not at Full Moon', text: 'While Ashveil is on the field, all enemies take +24% DMG, +36% at 50% HP or lower.' },
    2: { name: 'Knock: Where Snickers Echo', text: 'Max "Gluttony" 18. After each enhanced Follow-Up ATK, 35% of the consumed "Gluttony" comes back.' },
    3: { name: 'Hush: Unsaid Between Friends', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Heed: Swallow Truth Whole', text: 'Using the Ultimate gives ATK +40% for 3 turns.' },
    5: { name: 'Caution: Sleuth Turns Slayer', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'Finale: And Then There Were None', text: 'While the "Bait" is on the field, all enemies\' All-Type RES -20%. For every "Gluttony" gained, his DMG +4%, up to 30 times.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const onField = () => self.alive && !isDeparted(self);

    // Every enemy, also the ones that join later. The numbers are read live, so they follow the Bait and the enemy's HP.
    const field: StatModifier[] = [{ stat: 'defReduction', value: () => (baitOf(ctx) ? ctx.param('skill', 'def') : 0) }];
    if (ctx.eidolon >= 6) field.push({ stat: 'resReduction', value: () => (baitOf(ctx) ? 0.2 : 0) });
    const enter = (e: UnitState): void => {
      api.addBuff(e, { id: BAITED_FIELD, name: 'Flog: Smite Evil', kind: 'debuff', dispellable: false, modifiers: field }, { source: self });
      // E1 is a debuff that cannot be removed, like Cipher's Sleight of Sky with the same wording (lee 2026-12-23).
      if (ctx.eidolon >= 1) {
        api.addBuff(e, {
          id: E1_VULN, name: 'Beware: Venture Not at Full Moon', kind: 'debuff', dispellable: false,
          modifiers: [{ stat: 'vulnerability', value: (q) => (!onField() ? 0 : hpPct(api, q.holder) <= 0.5 ? 0.36 : 0.24) }],
        }, { source: self });
      }
    };

    ctx.on('battleStart', () => {
      for (const e of api.enemies(self)) enter(e);
      ensureBait(ctx);
      setStacks(ctx, CHARGE, 'Charge', ctx.param('talent', 'startCharge'));
      if (!ctx.techniqueUsed) return;
      changeCharge(ctx, ctx.param('technique', 'charge'));
      for (const e of api.enemies(self)) {
        api.dealDamage({
          source: self, target: e, label: 'Ashveil Devour: O Loathsome Hand', slot: 'technique', tags: ['technique'], element: 'lightning', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'),
        });
      }
    });
    ctx.on('unitSpawned', ({ unit }) => {
      if (unit.side === self.side) return;
      enter(unit);
      ensureBait(ctx);
    });
    ctx.on('unitDefeated', ({ unit }) => {
      if (unit.side === self.side) return;
      if (ctx.traces.a2 && self.data[IN_FOLLOW_UP]) gainGluttony(ctx, 1);
      ensureBait(ctx);
    });

    // Talent: another ally (memosprites and summons included) attacked the Bait.
    const hitBait = attacksOnMark(ctx, () => baitOf(ctx));
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.side !== self.side || unit.id === self.id || !self.alive || !hitBait(hits)) return;
      api.gainEnergy(self, ctx.param('talent', 'energy'), { fixed: true });
      // No enemy left: only the Energy. A joint attack is two attacks, but only one Follow-Up ATK may wait per action; the Charge is only
      // spent when it does.
      if (chargeOf(self) > 0 && baitOf(ctx) && api.queueFollowUp(self, { label: FOLLOW_UP, tags: ['followUp'], run: () => followUp(ctx, false) }, { oncePerAction: true })) changeCharge(ctx, -1);
    });

    if (ctx.traces.a4) {
      api.addAura(self, 'ashveil.a4', (u) => u.id === self.id, [{ stat: 'dmgBoost', value: () => 0.8 + 0.1 * gluttonyOf(self), when: { tags: ['followUp'] } }]);
    }
    if (ctx.traces.a6) {
      api.addAura(self, 'ashveil.a6', (u) => u.side === self.side && isTeamUnit(u) && onField(), [
        { stat: 'critDmg', value: 0.4 },
        { stat: 'critDmg', value: 0.8, when: { tags: ['followUp'] } },
      ]);
    }
  },

  policy: ashveilPolicy,
};
