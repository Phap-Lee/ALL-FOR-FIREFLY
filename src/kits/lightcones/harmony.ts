/** Harmony light cones. Layout explained at the top of hunt.ts. */
import type { BattleApi, DamageTag, LightConeContext, LightConeDef, StatKey, StatModifier, UnitState } from '../../core/types';
import { hasFinalityCharacter } from '../finality';
import { isTeamUnit, onTeamAttack } from '../helpers';
import { SKILL_SLOTS, buffSelf, lcMeta, onAttacked } from './common';
import { oncePerTurn } from '../runtime';

/**
 * "When the wearer uses their Skill, the next ally taking action (except the wearer) deals X% more
 * DMG for 1 turn" (But the Battle Isn't Over, Past and Future).
 * The buff is given when that ally's turn or extra turn starts and lasts through it: it counts
 * down at the start of their NEXT turn (tick 'holderTurnStart'), so the "own-turn buffs skip that
 * turn's countdown" rule does not stretch it to a second turn.
 */
function nextAllyBuff(ctx: LightConeContext, key: string, buffId: string, name: string, dmgKey: string): void {
  const { api, self } = ctx;
  const flag = `${key}Pending`;
  ctx.on('afterAction', ({ unit, slot }) => {
    if (unit.id === self.id && slot && SKILL_SLOTS.includes(slot)) self.data[flag] = true;
  });
  ctx.on('beforeAction', ({ unit, kind }) => {
    if (!self.data[flag] || unit.id === self.id || unit.side !== self.side) return;
    if (kind !== 'turn' && kind !== 'extraTurn') return;
    self.data[flag] = false;
    api.addBuff(
      unit,
      { id: buffId, name, kind: 'buff', duration: 1, tick: 'holderTurnStart', modifiers: [{ stat: 'dmgBoost', value: ctx.lc(dmgKey) }] },
      { source: self },
    );
  });
}

// ───────────── 3 stars ─────────────

export const chorus: LightConeDef = {
  id: 'chorus',
  name: 'Chorus',
  rarity: 3,
  path: 'harmony',
  meta: lcMeta(20005, '1.0', [], [
    'Confirmed by lee 2026-12-19: Two Chorus wearers do not stack: both use the same buff id, so the second only refreshes it.',
  ]),
  baseStats: { hp: 846.72, atk: 317.52, def: 264.6 },
  passive: {
    name: 'Concerted',
    text: 'After entering battle, increases the ATK of all allies by 8%. Abilities of the same type cannot stack.',
    params: { atk: [0.08, 0.09, 0.1, 0.11, 0.12] },
    setup(ctx) {
      ctx.on('battleStart', () => {
        for (const ally of ctx.api.allies(ctx.self)) {
          ctx.api.addBuff(ally, { id: 'lc.chorus', name: 'Concerted', kind: 'buff', dispellable: false, modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] }, { source: ctx.self });
        }
      });
    },
  },
};

export const meshingCogs: LightConeDef = {
  id: 'meshing-cogs',
  name: 'Meshing Cogs',
  rarity: 3,
  path: 'harmony',
  meta: lcMeta(
    20012,
    '1.0',
    [],
    [
      '"Once per turn" = once per the wearer\'s own turn (confirmed by lee 2026-12-17), so hits on enemy turns give Energy at most once between the wearer\'s turns.',
      'Confirmed by lee 2026-12-19: "Gets hit" = an enemy attack lands on the wearer (the "attacked" event).',
    ],
  ),
  baseStats: { hp: 846.72, atk: 317.52, def: 264.6 },
  passive: {
    name: 'Fleet Triumph',
    text: 'After the wearer uses attacks or gets hit, additionally regenerates 4 Energy. This effect cannot be repeatedly triggered in a single turn.',
    params: { energy: [4, 5, 6, 7, 8] },
    setup(ctx) {
      const once = oncePerTurn(ctx, 'meshingCogs');
      const give = () => {
        if (once()) ctx.api.gainEnergy(ctx.self, ctx.lc('energy'));
      };
      ctx.on('afterAttack', ({ unit }) => {
        if (unit.id === ctx.self.id) give();
      });
      onAttacked(ctx, give);
    },
  },
};

export const mediation: LightConeDef = {
  id: 'mediation',
  name: 'Mediation',
  rarity: 3,
  path: 'harmony',
  meta: lcMeta(20019, '1.0', [], ['Confirmed by lee 2026-12-19: Two Mediation wearers do not stack (same buff id).']),
  baseStats: { hp: 846.72, atk: 317.52, def: 264.6 },
  passive: {
    name: 'Family',
    text: 'Upon entering battle, increases SPD of all allies by 12 points for 1 turn(s).',
    params: { spd: [12, 14, 16, 18, 20] },
    setup(ctx) {
      ctx.on('battleStart', () => {
        for (const ally of ctx.api.allies(ctx.self)) {
          ctx.api.addBuff(ally, { id: 'lc.mediation', name: 'Family', kind: 'buff', duration: 1, modifiers: [{ stat: 'spdFlat', value: ctx.lc('spd') }] }, { source: ctx.self });
        }
      });
    },
  },
};

// ───────────── 4 stars ─────────────

export const memoriesOfThePast: LightConeDef = {
  id: 'memories-of-the-past',
  name: 'Memories of the Past',
  rarity: 4,
  path: 'harmony',
  meta: lcMeta(21004, '1.0', [], ['"Once per turn" = once per the wearer\'s own turn (confirmed by lee 2026-12-17).']),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Old Photo',
    text: "Increases the wearer's Break Effect by 28%. When the wearer attacks, additionally regenerates 4 Energy. This effect cannot be repeatedly triggered in a single turn.",
    params: { be: [0.28, 0.35, 0.42, 0.49, 0.56], energy: [4, 5, 6, 7, 8] },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      const once = oncePerTurn(ctx, 'memoriesOfThePast');
      ctx.on('afterAttack', ({ unit }) => {
        if (unit.id === ctx.self.id && once()) ctx.api.gainEnergy(ctx.self, ctx.lc('energy'));
      });
    },
  },
};

export const planetaryRendezvous: LightConeDef = {
  id: 'planetary-rendezvous',
  name: 'Planetary Rendezvous',
  rarity: 4,
  path: 'harmony',
  meta: lcMeta(21011, '1.0', [], [
    'Wiki gameplay notes: the wearer also gets the bonus.',
    'Confirmed by lee 2026-12-19: Two wearers of the same element each add their bonus (the text does not say it cannot stack).',
  ]),
  baseStats: { hp: 1058.4, atk: 423.36, def: 330.75 },
  passive: {
    name: 'Departure',
    text: 'After entering battle, if an ally deals the same DMG Type as the wearer, DMG dealt increases by 12%.',
    params: { dmg: [0.12, 0.15, 0.18, 0.21, 0.24] },
    setup(ctx) {
      const { self } = ctx;
      ctx.api.addAura(self, 'lc.planetaryRendezvous', (u) => u.side === self.side && !!self.element && u.element === self.element, [
        { stat: 'dmgBoost', value: ctx.lc('dmg') },
      ]);
    },
  },
};

export const danceDanceDance: LightConeDef = {
  id: 'dance-dance-dance',
  name: 'Dance! Dance! Dance!',
  rarity: 4,
  path: 'harmony',
  meta: lcMeta(21018, '1.0'),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Cannot Stop It!',
    text: "When the wearer uses their Ultimate, all allies' actions are Advanced Forward by 16%.",
    params: { advance: [0.16, 0.18, 0.2, 0.22, 0.24] },
    setup(ctx) {
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== ctx.self.id || slot !== 'ult') return;
        for (const ally of ctx.api.allies(ctx.self)) ctx.api.advanceAction(ally, ctx.lc('advance'), ctx.self);
      });
    },
  },
};

export const pastAndFuture: LightConeDef = {
  id: 'past-and-future',
  name: 'Past and Future',
  rarity: 4,
  path: 'harmony',
  meta: lcMeta(21025, '1.0', [], [
    'Confirmed by lee 2026-12-19: "Next ally taking action" counts turns and extra turns, not follow-ups or Ultimates (same reading lee confirmed for But the Battle Isn\'t Over).',
  ]),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Kites From the Past',
    text: 'When the wearer uses their Skill, the next ally taking action (except the wearer) deals 16% increased DMG for 1 turn(s).',
    params: { dmg: [0.16, 0.2, 0.24, 0.28, 0.32] },
    setup(ctx) {
      nextAllyBuff(ctx, 'pastAndFuture', 'lc.pastAndFuture', 'Kites From the Past', 'dmg');
    },
  },
};

export const carveTheMoonWeaveTheClouds: LightConeDef = {
  id: 'carve-the-moon-weave-the-clouds',
  name: 'Carve the Moon, Weave the Clouds',
  rarity: 4,
  path: 'harmony',
  meta: lcMeta(21032, '1.0', [], [
    'Confirmed by lee 2026-12-22: Two wearers rolling the same stat with the same value: the copy from the wearer first by unit id counts (the game does not say which).',
    'Confirmed by lee 2026-12-19: each wearer has their own effect and their own "not the same as last time" rule; a wearer\'s new pick replaces only their own. "Effects of the same type cannot be stacked" is per stat: two wearers on ATK give ATK once (the stronger), while ATK from one and CRIT DMG from the other are both active. If one wearer is knocked down, the other\'s effect stays.',
    'Confirmed by lee 2026-12-19: The effect is picked with the battle\'s seeded random numbers, so a given seed always plays the same way.',
  ]),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Secret',
    text:
      "At the start of the battle and whenever the wearer's turn begins, one of the following effects is applied randomly: All allies' ATK increases by 10%, " +
      "all allies' CRIT DMG increases by 12%, or all allies' Energy Regeneration Rate increases by 6%. The applied effect cannot be identical to the last effect applied, " +
      'and will replace the previous effect. The applied effect will be removed when the wearer has been knocked down. Effects of the same type cannot be stacked.',
    params: { atk: [0.1, 0.125, 0.15, 0.175, 0.2], critDmg: [0.12, 0.15, 0.18, 0.21, 0.24], err: [0.06, 0.075, 0.09, 0.105, 0.12] },
    setup(ctx) {
      const { api, self } = ctx;
      // Each wearer has their own effect (buff id per wearer) and their own "not the same as last time".
      // Same-type effects from two wearers do not stack: on each ally only the strongest copy of that stat
      // counts (ties: the first wearer by id). Different types from two wearers are both active (lee 2026-12-19).
      const PREFIX = 'lc.carveTheMoon:';
      const id = `${PREFIX}${self.id}`;
      const options: { name: string; stat: StatKey; value: number }[] = [
        { name: 'ATK', stat: 'atkPct', value: ctx.lc('atk') },
        { name: 'CRIT DMG', stat: 'critDmg', value: ctx.lc('critDmg') },
        { name: 'Energy Regeneration Rate', stat: 'energyRegen', value: ctx.lc('err') },
      ];
      const counts = (holder: UnitState, stat: StatKey, value: number): boolean =>
        !holder.buffs.some((b) => {
          if (!b.def.id.startsWith(PREFIX) || b.def.id === id) return false;
          const other = b.def.modifiers?.[0];
          if (!other || other.stat !== stat) return false;
          const v = Number(b.data.value ?? 0);
          return v > value || (v === value && b.sourceId < self.id);
        });
      const roll = () => {
        const last = self.data.carveTheMoonLast as number | undefined;
        const choices = options.map((_, i) => i).filter((i) => i !== last);
        const pick = choices[Math.min(choices.length - 1, Math.floor(api.rng() * choices.length))]!;
        self.data.carveTheMoonLast = pick;
        const opt = options[pick]!;
        for (const ally of api.allies(self)) {
          // Remove first so the new effect's name shows (re-adding the same id keeps the old def).
          api.removeBuff(ally, id);
          api.addBuff(
            ally,
            {
              id, name: `Secret (${opt.name})`, kind: 'buff', dispellable: false,
              modifiers: [{ stat: opt.stat, value: (q) => (counts(q.holder, opt.stat, opt.value) ? opt.value : 0) }],
            },
            { source: self, data: { value: opt.value } },
          );
        }
      };
      ctx.on('battleStart', roll);
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id) roll();
      });
      // Removed when the wearer is knocked down (allies are never downed in this sim yet).
      ctx.on('unitDefeated', ({ unit }) => {
        if (unit.id !== self.id) return;
        for (const ally of api.allies(self)) api.removeBuff(ally, id);
      });
    },
  },
};

// ───────────── 5 stars ─────────────

export const butTheBattleIsntOver: LightConeDef = {
  id: 'but-the-battle-isnt-over',
  name: "But the Battle Isn't Over",
  rarity: 5,
  path: 'harmony',
  meta: {
    ...lcMeta(23003, '1.0'),
    sources: ['https://theriagames.com/honkai-star-rail/guides/but-the-battle-isnt-over', 'https://static.nanoka.cc/hsr/4.7/en/lightcone/23003.json'],
    notes: [
      'S1-S5 values and Lv80 base stats checked on nanoka.cc (4.7).',
      'Confirmed by lee: "next ally to act" counts any action (turn, extra turn), not follow-ups or Ultimates.',
      'Fixed 2026-12-17: the DMG buff lasts only through that ally\'s turn (it used to last into their next turn too).',
    ],
  },
  baseStats: { hp: 1164.24, atk: 529.2, def: 463.05 },
  passive: {
    name: 'Heir',
    text:
      'Energy Regeneration Rate +10%. Using the Ultimate on an ally regenerates 1 Skill Point, once every 2 Ultimates. ' +
      'After using Skill, the next ally to act (not the wearer) deals 30% more DMG for 1 turn.',
    params: {
      err: [0.1, 0.12, 0.14, 0.16, 0.18],
      dmg: [0.3, 0.35, 0.4, 0.45, 0.5],
    },
    stats: (lc) => [{ stat: 'energyRegen', value: lc('err') }],
    setup(ctx) {
      const { api, self } = ctx;
      let ults = 0;
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== self.id) return;
        ults++;
        if (ults % 2 === 1) api.gainSP(1, self); // 1st, 3rd, 5th ... Ultimate
      });
      nextAllyBuff(ctx, 'btbio', 'lc.btbio', 'Heir', 'dmg');
    },
  },
};

/** Waves that already got Past Self in Mirror's Energy ("abilities of the same type cannot stack"). */
const mirrorWaves = new WeakMap<BattleApi, Set<number>>();

export const pastSelfInMirror: LightConeDef = {
  id: 'past-self-in-mirror',
  name: 'Past Self in Mirror',
  rarity: 5,
  path: 'harmony',
  meta: lcMeta(
    23019,
    '1.6',
    [],
    [
      'Wiki: the wave Energy is NOT boosted by Energy Regeneration Rate.',
      'Wiki: the DMG buff counts down on each ally\'s own turns; given during an ally\'s turn, that turn does not count (engine rule).',
      'Confirmed by lee 2026-12-19: The Skill Point is given when the Ultimate is used, if the wearer\'s Break Effect is 150% or more at that moment.',
      'Confirmed by lee 2026-12-19: With two wearers, each one\'s Ultimate gives its own DMG buff (same id, so the newest refreshes it); the wave Energy is given once.',
    ],
  ),
  baseStats: { hp: 1058.4, atk: 529.2, def: 529.2 },
  passive: {
    name: 'The Plum Fragrance In My Bones',
    text:
      "Increases the wearer's Break Effect by 60%. When the wearer uses their Ultimate, all allies deal 24% more DMG for 3 turns; if the wearer's Break Effect is 150% or more, " +
      '1 Skill Point is recovered. At the start of each wave, all allies regenerate 10 Energy. Abilities of the same type cannot stack.',
    params: {
      be: [0.6, 0.7, 0.8, 0.9, 1.0],
      dmg: [0.24, 0.28, 0.32, 0.36, 0.4],
      turns: [3, 3, 3, 3, 3],
      beNeeded: [1.5, 1.5, 1.5, 1.5, 1.5],
      energy: [10, 12.5, 15, 17.5, 20],
    },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== self.id) return;
        for (const ally of api.allies(self)) {
          // Memosprites (3.0) are allies too: they get the DMG buff.
          if (ally.kind !== 'character' && ally.kind !== 'memosprite') continue;
          api.addBuff(ally, { id: 'lc.pastSelfInMirror', name: 'The Plum Fragrance In My Bones', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] }, { source: self });
        }
        if (api.getStat(self, 'breakEffect') >= ctx.lc('beNeeded') - 1e-9) api.gainSP(1, self);
      });
      ctx.on('waveStart', ({ wave }) => {
        const done = mirrorWaves.get(api) ?? new Set<number>();
        mirrorWaves.set(api, done);
        if (done.has(wave)) return;
        done.add(wave);
        for (const ally of api.allies(self)) if (ally.kind === 'character') api.gainEnergy(ally, ctx.lc('energy'), { fixed: true, by: self });
      });
    },
  },
};

// ───────────── Version 2.0 ─────────────

/** Dreamville Adventure: the ability type (Basic ATK / Skill / Ultimate) the wearer used last. */
const DREAMVILLE_TYPE: Record<string, DamageTag> = { basic: 'basic', enhancedBasic: 'basic', skill: 'skill', enhancedSkill: 'skill', ult: 'ult' };

export const dreamvilleAdventure: LightConeDef = {
  id: 'dreamville-adventure',
  name: 'Dreamville Adventure',
  rarity: 4,
  path: 'harmony',
  meta: lcMeta(21036, '2.0', [], [
    'Confirmed by lee 2026-12-19: "cannot be stacked" = one shared team Childishness. With two wearers, whoever acted most recently overwrites it with their ability type (and their superimposition\'s value).',
    'Confirmed by lee 2026-12-19: Childishness switches to the new type right after the wearer\'s ability ends, so the ability itself is boosted only if it matches the previous type.',
    'Confirmed by lee 2026-12-19: A hit counts as that type by its tags (Basic ATK, Skill or Ultimate DMG), so a Skill that also counts as a Follow-Up ATK (Topaz) is still boosted by "Skill".',
  ]),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Solidarity',
    text:
      "After the wearer uses a certain type of ability such as Basic ATK, Skill, or Ultimate, all allies gain Childishness, which increases allies' DMG for the same type of " +
      'ability as used by the wearer by 12%. Childishness only takes effect for the most recent type of ability the wearer used and cannot be stacked.',
    params: { dmg: [0.12, 0.14, 0.16, 0.18, 0.2] },
    setup(ctx) {
      const { api, self } = ctx;
      // One Childishness for the whole team (lee 2026-12-19): the latest wearer to act overwrites it.
      // It is kept on every ally's data under the same key; only the aura of the wearer who set it counts.
      const key = 'dreamvilleTeam';
      type Childishness = { type: DamageTag; value: number; owner: string };
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id || !slot || !DREAMVILLE_TYPE[slot]) return;
        const c: Childishness = { type: DREAMVILLE_TYPE[slot], value: ctx.lc('dmg'), owner: self.id };
        for (const u of api.allies(self)) u.data[key] = c;
      });
      api.addAura(self, 'lc.dreamville', (u) => u.side === self.side, [
        {
          stat: 'dmgBoost',
          value: (q) => {
            const c = self.data[key] as Childishness | undefined;
            return c && c.owner === self.id && q.hit?.tags.includes(c.type) ? c.value : 0;
          },
        },
      ]);
    },
  },
};

export const earthlyEscapade: LightConeDef = {
  id: 'earthly-escapade',
  name: 'Earthly Escapade',
  rarity: 5,
  path: 'harmony',
  meta: lcMeta(
    23021,
    '2.0',
    [],
    [
      'Mask counts down at the end of the wearer\'s turns. Overflowing Skill Points count (spChanged "overflow").',
      'Confirmed by lee 2026-12-18: Radiant Flame counts one Skill Point at a time (an Ultimate recovering 6 gives Mask and 2 stacks), and Skill Points Sparkle pays back from her record count again.',
      'Confirmed by lee 2026-12-19: Gaining Mask while it is already up refreshes it to 4 turns.',
    ],
  ),
  baseStats: { hp: 1164.24, atk: 529.2, def: 463.05 },
  passive: {
    name: 'Capriciousness',
    text:
      "Increases the wearer's CRIT DMG by 32%. At the start of the battle, the wearer gains Mask, lasting for 3 turns. While the wearer has Mask, the wearer's teammates have " +
      'their CRIT Rate increased by 10% and their CRIT DMG increased by 28%. For every 1 Skill Point the wearer recovers (including Skill Points that exceed the limit), ' +
      'they gain 1 stack of Radiant Flame. And when the wearer has 4 stacks of Radiant Flame, all the stacks are removed, and they gain Mask, lasting for 4 turns.',
    params: {
      cd: [0.32, 0.39, 0.46, 0.53, 0.6],
      teamCd: [0.28, 0.35, 0.42, 0.49, 0.56],
      maskTurns: [4, 4, 4, 4, 4],
      flames: [4, 4, 4, 4, 4],
      teamCr: [0.1, 0.11, 0.12, 0.13, 0.14],
      startTurns: [3, 3, 3, 3, 3],
    },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx) {
      const { api, self } = ctx;
      const MASK = 'lc.earthlyEscapade.mask';
      const FLAME = 'lc.earthlyEscapade.flame';
      const mask = (turns: number) => api.addBuff(self, { id: MASK, name: 'Mask', kind: 'buff', dispellable: false, duration: turns }, { source: self });
      ctx.on('battleStart', () => mask(ctx.lc('startTurns')));
      const hasMask = () => !!api.getBuff(self, MASK);
      api.addAura(self, 'lc.earthlyEscapade', (u) => u.side === self.side && u.id !== self.id, [
        { stat: 'critRate', value: () => (hasMask() ? ctx.lc('teamCr') : 0) },
        { stat: 'critDmg', value: () => (hasMask() ? ctx.lc('teamCd') : 0) },
      ]);
      ctx.on('spChanged', ({ delta, by, overflow }) => {
        if (by?.id !== self.id) return;
        const points = Math.max(0, delta) + (overflow ?? 0);
        for (let i = 0; i < points; i++) {
          const n = (api.getBuff(self, FLAME)?.stacks ?? 0) + 1;
          if (n >= ctx.lc('flames')) {
            api.removeBuff(self, FLAME);
            mask(ctx.lc('maskTurns'));
          } else {
            api.addBuff(self, { id: FLAME, name: 'Radiant Flame', kind: 'neutral', maxStacks: ctx.lc('flames') }, { source: self });
          }
        }
      });
    },
  },
};

// ───────────── Version 2.2 ─────────────

export const forTomorrowsJourney: LightConeDef = {
  id: 'for-tomorrows-journey',
  name: "For Tomorrow's Journey",
  rarity: 4,
  path: 'harmony',
  meta: lcMeta(22002, '2.2', [], [
    'Confirmed by lee 2026-12-19: The DMG buff is given after the Ultimate is over, so it does not boost that Ultimate.',
  ]),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Bonds',
    text: "Increases the wearer's ATK by 16%. After the wearer uses their Ultimate, increases their DMG dealt by 18%, lasting for 1 turn(s).",
    params: { atk: [0.16, 0.2, 0.24, 0.28, 0.32], dmg: [0.18, 0.21, 0.24, 0.27, 0.3], turns: [1, 1, 1, 1, 1] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== ctx.self.id || slot !== 'ult') return;
        buffSelf(ctx, { id: 'lc.forTomorrowsJourney', name: "For Tomorrow's Journey", kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] });
      });
    },
  },
};

export const flowingNightglow: LightConeDef = {
  id: 'flowing-nightglow',
  name: 'Flowing Nightglow',
  rarity: 5,
  path: 'harmony',
  meta: lcMeta(23026, '2.2', [], [
    'Confirmed by lee 2026-12-19: Cantillation: 1 stack per attack of any ally unit (the wearer and summons included).',
    'Confirmed by lee 2026-12-19: Cadenza is gained when the Ultimate is cast, so it already boosts that Ultimate. It lasts until the end of the wearer\'s next real turn (for Robin: the turn right after Concerto).',
  ]),
  baseStats: { hp: 952.56, atk: 635.04, def: 463.05 },
  passive: {
    name: 'Pacify',
    text:
      "Every time an ally attacks, the wearer gains 1 stack of Cantillation. Each stack of Cantillation increases the wearer's Energy Regeneration Rate by 3%, stacking up to 5 time(s). " +
      "When the wearer uses their Ultimate, removes Cantillation and gains Cadenza. Cadenza increases the wearer's ATK by 48% and increases all allies' DMG dealt by 24%, lasting for 1 turn(s).",
    params: {
      err: [0.03, 0.035, 0.04, 0.045, 0.05],
      stacks: [5, 5, 5, 5, 5],
      teamDmg: [0.24, 0.28, 0.32, 0.36, 0.4],
      atk: [0.48, 0.6, 0.72, 0.84, 0.96],
      turns: [1, 1, 1, 1, 1],
    },
    setup(ctx) {
      const { api, self } = ctx;
      const CANT = 'lc.flowingNightglow.cantillation';
      const CADENZA = 'lc.flowingNightglow.cadenza';
      ctx.on('afterAttack', ({ unit }) => {
        if (unit.side !== self.side) return;
        buffSelf(ctx, { id: CANT, name: 'Cantillation', kind: 'buff', dispellable: false, maxStacks: ctx.lc('stacks'), modifiers: [{ stat: 'energyRegen', value: ctx.lc('err') }] });
      });
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== self.id) return;
        api.removeBuff(self, CANT);
        api.removeBuff(self, CADENZA);
        buffSelf(ctx, { id: CADENZA, name: 'Cadenza', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] });
      });
      api.addAura(self, 'lc.flowingNightglow', (u) => u.side === self.side, [
        { stat: 'dmgBoost', value: () => (api.getBuff(self, CADENZA) ? ctx.lc('teamDmg') : 0) },
      ]);
    },
  },
};

// ───────────── 2.4 ─────────────

const POISED = 'lc.poisedToBloom';

export const poisedToBloom: LightConeDef = {
  id: 'poised-to-bloom',
  name: 'Poised to Bloom',
  rarity: 4,
  path: 'harmony',
  meta: lcMeta(
    21046,
    '2.4',
    [],
    [
      'Confirmed by lee 2026-12-19: Paths are checked once when the battle starts (characters only, summons and later changes do not count).',
      'Confirmed by lee 2026-12-19: "Abilities of the same type cannot stack": with two wearers, each character keeps one CRIT DMG bonus, the bigger one (higher Superimposition wins).',
    ],
  ),
  baseStats: { hp: 952.56, atk: 423.36, def: 396.9 },
  passive: {
    name: 'Lose Not, Forget Not',
    text: "Increases the wearer's ATK by 16%. Upon entering battle, if two or more characters follow the same Path, these characters' CRIT DMG increases by 16%. Abilities of the same type cannot stack.",
    params: { atk: [0.16, 0.2, 0.24, 0.28, 0.32], cd: [0.16, 0.2, 0.24, 0.28, 0.32] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('battleStart', () => {
        const team = api.allies(self).filter((u) => u.kind === 'character');
        const value = ctx.lc('cd');
        for (const u of team) {
          if (team.filter((o) => o.path === u.path).length < 2) continue;
          const old = api.getBuff(u, POISED);
          if (old && (old.data.cd ?? 0) >= value) continue;
          api.addBuff(u, { id: POISED, name: 'Lose Not, Forget Not', kind: 'buff', dispellable: false }, {
            source: self, data: { cd: value }, modifiers: [{ stat: 'critDmg', value }],
          });
        }
      });
    },
  },
};

// ───────────── Version 2.7 ─────────────

/** Hymn buff id: one per wearer (two wearers stack separately, lee 2026-12-20). */
export const hymnId = (wearer: { id: string }) => `lc.hymn.${wearer.id}`;

export const aGroundedAscent: LightConeDef = {
  id: 'a-grounded-ascent',
  name: 'A Grounded Ascent',
  rarity: 5,
  path: 'harmony',
  meta: lcMeta(23034, '2.7', [], [
    'Confirmed by lee 2026-12-20: "uses Skill or Ultimate on one ally character" = a single-ally ability (same check as Sacerdos\' Relived Ordeal); casting it on the wearer counts. The 6 Energy is ERR-boosted.',
    'Confirmed by lee 2026-12-20: Hymn: +1 stack per trigger (max 3), refreshes all stacks, 3 turns on the holder\'s turns. No non-stacking clause: each wearer has their own Hymn on the target (two wearers = up to 6 stacks), ticking separately.',
    'Confirmed by lee 2026-12-20: every 2nd qualifying Skill or Ultimate recovers 1 Skill Point; one counter per wearer for the whole battle, shared by Skill and Ultimate.',
  ]),
  baseStats: { hp: 1164.24, atk: 476.28, def: 529.2 },
  passive: {
    name: 'Departing Anew',
    text:
      'After the wearer uses Skill or Ultimate on one ally character, the wearer regenerates 6 Energy and the ability\'s target receives 1 stack of "Hymn" for 3 turn(s), ' +
      'stacking up to 3 time(s). Each stack of "Hymn" increases its holder\'s DMG dealt by 15%. After every 2 instance(s) of Skill or Ultimate the wearer uses on one ally character, ' +
      'recovers 1 Skill Point.',
    params: { energy: [6, 6.5, 7, 7.5, 8], dmg: [0.15, 0.1725, 0.195, 0.2175, 0.24], stacks: [3, 3, 3, 3, 3], turns: [3, 3, 3, 3, 3], every: [2, 2, 2, 2, 2] },
    setup(ctx) {
      const { api, self } = ctx;
      const COUNT = 'lcGroundedAscentUses';
      ctx.on('afterAction', ({ unit, slot, targets, targetType }) => {
        if (unit.id !== self.id || (!slot || (!SKILL_SLOTS.includes(slot) && slot !== 'ult')) || targetType !== 'singleAlly') return;
        const target = targets[0];
        if (!target || !target.alive || target.side !== self.side || target.kind !== 'character') return;
        api.gainEnergy(self, ctx.lc('energy'));
        api.addBuff(
          target,
          { id: hymnId(self), name: 'Hymn', kind: 'buff', duration: ctx.lc('turns'), maxStacks: ctx.lc('stacks'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] },
          { source: self, stacks: 1 },
        );
        const used = Number(self.data[COUNT] ?? 0) + 1;
        self.data[COUNT] = used;
        if (used % ctx.lc('every') === 0) api.gainSP(1, self);
      });
    },
  },
};

// ───────────── Version 3.1 ─────────────

export const ifTimeWereAFlower: LightConeDef = {
  id: 'if-time-were-a-flower',
  name: 'If Time Were a Flower',
  rarity: 5,
  path: 'harmony',
  meta: lcMeta(23038, '3.1', [], [
    'Confirmed by lee 2026-12-20: "After the wearer launches Follow-Up ATK": every Follow-Up ATK of the wearer that hits an enemy (Counters too), no once-per-turn limit. The 12 and 21 Energy are boosted by Energy Regeneration Rate (lee\'s LC rule).',
    'Confirmed by lee 2026-12-20: Presage sits on the wearer and counts down at the end of the wearer\'s turns (2 turns); a new Follow-Up refreshes it to 2. "All ally targets" = every ally unit, memosprites included.',
    'Confirmed by lee 2026-12-20: Two wearers each have their own Presage (no "does not stack" clause), so both CRIT DMG bonuses add up.',
  ]),
  baseStats: { hp: 1270.08, atk: 529.2, def: 396.9 },
  passive: {
    name: 'Aspiration',
    text:
      'Increases the wearer\'s CRIT DMG by 36%. After the wearer launches Follow-Up ATK, additionally regenerates 12 Energy and gains "Presage," lasting for 2 turn(s). ' +
      'While the wearer has "Presage," all ally targets\' CRIT DMG increases by 48%. When entering battle, the wearer regenerates 21 Energy and gains "Presage," lasting for 2 turn(s).',
    params: {
      critDmg: [0.36, 0.42, 0.48, 0.54, 0.6],
      energy: [12, 12, 12, 12, 12],
      turns: [2, 2, 2, 2, 2],
      teamCd: [0.48, 0.6, 0.72, 0.84, 0.96],
      startEnergy: [21, 21, 21, 21, 21],
    },
    stats: (lc) => [{ stat: 'critDmg', value: lc('critDmg') }],
    setup(ctx) {
      const { api, self } = ctx;
      const ID = `lc.presage.${self.id}`;
      const presage = () => api.addBuff(self, { id: ID, name: 'Presage', kind: 'buff', duration: ctx.lc('turns') }, { source: self });
      api.addAura(self, ID, (u) => u.side === self.side && (u.kind === 'character' || u.kind === 'memosprite'), [
        { stat: 'critDmg', value: () => (api.getBuff(self, ID) ? ctx.lc('teamCd') : 0) },
      ]);
      ctx.on('battleStart', () => {
        api.gainEnergy(self, ctx.lc('startEnergy'));
        presage();
      });
      ctx.on('afterAttack', ({ unit, tags }) => {
        if (unit.id !== self.id || !tags.includes('followUp')) return;
        api.gainEnergy(self, ctx.lc('energy'));
        presage();
      });
    },
  },
};

// ───────────── Version 3.4 ─────────────

/** self.data key: the Break DMG bonus a wearer of In Pursuit of the Wind gives (to let only the biggest one count). */
const FLUSTERED = 'lc.inPursuitOfTheWind';

export const inPursuitOfTheWind: LightConeDef = {
  id: 'in-pursuit-of-the-wind',
  name: 'In Pursuit of the Wind',
  rarity: 4,
  path: 'harmony',
  meta: lcMeta(21056, '3.4', [], [
    'Confirmed by lee 2026-12-22: A team aura for the whole battle on characters and memosprites, also ones summoned later. "Cannot stack": with two wearers only the bigger value counts.',
    'Confirmed by lee 2026-12-22: Break DMG includes Super Break DMG and kit Break DMG, but not Break DoTs (the DMG tag table).',
  ]),
  baseStats: { hp: 1058.4, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Flustered',
    text: "After entering combat, increases all allies' Break DMG dealt by 16%. Abilities of the same type cannot stack.",
    params: { dmg: [0.16, 0.18, 0.2, 0.22, 0.24] },
    setup(ctx) {
      const { api, self } = ctx;
      self.data[FLUSTERED] = ctx.lc('dmg');
      const strongest = () =>
        api.allies(self, { includeDeparted: true }).reduce((best, u) => (Number(u.data[FLUSTERED] ?? 0) > Number(best.data[FLUSTERED] ?? 0) ? u : best)).id === self.id;
      api.addAura(self, FLUSTERED, (u) => u.side === self.side && isTeamUnit(u), [{ stat: 'breakDmgBoost', value: () => (strongest() ? ctx.lc('dmg') : 0) }]);
    },
  },
};

// ───────────── Version 3.5 ─────────────

export const epochEtchedInGoldenBlood: LightConeDef = {
  id: 'epoch-etched-in-golden-blood',
  name: 'Epoch Etched in Golden Blood',
  rarity: 5,
  path: 'harmony',
  meta: lcMeta(23048, '3.5', [], [
    'Confirmed by lee 2026-12-22: The Skill Point comes after an Ultimate that hit at least one enemy, not after an Ultimate without an attack (Bronya, Robin).',
    'Confirmed by lee 2026-12-22: The Skill DMG bonus works for a Skill aimed at one ally character (the wearer too), also for Cerydra\'s Skill from her Technique. It lasts 3 of that ally\'s turns, refreshes and does not stack.',
  ]),
  baseStats: { hp: 952.56, atk: 635.04, def: 463.05 },
  passive: {
    name: 'Conquer',
    text:
      "Increases the wearer's ATK by 64%. After using Ultimate to attack, recovers 1 Skill Point(s). After the wearer uses their Skill on one ally character, increases the Skill DMG dealt by the target by 54% for 3 turn(s).",
    params: { atk: [0.64, 0.8, 0.96, 1.12, 1.28], dmg: [0.54, 0.675, 0.81, 0.945, 1.08] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAttack', ({ unit, slot }) => {
        if (unit.id === self.id && slot === 'ult') api.gainSP(1, self);
      });
      ctx.on('afterAction', ({ unit, slot, targetType, targets }) => {
        if (unit.id !== self.id || !slot || !SKILL_SLOTS.includes(slot) || targetType !== 'singleAlly' || targets[0]?.kind !== 'character') return;
        api.addBuff(
          targets[0],
          { id: 'lc.conquer', name: 'Conquer', kind: 'buff', duration: 3, modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg'), when: { tags: ['skill'] } }] },
          { source: self },
        );
      });
    },
  },
};

export const theForeverVictual: LightConeDef = {
  id: 'the-forever-victual',
  name: 'The Forever Victual',
  rarity: 4,
  path: 'harmony',
  meta: lcMeta(22005, '3.5', [], ['Confirmed by lee 2026-12-22: The ATK stacks come after each Skill and stay for the rest of the battle (the text gives no duration).']),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'So Good!',
    text: "Increases the wearer's ATK by 16%. After the wearer uses Skill, increases ATK by 8%, stacking up to 3 time(s).",
    params: { atk: [0.16, 0.2, 0.24, 0.28, 0.32], stack: [0.08, 0.1, 0.12, 0.14, 0.16] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== ctx.self.id || !slot || !SKILL_SLOTS.includes(slot)) return;
        buffSelf(ctx, { id: 'lc.soGood', name: 'So Good!', kind: 'buff', dispellable: false, maxStacks: 3, modifiers: [{ stat: 'atkPct', value: ctx.lc('stack') }] });
      });
    },
  },
};

// ───────────── Version 4.8 ─────────────

export const OUR_MELODY = 'lc.ourMelody';

export const shineBrightLikeHer: LightConeDef = {
  id: 'shine-bright-like-her',
  name: 'Shine Bright Like Her',
  rarity: 5,
  path: 'harmony',
  meta: lcMeta(23067, '4.8', undefined, [
    'Confirmed by lee 2026-12-23: The Action Advance and Our Melody come after the Ultimate\'s DMG, so that DMG has no CRIT DMG from it yet. Zoned In on Zero, which follows, does.',
    'Confirmed by lee 2026-12-23: The Action Advance is for all characters and memosprites, the wearer too, but no summons. It is 24% at every Superimposition.',
    'Confirmed by lee 2026-12-23: Our Melody counts down at the end of the wearer\'s turns, refreshes, and reaches memosprites. The text has no "cannot stack", so two wearers would add up.',
  ], '4.8'),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'Chant',
    text:
      "Increases the wearer's ATK by 36%. After the wearer uses their Ultimate, advances all allies' actions by 24%. At the same time, the wearer gains \"Our Melody\" for 4 turns: all allies' CRIT DMG +40%.",
    params: { atk: [0.36, 0.45, 0.54, 0.63, 0.72], advance: [0.24, 0.24, 0.24, 0.24, 0.24], cd: [0.4, 0.5, 0.6, 0.7, 0.8], turns: [4, 4, 4, 4, 4] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAction', ({ unit, slot, kind }) => {
        if (unit.id !== self.id || slot !== 'ult' || kind !== 'ult') return;
        buffSelf(ctx, { id: OUR_MELODY, name: 'Our Melody', kind: 'buff', duration: ctx.lc('turns') });
        for (const u of api.allies(self).filter(isTeamUnit)) api.advanceAction(u, ctx.lc('advance'), self);
      });
      api.addAura(self, OUR_MELODY, (u) => u.side === self.side && isTeamUnit(u), [{ stat: 'critDmg', value: () => (api.getBuff(self, OUR_MELODY) ? ctx.lc('cd') : 0) }]);
    },
  },
};

// ───────────── Version 5.0 (beta) ─────────────

export const VORTEX = 'lc.intoTheNextStorm.vortex';

export const intoTheNextStorm: LightConeDef = {
  id: 'into-the-next-storm',
  name: 'Into the Next Storm',
  rarity: 5,
  path: 'harmony',
  meta: {
    ...lcMeta(23069, '5.0', [], [
      'Confirmed by lee 2026-12-25: Vortex comes before the first hit of the Skill, so that Skill already deals 20% more. Every Skill that attacks counts, also one that counts as a Follow-Up ATK.',
      'Confirmed by lee 2026-12-25: "All allies" includes memosprites. With several wearers the Skill DMG and the Acquisition Rate add up, Vortex does not.',
      'Confirmed by lee 2026-12-25: The Finality Energy Acquisition Rate does not raise fixed amounts, like every other bonus to it.',
      '"Finality characters" = characters on the Path of Finality.',
    ], '4.8.51'),
    gameVersion: '5.0 beta (4.8.51)',
    status: 'beta',
  },
  baseStats: { hp: 952.56, atk: 635.04, def: 463.05 },
  passive: {
    name: 'Hoist the Sails',
    text:
      "The wearer's CRIT DMG +30%. When the wearer attacks with their Skill, all enemies get \"Vortex\": they take 20% more DMG for 2 turn(s), cannot stack. " +
      "Without a Finality character in the team, all allies' Skill DMG +30%. With one, all allies' Finality Energy Acquisition Rate +20%.",
    params: { cd: [0.3, 0.35, 0.4, 0.45, 0.5], vuln: [0.2, 0.23, 0.26, 0.29, 0.32], turns: [2, 2, 2, 2, 2], skill: [0.3, 0.35, 0.4, 0.45, 0.5], rate: [0.2, 0.23, 0.26, 0.29, 0.32] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx) {
      const { api, self } = ctx;
      onTeamAttack(ctx, ({ unit, slot }) => {
        if (unit.id !== self.id || !slot || !SKILL_SLOTS.includes(slot)) return;
        for (const t of api.enemies(self)) {
          api.addBuff(t, { id: VORTEX, name: 'Vortex', kind: 'debuff', duration: ctx.lc('turns'), modifiers: [{ stat: 'vulnerability', value: ctx.lc('vuln') }] }, { source: self });
        }
      });
      api.addAura(self, `lc.intoTheNextStorm.${self.id}`, (u) => u.side === self.side && isTeamUnit(u), [
        { stat: 'dmgBoost', value: () => (hasFinalityCharacter(api, self) ? 0 : ctx.lc('skill')), when: { tags: ['skill'] } },
        { stat: 'finalityEnergyRate', value: () => (hasFinalityCharacter(api, self) ? ctx.lc('rate') : 0) },
      ]);
    },
  },
};

export const HARMONY_LIGHT_CONES: LightConeDef[] = [
  chorus,
  meshingCogs,
  mediation,
  memoriesOfThePast,
  planetaryRendezvous,
  danceDanceDance,
  pastAndFuture,
  carveTheMoonWeaveTheClouds,
  butTheBattleIsntOver,
  pastSelfInMirror,
  dreamvilleAdventure,
  earthlyEscapade,
  forTomorrowsJourney,
  flowingNightglow,
  poisedToBloom,
  aGroundedAscent,
  ifTimeWereAFlower,
  inPursuitOfTheWind,
  epochEtchedInGoldenBlood,
  theForeverVictual,
  shineBrightLikeHer,
  intoTheNextStorm,
];
