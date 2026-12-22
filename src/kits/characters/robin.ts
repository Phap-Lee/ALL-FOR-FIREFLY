/**
 * Robin — 5★ Harmony, Physical. Archetype: DMG% / ATK / CRIT DMG buffer who also hits after every
 * ally attack while she sings. 2.2 (no rework; same kit in 4.7 live and 4.7.55 beta).
 *
 * Shows (2.2 engine additions):
 *  - Leaving the Action Order: her Ultimate takes her off the timeline (api.leaveTimeline) and puts a
 *    "Concerto" countdown there instead: a summon with a FIXED SPD of 90 (SummonDef.fixedSpd). When the
 *    countdown's turn comes, the countdown is removed (api.removeSummon) and Robin comes back with an
 *    empty gauge (api.rejoinTimeline), so she acts right away.
 *  - A live ATK buff for the team worth a % of HER ATK plus a flat amount. Her own ATK is read without
 *    this buff (a guard stops the buff from counting itself).
 *  - Additional DMG with a fixed CRIT Rate / CRIT DMG (DamageRequest.fixedCrit), logged as Robin's own
 *    damage even though it happens inside the ally's attack (DamageRequest.ownRecord).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { attackedEnemies } from '../helpers';
import { autoTargetEnemy, multiHit } from '../runtime';

const ARIA = 'robin.aria';
const CONCERTO = 'robin.concerto';
const COUNTDOWN = 'robin.concertoCountdown';
/** self.data keys */
const COUNTDOWN_ID = 'robinCountdownId';
const E6_LEFT = 'robinE6Left';

export const inConcerto = (u: UnitState): boolean => u.buffs.some((b) => b.def.id === CONCERTO);
const hasAriaFrom = (u: UnitState, robin: UnitState) => u.buffs.some((b) => b.def.id === ARIA && b.sourceId === robin.id);

/** Skill every time her Aria is gone (it lasts 3 of her turns), Basic ATK otherwise. Ultimate whenever ready. */
const robinPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (ctx.api.sp > 0 && !hasAriaFrom(ctx.self, ctx.self)) return { slot: 'skill', target: ctx.self };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

/** Concerto ends: the countdown goes away and Robin acts right now. */
function endConcerto(ctx: KitContext): void {
  const { api, self } = ctx;
  api.removeBuff(self, CONCERTO);
  const id = self.data[COUNTDOWN_ID] as string | undefined;
  const countdown = id ? api.unit(id) : undefined;
  if (countdown) api.removeSummon(countdown);
  self.data[COUNTDOWN_ID] = undefined;
  api.rejoinTimeline(self, 0);
}

export const robin: CharacterKit = {
  id: 'robin',
  name: 'Robin',
  rarity: 5,
  signatureLightCone: 'flowing-nightglow',
  path: 'harmony',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.2',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1309',
      'https://static.nanoka.cc/hsr/4.7/en/character/1309.json',
      'https://honkai-star-rail.fandom.com/wiki/Vox_Harmonique,_Opus_Cosmique',
    ],
    notes: [
      'No rework and no EX Eidolon: 4.7 live and 4.7.55 beta have the same kit.',
      'Wiki: when an ally attacks several enemies, the Concerto Additional DMG hits ONE random enemy that the attack hit. It is Additional DMG, so it is not Ultimate DMG.',
      'The Concerto Additional DMG uses a fixed CRIT Rate 100% and CRIT DMG 150% (E6: +450% for up to 8 hits per Ultimate); her own CRIT stats do not count. Her DMG% and RES PEN still count.',
      'While in Concerto she is off the Action Order (no turns, Action Advance does nothing). The countdown has a fixed SPD of 90 (111.1 AV) that no SPD buff changes. When it ends she acts right away.',
      'Confirmed by lee 2026-12-18: the Concerto ATK buff follows Robin\'s current ATK in real time (not counting the buff itself), it is not a snapshot.',
      'E4 dispels Crowd Control debuffs from allies: enemies here never put those on allies, so only the Effect RES +50% is modelled.',
      'Confirmed by lee 2026-12-19: The Concerto Additional DMG follows attacks of every ally unit (characters, summons such as Lightning-Lord or Numby, memosprites), not only characters.',
      'Confirmed by lee 2026-12-19: The Talent\'s 2 Energy (E2: 3) per ally attack is boosted by Energy Regeneration Rate, and also counts Robin\'s own attacks.',
      'Confirmed by lee 2026-12-19: Default policy: Skill whenever her Aria buff is gone (every third turn), Basic ATK otherwise; Ultimate whenever ready.',
    ],
  },
  baseStats: { hp: 1280.664, atk: 640.332, def: 485.1, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 160, max: 160 },

  abilities: {
    basic: {
      name: 'Wingflip White Noise',
      text: "Deals Physical DMG equal to 100% of Robin's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.33, 0.33, 0.34], { toughness: 10 });
      },
    },
    skill: {
      name: "Pinion's Aria",
      text: "Increases DMG dealt by all allies by 50% for 3 turns. This duration decreases by 1 at the start of Robin's every turn.",
      tags: [],
      // Self in the game's data: a field effect that aims at nobody (lee 2026-12-22).
      target: 'self',
      energy: 30,
      params: { dmg: skill(0.5), turns: flat(3) },
      run(a) {
        const { api, self } = a;
        const aria: BuffDef = {
          id: ARIA, name: 'Aria', kind: 'buff', duration: a.param('skill', 'turns'), tick: 'sourceTurnStart',
          modifiers: [{ stat: 'dmgBoost', value: a.param('skill', 'dmg') }],
        };
        // A field effect: it also reaches a Departed ally (Moze, lee 2026-12-19).
        for (const u of api.allies(self, { includeDeparted: true })) api.addBuff(u, aria, { source: self, field: true });
        if (a.traces.a6) api.gainEnergy(self, 5);
      },
    },
    ult: {
      name: 'Vox Harmonique, Opus Cosmique',
      text:
        'Robin enters Concerto and makes all teammates immediately take action. While in Concerto, all allies\' ATK +22.8% of Robin\'s ATK plus 200, and after every ' +
        "ally attack Robin deals Physical Additional DMG equal to 120% of her ATK (fixed CRIT Rate 100%, CRIT DMG 150%). She cannot act until Concerto ends; the countdown has a fixed SPD of 90. " +
        'When it ends she acts right away.',
      tags: [],
      // Self in the game's data: a field effect that aims at nobody (lee 2026-12-22).
      target: 'self',
      energy: 5,
      params: {
        atkPct: table([0.152, 0.1596, 0.1672, 0.1748, 0.1824, 0.19, 0.1995, 0.209, 0.2185, 0.228, 0.2356, 0.2432, 0.2508, 0.2584, 0.266]),
        atkFlat: table([50, 65, 80, 95, 110, 125, 143.75, 162.5, 181.25, 200, 215, 230, 245, 260, 275]),
        dmg: ult(1.2),
        critRate: flat(1),
        critDmg: flat(1.5),
        countdownSpd: flat(90),
      },
      canUse: (ctx) => !inConcerto(ctx.self),
      run(a) {
        const { api, self } = a;
        api.addBuff(self, { id: CONCERTO, name: 'Concerto', kind: 'buff', dispellable: false }, { source: self });
        self.data[E6_LEFT] = 8;
        // E4: Crowd Control dispel (nothing to dispel here) + Effect RES +50% while in Concerto (aura below).
        // "All other ally characters": memosprites are not advanced (lee 2026-12-20); her buffs still reach them.
        for (const u of api.allies(self)) if (u.id !== self.id && u.kind === 'character') api.advanceAction(u, 1, self);
        api.leaveTimeline(self);
        const countdown = api.addSummon(self, {
          id: COUNTDOWN,
          name: 'Concerto',
          spd: a.param('ult', 'countdownSpd'),
          fixedSpd: true,
          countdown: true,
          label: 'Robin Concerto ends',
          canAct: () => false,
          onTurn: () => {},
        });
        self.data[COUNTDOWN_ID] = countdown.id;
      },
    },
    talent: {
      name: 'Tonal Resonance',
      text: "Increases all allies' CRIT DMG by 20%. After allies attack enemy targets, Robin regenerates 2 Energy.",
      tags: [],
      target: 'none',
      params: {
        critDmg: table([0.05, 0.065, 0.08, 0.095, 0.11, 0.125, 0.14375, 0.1625, 0.18125, 0.2, 0.215, 0.23, 0.245, 0.26, 0.275]),
        energy: flat(2),
      },
    },
    technique: {
      name: 'Overture of Inebriation',
      text: 'After entering battle with the Technique\'s dimension, Robin regenerates 5 Energy at the start of each wave.',
      tags: [],
      target: 'none',
      params: { energy: flat(5) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, hpPct: 0.18, spdFlat: 5 },
    a2: { name: 'Coloratura Cadenza', text: 'When the battle begins, action advances this character by 25%.' },
    a4: { name: 'Impromptu Flourish', text: 'While Concerto is active, the CRIT DMG of all allies\' Follow-Up ATKs increases by 25%.' },
    a6: { name: 'Sequential Passage', text: 'When using Skill, additionally regenerates 5 Energy.' },
  },

  eidolons: {
    1: { name: 'Land of Smiles', text: "While Concerto is active, all allies' All-Type RES PEN increases by 24%." },
    2: { name: 'Afternoon Tea For Two', text: "While Concerto is active, all allies' SPD increases by 16%. The Talent's Energy Regeneration additionally increases by 1." },
    3: { name: 'Inverted Tuning', text: 'Skill +2, Ultimate +2.', levelBoosts: { skill: 2, ult: 2 } },
    4: { name: 'Raindrop Key', text: 'The Ultimate dispels Crowd Control debuffs from all allies. While Concerto is active, all allies\' Effect RES +50%.' },
    5: { name: "Lonestar's Lament", text: 'Basic ATK +1, Talent +2.', levelBoosts: { basic: 1, talent: 2 } },
    6: {
      name: 'Moonless Midnight',
      text: 'While Concerto is active, the CRIT DMG of the Ultimate\'s Physical Additional DMG increases by 450%. Up to 8 times; the count resets every time the Ultimate is used.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isTeam = (u: UnitState) => u.side === self.side;
    const singing = () => inConcerto(self);

    // Talent: CRIT DMG for all allies.
    api.addAura(self, 'robin.talent', isTeam, [{ stat: 'critDmg', value: ctx.param('talent', 'critDmg') }]);

    // Concerto: ATK = X% of Robin's ATK + flat. Robin's ATK is read without this buff (guard).
    let reading = false;
    const concertoAtk = (): number => {
      if (!singing() || reading) return 0;
      reading = true;
      try {
        return ctx.param('ult', 'atkPct') * api.total(self, 'atk') + ctx.param('ult', 'atkFlat');
      } finally {
        reading = false;
      }
    };
    api.addAura(self, 'robin.concerto', isTeam, [
      { stat: 'atkFlat', value: concertoAtk, conversion: true },
      ...(ctx.traces.a4 ? [{ stat: 'critDmg' as const, value: () => (singing() ? 0.25 : 0), when: { tags: ['followUp' as const] } }] : []),
      ...(ctx.eidolon >= 1 ? [{ stat: 'resPen' as const, value: () => (singing() ? 0.24 : 0) }] : []),
      ...(ctx.eidolon >= 2 ? [{ stat: 'spdPct' as const, value: () => (singing() ? 0.16 : 0) }] : []),
      ...(ctx.eidolon >= 4 ? [{ stat: 'effectRes' as const, value: () => (singing() ? 0.5 : 0) }] : []),
    ]);

    ctx.on('battleStart', () => {
      if (ctx.traces.a2) api.advanceAction(self, 0.25, self);
    });
    ctx.on('waveStart', () => {
      if (ctx.techniqueUsed) api.gainEnergy(self, ctx.param('technique', 'energy'));
    });

    // The countdown's turn: Concerto ends and Robin acts right away.
    ctx.on('summonTurnStart', ({ unit }) => {
      if (unit.id === self.data[COUNTDOWN_ID]) endConcerto(ctx);
    });

    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.side !== self.side || !self.alive) return;
      const foes = attackedEnemies(self, hits);
      if (foes.length === 0) return;
      // Talent Energy, for every ally attack on enemies.
      api.gainEnergy(self, ctx.param('talent', 'energy') + (ctx.eidolon >= 2 ? 1 : 0));
      // Concerto Additional DMG on one random enemy the attack hit.
      if (!singing()) return;
      const alive = foes.filter((f) => f.alive);
      if (alive.length === 0) return;
      const target = alive.length === 1 ? alive[0]! : alive[Math.min(alive.length - 1, Math.floor(api.rng() * alive.length))]!;
      let critDmg = ctx.param('ult', 'critDmg');
      const left = Number(self.data[E6_LEFT] ?? 0);
      if (ctx.eidolon >= 6 && left > 0) {
        critDmg += 4.5;
        self.data[E6_LEFT] = left - 1;
      }
      api.dealDamage({
        source: self,
        target,
        label: 'Robin Concerto',
        // No slot: it is Additional DMG, not Ultimate DMG (the timeline shows "Additional DMG").
        tags: ['additional'],
        element: 'physical',
        scaling: 'atk',
        multiplier: ctx.param('ult', 'dmg'),
        fixedCrit: { rate: ctx.param('ult', 'critRate'), dmg: critDmg },
        ownRecord: true,
      });
    });
  },

  policy: robinPolicy,
};
