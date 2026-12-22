/**
 * Tribbie — 5★ Harmony, Quantum. Archetype: RES PEN buffer whose Ultimate Zone makes every ally attack
 * deal extra Quantum Additional DMG, plus an AoE Follow-Up ATK after each teammate's Ultimate. All her
 * damage scales on her Max HP. 3.1. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows:
 *  - A team-wide buff that lives on her ("Numinosity": all allies' RES PEN while she has it) and a Zone
 *    (a buff on her, counting down at the start of HER turns) read by auras on the team and the enemies.
 *  - Additional DMG after EVERY ally attack ("for every 1 target hit, 1 instance on the hit target with the
 *    highest HP"), logged as Tribbie's own damage (DamageRequest.ownRecord), like Robin\'s Concerto.
 *  - True DMG dealt by the ATTACKER (E1: "ally targets additionally deal True DMG"), so it counts for them.
 *  - A Follow-Up ATK fired by other characters' Ultimates, once per character until her own Ultimate.
 *  - Max HP that grows with the whole team's Max HP (A4), read live with a guard so it never counts itself.
 */
import { basic, flat, skill } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { attackedEnemies, isMemospriteOf } from '../helpers';
import { odeScale } from '../odes';
import { autoTargetEnemy } from '../runtime';

export const NUMINOSITY = 'tribbie.numinosity';
export const ZONE = 'tribbie.zone';
export const A2_BUFF = 'tribbie.lamb';
/** self.data key: ids of the characters whose Ultimate already gave a Follow-Up ATK since her last Ultimate. */
const FUA_USED = 'tribbieFuaUsed';

export const hasNuminosity = (u: UnitState): boolean => u.buffs.some((b) => b.def.id === NUMINOSITY);
export const tribbieZone = (u: UnitState): boolean => u.buffs.some((b) => b.def.id === ZONE);

function numinosityDef(turns: number): BuffDef {
  // "This duration decreases by 1 at the start of this unit's every turn."
  return { id: NUMINOSITY, name: 'Numinosity', kind: 'buff', dispellable: false, duration: turns, tick: 'holderTurnStart' };
}

/** Skill whenever Numinosity is gone (it lasts 3 of her turns), Basic ATK otherwise. Ultimate whenever ready. */
const tribbiePolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (ctx.api.sp > 0 && !hasNuminosity(ctx.self)) return { slot: 'skill', target: ctx.self };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

/** Talent Follow-Up ATK on all enemies. */
function talentFollowUp(ctx: KitContext): void {
  const { api, self } = ctx;
  const e6 = ctx.eidolon >= 6 ? [{ stat: 'dmgBoost' as const, value: 7.29 }] : [];
  for (const e of api.enemies(self)) {
    api.dealDamage({
      source: self, target: e, label: 'Tribbie Busy as Tribbie', slot: 'talent', tags: ['followUp'],
      element: 'quantum', scaling: 'hp', multiplier: ctx.param('talent', 'dmg'), toughness: 5, extraModifiers: e6,
    });
  }
  api.gainEnergy(self, ctx.param('talent', 'energy'));
  // A2: after the Follow-Up ATK, her DMG +72% (3 stacks, 3 turns).
  if (ctx.traces.a2) {
    api.addBuff(
      self,
      { id: A2_BUFF, name: 'Lamb Outside the Wall...', kind: 'buff', duration: 3, maxStacks: 3, modifiers: [{ stat: 'dmgBoost', value: 0.72 }] },
      { source: self },
    );
  }
}

function queueTalent(ctx: KitContext): void {
  ctx.api.queueFollowUp(ctx.self, { label: 'Tribbie Busy as Tribbie', tags: ['followUp'], run: () => talentFollowUp(ctx) });
}

export const tribbie: CharacterKit = {
  id: 'tribbie',
  name: 'Tribbie',
  rarity: 5,
  signatureLightCone: 'if-time-were-a-flower',
  path: 'harmony',
  element: 'quantum',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.1',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1403',
      'https://static.nanoka.cc/hsr/4.7/en/character/1403.json',
      'https://honkai-star-rail.fandom.com/wiki/Guess_Who_Lives_Here',
      'https://honkai-star-rail.fandom.com/wiki/Busy_as_Tribbie',
    ],
    notes: [
      'No rework and no EX Eidolon: 4.7 live and 4.7.55 beta have the same kit.',
      'Every number scales on her Max HP. Numinosity and the Zone count down at the start of her turns.',
      'The Zone Additional DMG is Tribbie\'s damage (logged as hers). E1\'s True DMG is dealt by the attacking ally, so it counts for them (wiki: "allows ally targets to additionally deal True DMG").',
      'A6 "regenerates 30 Energy" at battle start and "1.5 Energy per target hit" are boosted by Energy Regeneration Rate, like other kit Energy.',
      'Confirmed by lee 2026-12-20: Zone Additional DMG follows attacks of every ally unit (characters, summons, memosprites), Tribbie\'s own attacks included (her Ultimate hit too, the Zone is already up), like Robin\'s Concerto (lee 2026-12-19).',
      'Confirmed by lee 2026-12-20: "For every 1 target hit": the number of different enemies the attack hit, defeated ones included. Instances resolve one by one, each on the hit enemy with the highest CURRENT HP at that moment (ties: first in line), so a kill or an HP drop sends the rest to another hit enemy.',
      'Confirmed by lee 2026-12-20: E2 "further deals 1 instance": +1 instance per attack (not +1 per instance). "Increases to 120% of the original DMG" is its own x1.2 multiplier (finalMultiplier), not +20% DMG Boost.',
      'Confirmed by lee 2026-12-20: E1 "total DMG of this attack": every damage instance dealt to enemies during the attack\'s action (hits, Break DMG, Super Break and ALL Additional DMG: her Zone incl. E2\'s extra instance, Robin\'s Concerto, ...), but no True DMG. It is dealt when the action ends. If the Zone hit several enemies, the 24% is split between them in proportion to their Zone instances, so it never exceeds 24% in total.',
      'Confirmed by lee 2026-12-22: a joint attack is two attacks: the Zone, A6 and E1 work on each half (E1 = 24% of the first half when it ends, then 24% of the second, so 24% in total).',
      'Confirmed by lee 2026-12-20: A6 Energy: 1.5 per enemy hit for attacks by every other ally unit (summons and memosprites too), not for her own attacks.',
      'Confirmed by lee 2026-12-20: A4: "the sum of all ally characters\' Max HP" includes Tribbie\'s own Max HP (without the A4 bonus) and leaves out memosprites; read live while the Zone lasts.',
      'Confirmed by lee 2026-12-20: Talent: "other ally characters" = characters only (no memosprites); each one triggers it once until Tribbie\'s next Ultimate. Her own Ultimate does not use a charge; E6\'s Follow-Up after her Ultimate is extra and also gets the A2 stack.',
      'Confirmed by lee 2026-12-20: Talent Follow-Up: 5 Toughness per enemy (nanoka 15 / 3) and 5 Energy (nanoka sp_base).',
      'Confirmed by lee 2026-12-20: E6 "DMG dealt by Talent\'s Follow-Up ATK increases by 729%" is added to the DMG Boost bucket of every Talent Follow-Up, not a separate multiplier.',
      'Confirmed by lee 2026-12-20: Technique Numinosity (3 turns) also counts down at the start of her turns, so it ends at the start of her 3rd turn.',
      'Confirmed by lee 2026-12-20: Default policy: Skill whenever Numinosity is gone, else Basic ATK; Ultimate whenever ready.',
      'Ode to Passage (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
  },
  baseStats: { hp: 1047.816, atk: 523.908, def: 727.65, spd: 96 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Hundred Rockets',
      text: "Deals Quantum DMG equal to 30% of Tribbie's Max HP to one designated enemy and 15% of her Max HP to adjacent targets.",
      tags: ['basic'],
      target: 'blast',
      energy: 20,
      toughness: { main: 10, adjacent: 5 },
      params: { dmg: basic(0.3), adj: basic(0.15) },
      run(a) {
        const adj = a.api.adjacent(a.target);
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, scaling: 'hp' });
        for (const t of adj) if (t.alive) a.hit(t, a.param('basic', 'adj'), { toughness: 5, scaling: 'hp' });
      },
    },
    skill: {
      name: "Where'd the Gifts Go",
      text:
        'Gains "Numinosity" for 3 turns (counts down at the start of her turns). While Tribbie has "Numinosity", all allies\' All-Type RES PEN +24%.',
      tags: [],
      target: 'self',
      energy: 30,
      params: { resPen: skill(0.24), turns: flat(3) },
      run(a) {
        a.api.addBuff(a.self, numinosityDef(a.param('skill', 'turns')), { source: a.self });
      },
    },
    ult: {
      name: 'Guess Who Lives Here',
      text:
        "Activates a Zone and deals Quantum DMG equal to 30% of Tribbie's Max HP to all enemies. While the Zone lasts, enemies take 30% more DMG, and after an ally attacks, " +
        'for every 1 target hit, deals 1 instance of Quantum Additional DMG equal to 12% of her Max HP to the hit target with the highest HP. Lasts 2 turns (counts down at the start of her turns).',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: skill(0.3), vuln: skill(0.3), addl: skill(0.12), turns: flat(2) },
      run(a) {
        const { api, self } = a;
        api.addBuff(self, { id: ZONE, name: 'Guess Who Lives Here (Zone)', kind: 'neutral', dispellable: false, duration: a.param('ult', 'turns'), tick: 'holderTurnStart' }, { source: self });
        for (const e of api.enemies(self)) a.hit(e, a.param('ult', 'dmg'), { toughness: 20, scaling: 'hp' });
      },
    },
    talent: {
      name: 'Busy as Tribbie',
      text:
        "After other ally characters use Ultimate, Tribbie launches a Follow-Up ATK dealing Quantum DMG equal to 18% of her Max HP to all enemies. Up to 1 time per character; " +
        'her Ultimate resets the count.',
      tags: ['followUp'],
      target: 'allEnemies',
      toughness: { main: 5, all: 5 },
      params: { dmg: skill(0.18), energy: flat(5) },
    },
    technique: {
      name: "If You're Happy and You Know It",
      text: 'After using Technique and upon entering battle, obtains "Numinosity" for 3 turns.',
      tags: [],
      target: 'none',
      params: { turns: flat(3) },
    },
  },

  traces: {
    minor: { critDmg: 0.373, critRate: 0.12, hpPct: 0.1 },
    a2: { name: 'Lamb Outside the Wall...', text: "After using Talent's Follow-Up ATK, Tribbie's DMG dealt +72%. Stacks up to 3 times, lasts 3 turns." },
    a4: { name: 'Glass Ball with Wings!', text: "While the Zone lasts, Tribbie's Max HP increases by 9% of the sum of all ally characters' Max HP." },
    a6: { name: 'Pebble at Crossroads?', text: 'At the start of battle, regenerates 30 Energy. After other ally targets attack, regenerates 1.5 Energy for each target hit.' },
  },

  eidolons: {
    1: { name: 'Rite of Sugar Scoop', text: 'While the Zone lasts, after allies attack, they also deal True DMG equal to 24% of the total DMG of that attack to the targets that took Zone Additional DMG.' },
    2: { name: 'Guide of Dream Tour', text: 'Zone Additional DMG becomes 120% of the original, and the Zone deals 1 more instance of Additional DMG.' },
    3: { name: 'Trove of Morning Glow', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Peace of Empathy Bond', text: 'While "Numinosity" lasts, all allies ignore 18% of the target\'s DEF.' },
    5: { name: 'Clock of Wonder Origin', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'Morrow of Star Shine', text: "After Tribbie uses Ultimate, launches her Talent's Follow-Up ATK. Talent Follow-Up ATK DMG +729%." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const team = (u: UnitState) => u.side === self.side;
    const foe = (u: UnitState) => u.side !== self.side;
    const used = (): Set<string> => {
      let s = self.data[FUA_USED] as Set<string> | undefined;
      if (!s) self.data[FUA_USED] = s = new Set<string>();
      return s;
    };

    // Numinosity: all allies' RES PEN (E4: DEF ignore).
    api.addAura(self, 'tribbie.numinosity', team, [
      { stat: 'resPen', value: () => (hasNuminosity(self) ? ctx.param('skill', 'resPen') : 0) },
      ...(ctx.eidolon >= 4 ? [{ stat: 'defIgnore' as const, value: () => (hasNuminosity(self) ? 0.18 : 0) }] : []),
    ]);
    // Zone: enemies take more DMG.
    api.addAura(self, 'tribbie.zone', foe, [{ stat: 'vulnerability', value: () => (tribbieZone(self) ? ctx.param('ult', 'vuln') : 0) }]);

    // Ode to Passage: her DMG ignores 12% DEF.
    api.addAura(self, 'tribbie.ode', (u) => u.id === self.id && odeScale(ctx) > 0, [{ stat: 'defIgnore', value: () => 0.12 * odeScale(ctx) }]);

    // A4: Max HP + 9% of every ally character's Max HP (her own without this bonus: the guard).
    if (ctx.traces.a4) {
      let reading = false;
      api.addAura(self, 'tribbie.a4', (u) => u.id === self.id, [
        {
          stat: 'hpFlat',
          conversion: true,
          value: () => {
            if (reading || !tribbieZone(self)) return 0;
            reading = true;
            try {
              return 0.09 * api.allies(self, { includeDeparted: true }).filter((u) => u.kind === 'character').reduce((s, u) => s + api.maxHp(u), 0);
            } finally {
              reading = false;
            }
          },
        },
      ]);
    }

    ctx.on('battleStart', () => {
      used().clear();
      if (ctx.traces.a6) api.gainEnergy(self, 30);
      if (ctx.techniqueUsed) api.addBuff(self, numinosityDef(ctx.param('technique', 'turns')), { source: self });
    });

    // Talent: other characters' Ultimates (once each), reset by her own; E6 after her own.
    ctx.on('ultUsed', ({ unit }) => {
      if (!self.alive || unit.side !== self.side) return;
      if (unit.id === self.id) {
        used().clear();
        if (ctx.eidolon >= 6) queueTalent(ctx);
        return;
      }
      if (unit.kind !== 'character' || used().has(unit.id)) return;
      used().add(unit.id);
      queueTalent(ctx);
    });

    // E1 needs the WHOLE attack's damage, including Additional DMG dealt after the hits (her Zone, Robin's
    // Concerto, ...) that other afterAttack handlers add later. So every action keeps a tally of the damage
    // dealt to enemies while it runs (damageDealt), and the True DMG is dealt when the action ends. A joint attack is
    // two attacks: the memomaster's half is settled when the memosprite's begins (lee 2026-12-22).
    type Tally = { unit: UnitState; total: number; attacker?: UnitState; struck: Map<UnitState, number> };
    const open: Tally[] = [];
    ctx.on('beforeAction', ({ unit }) => {
      open.push({ unit, total: 0, struck: new Map() });
    });
    ctx.on('damageDealt', ({ result }) => {
      const top = open[open.length - 1];
      if (!top || !team(top.unit) || !foe(result.request.target) || result.request.tags.includes('trueDmg')) return;
      top.total += result.damage;
    });

    ctx.on('afterAttack', ({ unit, hits }) => {
      if (!team(unit) || !self.alive) return;
      const foes = attackedEnemies(self, hits);
      if (foes.length === 0) return;

      // A6: Energy for other allies' attacks.
      if (ctx.traces.a6 && unit.id !== self.id) api.gainEnergy(self, 1.5 * foes.length);

      if (!tribbieZone(self)) return;
      // Ode to Passage (Cyrene, 3.7): 1 more instance for her own Follow-up ATK.
      const ode = odeScale(ctx) > 0 && unit.id === self.id && hits.some((h) => h.request.tags.includes('followUp')) ? 1 : 0;
      const instances = foes.length + (ctx.eidolon >= 2 ? 1 : 0) + ode;
      // Living hit enemies in lineup order, so a tie goes to the one first in line.
      const highest = (): UnitState | undefined =>
        api.enemies(self).filter((f) => foes.includes(f)).reduce<UnitState | undefined>((b, u) => (!b || u.hp > b.hp ? u : b), undefined);
      const tally = [...open].reverse().find((t) => t.unit === unit || isMemospriteOf(unit, t.unit));
      if (tally) tally.attacker = hits.find((h) => foe(h.request.target))?.request.source ?? unit;
      for (let i = 0; i < instances; i++) {
        // Instances resolve one by one: each goes to the hit enemy with the highest current HP right now
        // (lee 2026-12-20), so a kill or a big HP drop sends the rest elsewhere.
        const target = highest();
        if (!target) break;
        api.dealDamage({
          source: self, target, label: 'Tribbie Zone', tags: ['additional'], element: 'quantum', scaling: 'hp', multiplier: ctx.param('ult', 'addl'), ownRecord: true,
          // E2: "increases to 120% of the original DMG" is its own multiplier (lee 2026-12-20).
          ...(ctx.eidolon >= 2 ? { finalMultiplier: 1.2 } : {}),
        });
        if (tally) tally.struck.set(target, (tally.struck.get(target) ?? 0) + 1);
      }
    });

    // E1: when the attack is over, the attacker deals True DMG = 24% of its total DMG (hits, Break, Super Break
    // and every Additional DMG, not True DMG), split between the enemies the Zone hit in proportion to the
    // Zone instances each took, so the total is never more than 24% (lee 2026-12-20).
    const settle = (tally: Tally): void => {
      if (ctx.eidolon < 1 || tally.struck.size === 0 || tally.total <= 0) return;
      const attacker = tally.attacker ?? tally.unit;
      if (attacker.side !== self.side) return;
      const n = [...tally.struck.values()].reduce((a, b) => a + b, 0);
      for (const [t, k] of tally.struck) {
        if (!t.alive) continue;
        api.dealDamage({
          source: attacker, target: t, label: 'Rite of Sugar Scoop (True DMG)', tags: ['trueDmg'], element: 'quantum', scaling: 'hp', multiplier: 0,
          fixedDamage: (0.24 * tally.total * k) / n,
        });
      }
    };
    ctx.on('afterAction', ({ unit }) => {
      const i = open.map((t) => t.unit).lastIndexOf(unit);
      if (i < 0) return;
      const [tally] = open.splice(i, 1);
      if (tally) settle(tally);
    });
    ctx.on('beforeAttack', ({ unit }) => {
      const top = open[open.length - 1];
      if (!top || !isMemospriteOf(unit, top.unit)) return;
      settle(top);
      open[open.length - 1] = { unit: top.unit, total: 0, struck: new Map() };
    });
  },

  policy: tribbiePolicy,
};
