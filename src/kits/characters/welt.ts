/**
 * Welt — 5★ Nihility, Imaginary. Archetype: Slow / Imprison debuffer with bounce damage. Standard banner, 1.0.
 * Kit version: the 4.2 "Novaflare" rework (nanoka "enhanced" kit), which is what the live game uses now,
 * the same way Seele uses her reworked kit.
 *
 * Shows: a bounce Skill (1 hit on the target + 4 on random enemies), Slow and Imprison from a kit
 * (SPD debuffs + Action Delay), a "Weightless" debuff that delays the holder each time it is attacked
 * (limited per turn), a stacking team buff for attacking Weightless enemies, and ATK converted from
 * Effect Hit Rate.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { AbilityContext, BuffDef, CharacterKit, KitContext, StatModifier, UnitState } from '../../core/types';
import { additionalDamage, applyDebuff, multiHit, randomEnemy } from '../runtime';
import { attackedEnemies, hasStatus } from '../helpers';

const WEIGHTLESS = 'welt.weightless';
const SLOW = 'welt.slow';
const IMPRISON = 'welt.imprison';

const isWeightless = (u: UnitState) => u.buffs.some((b) => b.def.id === WEIGHTLESS);

function slowDef(pct: number, turns: number): BuffDef {
  return { id: SLOW, name: 'Slow (Welt)', kind: 'debuff', duration: turns, flags: ['slow'], modifiers: [{ stat: 'spdPct', value: -pct }] };
}

/** Kit Imprison: Action Delay when it lands, SPD down while it lasts. Not a turn skip. */
function imprison(ctx: KitContext, target: UnitState, chance: number, delay: number, spd: number): void {
  const inst = applyDebuff(ctx, target, {
    id: IMPRISON, name: 'Imprisoned (Welt)', kind: 'debuff', duration: 1, flags: ['imprisonment', 'cc'],
    modifiers: [{ stat: 'spdPct', value: -spd }],
  }, chance);
  if (inst) ctx.api.delayAction(target, delay, ctx.self);
}

function weightlessDef(ctx: KitContext): BuffDef {
  const mods: StatModifier[] = [
    { stat: 'defReduction', value: ctx.param('talent', 'def') },
    { stat: 'spdPct', value: -ctx.param('talent', 'spd') },
  ];
  if (ctx.eidolon >= 4) mods.push({ stat: 'resReduction', value: 0.3 });
  return { id: WEIGHTLESS, name: 'Weightless', kind: 'debuff', duration: ctx.param('ult', 'weightlessTurns'), flags: ['slow'], modifiers: mods };
}

/**
 * One Skill/Basic/Ult hit, with everything that reacts to the hit:
 * E6 crit bonus vs Slowed, Talent Additional DMG vs Slowed, E1 Additional DMG vs Weightless (once per target per attack).
 */
function weltHit(
  a: AbilityContext,
  t: UnitState, mult: number, toughness: number, slot: 'basic' | 'skill' | 'ult', e1Done: Set<string>, split: readonly number[] = [1],
): void {
  const slowed = hasStatus(t, 'slow');
  const e6 = a.eidolon >= 6 && slowed && slot !== 'basic' ? [{ stat: 'critRate' as const, value: 0.3 }, { stat: 'critDmg' as const, value: 0.6 }] : [];
  multiHit(a, t, mult, split, { toughness, extraModifiers: e6 });
  if (!t.alive) return;
  if (slowed) {
    additionalDamage(a, t, a.param('talent', 'dmg'), 'Welt Time Distortion', { element: 'imaginary' });
    if (a.eidolon >= 2) a.api.gainEnergy(a.self, 3);
  }
  if (a.eidolon >= 1 && slot !== 'basic' && isWeightless(t) && !e1Done.has(t.id) && t.alive) {
    e1Done.add(t.id);
    additionalDamage(a, t, 0.4 * a.param('ult', 'dmg'), 'Welt Legacy of Honor', { element: 'imaginary' });
  }
}

export const welt: CharacterKit = {
  id: 'welt',
  name: 'Welt',
  rarity: 5,
  signatureLightCone: 'in-the-name-of-the-world',
  path: 'nihility',
  element: 'imaginary',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.0',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1004', 'https://honkai-star-rail.fandom.com/wiki/Welt'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-19: A2 Retribution triggers when an ally attacks a Weightless enemy, so the stack lands as the attack starts and that attack already gets it (+10% DMG, max 10). Each new stack refreshes the 2 turns. Each ally (Welt included) has their own stacks. A2 also gives 30 Energy at battle start, boosted by Energy Regeneration Rate.',
      'Uses the reworked kit (nanoka character 1004, enhanced["1"], same in 4.7 live and 4.7.55 beta). Minor traces changed with the rework: Effect Hit Rate 28%, Imaginary DMG 14.4%, Effect RES 10%.',
      'Base-chance debuffs are rolled against Effect Hit Rate and Effect RES with the seeded RNG (lee, 2026-12-17).',
      'Weightless lowers SPD, so Weightless enemies count as Slowed for his Talent, E6 and every "vs Slowed" effect.',
      'Confirmed by lee 2026-12-19: Weightless delays the enemy 4% once per attack that hits it (not per hit), up to 8 times between two of that enemy\'s turns.',
      'Confirmed by lee 2026-12-19: A4 Judgment Additional DMG hits the main target only: 80% x the Basic multiplier, 120% x the Skill multiplier (one hit\'s multiplier).',
      'Confirmed by lee 2026-12-19: A6 Punishment: +20% ATK for every FULL 10% Effect Hit Rate above 40% (rounded down), max +80%.',
      'Confirmed by lee 2026-12-19: Skill Slow: each hit rolls its own 75% base chance; a new Slow refreshes the old one (no stacking).',
      'Confirmed by lee 2026-12-19: Ult and Technique Imprison: Action Delay applied once when it lands, SPD -10% while it lasts (1 turn). It does not skip the turn.',
      'Confirmed by lee 2026-12-19: E2 (3 Energy) triggers on every Talent trigger.',
      'Confirmed by lee 2026-12-17: Talent Additional DMG (100% ATK) triggers on EVERY hit on a Slowed enemy (5 times on a Skill if all land on Slowed enemies), like the pre-rework kit. The Ultimate\'s 2 hits trigger it once per enemy; E1 is once per enemy per attack (2026-12-22).',
    ],
  },
  baseStats: { hp: 1125.432, atk: 620.928, def: 509.355, spd: 102 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Gravity Suppression',
      text: 'Deals Imaginary DMG equal to 100% of Welt\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        weltHit(a, a.target, a.param('basic', 'dmg'), 10, 'basic', new Set());
        if (a.traces.a4 && a.target.alive) additionalDamage(a, a.target, 0.8 * a.param('basic', 'dmg'), 'Welt Judgment', { element: 'imaginary' });
      },
    },
    skill: {
      name: 'Edge of the Void',
      text:
        'Deals Imaginary DMG equal to 72% of Welt\'s ATK to one enemy, then 4 more times to random enemies. Each hit has a 75% base chance to reduce the enemy\'s SPD by 10% for 2 turns.',
      tags: ['skill'],
      target: 'bounce',
      energy: 30,
      toughness: { main: 10 },
      params: {
        dmg: skill(0.72),
        chance: table([0.65, 0.66, 0.67, 0.68, 0.69, 0.7, 0.7125, 0.725, 0.7375, 0.75, 0.76, 0.77, 0.78, 0.79, 0.8]),
        slow: flat(0.1), turns: flat(2), bounces: flat(4),
      },
      run(a) {
        const e1Done = new Set<string>();
        const mult = a.param('skill', 'dmg');
        const slow = slowDef(a.param('skill', 'slow'), a.param('skill', 'turns'));
        const targets: (UnitState | undefined)[] = [a.target];
        for (let i = 0; i < a.param('skill', 'bounces'); i++) targets.push(undefined);
        for (const pick of targets) {
          const t = pick && pick.alive ? pick : randomEnemy(a);
          if (!t) break;
          weltHit(a, t, mult, 10, 'skill', e1Done);
          if (t.alive) applyDebuff(a, t, slow, a.param('skill', 'chance'));
        }
        if (a.traces.a4 && a.target.alive) additionalDamage(a, a.target, 1.2 * mult, 'Welt Judgment', { element: 'imaginary' });
      },
    },
    ult: {
      name: 'Synthetic Black Hole',
      text:
        'Deals Imaginary DMG equal to 150% of Welt\'s ATK to all enemies, with a 100% base chance to Imprison them for 1 turn (Action delayed 12%, SPD -10%). Then all enemies become Weightless for 2 turns: ' +
        'each time they are attacked their action is delayed 4% (up to 8 times per turn).',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: {
        dmg: ult(1.5), delay: skill(0.12), chance: flat(1), spd: flat(0.1),
        weightlessDelay: flat(0.04), weightlessTimes: flat(8), weightlessTurns: flat(2),
      },
      run(a) {
        const e1Done = new Set<string>();
        for (const e of a.api.enemies(a.self)) {
          // 2 hits (wiki); the Talent and E1 react once per enemy, not to each of the two.
          weltHit(a, e, a.param('ult', 'dmg'), 20, 'ult', e1Done, [0.1, 0.9]);
          if (e.alive) imprison(a, e, a.param('ult', 'chance'), a.param('ult', 'delay'), a.param('ult', 'spd'));
        }
        // Weightless lands on every enemy (no chance in the text).
        for (const e of a.api.enemies(a.self)) {
          a.api.removeBuff(e, WEIGHTLESS);
          a.api.addBuff(e, weightlessDef(a), { source: a.self });
        }
        if (a.traces.a6) a.api.gainEnergy(a.self, 5);
      },
    },
    talent: {
      name: 'Time Distortion',
      text: 'Weightless enemies have DEF -40% and SPD -5%. When Welt hits a Slowed enemy, he deals Imaginary Additional DMG equal to 100% of his ATK to it.',
      tags: [],
      target: 'none',
      params: { dmg: skill(1.0), def: flat(0.4), spd: flat(0.05) },
    },
    technique: {
      name: 'Gravitational Imprisonment',
      text: 'At the start of battle, 100% base chance to Imprison each enemy for 1 turn (Action delayed 20%, SPD -10%).',
      tags: [],
      target: 'allEnemies',
      params: { chance: flat(1), delay: flat(0.2), spd: flat(0.1) },
    },
  },

  traces: {
    minor: { effectHitRate: 0.28, imaginaryDmgBoost: 0.144, effectRes: 0.1 },
    a2: { name: 'Retribution', text: 'Allies attacking Weightless enemies deal 10% more DMG, up to 10 stacks, for 2 turns. At the start of battle, Welt regenerates 30 Energy.' },
    a4: { name: 'Judgment', text: 'Basic ATK / Skill deal 1 extra instance of Additional DMG to the target: 80% of the Basic ATK multiplier / 120% of the Skill multiplier.' },
    a6: { name: 'Punishment', text: 'For every 10% Effect Hit Rate above 40%, ATK +20% (max +80%). Ultimate restores 5 more Energy.' },
  },

  eidolons: {
    1: { name: 'Legacy of Honor', text: 'Skill / Ultimate hits on Weightless enemies deal Imaginary Additional DMG equal to 40% of the Ultimate multiplier, once per enemy per attack.' },
    2: { name: 'Conflux of Stars', text: 'When his Talent triggers, Welt regenerates 3 Energy.' },
    3: { name: 'Prayer of Peace', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Appellation of Justice', text: 'Weightless enemies have All-Type RES -30%.' },
    5: { name: 'Power of Kindness', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Prospect of Glory', text: 'Skill / Ultimate hits on Slowed enemies: CRIT Rate +30%, CRIT DMG +60% for that DMG.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      if (ctx.traces.a2) api.gainEnergy(self, 30);
      if (ctx.traces.a6) {
        api.addBuff(self, {
          id: 'welt.a6', name: 'Punishment', kind: 'buff', dispellable: false,
          modifiers: [{ stat: 'atkPct', value: (q) => Math.min(0.8, Math.max(0, Math.floor((q.api.getStat(q.holder, 'effectHitRate') - 0.4 + 1e-9) / 0.1)) * 0.2) }],
        }, { source: self });
      }
      if (ctx.techniqueUsed) {
        for (const e of api.enemies(self)) imprison(ctx, e, ctx.param('technique', 'chance'), ctx.param('technique', 'delay'), ctx.param('technique', 'spd'));
      }
    });

    // Weightless: each attack on the enemy delays it 4%, up to 8 times between two of its turns.
    ctx.on('turnStart', ({ unit }) => {
      if (unit.side !== self.side) unit.data.weltWeightlessDelays = 0;
    });
    // Only enemies that were already Weightless when the attack began count (not the Ult that applies it).
    let weightlessBefore = new Set<string>();
    ctx.on('beforeAction', ({ unit }) => {
      if (unit.side === self.side) weightlessBefore = new Set(api.enemies(self).filter(isWeightless).map((e) => e.id));
    });
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.side !== self.side) return;
      const foes = attackedEnemies(unit, hits).filter((e) => e.alive && isWeightless(e) && weightlessBefore.has(e.id));
      for (const e of foes) {
        const used = Number(e.data.weltWeightlessDelays ?? 0);
        if (used < ctx.param('ult', 'weightlessTimes')) {
          e.data.weltWeightlessDelays = used + 1;
          api.delayAction(e, ctx.param('ult', 'weightlessDelay'), self);
        }
      }
    });
    // A2: "when allies attack Weightless enemies" the stack lands as the attack starts, so that attack
    // already gets it; each new stack refreshes the 2 turns. Per ally, Welt included (lee 2026-12-19).
    if (ctx.traces.a2) {
      ctx.on('beforeAttack', ({ unit, targets }) => {
        if (unit.side !== self.side || !targets.some((t) => t.side !== self.side && t.alive && isWeightless(t))) return;
        api.addBuff(unit, { id: 'welt.a2', name: 'Retribution', kind: 'buff', duration: 2, maxStacks: 10, modifiers: [{ stat: 'dmgBoost', value: 0.1 }] }, { source: self });
      });
    }
  },
};
