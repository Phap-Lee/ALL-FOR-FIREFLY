/**
 * Cipher — 5★ Nihility, Quantum. Archetype: debuffer who records the team's damage. The enemy with the highest
 * Max HP is her "Patron"; part of all damage dealt to it goes into a tally, and her Ultimate pays the tally out as
 * True DMG. 3.3. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows:
 *  - A damage tally fed by the `damageDealt` event (every kind of damage) that leaves out True DMG and overkill
 *    (`DamageResult.hpLost`, added for her in 3.3).
 *  - One mark that moves between enemies ("Patron"): picked at battle start, when the old one dies, and by her
 *    own Skill / Ultimate.
 *  - True DMG: `tags: ['trueDmg']` + `fixedDamage`.
 *  - A follow-up that reacts to other allies' attacks once per her own turn (`oncePerTurn`).
 *  - Bonuses that follow SPD thresholds (A2): aura values that read `api.total(self, 'spd')` live.
 */
import { flat, table } from '../../core/scaling';
import type { AbilityContext, BuffDef, CharacterKit, DamageResult, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { attacksOnMark } from '../helpers';
import { applyDebuff, autoTargetEnemy, oncePerTurn } from '../runtime';
import { odeScale } from '../odes';

export const PATRON = 'cipher.patron';
export const WEAKENED = 'cipher.weaken';
export const SKILL_ATK = 'cipher.skillAtk';
export const A6_VULN = 'cipher.sleightOfSky';
export const E1_ATK = 'cipher.e1';
export const E2_VULN = 'cipher.e2';
export const FOLLOW_UP = 'Cipher The Hospitable Dolosian';
/** self.data keys. */
const TALLY = 'cipherTally';
/** Her Talent's Follow-up is being dealt (E6: more of it is tallied). */
const IN_FOLLOW_UP = 'cipherFollowUp';

const isPatron = (u: UnitState, cipher: UnitState): boolean => u.buffs.some((b) => b.def.id === PATRON && b.sourceId === cipher.id);
/** DMG tally: the True DMG her next Ultimate has to give. */
export const damageTally = (u: UnitState): number => Number(u.data[TALLY] ?? 0);
/** The living enemy that is the Patron now. */
export const patronOf = (ctx: KitContext): UnitState | undefined => ctx.api.enemies(ctx.self).find((e) => isPatron(e, ctx.self));

/** "The Patron state only takes effect on the most recent target": the mark moves to `target`. */
function setPatron(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  if (!target.alive || isPatron(target, self)) return;
  // Only living enemies lose it: the one that just died keeps the mark, so the killing blow counts as Patron DMG.
  for (const e of api.enemies(self)) if (isPatron(e, self)) api.removeBuff(e, PATRON);
  api.addBuff(target, { id: PATRON, name: 'Patron', kind: 'debuff', dispellable: false }, { source: self });
}

/** No Patron on the field: the enemy with the highest Max HP becomes it (first in line on a tie). */
function ensurePatron(ctx: KitContext): void {
  if (!ctx.self.alive || patronOf(ctx)) return;
  let best: UnitState | undefined;
  for (const e of ctx.api.enemies(ctx.self)) if (!best || ctx.api.maxHp(e) > ctx.api.maxHp(best)) best = e;
  if (best) setPatron(ctx, best);
}

/** A2 tier from her SPD now: 0 below 140, 1 from 140, 2 from 170. */
function speedTier(ctx: KitContext): 0 | 1 | 2 {
  if (!ctx.traces.a2) return 0;
  const spd = ctx.api.total(ctx.self, 'spd') + 1e-9;
  return spd >= 170 ? 2 : spd >= 140 ? 1 : 0;
}

/** Add one damage instance to the tally: 12% on the Patron, 8% on others (A4), never True DMG or overkill. */
function record(ctx: KitContext, result: DamageResult): void {
  const { self } = ctx;
  const { source, target, tags, slot } = result.request;
  if (source.side !== self.side || target.side === self.side || tags.includes('trueDmg')) return;
  let rate = isPatron(target, self) ? ctx.param('talent', 'tally') : ctx.traces.a4 ? 0.08 : 0;
  // E6: 16% more of her Talent's Follow-up ATK.
  if (ctx.eidolon >= 6 && self.data[IN_FOLLOW_UP] && source.id === self.id) rate += 0.16;
  if (rate === 0) return;
  // "The gained tally increases by": A2 (+50% / +100%) and, only on the Technique's own hits, +200%.
  const more = 1 + 0.5 * speedTier(ctx) + (slot === 'technique' && source.id === self.id ? ctx.param('technique', 'tally') : 0);
  // E1: "the tally is 150% of its original value".
  const e1 = ctx.eidolon >= 1 ? 1.5 : 1;
  self.data[TALLY] = damageTally(self) + (result.hpLost ?? result.damage) * rate * more * e1;
}

function trueDamage(ctx: KitContext, target: UnitState, amount: number): void {
  if (!target.alive || amount <= 0) return;
  ctx.api.dealDamage({
    source: ctx.self, target, label: 'Cipher Yours Truly, Kitty Phantom Thief! (True DMG)', slot: 'ult', tags: ['trueDmg'], element: 'quantum', scaling: 'atk',
    multiplier: 0, fixedDamage: amount,
  });
}

function runUlt(a: AbilityContext): void {
  const { api, self, target } = a;
  setPatron(a, target);
  const all = [target, ...api.adjacent(target)];
  a.hit(target, a.param('ult', 'dmg'), { toughness: 10 });
  trueDamage(a, target, a.param('ult', 'tallyMain') * damageTally(self));
  for (const t of all) if (t.alive) a.hit(t, a.param('ult', 'blast'), { toughness: 20 });
  const alive = all.filter((t) => t.alive);
  const share = (a.param('ult', 'tallyAll') * damageTally(self)) / Math.max(1, alive.length);
  for (const t of alive) trueDamage(a, t, share);
  // The tally is cleared; E6 gives 20% of it back.
  self.data[TALLY] = a.eidolon >= 6 ? 0.2 * damageTally(self) : 0;
}

/** Hit splits (nanoka / wiki): the Skill hits 6 times, the Talent's Follow-up ATK 4 times. */
const SKILL_SPLIT = [0.1, 0.1, 0.1, 0.1, 0.1, 0.5];
const FOLLOW_UP_SPLIT = [0.2, 0.1, 0.1, 0.6];

function followUp(ctx: KitContext): void {
  const { api, self } = ctx;
  // No enemy left: cancelled, no Energy and no E1 buff (lee 2026-12-22).
  const target = patronOf(ctx);
  if (!target) return;
  if (ctx.eidolon >= 1) {
    api.addBuff(self, { id: E1_ATK, name: 'Read the Room, Seek the Glee', kind: 'buff', duration: 2, modifiers: [{ stat: 'atkPct', value: 0.8 }] }, { source: self });
  }
  const extraModifiers: StatModifier[] = [];
  if (ctx.traces.a6) extraModifiers.push({ stat: 'critDmg', value: 1 });
  if (ctx.eidolon >= 6) extraModifiers.push({ stat: 'dmgBoost', value: 3.5 });
  self.data[IN_FOLLOW_UP] = true;
  for (const part of FOLLOW_UP_SPLIT) {
    if (!target.alive) break;
    api.dealDamage({
      source: self, target, label: FOLLOW_UP, slot: 'talent', tags: ['followUp'], element: 'quantum', scaling: 'atk',
      multiplier: ctx.param('talent', 'dmg') * part, toughness: 20 * part, extraModifiers: [...extraModifiers],
    });
  }
  self.data[IN_FOLLOW_UP] = false;
  api.gainEnergy(self, 5);
}

/** Skill to keep her ATK buff up or when there are Skill Points to spare; Ultimate as soon as it is ready. */
const cipherPolicy: RotationPolicy = {
  chooseAction(ctx) {
    // Her single-target choices go to the Patron, so the mark (and the 12% tally) stays where it is.
    const target = patronOf(ctx) ?? autoTargetEnemy(ctx);
    const { sp } = ctx.api;
    if (sp > 0 && (!ctx.api.getBuff(ctx.self, SKILL_ATK) || sp >= 4)) return { slot: 'skill', target };
    return { slot: 'basic', target };
  },
  wantsUlt: (ctx) => patronOf(ctx) ?? true,
};

export const cipher: CharacterKit = {
  id: 'cipher',
  name: 'Cipher',
  rarity: 5,
  signatureLightCone: 'lies-dance-on-the-breeze',
  path: 'nihility',
  element: 'quantum',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.3',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1406',
      'https://static.nanoka.cc/hsr/4.7/en/character/1406.json',
      'https://honkai-star-rail.fandom.com/wiki/The_Hospitable_Dolosian',
      'https://honkai-star-rail.fandom.com/wiki/Yours_Truly,_Kitty_Phantom_Thief!',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Toughness (nanoka show_stance_list / 3): Basic ATK 10, Skill 20 + 10 adjacent, Ultimate 10 on the main target then 20 to all its targets, Follow-up ATK 20.',
      'Energy: Basic ATK 20, Skill 30, Ultimate 5, Follow-up ATK 5. Max Energy 130.',
      'The tally never takes True DMG or overflow damage (Talent text). With a single target the Ultimate pays out 100% of the tally on it (25% + 75%).',
      'Patron and Sleight of Sky\'s +40% DMG taken are unremovable debuffs (wiki), so they count as debuffs on the enemy.',
      'Confirmed by lee 2026-12-22: Policy: Skill when her ATK buff is not up or the team has 4 or more Skill Points, else Basic ATK. Everything is aimed at the current Patron. Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-22: Highest Max HP tie for Patron: the first enemy in line. A new Patron is picked right away when the old one dies and when an enemy enters while there is none.',
      'Confirmed by lee 2026-12-22: The tally counts everything all allies (Cipher and memosprites included) deal: hits, DoT, Break DMG, Super Break, Additional DMG. Only True DMG and overkill are left out. The blow that kills the Patron still counts at 12%.',
      'Confirmed by lee 2026-12-22: Tally formula: HP lost x 12% (8% on non-Patrons) x (1 + A2 50%/100% + Technique 200%) x 1.5 with E1. The A2 and Technique bonuses add up; E1 multiplies. The Technique\'s +200% is for its own battle-start hits only.',
      'Confirmed by lee 2026-12-22: The Ultimate reads the tally at the moment of each True DMG: its own 120% hit is already in the 25% part, and its 40% hits are in the 75% part.',
      'Confirmed by lee 2026-12-22: The 75% part is split evenly among the targets still alive at that moment. If the main target dies to the first hit, its 25% part is lost.',
      'Confirmed by lee 2026-12-22: Follow-up ATK: triggers after any attack by another ally unit (memosprites and summons included) that hit the Patron; DoT, Additional DMG and True DMG alone do not trigger it.',
      'Confirmed by lee 2026-12-23 (replaces the rule of 2026-12-22): an attack that defeats the Patron triggers the Follow-up too, and it goes to the new Patron, as for Ashveil\'s Bait. If no enemy is left there is none, and it is not used up.',
      'Confirmed by lee 2026-12-22: The Follow-up joins the normal action queue and hits whoever is the Patron when it plays. If no enemy is left by then it is cancelled: no Energy and no E1 ATK.',
      'Confirmed by lee 2026-12-22: Hit splits 10/10/10/10/10/50% (Skill, on the main and adjacent targets alike) and 20/10/10/60% (Follow-up); Toughness is split the same way.',
      'Confirmed by lee 2026-12-22: The Skill inflicts Weaken and gives the +30% ATK before its damage. The +30% ATK lasts 2 of her turns.',
      'Confirmed by lee 2026-12-22: A2 reads her live SPD at every hit, so SPD buffs in battle can reach the 140 / 170 tiers.',
      'Confirmed by lee 2026-12-22: E1: the +80% ATK is given before the Follow-up\'s own damage; it lasts 2 of her turns.',
      'Confirmed by lee 2026-12-22: E2: rolled on every hit of her Basic ATK, Skill, Ultimate and Follow-up, after that hit\'s damage; so later hits of the same attack already get it; one +30% debuff (2 enemy turns) that refreshes, no stacking.',
      'Confirmed by lee 2026-12-22: E4: once after every attack that hit the living Patron, Cipher\'s own attacks included; it is logged as Cipher\'s damage. If the attack defeated the Patron, the new one only takes it when it was also hit after it became the Patron (lee 2026-12-23).',
      'Confirmed by lee 2026-12-22: E6: the extra 16% is added to the 12% (28% in total) before the A2 / E1 bonuses, only for her Talent\'s Follow-up ATK, never for teammates or her Basic ATK, Skill and Ultimate. The 20% returned is 20% of the tally that was cleared.',
      'Confirmed by lee 2026-12-22: Technique on: her attack hits every enemy at battle start for 100% ATK, after the Patron is chosen (12% tally on it, 8% on the others with A4). It reduces no Toughness.',
      'Confirmed by lee 2026-12-22: E6: "DMG dealt by this attack" is taken as the Follow-up\'s own hits and the Weakness Break they cause (28%). The E4 Additional DMG that comes after it is tallied at the normal 12%.',
      'Ode to Trickery (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 931.392, atk: 640.332, def: 509.355, spd: 106 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },

  abilities: {
    basic: {
      name: 'Oops, a Missed Catch',
      text: "Deals Quantum DMG equal to 100% of Cipher's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: table([0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4]) },
    },
    skill: {
      name: 'Hey, Jackpot for the Taking',
      text:
        "120% base chance to Weaken one enemy and its adjacent targets (DMG dealt -10%) and Cipher's ATK +30%, both for 2 turns. Deals Quantum DMG equal to 200% of her ATK to the enemy and 100% to adjacent targets.",
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: {
        dmg: table([1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.625, 1.75, 1.875, 2, 2.1, 2.2, 2.3, 2.4, 2.5]),
        adj: table([0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8125, 0.875, 0.9375, 1, 1.05, 1.1, 1.15, 1.2, 1.25]),
        weaken: flat(0.1),
        turns: flat(2),
        atk: flat(0.3),
        chance: flat(1.2),
      },
      run(a) {
        setPatron(a, a.target);
        const adj = a.api.adjacent(a.target);
        const turns = a.param('skill', 'turns');
        const weaken: BuffDef = {
          id: WEAKENED, name: 'Weakened (Cipher)', kind: 'debuff', duration: turns, flags: ['weaken'], modifiers: [{ stat: 'weaken', value: a.param('skill', 'weaken') }],
        };
        for (const t of [a.target, ...adj]) applyDebuff(a, t, weaken, a.param('skill', 'chance'));
        a.api.addBuff(a.self, { id: SKILL_ATK, name: 'Hey, Jackpot for the Taking', kind: 'buff', duration: turns, modifiers: [{ stat: 'atkPct', value: a.param('skill', 'atk') }] }, { source: a.self });
        for (const part of SKILL_SPLIT) {
          if (a.target.alive) a.hit(a.target, a.param('skill', 'dmg') * part, { toughness: 20 * part });
          for (const t of adj) if (t.alive) a.hit(t, a.param('skill', 'adj') * part, { toughness: 10 * part });
        }
      },
    },
    ult: {
      name: 'Yours Truly, Kitty Phantom Thief!',
      text:
        "Deals Quantum DMG equal to 120% of Cipher's ATK to one enemy, then True DMG equal to 25% of the tally to it. Then deals Quantum DMG equal to 40% of her ATK to it and its adjacent targets, " +
        'and True DMG equal to 75% of the tally, split evenly among them. Clears the tally.',
      tags: ['ult'],
      target: 'blast',
      energy: 5,
      toughness: { main: 30, adjacent: 20 },
      params: {
        dmg: table([0.6, 0.66, 0.72, 0.78, 0.84, 0.9, 0.975, 1.05, 1.125, 1.2, 1.26, 1.32, 1.38, 1.44, 1.5]),
        blast: table([0.2, 0.22, 0.24, 0.26, 0.28, 0.3, 0.325, 0.35, 0.375, 0.4, 0.42, 0.44, 0.46, 0.48, 0.5]),
        tallyMain: flat(0.25),
        tallyAll: flat(0.75),
      },
      run: runUlt,
    },
    talent: {
      name: 'The Hospitable Dolosian',
      text:
        'With no "Patron" on the field, the enemy with the highest Max HP becomes the Patron. Her Skill and Ultimate make their main target the Patron (only the latest one). After another ally attacks the Patron, ' +
        "Cipher launches a Follow-Up ATK on it for 150% of her ATK, once per turn (resets at her turn start). Records 12% of the non-True DMG allies deal to the Patron; the Ultimate clears this tally.",
      tags: ['followUp'],
      target: 'none',
      params: {
        dmg: table([0.75, 0.825, 0.9, 0.975, 1.05, 1.125, 1.21875, 1.3125, 1.40625, 1.5, 1.575, 1.65, 1.725, 1.8, 1.875]),
        tally: flat(0.12),
      },
    },
    technique: {
      name: 'Puss in Boots',
      text: "At the start of the next battle, deals Quantum DMG equal to 100% of Cipher's ATK to all enemies. The tally gained from this DMG is increased by 200%.",
      tags: [],
      target: 'none',
      params: { dmg: flat(1), tally: flat(2) },
    },
  },

  traces: {
    minor: { spdFlat: 14, quantumDmgBoost: 0.144, effectHitRate: 0.1 },
    a2: { name: 'Empyrean Strides', text: "When Cipher's SPD is 140 / 170 or higher, CRIT Rate +25% / +50% and the gained tally +50% / +100%." },
    a4: { name: '300 Rogues', text: 'Also records 8% of the non-True DMG allies deal to enemies other than the Patron.' },
    a6: { name: 'Sleight of Sky', text: "The Talent's Follow-Up ATK deals +100% CRIT DMG. While Cipher is on the field, all enemies take +40% DMG." },
  },

  eidolons: {
    1: { name: 'Read the Room, Seek the Glee', text: "The tally is 150% of its original value. The Talent's Follow-Up ATK gives Cipher ATK +80% for 2 turns." },
    2: { name: 'In the Fray, Nab On a Spree', text: 'When Cipher hits an enemy, 120% base chance to make it take +30% DMG for 2 turns.' },
    3: { name: 'From Thin Air, Hard to Foresee', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'The Jig Is Up, Quick to Flee', text: "After an ally attacks the Patron, Cipher deals Quantum Additional DMG equal to 50% of her ATK to it." },
    5: { name: 'Safe in Numbers, Light as a Bee', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: "The Thief's Game, Unsung and Free", text: "The Talent's Follow-Up ATK deals +350% DMG and records 16% more of its DMG. 20% of the tally the Ultimate clears is returned." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.data[TALLY] = 0;
    const canFollowUp = oncePerTurn(ctx, 'cipher.followUp');

    ctx.on('damageDealt', ({ result }) => record(ctx, result));

    // Ode to Trickery (Cyrene, 3.7): cannot be removed, so auras instead of debuffs.
    api.addAura(self, 'cipher.ode.dmg', (u) => u.id === self.id && odeScale(ctx) > 0, [{ stat: 'dmgBoost', value: () => 0.36 * odeScale(ctx) }]);
    api.addAura(self, 'cipher.ode.def', (u) => u.side !== self.side && odeScale(ctx) > 0, [{ stat: 'defReduction', value: (q) => (isPatron(q.holder, self) ? 0.2 : 0.12) * odeScale(ctx) }]);

    // Sleight of Sky: every enemy, also ones that join later, takes +40% DMG for the whole fight.
    const mark = (e: UnitState): void => {
      if (ctx.traces.a6) api.addBuff(e, { id: A6_VULN, name: 'Sleight of Sky', kind: 'debuff', dispellable: false, modifiers: [{ stat: 'vulnerability', value: 0.4 }] }, { source: self });
    };
    ctx.on('unitSpawned', ({ unit }) => {
      if (unit.side === self.side) return;
      mark(unit);
      ensurePatron(ctx);
    });
    ctx.on('unitDefeated', ({ unit }) => {
      if (unit.side !== self.side) ensurePatron(ctx);
    });

    const hitPatron = attacksOnMark(ctx, () => patronOf(ctx));
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.side !== self.side || !self.alive || !hitPatron(hits)) return;
      const patron = patronOf(ctx);
      // E4 hits the Patron that was attacked. If the attack defeated it, the new Patron only takes it when it was hit as the Patron too.
      if (ctx.eidolon >= 4 && patron && hitPatron(hits, patron)) {
        api.dealDamage({
          source: self, target: patron, label: 'Cipher The Jig Is Up, Quick to Flee', tags: ['additional'], element: 'quantum', scaling: 'atk', multiplier: 0.5, ownRecord: true,
        });
      }
      // The Follow-up goes to whoever is the Patron now. No enemy left: it is not used up.
      if (unit.id !== self.id && patronOf(ctx) && canFollowUp()) {
        api.queueFollowUp(self, { label: FOLLOW_UP, tags: ['followUp'], run: () => followUp(ctx) });
      }
    });

    if (ctx.traces.a2) api.addAura(self, 'cipher.a2', (u) => u.id === self.id, [{ stat: 'critRate', value: () => 0.25 * speedTier(ctx) }]);

    if (ctx.eidolon >= 2) {
      ctx.on('afterHit', ({ result }) => {
        const { source, target, tags } = result.request;
        if (source.id !== self.id || target.side === self.side || !target.alive || tags.some((t) => t !== 'basic' && t !== 'skill' && t !== 'ult' && t !== 'followUp')) return;
        applyDebuff(ctx, target, { id: E2_VULN, name: 'In the Fray, Nab On a Spree', kind: 'debuff', duration: 2, modifiers: [{ stat: 'vulnerability', value: 0.3 }] }, 1.2);
      });
    }

    ctx.on('battleStart', () => {
      for (const e of api.enemies(self)) mark(e);
      ensurePatron(ctx);
      if (!ctx.techniqueUsed) return;
      for (const e of api.enemies(self)) {
        api.dealDamage({
          source: self, target: e, label: 'Cipher Puss in Boots', slot: 'technique', tags: ['technique'], element: 'quantum', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: 0,
        });
      }
    });
  },

  policy: cipherPolicy,
};
