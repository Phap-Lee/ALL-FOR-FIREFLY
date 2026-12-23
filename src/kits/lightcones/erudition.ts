/** Erudition light cones. Layout explained at the top of hunt.ts. */
import type { LightConeDef, UnitState } from '../../core/types';
import { attackedEnemies, hpPct } from '../helpers';
import { BASIC_SLOTS, SKILL_SLOTS, buffSelf, lcMeta, onKill, teamAuraWhileHeld } from './common';
import { oncePerTurn } from '../runtime';
import { hasImplantFrom, weaknessCount } from '../weakness';

// ───────────── 3 stars ─────────────

export const dataBank: LightConeDef = {
  id: 'data-bank',
  name: 'Data Bank',
  rarity: 3,
  path: 'erudition',
  meta: lcMeta(20006, '1.0'),
  baseStats: { hp: 740.88, atk: 370.44, def: 264.6 },
  passive: {
    name: 'Learned',
    text: "Increases DMG dealt by the wearer's Ultimate by 28%.",
    params: { dmg: [0.28, 0.35, 0.42, 0.49, 0.56] },
    stats: (lc) => [{ stat: 'dmgBoost', value: lc('dmg'), when: { tags: ['ult'] } }],
  },
};

export const passkey: LightConeDef = {
  id: 'passkey',
  name: 'Passkey',
  rarity: 3,
  path: 'erudition',
  meta: lcMeta(20013, '1.0', [], ['"Once per turn" = once per the wearer\'s own turn (confirmed by lee 2026-12-17).']),
  baseStats: { hp: 740.88, atk: 370.44, def: 264.6 },
  passive: {
    name: 'Epiphany',
    text: 'After the wearer uses their Skill, additionally regenerates 8 Energy. This effect cannot be repeatedly triggered in a single turn.',
    params: { energy: [8, 9, 10, 11, 12] },
    setup(ctx) {
      const once = oncePerTurn(ctx, 'passkey');
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== ctx.self.id || !slot || !SKILL_SLOTS.includes(slot)) return;
        if (once()) ctx.api.gainEnergy(ctx.self, ctx.lc('energy'));
      });
    },
  },
};

export const sagacity: LightConeDef = {
  id: 'sagacity',
  name: 'Sagacity',
  rarity: 3,
  path: 'erudition',
  meta: lcMeta(20020, '1.0', [], ['Confirmed by lee 2026-12-19: The ATK buff is gained as the Ultimate starts, so it already boosts that Ultimate.']),
  baseStats: { hp: 740.88, atk: 370.44, def: 264.6 },
  passive: {
    name: 'Genius',
    text: 'When the wearer uses their Ultimate, increases ATK by 24% for 2 turn(s).',
    params: { atk: [0.24, 0.3, 0.36, 0.42, 0.48] },
    setup(ctx) {
      // beforeAction so the Ultimate itself already has the ATK.
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (unit.id !== ctx.self.id || slot !== 'ult') return;
        buffSelf(ctx, { id: 'lc.sagacity', name: 'Genius', kind: 'buff', duration: 2, modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] });
      });
    },
  },
};

// ───────────── 4 stars ─────────────

export const theBirthOfTheSelf: LightConeDef = {
  id: 'the-birth-of-the-self',
  name: 'The Birth of the Self',
  rarity: 4,
  path: 'erudition',
  meta: lcMeta(21006, '1.0'),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'The Maiden in the Painting',
    text:
      "Increases DMG dealt by the wearer's Follow-Up ATKs by 24%. If the current HP percentage of the enemy target is below or equal to 50%, " +
      'increases DMG dealt by Follow-Up ATKs by an extra 24%.',
    params: { dmg: [0.24, 0.3, 0.36, 0.42, 0.48], lowHpDmg: [0.24, 0.3, 0.36, 0.42, 0.48] },
    stats: (lc) => [
      { stat: 'dmgBoost', value: lc('dmg'), when: { tags: ['followUp'] } },
      { stat: 'dmgBoost', value: lc('lowHpDmg'), when: { tags: ['followUp'], custom: (q) => !!q.hit && hpPct(q.api, q.hit.target) <= 0.5 } },
    ],
  },
};

export const makeTheWorldClamor: LightConeDef = {
  id: 'make-the-world-clamor',
  name: 'Make the World Clamor',
  rarity: 4,
  path: 'erudition',
  meta: lcMeta(21013, '1.0', [], ['The battle-start Energy is boosted by Energy Regeneration Rate (confirmed by lee 2026-12-17).']),
  baseStats: { hp: 846.72, atk: 476.28, def: 396.9 },
  passive: {
    name: 'The Power of Sound',
    text: "The wearer regenerates 20 Energy immediately upon entering battle, and increases DMG dealt by the wearer's Ultimate by 32%.",
    params: { dmg: [0.32, 0.4, 0.48, 0.56, 0.64], energy: [20, 23, 26, 29, 32] },
    stats: (lc) => [{ stat: 'dmgBoost', value: lc('dmg'), when: { tags: ['ult'] } }],
    setup(ctx) {
      ctx.on('battleStart', () => ctx.api.gainEnergy(ctx.self, ctx.lc('energy')));
    },
  },
};

export const geniusesRepose: LightConeDef = {
  id: 'geniuses-repose',
  name: "Geniuses' Repose",
  rarity: 4,
  path: 'erudition',
  meta: lcMeta(21020, '1.0'),
  baseStats: { hp: 846.72, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Each Now Has a Role to Play',
    text: "Increases the wearer's ATK by 16%. When the wearer defeats an enemy, the wearer's CRIT DMG increases by 24% for 3 turn(s).",
    params: { atk: [0.16, 0.2, 0.24, 0.28, 0.32], critDmg: [0.24, 0.3, 0.36, 0.42, 0.48] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      onKill(ctx, () =>
        buffSelf(ctx, { id: 'lc.geniusesRepose', name: 'Each Now Has a Role to Play', kind: 'buff', duration: 3, modifiers: [{ stat: 'critDmg', value: ctx.lc('critDmg') }] }),
      );
    },
  },
};

export const theSeriousnessOfBreakfast: LightConeDef = {
  id: 'the-seriousness-of-breakfast',
  name: 'The Seriousness of Breakfast',
  rarity: 4,
  path: 'erudition',
  meta: lcMeta(21027, '1.0'),
  baseStats: { hp: 846.72, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Get Ready',
    text: "Increases the wearer's DMG by 12%. For every enemy defeated by the wearer, the wearer's ATK increases by 4%, stacking up to 3 time(s).",
    params: { dmg: [0.12, 0.15, 0.18, 0.21, 0.24], atk: [0.04, 0.05, 0.06, 0.07, 0.08] },
    stats: (lc) => [{ stat: 'dmgBoost', value: lc('dmg') }],
    setup(ctx) {
      onKill(ctx, () =>
        buffSelf(ctx, { id: 'lc.breakfast', name: 'Get Ready', kind: 'buff', maxStacks: 3, dispellable: false, modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] }),
      );
    },
  },
};

export const todayIsAnotherPeacefulDay: LightConeDef = {
  id: 'today-is-another-peaceful-day',
  name: 'Today Is Another Peaceful Day',
  rarity: 4,
  path: 'erudition',
  meta: lcMeta(21034, '1.0'),
  baseStats: { hp: 846.72, atk: 529.2, def: 330.75 },
  passive: {
    name: 'A Storm Is Coming',
    text:
      "After entering battle, increases the wearer's DMG based on their Max Energy. Each point of Energy increases DMG by 0.2%. " +
      'A max of 160 Energy will be taken into account for this.',
    params: { perEnergy: [0.002, 0.0025, 0.003, 0.0035, 0.004] },
    stats: (lc) => [{ stat: 'dmgBoost', value: (q) => Math.min(160, q.api.maxEnergy(q.holder)) * lc('perEnergy') }],
  },
};

// ───────────── 5 stars ─────────────

export const nightOnTheMilkyWay: LightConeDef = {
  id: 'night-on-the-milky-way',
  name: 'Night on the Milky Way',
  rarity: 5,
  path: 'erudition',
  meta: lcMeta(23000, '1.0', [], ['Confirmed by lee 2026-12-19: Any Weakness Break on any enemy (by anyone) triggers the DMG buff.']),
  baseStats: { hp: 1164.24, atk: 582.12, def: 396.9 },
  passive: {
    name: 'Meteor Swarm',
    text:
      "For every enemy on the field, increases the wearer's ATK by 9.0%, up to 5 stacks. When an enemy is inflicted with Weakness Break, " +
      'the DMG dealt by the wearer increases by 30% for 1 turn.',
    params: { dmg: [0.3, 0.35, 0.4, 0.45, 0.5], atkPerEnemy: [0.09, 0.105, 0.12, 0.135, 0.15] },
    stats: (lc) => [{ stat: 'atkPct', value: (q) => Math.min(5, q.api.enemies(q.holder).length) * lc('atkPerEnemy') }],
    setup(ctx) {
      ctx.on('weaknessBreak', ({ target }) => {
        if (target.side === ctx.self.side) return;
        buffSelf(ctx, { id: 'lc.milkyWay', name: 'Meteor Swarm', kind: 'buff', duration: 1, modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] });
      });
    },
  },
};

export const beforeDawn: LightConeDef = {
  id: 'before-dawn',
  name: 'Before Dawn',
  rarity: 5,
  path: 'erudition',
  meta: lcMeta(23010, '1.0'),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'Long Night',
    text:
      "Increases the wearer's CRIT DMG by 36%. Increases DMG dealt by the wearer's Skill and Ultimate by 18%. After the wearer uses Skill or " +
      'Ultimate, gains "Somnus Corpus." Upon triggering a Follow-Up ATK, consumes "Somnus Corpus," and increases DMG dealt by Follow-Up ATK by 48%.',
    params: { critDmg: [0.36, 0.42, 0.48, 0.54, 0.6], dmg: [0.18, 0.21, 0.24, 0.27, 0.3], fuaDmg: [0.48, 0.56, 0.64, 0.72, 0.8] },
    stats: (lc) => [
      { stat: 'critDmg', value: lc('critDmg') },
      { stat: 'dmgBoost', value: lc('dmg'), when: { tags: ['skill', 'ult'] } },
    ],
    setup(ctx) {
      const { api, self } = ctx;
      const id = 'lc.somnusCorpus';
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id || (slot !== 'ult' && !(slot && SKILL_SLOTS.includes(slot)))) return;
        buffSelf(ctx, {
          id,
          name: 'Somnus Corpus',
          kind: 'buff',
          dispellable: false,
          modifiers: [{ stat: 'dmgBoost', value: ctx.lc('fuaDmg'), when: { tags: ['followUp'] } }],
        });
      });
      // Consumed by the first follow-up after it was gained (it boosts that follow-up's hits).
      ctx.on('afterAttack', ({ unit, tags }) => {
        if (unit.id === self.id && tags.includes('followUp')) api.removeBuff(self, id);
      });
    },
  },
};

// ───────────── Version 1.5 ─────────────

export const anInstantBeforeAGaze: LightConeDef = {
  id: 'an-instant-before-a-gaze',
  name: 'An Instant Before A Gaze',
  rarity: 5,
  path: 'erudition',
  meta: lcMeta(23018, '1.5', [], [
    'Confirmed by lee 2026-12-19: Reads the wearer\'s MAX Energy (180 for Argenti, so +64.8% at S1), not the Energy they have when they cast.',
  ]),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: "A Knight's Pilgrimage",
    text: "Increases the wearer's CRIT DMG by 36%. The wearer's Ultimate DMG increases by 0.36% for each point of their Max Energy, counting at most 180.",
    params: { cd: [0.36, 0.42, 0.48, 0.54, 0.6], perEnergy: [0.0036, 0.0042, 0.0048, 0.0054, 0.006], cap: [180, 180, 180, 180, 180] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx) {
      const { api, self } = ctx;
      api.addAura(self, 'lc.anInstantBeforeAGaze', (u) => u.id === self.id, [
        { stat: 'dmgBoost', value: () => ctx.lc('perEnergy') * Math.min(ctx.lc('cap'), api.maxEnergy(self)), when: { tags: ['ult'] } },
      ]);
    },
  },
};

// ───────────── Version 2.0 ─────────────

export const theDayTheCosmosFell: LightConeDef = {
  id: 'the-day-the-cosmos-fell',
  name: 'The Day The Cosmos Fell',
  rarity: 4,
  path: 'erudition',
  meta: lcMeta(21040, '2.0', [], [
    'Confirmed by lee 2026-12-19: the check reads the attack\'s target list before the hits, so the triggering attack itself already gets the CRIT DMG.',
    'Confirmed by lee 2026-12-22: Bounce attacks: their random later targets are not known before the hits, so if only the hits reach 2 weak enemies the buff comes after the attack.',
    'Confirmed by lee 2026-12-19: "The corresponding Weakness" = a Weakness to the wearer\'s own Type (implanted Weaknesses count).',
  ]),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Stratagem',
    text:
      "Increases the wearer's ATK by 16%. When the wearer uses an attack and at least 2 attacked enemies have the corresponding Weakness, the wearer's CRIT DMG increases by 20%, lasting for 2 turn(s).",
    params: { atk: [0.16, 0.18, 0.2, 0.22, 0.24], cd: [0.2, 0.25, 0.3, 0.35, 0.4], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      const { self } = ctx;
      const give = () => buffSelf(ctx, { id: 'lc.cosmosFell', name: 'Stratagem', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'critDmg', value: ctx.lc('cd') }] });
      const weakCount = (foes: UnitState[]) => foes.filter((e) => e.side !== self.side && e.weaknesses.includes(self.element!)).length;
      // Read from the target list before the hits, so the triggering attack is boosted (lee 2026-12-19).
      ctx.on('beforeAttack', ({ unit, targets }) => {
        if (unit.id !== self.id || !self.element) return;
        if (weakCount(targets) >= 2) give();
      });
      // Bounce attacks only know their later targets once they hit: check those after the attack.
      ctx.on('afterAttack', ({ unit, targets, hits }) => {
        if (unit.id !== self.id || !self.element || weakCount(targets) >= 2) return;
        if (weakCount(attackedEnemies(self, hits)) >= 2) give();
      });
    },
  },
};

// ───────────── Version 2.3 ─────────────

export const yetHopeIsPriceless: LightConeDef = {
  id: 'yet-hope-is-priceless',
  name: 'Yet Hope Is Priceless',
  rarity: 5,
  path: 'erudition',
  meta: lcMeta(23028, '2.3', [], [
    'Confirmed by lee 2026-12-19: The Follow-up DMG bonus is read live from the wearer\'s CRIT DMG (every full 20% above 120%).',
    'Confirmed by lee 2026-12-19: "After the wearer uses their Basic ATK" includes Enhanced Basic ATKs.',
  ]),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'Promise',
    text:
      "Increases the wearer's CRIT Rate by 16%. For every 20% CRIT DMG above 120%, Follow-up ATK DMG +12% (up to 4 times). When the battle starts or after the wearer uses their Basic ATK, " +
      "the wearer's Ultimate and Follow-up ATK DMG ignore 20% of the target's DEF for 2 turns.",
    params: {
      cr: [0.16, 0.19, 0.22, 0.25, 0.28],
      cdFloor: [1.2, 1.2, 1.2, 1.2, 1.2],
      cdStep: [0.2, 0.2, 0.2, 0.2, 0.2],
      fua: [0.12, 0.14, 0.16, 0.18, 0.2],
      maxStacks: [4, 4, 4, 4, 4],
      defIgnore: [0.2, 0.24, 0.28, 0.32, 0.36],
      turns: [2, 2, 2, 2, 2],
    },
    stats: (lc) => [
      { stat: 'critRate', value: lc('cr') },
      {
        stat: 'dmgBoost',
        when: { tags: ['followUp'] },
        value: (q) => {
          const over = q.api.getStat(q.holder, 'critDmg') - lc('cdFloor');
          return Math.min(lc('maxStacks'), Math.max(0, Math.floor(over / lc('cdStep') + 1e-9))) * lc('fua');
        },
      },
    ],
    setup(ctx) {
      const { self } = ctx;
      const give = () =>
        buffSelf(ctx, { id: 'lc.yetHope', name: 'Promise', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'defIgnore', value: ctx.lc('defIgnore'), when: { tags: ['ult', 'followUp'] } }] });
      ctx.on('battleStart', give);
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id === self.id && slot && BASIC_SLOTS.includes(slot)) give();
      });
    },
  },
};

export const afterTheCharmonyFall: LightConeDef = {
  id: 'after-the-charmony-fall',
  name: 'After the Charmony Fall',
  rarity: 4,
  path: 'erudition',
  meta: lcMeta(21045, '2.3'),
  baseStats: { hp: 846.72, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Quiescence',
    text: "Increases the wearer's Break Effect by 28%. After the wearer uses their Ultimate, increases SPD by 8% for 2 turns.",
    params: { be: [0.28, 0.35, 0.42, 0.49, 0.56], spd: [0.08, 0.1, 0.12, 0.14, 0.16], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== ctx.self.id) return;
        buffSelf(ctx, { id: 'lc.charmonyFall', name: 'Quiescence', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'spdPct', value: ctx.lc('spd') }] });
      });
    },
  },
};

export const eternalCalculus: LightConeDef = {
  id: 'eternal-calculus',
  name: 'Eternal Calculus',
  rarity: 5,
  path: 'erudition',
  meta: lcMeta(24004, '2.3', [], [
    'Confirmed by lee 2026-12-19: "Until the next attack": the ATK stacks from one attack stay through the next attack and are replaced when it ends.',
  ]),
  baseStats: { hp: 1058.4, atk: 529.2, def: 396.9 },
  passive: {
    name: 'Boundless Thought',
    text:
      "Increases the wearer's ATK by 8%. After an attack, ATK +4% for each enemy hit (up to 5 stacks) until the next attack. If 3 or more enemies were hit, SPD +8% for 1 turn.",
    params: { atk: [0.08, 0.09, 0.1, 0.11, 0.12], perHit: [0.04, 0.05, 0.06, 0.07, 0.08], hitsForSpd: [3, 3, 3, 3, 3], spd: [0.08, 0.1, 0.12, 0.14, 0.16], turns: [1, 1, 1, 1, 1] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (unit.id !== self.id) return;
        const n = attackedEnemies(self, hits).length;
        api.removeBuff(self, 'lc.eternalCalculus');
        if (n > 0) {
          buffSelf(ctx, { id: 'lc.eternalCalculus', name: 'Boundless Thought', kind: 'buff', dispellable: false, maxStacks: 5, modifiers: [{ stat: 'atkPct', value: ctx.lc('perHit') }] }, Math.min(5, n));
        }
        if (n >= ctx.lc('hitsForSpd')) {
          buffSelf(ctx, { id: 'lc.eternalCalculusSpd', name: 'Boundless Thought (SPD)', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'spdPct', value: ctx.lc('spd') }] });
        }
      });
    },
  },
};

// ───────────── Version 2.6 ─────────────

export const ninjutsuInscriptionDazzlingEvilbreaker: LightConeDef = {
  id: 'ninjutsu-inscription-dazzling-evilbreaker',
  name: 'Ninjutsu Inscription: Dazzling Evilbreaker',
  rarity: 5,
  path: 'erudition',
  meta: lcMeta(23033, '2.6', [], [
    'Confirmed by lee 2026-12-20: Enhanced Basic ATKs count as Basic ATKs for Raiton: the one in Rappa\'s Ultimate extra turn is 1/2, the next one on her real turn is 2/2 and Advances her 50% toward the third.',
    'Confirmed by lee 2026-12-20: only Basic ATKs after the Ultimate count; a new Ultimate restarts the count at 0; without Raiton, Basic ATKs do nothing. The 30 Energy at the start of battle is boosted by Energy Regeneration Rate.',
  ]),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'Exorcism',
    text:
      "Increases the wearer's Break Effect by 60%. When entering battle, regenerates 30 Energy. After the wearer uses Ultimate, obtains Raiton. After using 2 Basic ATKs, " +
      "advances the wearer's action by 50% and removes Raiton. After the wearer uses Ultimate, resets Raiton.",
    params: { be: [0.6, 0.7, 0.8, 0.9, 1], energy: [30, 32.5, 35, 37.5, 40], advance: [0.5, 0.55, 0.6, 0.65, 0.7], basics: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      const { api, self } = ctx;
      const RAITON = 'lc.raiton';
      const COUNT = 'lcRaitonBasics';
      ctx.on('battleStart', () => api.gainEnergy(self, ctx.lc('energy')));
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== self.id) return;
        // Raiton (re)set: the Basic ATK count starts again from 0.
        self.data[COUNT] = 0;
        buffSelf(ctx, { id: RAITON, name: 'Raiton', kind: 'neutral', dispellable: false });
      });
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id || !slot || !BASIC_SLOTS.includes(slot) || !api.getBuff(self, RAITON)) return;
        const used = Number(self.data[COUNT] ?? 0) + 1;
        self.data[COUNT] = used;
        if (used < ctx.lc('basics')) return;
        api.removeBuff(self, RAITON);
        api.advanceAction(self, ctx.lc('advance'), self);
      });
    },
  },
};

// ───────────── Version 3.0 ─────────────

export const intoTheUnreachableVeil: LightConeDef = {
  id: 'into-the-unreachable-veil',
  name: 'Into the Unreachable Veil',
  rarity: 5,
  path: 'erudition',
  meta: lcMeta(23037, '3.0', [], [
    'Confirmed by lee 2026-12-20: the Skill/Ultimate DMG buff starts as the Ultimate is used, so it already boosts that Ultimate, and counts down on the wearer\'s turns.',
    'Confirmed by lee 2026-12-20: "consumed 140 or more Energy" = the Energy this Ultimate actually took: Argenti\'s 90-Energy Ultimate gives no Skill Point, his 180-Energy one does. Energy drops during that Ultimate are summed; Energy gained during it never offsets them.',
  ]),
  baseStats: { hp: 952.56, atk: 635.04, def: 463.05 },
  passive: {
    name: 'Mind Game',
    text:
      "Increases the wearer's CRIT Rate by 12%. When the wearer uses their Ultimate, increases the wearer's Skill DMG and Ultimate DMG dealt by 60%, lasting for 3 turn(s). " +
      'After the wearer uses their Ultimate, if this Ultimate consumed 140 or more Energy, recovers 1 Skill Point.',
    params: { cr: [0.12, 0.14, 0.16, 0.18, 0.2], energy: [140, 140, 140, 140, 140], dmg: [0.6, 0.7, 0.8, 0.9, 1], turns: [3, 3, 3, 3, 3] },
    stats: (lc) => [{ stat: 'critRate', value: lc('cr') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (unit.id !== self.id || slot !== 'ult') return;
        buffSelf(ctx, {
          id: 'lc.unreachableVeil',
          name: 'Mind Game',
          kind: 'buff',
          duration: ctx.lc('turns'),
          modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg'), when: { tags: ['skill', 'ult'] } }],
        });
      });
      // Energy taken by this Ultimate: the engine's cost plus anything the kit takes on top (Argenti's big Ultimate).
      let spent = 0;
      ctx.on('energyChanged', ({ unit, delta }) => {
        if (unit.id === self.id && delta < 0) spent -= delta;
      });
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id) return;
        if (slot === 'ult' && spent >= ctx.lc('energy') - 1e-9) api.gainSP(1, self);
        spent = 0;
      });
    },
  },
};

export const theGreatCosmicEnterprise: LightConeDef = {
  id: 'the-great-cosmic-enterprise',
  name: 'The Great Cosmic Enterprise',
  rarity: 4,
  path: 'erudition',
  meta: lcMeta(22004, '3.2', [], [
    'Confirmed by lee 2026-12-21: The Weakness count is read when each hit lands (native and implanted Weaknesses, max 7).',
    'Herta Store light cone (nanoka id 22004, like the other 22xxx 4-star cones).',
  ]),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Mutual Benefit',
    text: "Increases the wearer's ATK by 8%. For every 1 different Weakness Type an enemy target has, increases the DMG dealt to it by the wearer by 4%, up to 7 Weakness Types.",
    params: { atk: [0.08, 0.1, 0.12, 0.14, 0.16], dmg: [0.04, 0.05, 0.06, 0.07, 0.08], max: [7, 7, 7, 7, 7] },
    stats: (lc) => [
      { stat: 'atkPct', value: lc('atk') },
      { stat: 'dmgBoost', value: (q) => (q.hit ? lc('dmg') * Math.min(lc('max'), weaknessCount(q.hit.target)) : 0) },
    ],
  },
};

export const lifeShouldBeCastToFlames: LightConeDef = {
  id: 'life-should-be-cast-to-flames',
  name: 'Life Should Be Cast to Flames',
  rarity: 5,
  path: 'erudition',
  meta: lcMeta(23041, '3.2', [], [
    'Confirmed by lee 2026-12-21: The 10 Energy at the start of the wearer\'s turn is boosted by Energy Regeneration Rate (lee\'s rule for light cone "regenerates X Energy"); real turns only.',
    'Confirmed by lee 2026-12-21: "A Weakness implanted by the wearer" = any implant debuff the wearer put on the enemy (Anaxa\'s Talent Weaknesses and Sublimation, Silver Wolf\'s Skill).',
    'Confirmed by lee 2026-12-21: The DEF -12% is applied to every enemy the wearer\'s attack hits, with no chance roll, after the attack. "The same types of effects cannot stack" = one copy per enemy, shared by every wearer.',
    'nanoka lists a #1 of 0 (unused) in the passive.',
  ]),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'Smelt',
    text:
      "When the wearer's turn starts, regenerates 10 Energy. If the enemy target has a Weakness implanted by the wearer, increases the wearer's DMG dealt to it by 60%. " +
      "When an enemy target gets attacked by the wearer, decreases the target's DEF by 12% for 2 turn(s). The same types of effects cannot stack.",
    params: { def: [0.12, 0.15, 0.18, 0.21, 0.24], dmg: [0.6, 0.7, 0.8, 0.9, 1], turns: [2, 2, 2, 2, 2], energy: [10, 10, 10, 10, 10] },
    stats: (lc) => [{ stat: 'dmgBoost', value: lc('dmg'), when: { custom: (q) => !!q.hit && hasImplantFrom(q.hit.target, q.holder.id) } }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id) api.gainEnergy(self, ctx.lc('energy'));
      });
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (unit.id !== self.id) return;
        for (const e of attackedEnemies(self, hits)) {
          if (!e.alive) continue;
          api.addBuff(e, { id: 'lc.lifeShouldBeCastToFlames', name: 'Smelt (DEF down)', kind: 'debuff', duration: ctx.lc('turns'), modifiers: [{ stat: 'defReduction', value: ctx.lc('def') }] }, { source: self });
        }
      });
    },
  },
};

// ───────────── Version 3.4 ─────────────

export const aDreamScentedInWheat: LightConeDef = {
  id: 'a-dream-scented-in-wheat',
  name: 'A Dream Scented in Wheat',
  rarity: 4,
  path: 'erudition',
  meta: lcMeta(21060, '3.4'),
  baseStats: { hp: 952.56, atk: 529.2, def: 396.9 },
  passive: {
    name: 'Longing',
    text: "Increases the wearer's CRIT Rate by 12%. The Ultimate DMG and Follow-Up ATK DMG dealt by the wearer increase by 24%.",
    params: { cr: [0.12, 0.14, 0.16, 0.18, 0.2], dmg: [0.24, 0.28, 0.32, 0.36, 0.4] },
    stats: (lc) => [
      { stat: 'critRate', value: lc('cr') },
      { stat: 'dmgBoost', value: lc('dmg'), when: { tags: ['ult', 'followUp'] } },
    ],
  },
};

// ───────────── Version 4.4 ─────────────

export const SAIL = 'lc.aStarThatLightsTheNight';

export const aStarThatLightsTheNight: LightConeDef = {
  id: 'a-star-that-lights-the-night',
  name: 'A Star That Lights the Night',
  rarity: 5,
  path: 'erudition',
  meta: lcMeta(23060, '4.4', [], [
    "Confirmed by lee 2026-12-23: Every Assist Skill counts for Himeko • Nova as the wearer: her own, teammates' and free ones. Sail comes before the hits, so the new stack counts for that attack. Energy Regeneration Rate raises the 6 Energy. Every new stack starts the 2 turns again.",
  ]),
  baseStats: { hp: 846.72, atk: 635.04, def: 529.2 },
  passive: {
    name: 'First Wish',
    text:
      "The wearer's DMG ignores 32% of the target's DEF. When the wearer uses the Assist Skill, regenerates 6 Energy and gains \"Sail\" for 2 turns, up to 3 stacks. Each stack: Assist Skill DMG +20%. At 3 stacks, each stack also gives Ultimate DMG +20%.",
    params: { def: [0.32, 0.36, 0.4, 0.44, 0.48], energy: [6, 6, 6, 6, 6], turns: [2, 2, 2, 2, 2], stacks: [3, 3, 3, 3, 3], assist: [0.2, 0.25, 0.3, 0.35, 0.4], ult: [0.2, 0.25, 0.3, 0.35, 0.4] },
    stats: (lc) => [{ stat: 'defIgnore', value: lc('def') }],
    setup(ctx) {
      const { api, self } = ctx;
      const max = ctx.lc('stacks');
      ctx.on('beforeAction', ({ unit, assist }) => {
        if (unit.id !== self.id || !assist) return;
        api.gainEnergy(self, ctx.lc('energy'));
        buffSelf(ctx, {
          id: SAIL, name: 'Sail', kind: 'buff', duration: ctx.lc('turns'), maxStacks: max,
          modifiers: [
            { stat: 'dmgBoost', value: ctx.lc('assist'), when: { custom: (q) => q.hit?.slot === 'assistSkill' } },
            { stat: 'dmgBoost', value: () => ((api.getBuff(self, SAIL)?.stacks ?? 0) >= max ? ctx.lc('ult') : 0), when: { tags: ['ult'] } },
          ],
        });
      });
    },
  },
};

export const RADIANT_CROWN = 'lc.flickeringStars';

export const flickeringStars: LightConeDef = {
  id: 'flickering-stars',
  name: 'Flickering Stars',
  rarity: 5,
  path: 'erudition',
  meta: lcMeta(23061, '4.4', [], [
    "Confirmed by lee 2026-12-23: \"In a single turn\": one character's own turn (the Chinese text says so), an extra turn counts as a turn of its own. Skill Points that Rin's Enhanced Skill converts and Sparxie's Thrill count.",
    "Confirmed by lee 2026-12-23: Radiant Crown comes the moment the 4th Skill Point is consumed, so the rest of that Skill already has it. The DEF ignore reaches memosprites.",
    "Confirmed by lee 2026-12-23: \"Effects of the same type cannot stack\": with several wearers the highest DEF ignore counts once. The CRIT Rate and the Skill DMG are each wearer's own.",
  ]),
  baseStats: { hp: 846.72, atk: 635.04, def: 529.2 },
  passive: {
    name: 'Sprout',
    text:
      'Increases the wearer\'s CRIT Rate by 18%. When any ally character consumes 4 or more Skill Points in a single turn, the wearer gains "Radiant Crown" for 3 turns: all allies\' DMG ignores 20% of the target\'s DEF and the wearer\'s Skill DMG +72%. Effects of the same type cannot stack.',
    params: { cr: [0.18, 0.21, 0.24, 0.27, 0.3], skill: [0.72, 0.84, 0.96, 1.08, 1.2], spent: [4, 4, 4, 4, 4], turns: [3, 3, 3, 3, 3], def: [0.2, 0.24, 0.28, 0.32, 0.36] },
    stats: (lc) => [{ stat: 'critRate', value: lc('cr') }],
    setup(ctx) {
      const { self } = ctx;
      // "In a single turn" = the character's own turn (the Chinese text says so), extra turns included.
      let turnOf: string | undefined;
      let spent = 0;
      const begin = ({ unit }: { unit: UnitState }) => {
        turnOf = unit.id;
        spent = 0;
      };
      const end = () => { turnOf = undefined; };
      ctx.on('turnStart', begin);
      ctx.on('extraTurnStart', begin);
      ctx.on('turnEnd', end);
      ctx.on('extraTurnEnd', end);
      ctx.on('spChanged', ({ delta, by }) => {
        if (delta >= 0 || by?.kind !== 'character' || by.side !== self.side || by.id !== turnOf) return;
        spent -= delta;
        if (spent < ctx.lc('spent')) return;
        buffSelf(ctx, { id: RADIANT_CROWN, name: 'Radiant Crown', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('skill'), when: { tags: ['skill'] } }] });
      });
      teamAuraWhileHeld(ctx, RADIANT_CROWN, ctx.lc('def'), [{ stat: 'defIgnore', value: ctx.lc('def') }]);
    },
  },
};

export const ERUDITION_LIGHT_CONES: LightConeDef[] = [
  dataBank,
  passkey,
  sagacity,
  theBirthOfTheSelf,
  makeTheWorldClamor,
  geniusesRepose,
  theSeriousnessOfBreakfast,
  todayIsAnotherPeacefulDay,
  nightOnTheMilkyWay,
  beforeDawn,
  anInstantBeforeAGaze,
  theDayTheCosmosFell,
  yetHopeIsPriceless,
  afterTheCharmonyFall,
  eternalCalculus,
  ninjutsuInscriptionDazzlingEvilbreaker,
  intoTheUnreachableVeil,
  theGreatCosmicEnterprise,
  lifeShouldBeCastToFlames,
  aDreamScentedInWheat,
  aStarThatLightsTheNight,
  flickeringStars,
];
