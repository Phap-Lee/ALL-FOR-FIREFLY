/**
 * Trailblazer (Remembrance) — 5★ Remembrance, Ice. The male Trailblazer's fourth Path (3.0). Archetype:
 * memosprite support. The memosprite Mem gives every ally CRIT DMG, fills its "Charge" from the Energy the
 * whole team regenerates, and at 100% Charge gives one ally a 100% Action Advance and "Mem's Support": every
 * instance of DMG that ally deals is followed by True DMG equal to 28% of it.
 *
 * Shows (3.0 engine additions):
 *  - A memosprite that does the Trailblazer's Ultimate damage ("Mem is the attacker of this ability"): the hit's
 *    `source` is Mem, inside the Trailblazer's Ultimate action.
 *  - "For every 1 instance of DMG dealt": the `damageDealt` event, which also covers Break DMG, Super Break,
 *    DoTs and Additional DMG. True DMG (tag 'trueDmg', fixedDamage) is not affected by anything and does not
 *    trigger itself again.
 *  - A support memosprite action aimed at an ally (MemospriteAction target 'singleAlly').
 *
 * The Trailblazer's Eidolons come free with the story, so the UI starts this kit at E6 (`defaultEidolon: 6`).
 */
import { basic, flat, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, MemospriteAction, MemospriteDef, RotationPolicy, UnitState } from '../../core/types';
import { attackerOf } from '../helpers';
import { DEMIURGE, odeScale, queueDemiurge } from '../odes';
import { randomEnemy, autoTargetEnemy } from '../runtime';

const NAME = 'Trailblazer (Remembrance)';
export const MEM = 'tb-remembrance.mem';
export const MEM_SUPPORT = 'tb-remembrance.memsSupport';
export const EPIC = 'tb-remembrance.epic';
const MEM_AURA = 'tb-remembrance.friendsTogether';
/** self.data keys. */
const FIRST_SUMMON_DONE = 'tbrFirstSummonDone';
const E2_USED = 'tbrE2Used';
/** Mem's data key for its Charge (0 to 1). */
export const CHARGE = 'charge';

export const memOf = (ctx: KitContext): UnitState | undefined => {
  const m = ctx.api.memospriteOf(ctx.self);
  return m && m.defId === MEM ? m : undefined;
};
export const chargeOf = (mem: UnitState | undefined): number => Number(mem?.data[CHARGE] ?? 0);
const epicStacks = (u: UnitState) => u.buffs.find((b) => b.def.id === EPIC)?.stacks ?? 0;

/**
 * Lemme! Help You! target: the ally in data.skillTargetId (picked in the team planner), else the teammate character with the
 * highest ATK, else the Trailblazer.
 */
export function memSupportTarget(ctx: KitContext): UnitState {
  const { api, self } = ctx;
  const others = api.allies(self).filter((u) => u.id !== self.id && u.kind === 'character');
  const preferred = self.data.skillTargetId as string | undefined;
  const best = others.reduce<UnitState | undefined>((b, u) => (!b || api.total(u, 'atk') > api.total(b, 'atk') ? u : b), undefined);
  return others.find((u) => u.id === preferred) ?? best ?? self;
}

/** Give Mem Charge (capped at 100%). Reaching 100%, or gaining more while at 100%, makes Mem act right away. */
export function addCharge(ctx: KitContext, amount: number): void {
  const mem = memOf(ctx);
  if (!mem || amount <= 0) return;
  const before = chargeOf(mem);
  mem.data[CHARGE] = Math.min(1, before + amount);
  if (chargeOf(mem) >= 1 - 1e-9) ctx.api.advanceAction(mem, 1, ctx.self);
}

/** True DMG multiplier of Mem's Support for a holder (A6 Max Energy bonus, E4 for 0 Max Energy). */
export function supportMultiplier(ctx: KitContext, holder: UnitState): number {
  const { api } = ctx;
  // A memosprite holder (E1) uses its memomaster's Max Energy (lee 2026-12-20).
  const ref = holder.kind === 'memosprite' ? (api.memomasterOf(holder) ?? holder) : holder;
  const maxEnergy = api.maxEnergy(ref);
  let mult = ctx.param('memoSkill', 'trueDmg');
  if (ctx.traces.a6 && maxEnergy > 100) mult += Math.min(0.2, 0.02 * Math.floor((maxEnergy - 100) / 10));
  if (ctx.eidolon >= 4 && maxEnergy === 0) mult += 0.06;
  return mult;
}

function supportDef(ctx: KitContext): BuffDef {
  return { id: MEM_SUPPORT, name: "Mem's Support", kind: 'buff', duration: ctx.param('memoSkill', 'turns') };
}

function memospriteDef(ctx: KitContext): MemospriteDef {
  const { api, self } = ctx;
  return {
    id: MEM,
    name: 'Mem',
    spd: ctx.param('talent', 'memSpd'),
    maxHp: ctx.param('talent', 'hpPct') * api.sheetTotal(self, 'hp') + ctx.param('talent', 'hpFlat'),
    // Aggro 200 like a character (lee 2026-12-20; nanoka lists 100).
    taunt: 200,
    action: (mem): MemospriteAction => {
      if (chargeOf(mem) >= 1 - 1e-9) {
        const target = memSupportTarget(ctx);
        return {
          label: 'Mem Lemme! Help You!',
          tags: [],
          target: 'singleAlly',
          wanted: target,
          energy: 10,
          run(m, t) {
            m.data[CHARGE] = 0;
            if (t.id !== m.id) api.advanceAction(t, ctx.param('memoSkill', 'advance'), m);
            const holders = [t];
            // E1: also on the target's memosprite / memomaster (does not stack: one copy each).
            if (ctx.eidolon >= 1) {
              const partner = t.kind === 'memosprite' ? api.memomasterOf(t) : api.memospriteOf(t);
              if (partner) holders.push(partner);
            }
            for (const h of holders) {
              api.addBuff(h, supportDef(ctx), { source: self, modifiers: ctx.eidolon >= 1 ? [{ stat: 'critRate', value: 0.1 }] : undefined });
            }
          },
        };
      }
      return {
        label: 'Mem Baddies! Trouble!',
        tags: ['memosprite'],
        target: 'allEnemies',
        energy: 10,
        run(m) {
          if (ctx.traces.a4) addCharge(ctx, 0.05);
          const hit = (t: UnitState, multiplier: number, toughness: number) =>
            api.dealDamage({ source: m, target: t, label: 'Mem Baddies! Trouble!', slot: 'memoSkill', tags: ['memosprite'], element: 'ice', scaling: 'atk', multiplier, toughness });
          for (let i = 0; i < ctx.param('memoSkill', 'bounces'); i++) {
            const t = randomEnemy({ ...ctx, self: m });
            if (t) hit(t, ctx.param('memoSkill', 'bounce'), 5);
          }
          for (const t of api.enemies(m)) hit(t, ctx.param('memoSkill', 'aoe'), 10);
        },
      };
    },
  };
}

/** Summon Mem if absent (Skill, Ultimate). Returns Mem and whether it is new. */
function summonMem(ctx: KitContext): { mem: UnitState; fresh: boolean } {
  const { api, self } = ctx;
  const old = memOf(ctx);
  if (old) return { mem: old, fresh: false };
  const mem = api.summonMemosprite(self, memospriteDef(ctx));
  mem.data[CHARGE] = 0;
  // Memosprite Talent "Friends! Together!": all allies' CRIT DMG + 12% of Mem's CRIT DMG + 24%, while Mem is here.
  // Read without converted CRIT DMG (this bonus is itself marked converted, so it never counts itself).
  api.addAura(mem, MEM_AURA, (u) => u.side === self.side, [
    {
      stat: 'critDmg',
      conversion: true,
      value: () => ctx.param('memoTalent', 'cdPct') * api.getStat(mem, 'critDmg', undefined, { excludeConversion: true }) + ctx.param('memoTalent', 'cdFlat'),
    },
  ]);
  let charge = ctx.param('memoTalent', 'summonCharge');
  if (ctx.traces.a2 && !self.data[FIRST_SUMMON_DONE]) charge += ctx.param('technique', 'firstCharge');
  self.data[FIRST_SUMMON_DONE] = true;
  addCharge(ctx, charge);
  return { mem, fresh: true };
}

/** Skill to summon Mem when it is absent, Enhanced Basic ATK with Epic, else Basic ATK. Ultimate when ready. */
const tbrPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (!memOf(ctx) && ctx.api.sp > 0) return { slot: 'skill' };
    if (memOf(ctx) && epicStacks(ctx.self) > 0) return { slot: 'enhancedBasic' };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const trailblazerRemembrance: CharacterKit = {
  id: 'trailblazer-remembrance',
  name: NAME,
  rarity: 5,
  defaultEidolon: 6,
  path: 'remembrance',
  element: 'ice',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.0',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/8007',
      'https://static.nanoka.cc/hsr/4.7/en/character/8007.json',
      'https://honkai-star-rail.fandom.com/wiki/Lemme!_Help_You!',
      'https://honkai-star-rail.fandom.com/wiki/Together,_Mem!',
      'https://honkai-star-rail.fandom.com/wiki/Almighty_Companion',
    ],
    notes: [
      'Confirmed by lee 2026-12-22: a Joint ATK is 2 attacks inside 1 action, the Trailblazer first, then Mem. "After an ally attacks" effects fire twice (Robin, Tribbie, The Herta, Moze, Feixiao, Super Break, ...); buffs on only one of the two, "uses a Basic ATK / Skill / Ultimate" effects and "takes action" effects count it once.',
      'Confirmed by lee 2026-12-20: Default policy: Skill only to summon Mem (when it is absent and there is a Skill Point), Enhanced Basic ATK when he has Epic, else Basic ATK; Ultimate whenever ready. Mem\'s Support goes to the highest-ATK teammate (or data.skillTargetId, picked in the team planner).',
      'Confirmed by lee 2026-12-20: Charge from team Energy is fractional (Energy gained / 10 %), from every ally incl. the Trailblazer and fixed Energy, only while Mem is out.',
      'Confirmed by lee 2026-12-20: Mem\'s Support follows every non-True-DMG damage instance of the holder (final damage). Friends! Together! reads Mem\'s live CRIT DMG without converted CRIT DMG.',
      'Confirmed by lee 2026-12-20: E1 on a memosprite uses its memomaster\'s Max Energy for A6/E4; the E1 +10% CRIT Rate lives on each Mem\'s Support copy for its 3 turns.',
      'Confirmed by lee 2026-12-20: E2 triggers on another memosprite\'s own action AND its part of a Joint ATK (Aglaea\'s Enhanced Basic ATK), once per Trailblazer turn. E4 "uses an ability" = Basic ATK, Skill or Ultimate (extra turns too), not follow-ups or Counters.',
      'Confirmed by lee 2026-12-20: Baddies! Trouble!: 4 random bounces of 5 Toughness each, then 10 to all.',
      'Confirmed by lee 2026-12-20: Mem\'s aggro is 200, like a character (nanoka\'s memosprite.aggro says 100).',
      'Male Trailblazer (nanoka id 8007; the female one, 8008, has the same kit). No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).',
      'Starts at E6 when picked: the Trailblazer\'s Eidolons come from the story, not from pulls.',
      'The live kit includes the later Bonus Ability "Unfinished Epilogue" (wiki: added in 3.7, unlocked by a mission): it is always on here.',
      'Toughness (nanoka / wiki): Basic ATK 10, Ultimate 20 to all (dealt by Mem), Enhanced Basic ATK 5 + 5 to all (Trailblazer, then Mem), Baddies! Trouble! 5 per bounce and 10 to all. Technique none.',
      'Energy (nanoka): Basic ATK 20, Skill 30, Enhanced Basic ATK 30 (+1 Skill Point), Ultimate 5, Mem\'s Memosprite Skills 10 for the Trailblazer. Max Energy 160.',
      'Confirmed by lee 2026-12-22: Mem\'s base Max HP comes from the Trailblazer\'s Max HP before the battle. In-battle Max HP buffs count only when they reach Mem itself.',
      'Mem: aggro 200, SPD 130, Max HP 80% of the Trailblazer\'s + 640. Memosprite Skill and Talent max Lv6 (E3/E5 +1).',
      'Wiki: "Mem is the attacker" of the Ultimate. Energy past an ally\'s maximum gives no Charge. At 100% Charge, gaining more Charge makes Mem act right away again.',
      'Knock-downs are not simulated (HP never drops below 1, memosprites too), so Mem never leaves and "No... Regrets" (25% advance when Mem disappears) never happens.',
      'Mem\'s Support True DMG is the HOLDER\'s damage (it is dealt by them), so it counts toward that ally in the results, inside the same action.',
      'Ode to Genesis (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1047.816, atk: 543.312, def: 630.63, spd: 103 },
  ultResource: { key: 'energy', label: 'Energy', cost: 160, max: 160 },
  buffTarget: { uses: 'Mem\'s Support', auto: 'highest ATK' },
  maxLevels: { memoSkill: 6, memoTalent: 6 },

  abilities: {
    basic: {
      name: 'Leave It to Me!',
      text: "Deals Ice DMG equal to 100% of Trailblazer's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    enhancedBasic: {
      name: 'Together, We Script Tomorrow!',
      text:
        "Consumes 1 Epic. Trailblazer and Mem launch a Joint ATK, dealing Ice DMG to all enemies equal to 120% of Trailblazer's ATK and 120% of Mem's ATK respectively. Then Mem gains 10% Charge.",
      tags: ['basic'],
      target: 'allEnemies',
      sp: 1,
      energy: 30,
      toughness: { main: 10, all: 10 },
      params: { dmg: basic(1.2), memDmg: basic(1.2), charge: flat(0.1) },
      canUse: (ctx) => epicStacks(ctx.self) > 0 && !!memOf(ctx),
      run(a) {
        const { api, self } = a;
        const epic = api.getBuff(self, EPIC);
        if (epic) {
          epic.stacks -= 1;
          if (epic.stacks <= 0) api.removeBuff(self, EPIC);
        }
        for (const t of api.enemies(self)) a.hit(t, a.param('enhancedBasic', 'dmg'), { toughness: 5 });
        const mem = memOf(a);
        if (!mem) return;
        api.memospriteHalf(mem, () => api.enemies(self), (foes) => {
          for (const t of foes) {
            api.dealDamage({ source: mem, target: t, label: 'Mem Together, We Script Tomorrow!', slot: 'enhancedBasic', tags: ['basic'], element: 'ice', scaling: 'atk', multiplier: a.param('enhancedBasic', 'memDmg'), toughness: 5 });
          }
        });
        addCharge(a, a.param('enhancedBasic', 'charge'));
      },
    },
    skill: {
      name: 'I Choose You!',
      text: "Summons Mem. If Mem is already on the field, restores Mem's HP by 60% of its Max HP and grants Mem 10% Charge.",
      tags: [],
      target: 'self',
      energy: 30,
      params: {
        heal: table([0.3, 0.33, 0.36, 0.39, 0.42, 0.45, 0.4875, 0.525, 0.5625, 0.6, 0.63, 0.66, 0.69, 0.72, 0.75]),
        charge: flat(0.1),
      },
      run(a) {
        const { api, self } = a;
        const { mem, fresh } = summonMem(a);
        if (fresh) return;
        api.heal(self, mem, a.param('skill', 'heal') * api.maxHp(mem), 'Trailblazer I Choose You!');
        addCharge(a, a.param('skill', 'charge'));
      },
    },
    ult: {
      name: 'Together, Mem!',
      text: "Summons Mem. Grants Mem 40% Charge, then makes Mem deal Ice DMG equal to 240% of Mem's ATK to all enemies. Afterwards the Trailblazer gains 1 Epic (max 2).",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: table([1.2, 1.32, 1.44, 1.56, 1.68, 1.8, 1.95, 2.1, 2.25, 2.4, 2.52, 2.64, 2.76, 2.88, 3]), charge: flat(0.4), maxEpic: flat(2) },
      run(a) {
        const { api, self } = a;
        const { mem } = summonMem(a);
        addCharge(a, a.param('ult', 'charge'));
        const extra = a.eidolon >= 6 ? [{ stat: 'critRate' as const, value: 1 }] : undefined;
        for (const t of api.enemies(self)) {
          api.dealDamage({ source: mem, target: t, label: 'Mem Together, Mem!', slot: 'ult', tags: ['ult'], element: 'ice', scaling: 'atk', multiplier: a.param('ult', 'dmg'), toughness: 20, extraModifiers: extra });
        }
        // Unfinished Epilogue.
        api.addBuff(self, { id: EPIC, name: 'Epic', kind: 'buff', dispellable: false, maxStacks: a.param('ult', 'maxEpic') }, { source: self });
      },
    },
    talent: {
      name: 'Almighty Companion',
      text: "Mem has an initial SPD of 130 and a Max HP equal to 80% of Trailblazer's Max HP plus 640. For every 10 Energy regenerated by all allies in total, Mem gains 1% Charge.",
      tags: [],
      target: 'none',
      params: {
        memSpd: flat(130),
        hpPct: table([0.5, 0.53, 0.56, 0.59, 0.62, 0.65, 0.6875, 0.725, 0.7625, 0.8, 0.83, 0.86, 0.89, 0.92, 0.95]),
        energyPerPct: flat(10),
        hpFlat: table([400, 424, 448, 472, 496, 520, 550, 580, 610, 640, 664, 688, 712, 736, 760]),
      },
    },
    memoSkill: {
      name: 'Baddies! Trouble! / Lemme! Help You!',
      text:
        "Baddies! Trouble!: 4 instances of Ice DMG equal to 36% of Mem's ATK to random enemies, then 90% of Mem's ATK to all enemies. " +
        'Lemme! Help You! (at 100% Charge): advances one ally\'s action by 100% (not on Mem itself) and grants "Mem\'s Support" for 3 turns: every instance of DMG they deal is followed by True DMG equal to 28% of it.',
      tags: ['memosprite'],
      target: 'allEnemies',
      energy: 10,
      params: {
        bounce: basic(0.36),
        bounces: flat(4),
        aoe: basic(0.9),
        trueDmg: table([0.18, 0.2, 0.22, 0.24, 0.26, 0.28, 0.3, 0.32, 0.34, 0.36]),
        turns: flat(3),
        advance: flat(1),
      },
    },
    memoTalent: {
      name: 'Friends! Together!',
      text:
        "All allies' CRIT DMG increases by 12% of Mem's CRIT DMG plus 24%. Below 100% Charge Mem uses Baddies! Trouble!; at 100% it acts right away and uses Lemme! Help You!. " +
        'When summoned, Mem gains 50% Charge (Go, Mem, Go!). When Mem disappears, the Trailblazer\'s action advances by 25% (No... Regrets).',
      tags: [],
      target: 'none',
      params: {
        cdPct: basic(0.12),
        cdFlat: basic(0.24),
        summonCharge: flat(0.5),
        leaveAdvance: flat(0.25),
      },
    },
    technique: {
      name: 'Memories Back as Echoes',
      text: "After entering battle, delays all enemies' actions by 50%, then deals Ice DMG equal to 100% of Trailblazer's ATK to all enemies.",
      tags: ['technique'],
      target: 'allEnemies',
      params: { delay: flat(0.5), dmg: flat(1), firstCharge: flat(0.4) },
    },
  },

  traces: {
    minor: { critDmg: 0.373, atkPct: 0.14, hpPct: 0.14 },
    a2: { name: "Rhapsode's Scepter", text: "When the battle starts, Trailblazer's action advances by 30%. When Mem is first summoned, grants Mem 40% Charge." },
    a4: { name: 'Petite Parable', text: 'When using Baddies! Trouble!, Mem immediately gains 5% Charge.' },
    a6: {
      name: 'Magnets and Long Chains',
      text: "When the Max Energy of an ally with Mem's Support exceeds 100, every 10 excess Energy increases the True DMG multiplier by 2%, up to 20%.",
    },
  },

  eidolons: {
    1: {
      name: 'Narrator of the Present',
      text: "Allies with Mem's Support get CRIT Rate +10%. Mem's Support also applies to the target's memosprite / memomaster (does not stack).",
    },
    2: { name: 'Gleaner of the Past', text: 'When ally memosprites (other than Mem) take action, Trailblazer regenerates 8 Energy, once per turn (resets at the start of his turn).' },
    3: { name: 'Chanter of the Future', text: 'Skill +2, Talent +2, Memosprite Talent +1.', levelBoosts: { skill: 2, talent: 2, memoTalent: 1 } },
    4: {
      name: 'Dancer of the Muse',
      text: "When an ally with 0 Max Energy actively uses an ability, Mem gains 3% Charge, and their Mem's Support True DMG multiplier increases by 6%.",
    },
    5: { name: 'Seamster of the Ode', text: 'Ultimate +2, Basic ATK +1, Memosprite Skill +1.', levelBoosts: { ult: 2, basic: 1, memoSkill: 1 } },
    6: { name: 'Bearer of the Revelation', text: "Ultimate's CRIT Rate is set at 100%." },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      if (ctx.traces.a2) api.advanceAction(self, 0.3, self);
      if (!ctx.techniqueUsed) return;
      for (const e of api.enemies(self)) api.delayAction(e, ctx.param('technique', 'delay'), self);
      for (const e of api.enemies(self)) {
        api.dealDamage({ source: self, target: e, label: 'Trailblazer Memories Back as Echoes', slot: 'technique', tags: ['technique'], element: 'ice', scaling: 'atk', multiplier: ctx.param('technique', 'dmg') });
      }
    });

    // Talent: Charge from the Energy every ally regenerates (Energy past the maximum gives none).
    ctx.on('energyChanged', ({ unit, delta }) => {
      if (delta <= 0 || unit.side !== self.side || !memOf(ctx)) return;
      addCharge(ctx, (delta / ctx.param('talent', 'energyPerPct')) * 0.01);
    });

    // Mem's Support: True DMG after every instance of DMG the holder deals.
    ctx.on('damageDealt', ({ result }) => {
      const src = result.request.source;
      if (result.damage <= 0 || result.request.tags.includes('trueDmg')) return;
      if (!src.buffs.some((b) => b.def.id === MEM_SUPPORT && b.sourceId === self.id)) return;
      const target = result.request.target;
      if (!target.alive) return;
      api.dealDamage({
        source: src, target, label: "Mem's Support (True DMG)", tags: ['trueDmg'], element: result.request.element, scaling: 'atk', multiplier: 0,
        fixedDamage: result.damage * supportMultiplier(ctx, src),
      });
    });

    // Ode to Genesis (Cyrene, 3.7): ATK and CRIT Rate from Demiurge for him and Mem, and a Minuet after his Enhanced Basic ATK.
    const demiurge = () => api.allies(self, { includeDeparted: true }).find((u) => u.defId === DEMIURGE);
    api.addAura(self, 'trailblazerRemembrance.ode', (u) => (u.id === self.id || u.id === memOf(ctx)?.id) && odeScale(ctx) > 0, [
      { stat: 'atkFlat', conversion: true, value: () => { const d = demiurge(); return d ? 0.16 * odeScale(ctx) * api.maxHp(d) : 0; } },
      { stat: 'critRate', conversion: true, value: () => { const d = demiurge(); return d ? 0.72 * odeScale(ctx) * api.getStat(d, 'critRate', undefined, { excludeConversion: true }) : 0; } },
    ]);
    ctx.on('afterAction', ({ unit, slot }) => {
      const d = demiurge();
      if (unit.id === self.id && slot === 'enhancedBasic' && d && odeScale(ctx) > 0) queueDemiurge(api, d, 'genesis');
    });

    // No... Regrets.
    ctx.on('memospriteRemoved', ({ unit, owner }) => {
      if (owner.id === self.id && unit.defId === MEM) api.advanceAction(self, ctx.param('memoTalent', 'leaveAdvance'), self);
    });

    if (ctx.eidolon >= 2) {
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id) self.data[E2_USED] = false;
      });
      const give = () => {
        if (self.data[E2_USED]) return;
        self.data[E2_USED] = true;
        api.gainEnergy(self, 8);
      };
      // A memosprite's own action...
      ctx.on('beforeAction', ({ unit }) => {
        if (unit.kind === 'memosprite' && unit.side === self.side && unit.defId !== MEM) give();
      });
      // ...or its part of a Joint ATK (Aglaea's Enhanced Basic ATK) counts too (lee 2026-12-20).
      ctx.on('afterAttack', ({ unit, hits }) => {
        const attacker = attackerOf(unit, hits);
        if (attacker.side === self.side && attacker.kind === 'memosprite' && attacker.defId !== MEM) give();
      });
    }

    if (ctx.eidolon >= 4) {
      ctx.on('beforeAction', ({ unit, kind }) => {
        if (unit.side !== self.side || unit.kind !== 'character' || api.maxEnergy(unit) !== 0) return;
        if (kind === 'turn' || kind === 'extraTurn' || kind === 'ult') addCharge(ctx, 0.03);
      });
    }
  },

  policy: tbrPolicy,
};
