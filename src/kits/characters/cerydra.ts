/**
 * Cerydra — 5★ Harmony, Wind. Archetype: backs ONE ally with ATK, CRIT DMG and RES PEN, and at 6 Charge that ally's next
 * Skill is played twice. 3.5. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows (3.5 engine additions):
 *  - Coup de Main: a buff with the flag COUP_DE_MAIN_FLAG makes the engine play the holder's next Skill on enemies twice.
 *    The `coupDeMain` event marks its start and end (no Charge in between, 6 Charge spent at the end).
 *  - `api.useAbility`: "automatically uses Skill once" when the battle starts (Technique).
 * And, with tools that were already there:
 *  - Buffs that follow her live ATK: modifiers with a function as value, with a guard for the ally being Cerydra herself.
 *  - Additional DMG after ANOTHER unit's attack, credited to her (`ownRecord`).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { COUP_DE_MAIN_FLAG, isDeparted } from '../../core/types';
import { attackedEnemies, primaryTarget } from '../helpers';
import { odeScale } from '../odes';
import { autoTargetEnemy } from '../runtime';

const NAME = 'Cerydra';
/** Buff ids */
export const MERIT = 'cerydra.militaryMerit';
export const PEERAGE = 'cerydra.peerage';
export const VICI = 'cerydra.vici';
/** self.resources key */
export const CHARGE = 'charge';
/** self.data keys */
const HOLDER = 'cerydraMeritHolder';
const IN_COUP = 'cerydraInCoup';
/** The current holder has used a Coup de Main before, so waiting for the next one is not in vain. */
const COUP_WORKS = 'cerydraCoupWorks';
const PROCS = 'cerydraProcs';
const VIDI_DONE = 'cerydraVidiDone';

const BASIC_OR_SKILL = ['basic', 'enhancedBasic', 'skill', 'enhancedSkill'];

export const chargeOf = (self: UnitState): number => self.resources[CHARGE] ?? 0;
/** The character with Military Merit. */
export function meritHolder(ctx: Pick<KitContext, 'api' | 'self'>): UnitState | undefined {
  const id = ctx.self.data[HOLDER] as string | undefined;
  const u = id ? ctx.api.unit(id) : undefined;
  return u?.alive ? u : undefined;
}

/** Her ATK, read without the part Military Merit gives her when she holds it herself. */
function ownAtkShare(ctx: KitContext): () => number {
  let reading = false;
  return () => {
    if (reading) return 0;
    reading = true;
    try {
      return ctx.param('talent', 'atk') * ctx.api.total(ctx.self, 'atk');
    } finally {
      reading = false;
    }
  };
}

function meritDef(ctx: KitContext): BuffDef {
  const modifiers: StatModifier[] = [
    { stat: 'atkFlat', value: ownAtkShare(ctx), conversion: true },
    ...(ctx.eidolon >= 1 ? [{ stat: 'defIgnore' as const, value: 0.16 }] : []),
    ...(ctx.eidolon >= 2 ? [{ stat: 'dmgBoost' as const, value: 0.4 }] : []),
    ...(ctx.eidolon >= 6 ? [{ stat: 'resPen' as const, value: 0.2 }] : []),
  ];
  return { id: MERIT, name: 'Military Merit', kind: 'buff', dispellable: false, modifiers };
}

function peerageDef(ctx: KitContext): BuffDef {
  const modifiers: StatModifier[] = [
    { stat: 'critDmg', value: ctx.param('skill', 'critDmg'), when: { tags: ['skill'] } },
    { stat: 'resPen', value: ctx.param('skill', 'resPen') },
    ...(ctx.eidolon >= 1 ? [{ stat: 'defIgnore' as const, value: 0.2, when: { tags: ['skill' as const] } }] : []),
  ];
  return { id: PEERAGE, name: 'Peerage', kind: 'buff', dispellable: false, flags: [COUP_DE_MAIN_FLAG], modifiers };
}

/** Charge (max 8). At 6 or more the holder's Military Merit becomes Peerage. None is gained during Coup de Main. */
function gainCharge(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  if (self.data[IN_COUP]) return;
  self.resources[CHARGE] = Math.min(ctx.param('skill', 'maxCharge'), chargeOf(self) + n);
  const holder = meritHolder(ctx);
  // `field`: the upgrade also reaches a holder who is off the field (Moze): it is not a new ability aimed at him.
  if (holder && chargeOf(self) >= ctx.param('skill', 'need') && !api.getBuff(holder, PEERAGE)) api.addBuff(holder, peerageDef(ctx), { source: self, field: true });
}

/** Give Military Merit to `target`. Only the latest target has it; a CHANGE of target resets Charge to 0. */
function grantMerit(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  const old = meritHolder(ctx);
  if (old === target) return;
  if (old) {
    api.removeBuff(old, MERIT);
    api.removeBuff(old, PEERAGE);
    self.resources[CHARGE] = 0;
  }
  self.data[HOLDER] = target.id;
  self.data[COUP_WORKS] = false;
  api.addBuff(target, meritDef(ctx), { source: self });
}

/**
 * The ally she backs: the one in data.skillTargetId (picked in the team planner), else whoever has Military Merit now,
 * else the other character with the highest ATK.
 */
function supportTarget(ctx: KitContext): UnitState | undefined {
  const others = ctx.api.allies(ctx.self).filter((u) => u.id !== ctx.self.id && u.kind === 'character');
  const preferred = ctx.self.data.skillTargetId as string | undefined;
  const holder = meritHolder(ctx);
  return (
    others.find((u) => u.id === preferred) ??
    (holder && holder.id !== ctx.self.id ? others.find((u) => u === holder) : undefined) ??
    others.reduce<UnitState | undefined>((b, u) => (!b || ctx.api.total(u, 'atk') > ctx.api.total(b, 'atk') ? u : b), undefined)
  );
}

/** Is a Skill worth a Skill Point now? */
function skillIsDue(ctx: KitContext, target: UnitState): boolean {
  const { api, self } = ctx;
  if (meritHolder(ctx) !== target) return true;
  if (chargeOf(self) === ctx.param('skill', 'need') - 1 || api.sp >= 4) return true;
  return ctx.traces.a6 && (api.getBuff(target, VICI)?.remaining ?? 0) <= 1;
}

const cerydraPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const { api } = ctx;
    const holder = meritHolder(ctx);
    const target = supportTarget(ctx) ?? ctx.self;
    // A holder who is off the field (Moze) comes back: keep the Charge instead of moving Military Merit.
    const away = holder && isDeparted(holder);
    if (api.sp > 0 && !away && skillIsDue(ctx, target)) return { slot: 'skill', target };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  // Its 2 Charge would be wasted above 6; the holder's next Coup de Main makes room.
  wantsUlt: (ctx) => chargeOf(ctx.self) <= ctx.param('skill', 'maxCharge') - ctx.param('ult', 'charge') || !ctx.self.data[COUP_WORKS],
};

export const cerydra: CharacterKit = {
  id: 'cerydra',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'epoch-etched-in-golden-blood',
  path: 'harmony',
  element: 'wind',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.5',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1412',
      'https://static.nanoka.cc/hsr/4.7/en/character/1412.json',
      "https://honkai-star-rail.fandom.com/wiki/Pawn's_Promotion",
      'https://honkai-star-rail.fandom.com/wiki/Ave_Imperator',
      'https://honkai-star-rail.fandom.com/wiki/Coup_de_Main',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers.',
      'Energy (nanoka sp_base): Basic 20, Skill 30, Ultimate 5. Toughness (nanoka show_stance_list / 3): Basic 10, Ultimate 20 to all, Skill none.',
      'Guides (icy-veins, games.gg, HoYoLAB): the copy of a Coup de Main costs no Skill Points and no other resource; two full Foundations with 4 Scourge for Phainon; Archer\'s copy is not one of his 5 Skills; Anaxa gets an extra Skill for the copy and for the original.',
      'Guides: Khaslana\'s Calamity (used on himself) and its Counter start no Coup de Main; a Departed Cerydra still gains Charge from Phainon; Boothill\'s copy starts his Standoff, so the original is lost.',
      'Enemies in the sim use no Crowd Control, so "dispels their Crowd Control debuffs" does nothing here.',
      'Confirmed by lee 2026-12-22: Policy, Skill: with a Skill Point, she uses it when her ally has no Military Merit yet, when the +20 SPD (A6) has 1 turn or less left, when she has exactly 5 Charge (it completes the 6), or with 4 or more Skill Points. Else Basic ATK.',
      'Confirmed by lee 2026-12-22: Policy, Ultimate: as soon as it is ready, except at 7 or 8 Charge, where some of its 2 Charge would be lost: then she waits for her ally\'s Coup de Main (not if that ally never had one).',
      'Confirmed by lee 2026-12-22: Policy, target: the ally picked in the team planner; without a pick, the teammate with the highest ATK at her first Skill, and she then stays with that ally. If that ally is off the field (Moze), she uses Basic ATK until they are back.',
      'Confirmed by lee 2026-12-22: Coup de Main order: copy, then the original, inside the same turn. No Ultimate or follow-up can cut in between, and buffs count down once, after both.',
      'Confirmed by lee 2026-12-22: The copy is a full use of the Skill: it gives the ally\'s Energy, triggers "after using Skill" and "after attacking" effects, and reduces Toughness. Only its costs are skipped.',
      'Confirmed by lee 2026-12-22: A lost original is not refunded and still spends the 6 Charge. Effects of spending Skill Points (Sparkle\'s Talent) fire once, before the copy. lee: the live game seems to take the Skill Point only when the original starts; paying up front is kept as the cleaner rule.',
      'Confirmed by lee 2026-12-22: Costs: the Skill Points are paid once, when the Skill is pressed, before the copy. The copy also skips Khaslana\'s Scourge (E2 gives no extra turn for the copy), Jingliu\'s Syzygy, The Herta\'s Inspiration, Mydei\'s Godslayer Charge. HP costs are still paid by both.',
      'Confirmed by lee 2026-12-22: Saber: the copy gets the +14% per Core Resonance if the points could fill her Energy, but keeps the points and gives no Energy for them; the original then spends them.',
      'Confirmed by lee 2026-12-22: The Herta: the copy uses up the Interpretation on the target, so the original hits with only the leftover stacks.',
      'Confirmed by lee 2026-12-22: Archer: the copy still gives a stack of Circuit Connection\'s Skill DMG +100%, so the original is already stronger. It is not one of his 5 Skills, but it does count for the 3 Skills of his E1 (2 paid Skills + the copy = 2 Skill Points back, once per turn).',
      'Confirmed by lee 2026-12-22: Hook, Jingliu E2 and similar "next Skill" bonuses go to the copy, because it comes first.',
      'Confirmed by lee 2026-12-22: The original picks a new target if the copy defeated the first one, and is lost when no enemy is left or the ability cannot be used any more.',
      'Confirmed by lee 2026-12-22: Coup de Main works for Skills used in the ally\'s turns and extra turns (Anaxa\'s extra Skill and Seele\'s Resurgence too). Anaxa\'s copy and original each earn an extra Skill: 4 in a row, and the 2 extra ones give 1 Charge each. Seele\'s automatic Skill also starts it, and gives 1 Charge otherwise.',
      'Confirmed by lee 2026-12-22: Charge: +1 after each Basic ATK or Skill of the ally (enhanced ones, Calamity and extra turns included). Neither the copy nor the original gives any. The 6 Charge are spent after the original, and what is above 6 stays.',
      'Confirmed by lee 2026-12-22: Her Skill gives 1 Charge even when it moves Military Merit to a new ally (0, then 1). Giving it to the first ally of the battle resets nothing.',
      'Confirmed by lee 2026-12-22: If she has Military Merit herself, her Skill gives 2 Charge (1 from the Skill, 1 from the Talent), and the "teammate" parts of E2 and E6 do not work.',
      'Confirmed by lee 2026-12-22: Military Merit and Peerage are for the character only, not for their memosprite. A summon\'s DMG counts as the character\'s.',
      'Confirmed by lee 2026-12-22: Military Merit\'s ATK follows her current ATK all the time (buffs on her included), as a converted bonus like Robin\'s Concerto.',
      'Flagged by lee and checked 2026-12-22: Peerage: CRIT DMG +72% is for Skill DMG only; All-Type RES PEN +10% is for everything the ally does until it ends (separate clauses in the English and Korean text and in the wiki\'s buff text; E1 does say "Skill DMG" for its own Peerage bonus).',
      'Confirmed by lee 2026-12-22: Additional DMG: 1 instance after every attack of the ally, follow-ups, Ultimates, the copy and the original included (not attacks of their memosprite). It hits the main target of that attack; for AoE, bounce and follow-up attacks the enemy auto-battle aims at. If that one is defeated, another enemy the attack hit; if none is left, nothing happens and none of the 20 is used.',
      'Confirmed by lee 2026-12-22: Additional DMG uses Cerydra\'s own stats and can CRIT. The count of 20 starts with the battle and resets at the start of her Ultimate.',
      'Confirmed by lee 2026-12-22: Ultimate: the 2 Charge come before the damage. With nobody holding Military Merit it goes to the first character in the lineup, who can be Cerydra herself.',
      'Confirmed by lee 2026-12-22: Veni (A2): only full steps of 100 ATK count, read live from her total ATK with buffs.',
      'Confirmed by lee 2026-12-22: Vidi (A4), once per battle: the 1 Charge comes after the ally\'s Ultimate and is not used up while her Charge is full.',
      'Confirmed by lee 2026-12-22: Vici (A6): SPD +20 is flat, refreshes and does not stack; it comes with the Skill. The 5 Energy are boosted by her Energy Regeneration Rate and also come for the copy.',
      'Confirmed by lee 2026-12-22: E1: the 2 Energy are boosted by the ally\'s Energy Regeneration Rate and count as a teammate giving Energy (1 Coreflame for Phainon with his A4, next to the 1 for being targeted). E2: DMG +40% and +160% are normal DMG bonuses. E4: 240% + 240% = 480%. E6: 60% + 300% = 360%.',
      'Confirmed by lee 2026-12-22: "A teammate on the field has Military Merit" (E2, E6) is off while that teammate is Departed.',
      'Confirmed by lee 2026-12-22: Technique on: when the battle starts she uses her Skill once on the ally of the policy, not on the character who leads the team. It gives the normal 30 Energy, A6 and her light cone\'s buff too.',
      'Confirmed by lee 2026-12-22: Ultimate and Basic ATK are one hit each (a placeholder: neither the wiki nor nanoka lists a hit split).',
      'Confirmed by lee 2026-12-22: Bronya, Tingyun, Hanya, Sparkle and Jade keep their "highest ATK" automatic pick. Cerydra has a lot of ATK, so next to an HP attacker such as Jingliu it can land on her; pick the buff target in the team planner then.',
      'Ode to Law (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
    guesses: [],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1358.28, atk: 620.928, def: 485.1, spd: 99 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },
  buffTarget: { uses: 'Skill', auto: 'highest ATK' },

  abilities: {
    basic: {
      name: "King's Castling",
      text: "Deals Wind DMG equal to 100% of Cerydra's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
    },
    skill: {
      name: "Pawn's Promotion",
      text:
        'Grants "Military Merit" to one ally character and gains 1 Charge (max 8). At 6 Charge it becomes "Peerage": Skill DMG has CRIT DMG +72%, All-Type RES PEN +10%, and using a Skill on enemies triggers ' +
        'Coup de Main: a copy of the Skill is used first, then the Skill itself. Afterwards consumes 6 Charge and Peerage turns back into Military Merit.',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: {
        critDmg: table([0.36, 0.396, 0.432, 0.468, 0.504, 0.54, 0.585, 0.63, 0.675, 0.72, 0.756, 0.792, 0.828, 0.864, 0.9]),
        resPen: table([0.08, 0.082, 0.084, 0.086, 0.088, 0.09, 0.0925, 0.095, 0.0975, 0.1, 0.102, 0.104, 0.106, 0.108, 0.11]),
        charge: flat(1),
        need: flat(6),
        maxCharge: flat(8),
      },
      run(a) {
        const { api, self, target } = a;
        grantMerit(a, target);
        gainCharge(a, a.param('skill', 'charge'));
        if (a.traces.a6) {
          for (const u of new Set([self, target])) {
            api.addBuff(u, { id: VICI, name: 'Vici', kind: 'buff', duration: 3, modifiers: [{ stat: 'spdFlat', value: 20 }] }, { source: self });
          }
        }
        if (a.eidolon >= 1) api.gainEnergy(target, 2, target.id === self.id ? {} : { by: self });
      },
    },
    ult: {
      name: "Scholar's Mate",
      text: "Gains 2 Charge. Deals Wind DMG equal to 240% of Cerydra's ATK to all enemies. If no character has \"Military Merit\", the first character in the team gets it.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(2.4), charge: flat(2) },
      run(a) {
        const { api, self } = a;
        self.data[PROCS] = 0;
        if (!meritHolder(a)) {
          const first = api.allies(self).find((u) => u.kind === 'character');
          if (first) grantMerit(a, first);
        }
        gainCharge(a, a.param('ult', 'charge'));
        const mult = a.param('ult', 'dmg') + (a.eidolon >= 4 ? 2.4 : 0);
        for (const t of api.enemies(self)) a.hit(t, mult, { toughness: 20 });
      },
    },
    talent: {
      name: 'Ave Imperator',
      text:
        "The character with \"Military Merit\" gains ATK equal to 24% of Cerydra's ATK, and gives her 1 Charge with every Basic ATK or Skill (not during Coup de Main). After that character's attacks, she deals " +
        'Wind Additional DMG equal to 60% of her ATK, up to 20 times (reset by her Ultimate). Only the latest target has Military Merit; changing the target resets Charge to 0.',
      tags: ['additional'],
      target: 'none',
      params: {
        atk: table([0.18, 0.186, 0.192, 0.198, 0.204, 0.21, 0.2175, 0.225, 0.2325, 0.24, 0.246, 0.252, 0.258, 0.264, 0.27]),
        dmg: skill(0.6),
        charge: flat(1),
        maxProcs: flat(20),
      },
    },
    technique: {
      name: 'First-Move Advantage',
      text: 'At the start of the next battle, automatically uses the Skill once on the character with "Military Merit" without consuming Skill Points.',
      tags: [],
      target: 'singleAlly',
      params: {},
    },
  },

  traces: {
    minor: { windDmgBoost: 0.224, atkPct: 0.18, hpPct: 0.1 },
    a2: { name: 'Veni', text: "For every 100 of Cerydra's ATK above 2000, her CRIT DMG +18%, up to +360%." },
    a4: { name: 'Vidi', text: 'CRIT Rate +100%. While Charge is below its maximum, the Ultimate of the character with "Military Merit" gives 1 Charge, once per battle.' },
    a6: { name: 'Vici', text: 'Using the Skill gives SPD +20 to her and the teammate with "Military Merit" for 3 turns. That character\'s Basic ATK or Skill regenerates 5 Energy for Cerydra.' },
  },

  eidolons: {
    1: {
      name: 'Seize the Crowns of All',
      text: 'The character with "Military Merit" ignores 16% of DEF, and with "Peerage" Skill DMG ignores 20% more. Her Skill regenerates 2 Energy for its target.',
    },
    2: { name: 'Forge the Dreams of Many', text: 'The character with "Military Merit" deals 40% more DMG. While a teammate on the field has it, Cerydra\'s DMG +160%.' },
    3: { name: 'Torch the Laws of Old', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Remake the Realms of Men', text: "The Ultimate's DMG multiplier increases by 240%." },
    5: { name: 'Help and Hurt Repaid in Full', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: {
      name: 'A Journey Set Starward',
      text: 'The character with "Military Merit" gains All-Type RES PEN +20%, and the multiplier of its Additional DMG increases by 300%. While a teammate on the field has it, Cerydra\'s All-Type RES PEN +20%.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.resources[CHARGE] = 0;
    self.data[PROCS] = 0;
    const isHolder = (u: UnitState) => u.id === self.data[HOLDER];
    const teammateHolds = () => {
      const h = meritHolder(ctx);
      return !!h && h.id !== self.id && !isDeparted(h);
    };

    const own: StatModifier[] = [
      // Veni: full steps of 100 ATK above 2000.
      ...(ctx.traces.a2 ? [{ stat: 'critDmg' as const, value: () => Math.min(3.6, 0.18 * Math.max(0, Math.floor((api.total(self, 'atk') - 2000) / 100 + 1e-9))) }] : []),
      ...(ctx.traces.a4 ? [{ stat: 'critRate' as const, value: 1 }] : []),
      ...(ctx.eidolon >= 2 ? [{ stat: 'dmgBoost' as const, value: () => (teammateHolds() ? 1.6 : 0) }] : []),
      ...(ctx.eidolon >= 6 ? [{ stat: 'resPen' as const, value: () => (teammateHolds() ? 0.2 : 0) }] : []),
    ];
    if (own.length > 0) api.addAura(self, 'cerydra.passives', (u) => u.id === self.id, own);

    // Technique: one free Skill. After every battleStart effect, so all characters and light cones are ready for it.
    ctx.on('waveStart', ({ wave }) => {
      if (wave === 1 && ctx.techniqueUsed) api.useAbility(self, 'skill', supportTarget(ctx) ?? self);
    });

    ctx.on('coupDeMain', ({ unit, phase }) => {
      if (!isHolder(unit)) return;
      self.data[IN_COUP] = phase === 'start';
      if (phase === 'start') return;
      self.data[COUP_WORKS] = true;
      self.resources[CHARGE] = Math.max(0, chargeOf(self) - ctx.param('skill', 'need'));
      api.removeBuff(unit, PEERAGE);
      // Ode to Law (Cyrene, 3.7).
      if (odeScale(ctx) > 0) gainCharge(ctx, 1);
    });
    api.addAura(self, 'cerydra.ode', (u) => isHolder(u) && odeScale(ctx) > 0, [{ stat: 'critDmg', value: () => 0.3 * odeScale(ctx) }]);

    ctx.on('afterAction', ({ unit, slot }) => {
      if (!isHolder(unit) || !slot) return;
      if (BASIC_OR_SKILL.includes(slot)) {
        gainCharge(ctx, ctx.param('talent', 'charge'));
        if (ctx.traces.a6) api.gainEnergy(self, 5);
      }
      // Vidi: once per battle.
      if (slot === 'ult' && ctx.traces.a4 && !self.data[VIDI_DONE] && chargeOf(self) < ctx.param('skill', 'maxCharge')) {
        self.data[VIDI_DONE] = true;
        gainCharge(ctx, 1);
      }
    });

    // Talent: Additional DMG after each attack of the ally.
    ctx.on('afterAttack', (info) => {
      if (!isHolder(info.unit) || !self.alive || Number(self.data[PROCS]) >= ctx.param('talent', 'maxProcs')) return;
      const main = primaryTarget(ctx, info);
      const target = main?.alive ? main : attackedEnemies(info.unit, info.hits).find((e) => e.alive);
      if (!target) return;
      self.data[PROCS] = Number(self.data[PROCS]) + 1;
      api.dealDamage({
        source: self, target, label: 'Cerydra Ave Imperator', slot: 'talent', tags: ['additional'], element: 'wind', scaling: 'atk',
        multiplier: ctx.param('talent', 'dmg') + (ctx.eidolon >= 6 ? 3 : 0), ownRecord: true,
      });
    });
  },

  policy: cerydraPolicy,
};
