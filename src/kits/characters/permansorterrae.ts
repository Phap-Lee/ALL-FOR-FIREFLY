/**
 * Dan Heng • Permansor Terrae — 5★ Preservation, Physical. Archetype: stacking team Shields plus a "Souldragon" that belongs to
 * one ally, the Bondmate, and lets that ally deal extra DMG. 3.6. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (3.6 engine addition):
 *  - `SummonDef.actor`: a summon that belongs to a teammate (the Bondmate "has a summon", for Sunday, The Wondrous
 *    BananAmusement Park or Though Worlds Apart) while its action, Shields and Follow-Up ATK are Dan Heng's.
 * And, with tools that were already there:
 *  - A stacking Shield with a cap (as Aventurine's Fortified Wager).
 *  - Additional DMG that an ally deals because of his ability (`source` = the Bondmate, their Type, `ownRecord`).
 *  - An ATK bonus that follows his live ATK, with a guard for the case that he is his own Bondmate (as Cerydra).
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { isDeparted } from '../../core/types';
import { canBeSelected, attackerOf, biggestShield, isTeamUnit } from '../helpers';
import { onDemiurgeSkill, onOde } from '../odes';
import { autoTargetEnemy } from '../runtime';

const NAME = 'Dan Heng • Permansor Terrae';
/** Buff ids */
export const BONDMATE = 'permansorterrae.bondmate';
export const SHIELD = 'permansorterrae.shield';
/** Ode to Earth (Cyrene, 3.7): stacks = Souldragon attacks left that also use the Bondmate's Shield. */
export const ODE_TO_EARTH = 'permansorterrae.odeToEarth';
/** Summon id */
export const SOULDRAGON = 'permansorterrae.souldragon';
/** self.data keys */
const BONDMATE_ID = 'permansorBondmate';
const DRAGON_ID = 'permansorSouldragon';
const ENHANCED = 'permansorEnhanced';
/** Ode to Earth was used on him: the next Souldragon action is enhanced for free, with a 50% bigger Shield. */
const ODE_ACTION = 'permansorOdeAction';

/** Shield tables shared by the Skill and the Ultimate; the Talent has half of each. */
const SHIELD_ATK = [0.14, 0.1475, 0.155, 0.1625, 0.17, 0.176, 0.182, 0.188, 0.194, 0.2, 0.206, 0.212, 0.218, 0.224, 0.23];
const SHIELD_FLAT = [100, 160, 205, 250, 280, 310, 332.5, 355, 377.5, 400, 422.5, 445, 467.5, 490, 512.5];
const half = (values: number[]) => values.map((v) => v / 2);

export function bondmateOf(ctx: Pick<KitContext, 'api' | 'self'>): UnitState | undefined {
  const u = ctx.api.unit(String(ctx.self.data[BONDMATE_ID] ?? ''));
  return u?.alive ? u : undefined;
}
export function souldragonOf(ctx: Pick<KitContext, 'api' | 'self'>): UnitState | undefined {
  const u = ctx.api.unit(String(ctx.self.data[DRAGON_ID] ?? ''));
  return u?.alive ? u : undefined;
}
/** Enhanced Souldragon actions left. */
export const enhancedActions = (self: UnitState): number => Number(self.data[ENHANCED] ?? 0);

// ───────────── Shields ─────────────

const SHIELD_DEF: BuffDef = { id: SHIELD, name: 'Terra Omnibus', kind: 'buff', duration: 3, flags: ['shield', 'stackingShield'] };
export const shieldOf = (u: UnitState): number => u.buffs.find((b) => b.def.id === SHIELD)?.data.shield ?? 0;
const team = (ctx: KitContext) => ctx.api.allies(ctx.self).filter((u) => isTeamUnit(u) && !isDeparted(u));

/** pct x his ATK + flat, times (1 + his Shield bonus). */
function shieldValue(ctx: KitContext, pct: number, flatAmount: number): number {
  return (pct * ctx.api.total(ctx.self, 'atk') + flatAmount) * (1 + ctx.api.getStat(ctx.self, 'shieldBoost'));
}
export const skillShield = (ctx: KitContext): number => shieldValue(ctx, ctx.param('skill', 'atk'), ctx.param('skill', 'flat'));

/** Adds to his old Shield, up to 300% of the Skill's current Shield; duration back to 3 turns. */
function giveShield(ctx: KitContext, u: UnitState, amount: number): void {
  const old = shieldOf(u);
  const shield = Math.max(old, Math.min(ctx.param('skill', 'cap') * skillShield(ctx), old + amount));
  ctx.api.addBuff(u, SHIELD_DEF, { source: ctx.self, duration: ctx.param('skill', 'turns'), data: { shield } });
}

// ───────────── Bondmate and Souldragon ─────────────

/** 15% of his ATK, read without the part this bonus gives him when he is his own Bondmate. */
function atkShare(ctx: KitContext): () => number {
  let reading = false;
  return () => {
    if (reading) return 0;
    reading = true;
    try {
      return 0.15 * ctx.api.total(ctx.self, 'atk');
    } finally {
      reading = false;
    }
  };
}

/** Make `target` the Bondmate and summon their Souldragon. Nothing changes when they already are. */
function setBondmate(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  const old = bondmateOf(ctx);
  if (old === target) return;
  if (old) api.removeBuff(old, BONDMATE);
  const oldDragon = souldragonOf(ctx);
  if (oldDragon) api.removeSummon(oldDragon);
  self.data[BONDMATE_ID] = target.id;
  const modifiers: StatModifier[] = [
    ...(ctx.traces.a2 ? [{ stat: 'atkFlat' as const, value: atkShare(ctx), conversion: true }] : []),
    ...(ctx.eidolon >= 4 ? [{ stat: 'dmgReduction' as const, value: 0.2 }] : []),
    ...(ctx.eidolon >= 6 ? [{ stat: 'defIgnore' as const, value: 0.12 }] : []),
  ];
  api.addBuff(target, { id: BONDMATE, name: 'Bondmate', kind: 'buff', dispellable: false, modifiers }, { source: self });
  const dragon = api.addSummon(target, {
    id: SOULDRAGON,
    name: 'Souldragon',
    spd: ctx.param('talent', 'spd'),
    label: `${NAME} Souldragon`,
    tags: ['followUp'],
    slot: 'talent',
    actor: self,
    isAttack: () => enhancedActions(self) > 0 || !!self.data[ODE_ACTION],
    onTurn: () => souldragonTurn(ctx),
  });
  self.data[DRAGON_ID] = dragon.id;
}

/** Additional DMG of the Bondmate: their stats and their Type, shown as their own damage. */
function bondmateHit(ctx: KitContext, target: UnitState, multiplier: number, label: string, slot: 'talent' | 'ult', finalMultiplier = 1): void {
  const bondmate = bondmateOf(ctx);
  if (!bondmate || !target.alive) return;
  ctx.api.dealDamage({
    source: bondmate, target, label: `${NAME} ${label}`, slot, tags: ['additional'], element: bondmate.element ?? 'physical', scaling: 'atk', multiplier, finalMultiplier, ownRecord: true,
  });
}

function souldragonTurn(ctx: KitContext): void {
  const { api, self } = ctx;
  const free = !!self.data[ODE_ACTION];
  self.data[ODE_ACTION] = false;
  const enhanced = free || enhancedActions(self) > 0;
  // E2: the enhanced Souldragon's Shields and the Bondmate's Additional DMG are 200% of the original.
  const twice = enhanced && ctx.eidolon >= 2 ? 2 : 1;
  const shieldTimes = twice * (free ? 1.5 : 1);
  for (const u of team(ctx)) {
    api.dispel(u, 'debuff', ctx.param('talent', 'dispel'));
    giveShield(ctx, u, shieldTimes * shieldValue(ctx, ctx.param('talent', 'atk'), ctx.param('talent', 'flat')));
  }
  if (ctx.traces.a6) {
    const lowest = team(ctx).filter(canBeSelected).reduce<UnitState | undefined>((low, u) => (!low || biggestShield(u) < biggestShield(low) ? u : low), undefined);
    if (lowest) giveShield(ctx, lowest, shieldTimes * shieldValue(ctx, 0.05, 100));
  }
  if (!enhanced) return;
  if (!free) self.data[ENHANCED] = enhancedActions(self) - 1;
  const foes = api.enemies(self);
  for (let i = 0; i < 4; i++) {
    for (const target of foes) {
      if (!target.alive) continue;
      api.dealDamage({
        source: self, target, label: `${NAME} Souldragon`, slot: 'talent', tags: ['followUp'], element: 'physical', scaling: 'atk', multiplier: ctx.param('ult', 'dragon') / 4, toughness: 5,
      });
    }
  }
  for (const target of foes) bondmateHit(ctx, target, ctx.param('ult', 'bondmate'), 'Souldragon (Bondmate)', 'talent', twice);
  if (ctx.traces.a6) {
    const biggest = api.enemies(self).reduce<UnitState | undefined>((top, e) => (!top || e.hp > top.hp ? e : top), undefined);
    if (biggest) bondmateHit(ctx, biggest, 0.4, 'Sublimity (Bondmate)', 'talent', twice);
  }
  odeHit(ctx, foes);
}

/** Ode to Earth: this attack also deals 80% of the Bondmate's Shield as their Additional DMG to every enemy it hit. */
function odeHit(ctx: KitContext, foes: UnitState[]): void {
  const { api, self } = ctx;
  const ode = api.getBuff(self, ODE_TO_EARTH);
  const bondmate = bondmateOf(ctx);
  if (!ode || !bondmate) return;
  const shield = biggestShield(bondmate);
  for (const target of foes) {
    if (!target.alive || shield <= 0) continue;
    api.dealDamage({
      source: bondmate, target, label: `${NAME} Ode to Earth (Bondmate)`, slot: 'talent', tags: ['additional'], element: bondmate.element ?? 'physical', scaling: 'atk', multiplier: 0,
      flat: (ode.data.share ?? 0) * shield, ownRecord: true,
    });
  }
  if (ode.stacks <= 1) api.removeBuff(self, ODE_TO_EARTH);
  else ode.stacks -= 1;
}

// ───────────── Auto-play ─────────────

/**
 * The ally he backs: the one in data.skillTargetId (picked in the team planner), else the Bondmate he has, else the other
 * character with the highest ATK, else himself.
 */
function supportTarget(ctx: KitContext): UnitState {
  const { api, self } = ctx;
  const others = api.allies(self).filter((u) => u.id !== self.id && u.kind === 'character');
  const preferred = self.data.skillTargetId as string | undefined;
  return (
    others.find((u) => u.id === preferred) ??
    others.find((u) => u === bondmateOf(ctx)) ??
    others.reduce<UnitState | undefined>((best, u) => (!best || api.total(u, 'atk') > api.total(best, 'atk') ? u : best), undefined) ??
    self
  );
}

const permansorPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const bondmate = bondmateOf(ctx);
    const target = supportTarget(ctx);
    // A Bondmate who is off the field (Moze) comes back: keep them.
    const away = !!bondmate && isDeparted(bondmate);
    const shieldsLow = team(ctx).some((u) => u.kind === 'character' && shieldOf(u) < skillShield(ctx));
    if (ctx.api.sp > 0 && !away && (bondmate !== target || shieldsLow)) return { slot: 'skill', target };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  // Without a Souldragon there is nothing to enhance.
  wantsUlt: (ctx) => !!souldragonOf(ctx),
};

export const permansorTerrae: CharacterKit = {
  id: 'permansorterrae',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'though-worlds-apart',
  path: 'preservation',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.6',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1414',
      'https://static.nanoka.cc/hsr/4.7/en/character/1414.json',
      "https://honkai-star-rail.fandom.com/wiki/A_Dragon's_Zenith_Knows_No_Rue",
      'https://www.icy-veins.com/honkai-star-rail/dan-heng-permansor-terrae-profile',
      'https://www.prydwen.gg/star-rail/characters/dan-heng-permansor-terrae',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Energy (nanoka sp_base): Basic 20, Skill 30, Ultimate 5. Toughness (nanoka show_stance_list / 3): Basic 10, Ultimate 20 to all, enhanced Souldragon 20 to all.',
      'The Souldragon is the BONDMATE\'s summon (nanoka: "summons Souldragon for them"; guides: it switches on The Wondrous BananAmusement Park for the Bondmate, and it stays in Phainon\'s Territory). Its Shields, its Follow-Up ATK and its Energy rules are Dan Heng\'s.',
      'Using the Ultimate again while the Souldragon is still enhanced adds 2 more enhanced actions (wiki).',
      'The Technique\'s Daze (enemies outside combat) does nothing here, and allies are never knocked down, so the Souldragon never disappears.',
      'Confirmed by lee 2026-12-22: Policy, Skill: with a Skill Point, he uses it when his ally is not the Bondmate yet, or when a character has less than one Skill\'s worth of his Shield left (Aventurine\'s rule). Else Basic ATK.',
      'Confirmed by lee 2026-12-22: Policy, Ultimate: as soon as it is ready, once a Souldragon is on the field.',
      'Confirmed by lee 2026-12-22: Policy, target: the ally picked in the team planner; without a pick, the teammate with the highest ATK at his first Skill, and he then stays with that ally. If that ally is off the field (Moze), he uses Basic ATK until they are back. Alone, he is his own Bondmate.',
      'Confirmed by lee 2026-12-22: Dan Heng has a lot of ATK, so without a pick the other supports (Cerydra, Sunday, Bronya, ...) often aim their "highest ATK" automatic pick at him, and his own can land on Cerydra. Their rule stays as it is; pick the buff targets in the team planner.',
      'Confirmed by lee 2026-12-22: Technique on: when the battle starts he uses his Skill once on the ally of the policy, not on the character who leads the team. It gives the normal 30 Energy, as with Cerydra.',
      'Confirmed by lee 2026-12-22: A new Bondmate gets a new Souldragon with a full turn still to wait; the enhanced actions that were left carry over. Using the Skill on the same Bondmate again does not touch the Souldragon.',
      'Confirmed by lee 2026-12-22: All his Shields (Skill, Ultimate, Souldragon, A6) are one Shield per ally: a new one adds to it, up to 300% of what his Skill would give right now, and resets the duration to 3 turns. Memosprites get it too.',
      'Confirmed by lee 2026-12-22: Souldragon\'s turn order: dispel 1 debuff and Shield for every ally, then the A6 Shield, then (enhanced) the Follow-Up ATK, then the Bondmate\'s Additional DMG, then the A6 Additional DMG.',
      'Confirmed by lee 2026-12-22: The ally with the lowest Shield (A6): each ally counts with their biggest Shield, whoever gave it, because Shields do not add up (the same for Aventurine\'s A6), checked after the normal Souldragon Shield. It can be a memosprite.',
      'Confirmed by lee 2026-12-22: The enhanced Souldragon\'s attack is a Follow-Up ATK of Dan Heng (it triggers "after an ally\'s Follow-Up ATK" effects) and gives no Energy by itself. The normal Souldragon turn is not an attack. The 4 hits are 25% each.',
      'Confirmed by lee 2026-12-22: The Bondmate\'s Additional DMG uses the Bondmate\'s own ATK, CRIT, DMG bonuses and Type, can CRIT, counts as the Bondmate\'s damage in the results, and is 1 instance per enemy.',
      'Confirmed by lee 2026-12-22: A2: the Bondmate\'s ATK bonus follows 15% of his current ATK all the time (buffs on him included), as a converted bonus like Robin\'s Concerto. It is for the character only, not for their memosprite.',
      'Confirmed by lee 2026-12-22: A4: every attack of the Bondmate counts, follow-ups, Ultimates and extra turns included, but not attacks of their memosprite. 6 Energy and 15% once per attack. The Energy is boosted by his Energy Regeneration Rate, and he also gets it while he is off the field (Phainon\'s Territory).',
      'Confirmed by lee 2026-12-22: A6: the enemy with the highest HP is read from the HP number, not the HP %.',
      'Confirmed by lee 2026-12-22: In Phainon\'s Territory the Souldragon keeps acting when Phainon is the Bondmate, and its Shield only reaches Phainon. With another Bondmate it waits with them.',
      'Confirmed by lee 2026-12-22: E1: the RES PEN and the Skill Point come before the Ultimate\'s damage. The 3 turns count on the Bondmate\'s own turns.',
      'Confirmed by lee 2026-12-22: E2: "200% of the original" covers the A6 Shield and the A6 Additional DMG too. It does not cover the E6 hit of the Ultimate, and the Shield cap of 300% stays.',
      'Confirmed by lee 2026-12-22: E2: the Ultimate gives 4 enhanced actions in total, and the 100% advance comes at the end of the Ultimate.',
      'Confirmed by lee 2026-12-22: E6: the 20% extra DMG taken is off while the Bondmate is off the field. The 12% DEF ignore is for everything the Bondmate deals. The 330% hit comes right after the Ultimate\'s own damage.',
      'Confirmed by lee 2026-12-22: Basic ATK and Ultimate are one hit each (placeholder: nanoka lists no hit split).',
      'Ode to Earth (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
    guesses: [],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1047.816, atk: 582.12, def: 776.16, spd: 97 },
  ultResource: { key: 'energy', label: 'Energy', cost: 135, max: 135 },
  buffTarget: { uses: 'Skill', auto: 'highest ATK' },

  abilities: {
    basic: {
      name: 'Aegis Vitae',
      text: "Deals Physical DMG equal to 100% of Dan Heng • Permansor Terrae's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
    },
    skill: {
      name: 'Terra Omnibus',
      text:
        'Designates one ally character as the "Bondmate" and gives all allies a Shield equal to 20% of his ATK + 400 for 3 turns. His Shields stack, up to 300% of the Skill\'s current Shield. Only the most recent target is the "Bondmate".',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: { atk: table(SHIELD_ATK), flat: table(SHIELD_FLAT), turns: flat(3), cap: flat(3) },
      run(a) {
        setBondmate(a, a.target);
        for (const u of team(a)) giveShield(a, u, skillShield(a));
      },
    },
    ult: {
      name: "A Dragon's Zenith Knows No Rue",
      text:
        'Deals Physical DMG equal to 300% of his ATK to all enemies and gives all allies a Shield equal to 20% of his ATK + 400 for 3 turns (it stacks). The Souldragon\'s next 2 actions are enhanced: it launches a Follow-Up ATK, dealing ' +
        "Physical DMG equal to 80% of his ATK to all enemies, plus Additional DMG of the Bondmate's Type equal to 80% of the Bondmate's ATK.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(3), atk: table(SHIELD_ATK), flat: table(SHIELD_FLAT), actions: flat(2), dragon: skill(0.8), bondmate: skill(0.8) },
      run(a) {
        const { api, self } = a;
        const bondmate = bondmateOf(a);
        if (a.eidolon >= 1) {
          api.gainSP(1, self);
          if (bondmate) api.addBuff(bondmate, { id: 'permansorterrae.e1', name: 'Shed Scales of Old', kind: 'buff', duration: 3, modifiers: [{ stat: 'resPen', value: 0.18 }] }, { source: self });
        }
        for (const t of api.enemies(self)) a.hit(t, a.param('ult', 'dmg'), { toughness: 20 });
        if (a.eidolon >= 6) for (const t of api.enemies(self)) bondmateHit(a, t, 3.3, 'One Dream to Enfold All Wilds (Bondmate)', 'ult');
        const amount = shieldValue(a, a.param('ult', 'atk'), a.param('ult', 'flat'));
        for (const u of team(a)) giveShield(a, u, amount);
        const dragon = souldragonOf(a);
        if (!dragon) return;
        self.data[ENHANCED] = enhancedActions(self) + a.param('ult', 'actions') + (a.eidolon >= 2 ? 2 : 0);
        if (a.eidolon >= 2) api.advanceAction(dragon, 1, self);
      },
    },
    talent: {
      name: 'Of Virtue, Forms Unfold',
      text:
        'When an ally character becomes the "Bondmate", summons "Souldragon" (SPD 165) for them. On its action it dispels 1 debuff from all allies and gives them a Shield equal to 10% of his ATK + 200 for 3 turns, stacking with his other Shields up to the same limit.',
      tags: [],
      target: 'none',
      toughness: { main: 20, all: 20 },
      params: { atk: table(half(SHIELD_ATK)), flat: table(half(SHIELD_FLAT)), spd: flat(165), dispel: flat(1) },
    },
    technique: {
      name: 'Earthrend',
      text: 'At the start of the next battle, automatically uses the Skill once on the character with "Bondmate" without consuming Skill Points.',
      tags: [],
      target: 'singleAlly',
      params: {},
    },
  },

  traces: {
    minor: { atkPct: 0.28, defPct: 0.225, spdFlat: 5 },
    a2: { name: 'Empyreanity', text: "The Bondmate's ATK increases by 15% of Dan Heng • Permansor Terrae's ATK." },
    a4: { name: 'Sylvanity', text: 'When combat starts, he advances action by 40%. When the Bondmate attacks, he regenerates 6 Energy and the Souldragon advances action by 15%.' },
    a6: {
      name: 'Sublimity',
      text:
        "On its action, the Souldragon also gives the ally with the lowest Shield a Shield equal to 5% of his ATK + 100. While enhanced, 1 more instance of the Bondmate's Additional DMG equal to 40% of the Bondmate's ATK hits the enemy with the highest HP.",
    },
  },

  eidolons: {
    1: { name: 'Shed Scales of Old', text: 'The Ultimate recovers 1 Skill Point and gives the Bondmate All-Type RES PEN +18% for 3 turns.' },
    2: {
      name: 'Watch Trails to Blaze',
      text: "The Ultimate enhances 2 more Souldragon actions and advances the Souldragon by 100%. When the enhanced Souldragon acts, the Bondmate's Additional DMG and the Shields are 200% of the original.",
    },
    3: { name: 'Bear Weight of Worlds', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'By Oath, This Vessel Is I', text: 'The Bondmate takes 20% less DMG.' },
    5: { name: 'The Path of Permanence Sweeps Far', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: {
      name: 'One Dream to Enfold All Wilds',
      text: "While the Bondmate is on the field, all enemies take 20% more DMG. The Bondmate's DMG ignores 12% of DEF. The Ultimate makes the Bondmate deal Additional DMG of their Type equal to 330% of their ATK to all enemies.",
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.data[ENHANCED] = 0;

    // Ode to Earth (Cyrene, 3.7).
    onDemiurgeSkill(ctx, ({ scale }) => {
      api.removeBuff(self, ODE_TO_EARTH);
      api.addBuff(self, { id: ODE_TO_EARTH, name: 'Ode to Earth', kind: 'buff', dispellable: false, maxStacks: 3 }, { source: self, stacks: 3, data: { share: 0.8 * scale, dmg: 0.24 * scale } });
    });
    onOde(ctx, () => {
      const dragon = souldragonOf(ctx);
      if (!dragon) return;
      self.data[ODE_ACTION] = true;
      api.advanceAction(dragon, 1, self);
    });
    api.addAura(self, 'permansorterrae.ode', (u) => u === bondmateOf(ctx) && !!api.getBuff(self, ODE_TO_EARTH), [{ stat: 'dmgBoost', value: () => api.getBuff(self, ODE_TO_EARTH)?.data.dmg ?? 0 }]);

    if (ctx.eidolon >= 6) {
      const onField = () => {
        const b = bondmateOf(ctx);
        return !!b && !isDeparted(b);
      };
      api.addAura(self, 'permansorterrae.e6', (u) => u.side !== self.side && onField(), [{ stat: 'vulnerability', value: 0.2 }]);
    }

    if (ctx.traces.a4) {
      ctx.on('battleStart', () => api.advanceAction(self, 0.4, self));
      ctx.on('afterAttack', ({ unit, hits }) => {
        const bondmate = bondmateOf(ctx);
        if (!bondmate || attackerOf(unit, hits).id !== bondmate.id) return;
        api.gainEnergy(self, 6);
        const dragon = souldragonOf(ctx);
        if (dragon) api.advanceAction(dragon, 0.15, self);
      });
    }

    // Technique: one free Skill, after every battleStart effect (as Cerydra's).
    ctx.on('waveStart', ({ wave }) => {
      if (wave === 1 && ctx.techniqueUsed) api.useAbility(self, 'skill', supportTarget(ctx));
    });
  },

  policy: permansorPolicy,
};
