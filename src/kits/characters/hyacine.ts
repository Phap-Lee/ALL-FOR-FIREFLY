/**
 * Hyacine — 5★ Remembrance, Wind. Archetype: HP-scaling healer whose healing becomes damage. Everything she and
 * her memosprite Little Ica heal goes into a tally, and Little Ica hits all enemies for a share of it. 3.3. No
 * rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (3.3 engine additions):
 *  - A memosprite that is never on the Action Order (`MemospriteDef.offTimeline`): Little Ica has 0 SPD and only
 *    acts in extra turns (`api.queueExtraTurn(ica, { front: true })`), which run `MemospriteDef.action`.
 *  - `api.countDownBuffs(ica)`: with no real turns, its buffs count down each time it uses an ability.
 * And, with tools that were already there:
 *  - A damage tally fed by the `healed` event (overheal included) and spent as the `flat` part of a hit.
 *  - "Ally lost HP, heal it at the next turn start / after the next action": collect ids in `hpReduced`, resolve in
 *    `turnStart`, `afterAction` and `enemyActionEnd`.
 *  - Outgoing Healing that depends on who is healed (A2): a flag set around each `api.heal`, read by an aura.
 *  - Stats that follow SPD above 200 (A6, E4): aura values that read `api.total(self, 'spd')` live.
 */
import { flat, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, MemospriteAction, MemospriteDef, RotationPolicy, UnitState } from '../../core/types';
import { isMemospriteOf, isTeamUnit } from '../helpers';
import { onDemiurgeSkill, onOde } from '../odes';
import { autoTargetEnemy, hpPct } from '../runtime';

export const LITTLE_ICA = 'hyacine.littleIca';
export const AFTER_RAIN = 'hyacine.afterRain';
export const TALENT_BUFF = 'hyacine.firstLight';
export const TECHNIQUE_HP = 'hyacine.technique';
export const E2_SPD = 'hyacine.e2';
/** Ode to Sky (Cyrene, 3.7), in stacks. */
export const ODE_TO_SKY = 'hyacine.odeToSky';
/** self.data keys. */
const TALLY = 'hyacineTally';
const SUMMONED = 'hyacineSummoned';
/** True while the unit being healed is at 50% HP or lower (A2 reads it). */
const LOW_TARGET = 'hyacineLowTarget';
/** Inside one healing effect: its heals count as one "provides healing". */
const HEALING = 'hyacineHealing';
/** True while a heal of her own kit lands: only those feed the tally, not healing from her light cone or relics (lee 2026-12-22). */
const KIT_HEAL = 'hyacineKitHeal';

/** A6: SPD above this gives Max HP, and Outgoing Healing per point (at most 200 points). */
const A6_SPD = 200;
const A6_MAX_EXCESS = 200;

/** Healing done by Hyacine and Little Ica in this battle that Rainclouds has not cleared yet. */
export const healTally = (u: UnitState): number => Number(u.data[TALLY] ?? 0);
/** Little Ica on the field, if any. */
export const icaOf = (ctx: KitContext): UnitState | undefined => {
  const m = ctx.api.memospriteOf(ctx.self);
  return m && m.defId === LITTLE_ICA ? m : undefined;
};
export const inAfterRain = (ctx: KitContext): boolean => !!ctx.api.getBuff(ctx.self, AFTER_RAIN);
const isIca = (u: UnitState, owner: UnitState) => isMemospriteOf(u, owner) && u.defId === LITTLE_ICA;

/** One heal from Hyacine or Little Ica. A2 needs to know whether the target is at 50% HP or lower. */
function heal(ctx: KitContext, source: UnitState, target: UnitState, amount: number, label: string): void {
  ctx.self.data[LOW_TARGET] = hpPct(ctx, target) <= 0.5 + 1e-9;
  ctx.self.data[KIT_HEAL] = true;
  ctx.api.heal(source, target, amount, label);
  ctx.self.data[KIT_HEAL] = false;
  ctx.self.data[LOW_TARGET] = false;
}

/** Talent: +80% DMG on Little Ica, up to 3 stacks, 2 turns. */
function addTalentStack(ctx: KitContext): void {
  const ica = icaOf(ctx);
  if (!ica) return;
  const def: BuffDef = {
    id: TALENT_BUFF, name: 'First Light Heals the World', kind: 'buff', duration: ctx.param('talent', 'turns'), maxStacks: ctx.param('talent', 'stacks'),
    modifiers: [{ stat: 'dmgBoost', value: ctx.param('talent', 'dmg') }],
  };
  ctx.api.addBuff(ica, def, { source: ctx.self });
}

/** All heals inside `fn` are one healing effect: 1 Talent stack, however many allies it heals (see meta.notes). */
function asOneHealing(ctx: KitContext, fn: () => void): void {
  ctx.self.data[HEALING] = true;
  try {
    fn();
  } finally {
    ctx.self.data[HEALING] = false;
  }
  addTalentStack(ctx);
}

/** The Skill's and the Ultimate's team heal: one amount for every ally, a bigger one for Little Ica. */
function teamHeal(ctx: KitContext, slot: 'skill' | 'ult', label: string): void {
  const { api, self } = ctx;
  // Read once: every ally is healed for the same share of Hyacine's Max HP.
  const max = api.maxHp(self);
  const ally = ctx.param(slot, 'heal') * max + ctx.param(slot, 'healFlat');
  const ica = ctx.param(slot, 'icaHeal') * max + ctx.param(slot, 'icaHealFlat');
  asOneHealing(ctx, () => {
    for (const u of api.allies(self)) {
      if (!isTeamUnit(u)) continue;
      // A4: dispels 1 debuff from every ally.
      if (ctx.traces.a4) api.dispel(u, 'debuff', 1);
      heal(ctx, self, u, isIca(u, self) ? ica : ally, label);
    }
  });
}

/** Rainclouds, Time to Go!: a share of the healing tally to all enemies, then part of the tally is cleared. */
function rainclouds(ctx: KitContext, ica: UnitState): void {
  const { api, self } = ctx;
  const amount = ctx.param('memoSkill', 'dmg') * healTally(self);
  for (const e of api.enemies(self)) {
    api.dealDamage({
      source: ica, target: e, label: 'Little Ica Rainclouds, Time to Go!', slot: 'memoSkill', tags: ['memosprite'], element: 'wind',
      scaling: 'hp', multiplier: 0, flat: amount, toughness: 10,
    });
  }
  // E6: only 12% is cleared.
  const cleared = ctx.eidolon >= 6 ? 0.12 : ctx.param('memoSkill', 'clear');
  self.data[TALLY] = healTally(self) * (1 - cleared);
}

function icaDef(ctx: KitContext): MemospriteDef {
  return {
    id: LITTLE_ICA,
    name: 'Little Ica',
    // "Maintains 0 SPD ... and will not appear in the Action Order."
    spd: 0,
    offTimeline: true,
    // Enemy hits and Take Sky in Hand's own cost can take it to 0 HP: it then leaves the field (lee 2026-12-22).
    diesAtZeroHp: true,
    // Her Max HP before the battle: Tempestuous Halt and After Rain reach Little Ica itself (lee 2026-12-22).
    maxHp: ctx.param('talent', 'icaHp') * ctx.api.sheetTotal(ctx.self, 'hp'),
    taunt: 100,
    action: (): MemospriteAction => ({
      label: 'Little Ica Rainclouds, Time to Go!', tags: ['memosprite'], target: 'allEnemies', energy: 5, run: (ica) => rainclouds(ctx, ica),
    }),
  };
}

/** Current HP cannot stay above Max HP once a Max HP bonus is gone (same rule as Mydei's Vendetta). */
function clampHp(ctx: KitContext, u: UnitState): void {
  if (isTeamUnit(u)) u.hp = Math.min(u.hp, ctx.api.maxHp(u));
}

/** Skill to summon Little Ica, then whenever it leaves a Skill Point for the team; Ultimate as soon as it is ready. */
const hyacinePolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (ctx.api.sp > 0 && (!icaOf(ctx) || ctx.api.sp >= 2)) return { slot: 'skill' };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const hyacine: CharacterKit = {
  id: 'hyacine',
  name: 'Hyacine',
  rarity: 5,
  signatureLightCone: 'long-may-rainbows-adorn-the-sky',
  path: 'remembrance',
  element: 'wind',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.3',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1409',
      'https://static.nanoka.cc/hsr/4.7/en/character/1409.json',
      'https://honkai-star-rail.fandom.com/wiki/Take_Sky_in_Hand',
      'https://honkai-star-rail.fandom.com/wiki/Rainclouds,_Time_to_Go!',
      'https://honkai-star-rail.fandom.com/wiki/We_Who_Fly_Into_Twilight',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers. Wiki Change History: no kit changes since 3.3.',
      'Toughness (nanoka show_stance_list / 3): Basic ATK 10, Rainclouds 10 to all. Energy: Basic ATK 20, Skill 30, Ultimate 5, Rainclouds 5, summon 15 (+30 the first time).',
      'Little Ica (nanoka memosprite): 0 SPD, never in the Action Order, aggro 100. Memosprite Skill and Talent max Lv6 (E3 Memosprite Skill +1, E5 Memosprite Talent +1).',
      'Rainclouds is a normal hit whose base damage is the tally share: DMG Boost, CRIT, DEF, RES and Vulnerability apply.',
      'Little Ica only attacks during After Rain, right after Hyacine\'s Basic ATK, Skill or Ultimate. The Ultimate that starts After Rain counts, so one Ultimate gives 3 attacks: the Ultimate itself and her next 2 turns (After Rain ends at the start of the 3rd).',
      'Confirmed by lee 2026-12-22: Policy: Skill to summon Little Ica, then Skill whenever the team has 2 or more Skill Points (so 1 is left for the others), else Basic ATK. Ultimate as soon as it is ready, also while After Rain is still active.',
      'Confirmed by lee 2026-12-22: The healing tally counts the full heal, overheal included, from every heal Hyacine or Little Ica does with her own kit (on Little Ica too, the Technique, E1), after Outgoing and incoming healing bonuses. Heals from teammates, light cones and relics do not feed it.',
      'Confirmed by lee 2026-12-22: Talent DMG stack on Little Ica: 1 stack per healing EFFECT, not per ally healed (Skill = 1, Ultimate = 1, one Take Sky in Hand trigger = 1, plus 1 for its team heal in After Rain, one E1 heal = 1). It needs Little Ica on the field; the Skill and Ultimate summon it first, so they count.',
      'Confirmed by lee 2026-12-22: Take Sky in Hand: one trigger costs 4% of Little Ica\'s Max HP once, however many allies lost HP, and heals each of them once, however often they were hit. It resolves at the next real turn start of any unit or after the next action of any unit (allies, memosprites, enemies). When the cost would take Little Ica\'s last HP, the heal lands first, then it disappears (2026-12-22, second round).',
      'Confirmed by lee 2026-12-22: Take Sky in Hand during After Rain: the extra heal goes to every ally, Little Ica included, on top of the first one.',
      'Confirmed by lee 2026-12-22: HP lost while Little Ica is not on the field is not remembered for later. Other memosprites\' HP losses count, Little Ica\'s own never do.',
      'Confirmed by lee 2026-12-22: Little Ica can reach 0 HP (enemy hits, the 4% Max HP cost of Take Sky in Hand) and then disappears: "Fall, Then Take Wing" advances Hyacine by 30%. After Rain and the healing tally stay with Hyacine.',
      'Confirmed by lee 2026-12-22: Little Ica\'s base Max HP is 50% of Hyacine\'s Max HP before the battle. In-battle bonuses count once, when they reach Little Ica itself (After Rain, Tempestuous Halt\'s +20%, the Technique).',
      'Confirmed by lee 2026-12-22: Little Ica\'s extra turn goes to the front of the queue: it attacks right after Hyacine\'s ability, before waiting Ultimates and follow-ups. The Take Sky in Hand heal of that ability lands first, so it is in the tally.',
      'Confirmed by lee 2026-12-22: "After Little Ica uses an ability, the duration of all their Continuous Effects decreases by 1 turn": every buff on it that counts on its own turns loses 1 turn after each Rainclouds, also one gained during that attack; a light cone buff given "after the memosprite attacks" comes after that countdown. Effects that count on their caster\'s turns do not.',
      'Confirmed by lee 2026-12-22: After Rain: a normal Max HP % buff, +30% of each ally\'s BASE HP + 600 (E1: +80% + 600), on characters and memosprites. The Ultimate heals before After Rain starts. When Max HP goes up current HP stays the same number; when the bonus ends current HP is cut to the new Max HP, which is not an HP loss.',
      'Confirmed by lee 2026-12-22: Gloomy Grin (A2): the +25% Outgoing Healing is checked for each healed ally on its own, only for that heal.',
      'Confirmed by lee 2026-12-22: Tempestuous Halt (A6) and E4 read her live SPD: strictly above 200 for the +20% Max HP, whole points of excess only, at most 200. Little Ica uses Hyacine\'s SPD.',
      'Confirmed by lee 2026-12-22: Hyacine starts the fight at full HP, the +20% Max HP from Tempestuous Halt included when her SPD is above 200 before the fight.',
      'Confirmed by lee 2026-12-22: E1: "after using an attack" heals the ally (or memosprite) that attacked, for 8% of Hyacine\'s Max HP, after each of its attacks during After Rain, follow-ups and Little Ica\'s own attack included. It is Hyacine\'s healing, so it feeds the tally.',
      'Confirmed by lee 2026-12-22: E2: the ally that lost HP gets SPD +30% for 2 of its own turns; a new HP loss refreshes it, no stacking. Little Ica (0 SPD) gets nothing.',
      'Confirmed by lee 2026-12-22: Technique on: heals the team first, then Max HP +20% of each ally\'s BASE HP for 2 of its own turns. The heal feeds the tally; Little Ica is not out yet.',
      'Ode to Sky (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1086.624, atk: 388.08, def: 630.63, spd: 110 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },
  maxLevels: { memoSkill: 6, memoTalent: 6 },

  abilities: {
    basic: {
      name: 'When Breeze Kisses Cirrus',
      text: "Deals Wind DMG equal to 50% of Hyacine's Max HP to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: table([0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7]) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, scaling: 'hp' });
      },
    },
    skill: {
      name: 'Love Over the Rainbow',
      text:
        "Summons memosprite Little Ica. Restores HP equal to 8% of Hyacine's Max HP + 160 for all allies (except Little Ica), and 10% + 200 for Little Ica.",
      tags: [],
      target: 'allAllies',
      energy: 30,
      params: {
        heal: table([0.04, 0.045, 0.05, 0.055, 0.06, 0.064, 0.068, 0.072, 0.076, 0.08, 0.084, 0.088, 0.092, 0.096, 0.1]),
        healFlat: table([40, 64, 82, 100, 112, 124, 133, 142, 151, 160, 169, 178, 187, 196, 205]),
        icaHeal: table([0.05, 0.05625, 0.0625, 0.06875, 0.075, 0.08, 0.085, 0.09, 0.095, 0.1, 0.105, 0.11, 0.115, 0.12, 0.125]),
        icaHealFlat: table([50, 80, 102.5, 125, 140, 155, 166.25, 177.5, 188.75, 200, 211.25, 222.5, 233.75, 245, 256.25]),
      },
      run(a) {
        a.api.summonMemosprite(a.self, icaDef(a));
        teamHeal(a, 'skill', 'Hyacine Love Over the Rainbow');
      },
    },
    ult: {
      name: 'We Who Fly Into Twilight',
      text:
        "Summons memosprite Little Ica. Restores HP equal to 10% of Hyacine's Max HP + 200 for all allies (except Little Ica), and 12% + 240 for Little Ica. " +
        'Hyacine enters "After Rain" for 3 turns, counted at the start of her turns: all allies\' Max HP +30% + 600.',
      tags: [],
      target: 'allAllies',
      energy: 5,
      params: {
        heal: table([0.05, 0.05625, 0.0625, 0.06875, 0.075, 0.08, 0.085, 0.09, 0.095, 0.1, 0.105, 0.11, 0.115, 0.12, 0.125]),
        healFlat: table([50, 80, 102.5, 125, 140, 155, 166.25, 177.5, 188.75, 200, 211.25, 222.5, 233.75, 245, 256.25]),
        icaHeal: table([0.06, 0.0675, 0.075, 0.0825, 0.09, 0.096, 0.102, 0.108, 0.114, 0.12, 0.126, 0.132, 0.138, 0.144, 0.15]),
        icaHealFlat: table([60, 96, 123, 150, 168, 186, 199.5, 213, 226.5, 240, 253.5, 267, 280.5, 294, 307.5]),
        maxHp: table([0.15, 0.165, 0.18, 0.195, 0.21, 0.225, 0.24375, 0.2625, 0.28125, 0.3, 0.315, 0.33, 0.345, 0.36, 0.375]),
        maxHpFlat: table([150, 240, 307.5, 375, 420, 465, 498.75, 532.5, 566.25, 600, 633.75, 667.5, 701.25, 735, 768.75]),
        turns: flat(3),
      },
      run(a) {
        a.api.summonMemosprite(a.self, icaDef(a));
        teamHeal(a, 'ult', 'Hyacine We Who Fly Into Twilight');
        a.api.addBuff(a.self, { id: AFTER_RAIN, name: 'After Rain', kind: 'buff', dispellable: false, tick: 'holderTurnStart', duration: a.param('ult', 'turns') }, { source: a.self });
      },
    },
    talent: {
      name: 'First Light Heals the World',
      text:
        "Little Ica initially has Max HP equal to 50% of Hyacine's Max HP. When Hyacine or Little Ica provides healing, Little Ica's DMG dealt +80% for 2 turns, stacking up to 3 times.",
      tags: [],
      target: 'none',
      params: {
        icaHp: flat(0.5),
        dmg: table([0.4, 0.44, 0.48, 0.52, 0.56, 0.6, 0.65, 0.7, 0.75, 0.8, 0.84, 0.88, 0.92, 0.96, 1]),
        turns: flat(2),
        stacks: flat(3),
      },
    },
    memoSkill: {
      name: 'Rainclouds, Time to Go!',
      text: 'Deals Wind DMG to all enemies equal to 20% of the tally of healing done by Hyacine and Little Ica in this battle, then clears 50% of the tally.',
      tags: ['memosprite'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 10, all: 10 },
      params: { dmg: table([0.1, 0.12, 0.14, 0.16, 0.18, 0.2, 0.22, 0.24, 0.26, 0.28]), clear: flat(0.5) },
    },
    memoTalent: {
      name: 'Take Sky in Hand',
      text:
        "Little Ica has 0 SPD, is immune to debuffs and never appears in the Action Order. When an ally (except Little Ica) lost HP, at the start of any unit's turn or after any unit's action Little Ica " +
        "consumes 4% of its Max HP and heals that ally for 2% of Hyacine's Max HP + 20. During After Rain, Little Ica gains 1 extra turn and uses Rainclouds, Time to Go! right after Hyacine uses an ability, and its Talent " +
        "heal also restores 2% of Hyacine's Max HP + 20 to all allies. Each ability Little Ica uses shortens its buffs and debuffs by 1 turn. " +
        'Soar, Unto the Sunlight: summoning it gives Hyacine 15 Energy, 30 more the first time. Fall, Then Take Wing: when it disappears, Hyacine advances 30%.',
      tags: [],
      target: 'none',
      params: {
        cost: flat(0.04),
        heal: table([0.01, 0.012, 0.014, 0.016, 0.018, 0.02, 0.022, 0.024, 0.026, 0.028]),
        healFlat: table([10, 12, 14, 16, 18, 20, 22, 24, 26, 28]),
        energy: flat(15),
        firstEnergy: flat(30),
        leaveAdvance: flat(0.3),
      },
    },
    technique: {
      name: 'Day So Right, Life So Fine!',
      text: "At the start of the next battle, restores HP equal to 30% of Hyacine's Max HP + 600 to all allies and increases their Max HP by 20% for 2 turns.",
      tags: [],
      target: 'none',
      params: { heal: flat(0.3), healFlat: flat(600), maxHp: flat(0.2), turns: flat(2) },
    },
  },

  traces: {
    minor: { spdFlat: 14, effectRes: 0.18, hpPct: 0.1 },
    a2: { name: 'Gloomy Grin', text: "Hyacine's and Little Ica's CRIT Rate +100%. When healing an ally at 50% HP or lower, their Outgoing Healing +25%." },
    a4: { name: 'Stormy Caress', text: "Hyacine's Effect RES +50%. Her Skill and Ultimate dispel 1 debuff from all allies." },
    a6: {
      name: 'Tempestuous Halt',
      text: "When Hyacine's SPD exceeds 200, her and Little Ica's Max HP +20%, and every 1 excess SPD gives them Outgoing Healing +1%, up to 200 excess SPD.",
    },
  },

  eidolons: {
    1: {
      name: 'Cradle the Candle of Night',
      text: "During After Rain, all allies' Max HP +50% more, and after an ally attacks it restores HP equal to 8% of Hyacine's Max HP.",
    },
    2: { name: 'Come Sit in My Courtyard', text: "When an ally's HP decreases, its SPD +30% for 2 turns." },
    3: { name: 'Depart, Unto the Sun!', text: 'Ultimate +2, Basic ATK +1, Memosprite Skill +1.', levelBoosts: { ult: 2, basic: 1, memoSkill: 1 } },
    4: { name: 'Sunlit Amber, Yours to Keep', text: "Tempestuous Halt: every 1 excess SPD also gives Hyacine and Little Ica CRIT DMG +2%." },
    5: { name: 'Twilight Drapes the Tide', text: 'Skill +2, Talent +2, Memosprite Talent +1.', levelBoosts: { skill: 2, talent: 2, memoTalent: 1 } },
    6: { name: 'O Sky, Heed My Plea', text: "Rainclouds clears only 12% of the tally. While Little Ica is on the field, all allies' All-Type RES PEN +20%." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const mine = (u: UnitState) => u.id === self.id || isIca(u, self);
    self.data[TALLY] = 0;

    // Every heal from Hyacine or Little Ica goes into the tally and gives Little Ica a Talent stack.
    ctx.on('healed', ({ source, amount }) => {
      if (!mine(source) || amount <= 0) return;
      if (self.data[KIT_HEAL]) self.data[TALLY] = healTally(self) + amount * (1 + (api.getBuff(self, ODE_TO_SKY)?.data.tally ?? 0));
      // Heals of one effect are counted together at its end (asOneHealing).
      if (!self.data[HEALING]) addTalentStack(ctx);
    });

    // Ode to Sky (Cyrene, 3.7): 2 stacks with every Memosprite Skill of Demiurge, whoever it is for.
    onDemiurgeSkill(ctx, ({ scale }) => {
      api.addBuff(self, { id: ODE_TO_SKY, name: 'Ode to Sky', kind: 'buff', dispellable: false, maxStacks: 99 }, { source: self, stacks: 2, data: { tally: 0.72 * scale } });
    });
    onOde(ctx, ({ scale, cyrene }) => api.gainEnergy(self, 24 * scale, { fixed: true, by: cyrene }));

    // After Rain: Max HP +30% + 600 for all allies (E1: +50% more).
    const rain = (value: number) => () => (inAfterRain(ctx) ? value : 0);
    api.addAura(self, AFTER_RAIN, (u) => u.side === self.side && isTeamUnit(u), [
      { stat: 'hpPct', value: rain(ctx.param('ult', 'maxHp') + (ctx.eidolon >= 1 ? 0.5 : 0)) },
      { stat: 'hpFlat', value: rain(ctx.param('ult', 'maxHpFlat')) },
    ]);
    ctx.on('buffRemoved', ({ buff }) => {
      // The engine cuts the holder's HP. Hers also carry auras for others: After Rain (all allies) and SPD for Tempestuous Halt (Little Ica).
      if (buff.holderId === self.id) for (const u of api.allies(self)) clampHp(ctx, u);
    });

    // Take Sky in Hand: allies that lost HP are healed at the next turn start or after the next action.
    const hurt = new Set<string>();
    ctx.on('hpReduced', ({ unit, amount }) => {
      if (unit.side !== self.side || !isTeamUnit(unit) || amount <= 0 || isIca(unit, self)) return;
      if (icaOf(ctx)) hurt.add(unit.id);
      if (ctx.eidolon >= 2) api.addBuff(unit, { id: E2_SPD, name: 'Come Sit in My Courtyard', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: 0.3 }] }, { source: self });
    });
    const takeSkyInHand = (): void => {
      const ica = icaOf(ctx);
      if (!ica || hurt.size === 0) return;
      const targets = api.allies(self).filter((u) => hurt.has(u.id));
      hurt.clear();
      if (targets.length === 0) return;
      const amount = ctx.param('memoTalent', 'heal') * api.maxHp(self) + ctx.param('memoTalent', 'healFlat');
      const cost = ctx.param('memoTalent', 'cost') * api.maxHp(ica);
      const pay = () => api.consumeHp(ica, cost, 'Little Ica Take Sky in Hand', ica, { canDeplete: true });
      // The heal always lands before Little Ica can disappear (lee 2026-12-22): when the cost would take its last HP,
      // the heal goes first. After Rain's team heal also reaches Little Ica and can save it.
      const lastHp = ica.hp <= cost;
      if (!lastHp) pay();
      asOneHealing(ctx, () => {
        for (const u of targets) heal(ctx, ica, u, amount, 'Little Ica Take Sky in Hand');
      });
      // After Rain's team heal is a second heal of its own: 1 more Talent stack (lee 2026-12-22).
      if (inAfterRain(ctx)) {
        asOneHealing(ctx, () => {
          for (const u of api.allies(self)) if (isTeamUnit(u)) heal(ctx, ica, u, amount, 'Little Ica Take Sky in Hand (After Rain)');
        });
      }
      if (lastHp) pay();
    };
    ctx.on('turnStart', takeSkyInHand);
    ctx.on('enemyActionEnd', takeSkyInHand);
    // After Little Ica uses an ability (its only one is the attack Rainclouds), its buffs and debuffs lose 1 turn (it has
    // no real turns). In afterAttack, before the light cone's: an "after the memosprite attacks" buff (The Story's Next
    // Page) then lands after the countdown and keeps its full turn (lee 2026-12-22).
    ctx.on('afterAttack', ({ unit }) => {
      if (isIca(unit, self)) api.countDownBuffs(unit);
    });
    ctx.on('afterAction', ({ unit, slot }) => {
      takeSkyInHand();
      const sky = api.getBuff(self, ODE_TO_SKY);
      if (sky && unit.id === self.id && (slot === 'skill' || slot === 'ult')) {
        if (sky.stacks <= 1) api.removeBuff(self, ODE_TO_SKY);
        else sky.stacks -= 1;
      }
      // After Rain: Little Ica attacks right after Hyacine's Basic ATK, Skill or Ultimate.
      if (unit.id !== self.id || (slot !== 'basic' && slot !== 'skill' && slot !== 'ult') || !inAfterRain(ctx)) return;
      const ica = icaOf(ctx);
      if (ica) api.queueExtraTurn(ica, { label: 'Take Sky in Hand', front: true });
    });

    // Soar, Unto the Sunlight / Fall, Then Take Wing.
    ctx.on('memospriteSummoned', ({ unit, owner }) => {
      if (owner.id !== self.id || unit.defId !== LITTLE_ICA) return;
      const first = !self.data[SUMMONED];
      self.data[SUMMONED] = true;
      api.gainEnergy(self, ctx.param('memoTalent', 'energy') + (first ? ctx.param('memoTalent', 'firstEnergy') : 0));
    });
    ctx.on('memospriteRemoved', ({ unit, owner }) => {
      if (owner.id !== self.id || unit.defId !== LITTLE_ICA) return;
      hurt.clear();
      api.advanceAction(self, ctx.param('memoTalent', 'leaveAdvance'), self);
    });
    // "Is immune to debuffs."
    api.addAura(self, 'hyacine.icaImmune', (u) => isIca(u, self), [{ stat: 'debuffRes', value: 1 }]);

    if (ctx.traces.a2) {
      api.addAura(self, 'hyacine.a2', mine, [
        { stat: 'critRate', value: 1 },
        { stat: 'healBoost', value: () => (self.data[LOW_TARGET] ? 0.25 : 0) },
      ]);
    }
    if (ctx.traces.a4) api.addAura(self, 'hyacine.a4', (u) => u.id === self.id, [{ stat: 'effectRes', value: 0.5 }]);
    if (ctx.traces.a6) {
      const over = () => api.total(self, 'spd') - A6_SPD;
      /** Whole points of SPD above 200, at most 200. */
      const excess = () => Math.max(0, Math.min(A6_MAX_EXCESS, Math.floor(over() + 1e-9)));
      api.addAura(self, 'hyacine.a6', mine, [
        { stat: 'hpPct', value: () => (over() > 1e-9 ? 0.2 : 0) },
        { stat: 'healBoost', value: () => 0.01 * excess() },
        // E4 enhances this trace.
        ...(ctx.eidolon >= 4 ? [{ stat: 'critDmg' as const, value: () => 0.02 * excess() }] : []),
      ]);
    }

    if (ctx.eidolon >= 1) {
      ctx.on('afterAttack', ({ unit }) => {
        if (unit.side !== self.side || !isTeamUnit(unit) || !unit.alive || !inAfterRain(ctx)) return;
        asOneHealing(ctx, () => heal(ctx, self, unit, 0.08 * api.maxHp(self), 'Hyacine Cradle the Candle of Night'));
      });
    }
    if (ctx.eidolon >= 6) api.addAura(self, 'hyacine.e6', (u) => u.side === self.side && isTeamUnit(u) && !!icaOf(ctx), [{ stat: 'resPen', value: 0.2 }]);

    ctx.on('battleStart', () => {
      // Full HP at the start, whatever A6 (SPD above 200) added to Max HP before the fight.
      self.hp = api.maxHp(self);
      if (!ctx.techniqueUsed) return;
      const amount = ctx.param('technique', 'heal') * api.maxHp(self) + ctx.param('technique', 'healFlat');
      const team = api.allies(self).filter(isTeamUnit);
      asOneHealing(ctx, () => {
        for (const u of team) heal(ctx, self, u, amount, 'Hyacine Day So Right, Life So Fine!');
      });
    });
    // Technique, Max HP: after every battleStart effect, so a memosprite summoned there (Evey, Garmentmaker) has it in any lineup order.
    ctx.on('waveStart', ({ wave }) => {
      if (wave !== 1 || !ctx.techniqueUsed) return;
      for (const u of api.allies(self).filter(isTeamUnit)) {
        api.addBuff(u, { id: TECHNIQUE_HP, name: 'Day So Right, Life So Fine!', kind: 'buff', duration: ctx.param('technique', 'turns'), modifiers: [{ stat: 'hpPct', value: ctx.param('technique', 'maxHp') }] }, { source: self });
      }
    });
  },

  policy: hyacinePolicy,
};
