/** Nihility light cones. Layout explained at the top of hunt.ts. */
import type { BuffDef, LightConeDef, StatQuery, UnitState } from '../../core/types';
import { attackedEnemies, attackerOf, combatStarter, countDebuffs, duringOwnAction, hasDebuff, hasDotFrom, hasStatus, isBareBreakDmg, isDefReduced, onDebuffInflicted, pickRandom, tryDebuff } from '../helpers';
import { applyDebuff } from '../runtime';
import { onWeaknessAdded } from '../weakness';
import { BASIC_SLOTS, SKILL_SLOTS, buffSelf, lcMeta } from './common';

// ───────────── 3 stars ─────────────

export const voidLightCone: LightConeDef = {
  id: 'void',
  name: 'Void',
  rarity: 3,
  path: 'nihility',
  meta: lcMeta(20004, '1.0'),
  baseStats: { hp: 846.72, atk: 317.52, def: 264.6 },
  passive: {
    name: 'Fallen',
    text: "At the start of the battle, the wearer's Effect Hit Rate increases by 20% for 3 turn(s).",
    params: { ehr: [0.2, 0.25, 0.3, 0.35, 0.4] },
    setup(ctx) {
      ctx.on('battleStart', () =>
        buffSelf(ctx, { id: 'lc.void', name: 'Fallen', kind: 'buff', duration: 3, modifiers: [{ stat: 'effectHitRate', value: ctx.lc('ehr') }] }),
      );
    },
  },
};

export const loop: LightConeDef = {
  id: 'loop',
  name: 'Loop',
  rarity: 3,
  path: 'nihility',
  meta: lcMeta(20011, '1.0', [], [
    'Confirmed by lee 2026-12-19: "Slowed" = any debuff that lowers SPD (Imprisonment included) or is flagged \'slow\'.',
  ]),
  baseStats: { hp: 846.72, atk: 317.52, def: 264.6 },
  passive: {
    name: 'Pursuit',
    text: 'Increases DMG dealt from its wearer to Slowed enemies by 24%.',
    params: { dmg: [0.24, 0.3, 0.36, 0.42, 0.48] },
    stats: (lc) => [{ stat: 'dmgBoost', value: lc('dmg'), when: { custom: (q) => !!q.hit && hasStatus(q.hit.target, 'slow') } }],
  },
};

export const hiddenShadow: LightConeDef = {
  id: 'hidden-shadow',
  name: 'Hidden Shadow',
  rarity: 3,
  path: 'nihility',
  meta: lcMeta(20018, '1.0', [], [
    'Confirmed by lee 2026-12-19: The Additional DMG hits the main target of that Basic ATK and has the wearer\'s element.',
  ]),
  baseStats: { hp: 846.72, atk: 317.52, def: 264.6 },
  passive: {
    name: 'Mechanism',
    text: "After using Skill, the wearer's next Basic ATK deals Additional DMG equal to 60% of ATK to the target enemy.",
    params: { dmg: [0.6, 0.75, 0.9, 1.05, 1.2] },
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id === self.id && slot && SKILL_SLOTS.includes(slot)) self.data.hiddenShadowReady = true;
      });
      ctx.on('afterAttack', ({ unit, slot, targets }) => {
        if (unit.id !== self.id || !slot || !BASIC_SLOTS.includes(slot) || !self.data.hiddenShadowReady) return;
        self.data.hiddenShadowReady = false;
        const target = targets.find((t) => t.side !== self.side && t.alive);
        if (!target || !self.element) return;
        api.dealDamage({ source: self, target, label: 'Hidden Shadow', tags: ['additional'], element: self.element, scaling: 'atk', multiplier: ctx.lc('dmg') });
      });
    },
  },
};

// ───────────── 4 stars ─────────────

export const goodNightAndSleepWell: LightConeDef = {
  id: 'good-night-and-sleep-well',
  name: 'Good Night and Sleep Well',
  rarity: 4,
  path: 'nihility',
  meta: lcMeta(21001, '1.0', [], ['Confirmed by lee 2026-12-19: Each debuff counts once whatever its stacks (Wind Shear x5 = 1).']),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Toiler',
    text: 'For every debuff the target enemy has, the DMG dealt by the wearer increases by 12%, stacking up to 3 time(s). This effect also applies to DoT.',
    params: { dmg: [0.12, 0.15, 0.18, 0.21, 0.24] },
    stats: (lc) => [{ stat: 'dmgBoost', value: (q) => (q.hit ? Math.min(3, countDebuffs(q.hit.target)) * lc('dmg') : 0) }],
  },
};

export const eyesOfThePrey: LightConeDef = {
  id: 'eyes-of-the-prey',
  name: 'Eyes of the Prey',
  rarity: 4,
  path: 'nihility',
  meta: lcMeta(21008, '1.0'),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Self-Confidence',
    text: "Increases the wearer's Effect Hit Rate by 20% and increases DoT by 24%.",
    params: { ehr: [0.2, 0.25, 0.3, 0.35, 0.4], dot: [0.24, 0.3, 0.36, 0.42, 0.48] },
    stats: (lc) => [
      { stat: 'effectHitRate', value: lc('ehr') },
      { stat: 'dmgBoost', value: lc('dot'), when: { tags: ['dot'] } },
    ],
  },
};

export const resolutionShinesAsPearlsOfSweat: LightConeDef = {
  id: 'resolution-shines-as-pearls-of-sweat',
  name: 'Resolution Shines As Pearls of Sweat',
  rarity: 4,
  path: 'nihility',
  meta: lcMeta(21015, '1.0', [], ['Wiki gameplay notes: Ensnare lands after the first hit, so that hit does not get the DEF reduction.']),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Glance Back',
    text:
      'When the wearer hits an enemy and if the hit enemy is not already "Ensnared," then there is a 60% base chance to "Ensnare" the hit enemy. ' +
      '"Ensnared" enemies\' DEF decreases by 12% for 1 turn(s).',
    params: { chance: [0.6, 0.7, 0.8, 0.9, 1], def: [0.12, 0.13, 0.14, 0.15, 0.16] },
    setup(ctx) {
      const { api, self } = ctx;
      const id = 'lc.ensnared';
      ctx.on('afterHit', ({ result }) => {
        const t = result.request.target;
        if (result.request.source.id !== self.id || t.side === self.side || !t.alive) return;
        if (result.request.tags.includes('dot') || api.getBuff(t, id)) return;
        tryDebuff(ctx, t, { id, name: 'Ensnared', kind: 'debuff', duration: 1, modifiers: [{ stat: 'defReduction', value: ctx.lc('def') }] }, ctx.lc('chance'));
      });
    },
  },
};

export const fermata: LightConeDef = {
  id: 'fermata',
  name: 'Fermata',
  rarity: 4,
  path: 'nihility',
  meta: lcMeta(21022, '1.0'),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Semibreve Rest',
    text: "Increases the wearer's Break Effect by 16%, and increases their DMG to enemies afflicted with Shock or Wind Shear by 16%. This also applies to DoT.",
    params: { be: [0.16, 0.2, 0.24, 0.28, 0.32], dmg: [0.16, 0.2, 0.24, 0.28, 0.32] },
    stats: (lc) => [
      { stat: 'breakEffect', value: lc('be') },
      { stat: 'dmgBoost', value: lc('dmg'), when: { custom: (q) => !!q.hit && (hasStatus(q.hit.target, 'shock') || hasStatus(q.hit.target, 'windShear')) } },
    ],
  },
};

export const weWillMeetAgain: LightConeDef = {
  id: 'we-will-meet-again',
  name: 'We Will Meet Again',
  rarity: 4,
  path: 'nihility',
  meta: lcMeta(21029, '1.0', [], ['Confirmed by lee 2026-12-19: The Additional DMG has the wearer\'s element.']),
  baseStats: { hp: 846.72, atk: 529.2, def: 330.75 },
  passive: {
    name: 'A Discourse in Arms',
    text: "After the wearer uses Basic ATK or Skill, deals Additional DMG equal to 48% of the wearer's ATK to a random enemy that has been attacked.",
    params: { dmg: [0.48, 0.6, 0.72, 0.84, 0.96] },
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAttack', ({ unit, slot, hits }) => {
        if (unit.id !== self.id || !slot || ![...BASIC_SLOTS, ...SKILL_SLOTS].includes(slot) || !self.element) return;
        const target = pickRandom(api, attackedEnemies(self, hits).filter((t) => t.alive));
        if (!target) return;
        api.dealDamage({ source: self, target, label: 'We Will Meet Again', tags: ['additional'], element: self.element, scaling: 'atk', multiplier: ctx.lc('dmg') });
      });
    },
  },
};

// ───────────── 5 stars ─────────────

export const inTheNameOfTheWorld: LightConeDef = {
  id: 'in-the-name-of-the-world',
  name: 'In the Name of the World',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(23004, '1.0'),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'Inheritor',
    text:
      "Increases the wearer's DMG to debuffed enemies by 24%. When the wearer uses their Skill, the Effect Hit Rate for this attack increases by 18%, and ATK increases by 24%.",
    params: { dmg: [0.24, 0.28, 0.32, 0.36, 0.4], ehr: [0.18, 0.21, 0.24, 0.27, 0.3], atk: [0.24, 0.28, 0.32, 0.36, 0.4] },
    stats: (lc) => [{ stat: 'dmgBoost', value: lc('dmg'), when: { custom: (q) => !!q.hit && hasDebuff(q.hit.target) } }],
    setup(ctx) {
      duringOwnAction(ctx, SKILL_SLOTS, {
        id: 'lc.inheritor',
        name: 'Inheritor (Skill)',
        kind: 'buff',
        modifiers: [
          { stat: 'effectHitRate', value: ctx.lc('ehr') },
          { stat: 'atkPct', value: ctx.lc('atk') },
        ],
      });
    },
  },
};

// ───────────── 1.1 ─────────────

export const beforeTheTutorialMissionStarts: LightConeDef = {
  id: 'before-the-tutorial-mission-starts',
  name: 'Before the Tutorial Mission Starts',
  rarity: 4,
  path: 'nihility',
  meta: lcMeta(22000, '1.1', [], [
    'lee 2026-12-17: only enemies that were already DEF-reduced when the attack began count; a DEF reduction the attack itself applies does not.',
    'Confirmed by lee 2026-12-19: Once per attack, boosted by Energy Regeneration Rate.',
  ]),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Quick on the Draw',
    text: "Increases the wearer's Effect Hit Rate by 20%. When the wearer attacks DEF-reduced enemies, regenerates 4 Energy.",
    params: { ehr: [0.2, 0.25, 0.3, 0.35, 0.4], energy: [4, 5, 6, 7, 8] },
    stats: (lc) => [{ stat: 'effectHitRate', value: lc('ehr') }],
    setup(ctx) {
      // Remember who was DEF-reduced when the action began, so the attack's own DEF reduction does not count.
      let reducedBefore = new Set<string>();
      ctx.on('beforeAction', ({ unit }) => {
        if (unit.id === ctx.self.id) reducedBefore = new Set(ctx.api.enemies(ctx.self).filter(isDefReduced).map((e) => e.id));
      });
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (unit.id !== ctx.self.id) return;
        if (attackedEnemies(ctx.self, hits).some((e) => reducedBefore.has(e.id))) ctx.api.gainEnergy(ctx.self, ctx.lc('energy'));
      });
    },
  },
};

const AETHER_CODE = 'lc.incessantRain.aetherCode';

export const incessantRain: LightConeDef = {
  id: 'incessant-rain',
  name: 'Incessant Rain',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(23007, '1.1', [], [
    'Confirmed by lee 2026-12-19: Aether Code is a debuff (Vulnerability) that counts down on the enemy\'s own turn, like other 1-turn debuffs.',
    'Confirmed by lee 2026-12-19: The CRIT Rate bonus checks the target\'s debuffs at the moment of each hit.',
  ]),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'Mirage of Reality',
    text:
      "Increases the wearer's Effect Hit Rate by 24%. When the wearer deals DMG to an enemy that has 3 or more debuffs, CRIT Rate +12%. " +
      'After the wearer uses their Basic ATK, Skill, or Ultimate, 100% base chance to implant Aether Code on a random hit target that does not have it yet. ' +
      'Targets with Aether Code take 12% more DMG for 1 turn.',
    params: {
      ehr: [0.24, 0.28, 0.32, 0.36, 0.4],
      chance: [1, 1, 1, 1, 1],
      vuln: [0.12, 0.14, 0.16, 0.18, 0.2],
      debuffs: [3, 3, 3, 3, 3],
      cr: [0.12, 0.14, 0.16, 0.18, 0.2],
    },
    stats: (lc) => [
      { stat: 'effectHitRate', value: lc('ehr') },
      { stat: 'critRate', value: lc('cr'), when: { custom: (q) => !!q.hit && countDebuffs(q.hit.target) >= lc('debuffs') } },
    ],
    setup(ctx) {
      ctx.on('afterAttack', ({ unit, slot, hits }) => {
        if (unit.id !== ctx.self.id || !slot || ![...BASIC_SLOTS, ...SKILL_SLOTS, 'ult'].includes(slot)) return;
        const options = attackedEnemies(ctx.self, hits).filter((t) => t.alive && !t.buffs.some((b) => b.def.id === AETHER_CODE));
        const pick = pickRandom(ctx.api, options);
        if (!pick) return;
        tryDebuff(ctx, pick, {
          id: AETHER_CODE, name: 'Aether Code', kind: 'debuff', duration: 1, modifiers: [{ stat: 'vulnerability', value: ctx.lc('vuln') }],
        }, ctx.lc('chance'));
      });
    },
  },
};

// ───────────── Version 1.2 ─────────────

const ERODE = 'lc.patience.erode';

export const patienceIsAllYouNeed: LightConeDef = {
  id: 'patience-is-all-you-need',
  name: 'Patience Is All You Need',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(23006, '1.2', [], [
    'Confirmed by lee 2026-12-19: Erode is tried after each hit on an enemy that does not have it yet (one try per enemy per hit). DoT hits and Break DMG do not try.',
    'Confirmed by lee 2026-12-19: Erode is flagged as Shock and as a DoT, so "Shocked" checks, DoT detonation (Kafka, ...) and DoT bonuses see it. It is the wearer\'s DoT.',
    'Confirmed by lee 2026-12-19: The SPD stacks are permanent (the text gives no duration); every attack of the wearer adds one, Follow-Up ATKs included.',
  ]),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'Spider Web',
    text:
      "Increases DMG dealt by the wearer by 24%. After every attack launched by the wearer, their SPD increases by 4.8%, stacking up to 3 times. " +
      'If the wearer hits an enemy that is not afflicted by Erode, there is a 100% base chance to inflict Erode. Enemies with Erode are also considered Shocked ' +
      "and take Lightning DoT equal to 60% of the wearer's ATK at the start of each turn, lasting for 1 turn.",
    params: {
      dot: [0.6, 0.7, 0.8, 0.9, 1],
      dmg: [0.24, 0.28, 0.32, 0.36, 0.4],
      spd: [0.048, 0.056, 0.064, 0.072, 0.08],
      stacks: [3, 3, 3, 3, 3],
      turns: [1, 1, 1, 1, 1],
    },
    stats: (lc) => [{ stat: 'dmgBoost', value: lc('dmg') }],
    setup(ctx) {
      const { self } = ctx;
      ctx.on('afterAttack', ({ unit }) => {
        if (unit.id !== self.id) return;
        buffSelf(ctx, {
          id: 'lc.patience.spd', name: 'Spider Web (SPD)', kind: 'buff', maxStacks: ctx.lc('stacks'), dispellable: false,
          modifiers: [{ stat: 'spdPct', value: ctx.lc('spd') }],
        });
      });
      ctx.on('afterHit', ({ result }) => {
        const { request: req } = result;
        if (req.source.id !== self.id || req.target.side === self.side || !req.target.alive) return;
        if (isBareBreakDmg(req) || req.tags.some((t) => t === 'dot' || t === 'superBreak')) return;
        if (req.target.buffs.some((b) => b.def.id === ERODE)) return;
        tryDebuff(ctx, req.target, {
          id: ERODE, name: 'Erode', kind: 'debuff', duration: ctx.lc('turns'), flags: ['dot', 'shock'],
          dot: { element: 'lightning', multiplier: ctx.lc('dot'), scaling: 'atk' },
        }, 1);
      });
    },
  },
};

// ───────────── Version 1.3 ─────────────

export const solitaryHealing: LightConeDef = {
  id: 'solitary-healing',
  name: 'Solitary Healing',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(24003, '1.3', [], [
    'Confirmed by lee 2026-12-19: The DoT bonus counts on the wearer\'s turns (2 turns; the Ultimate is cast between turns, so it covers the next 2 turns of the wearer).',
    'Confirmed by lee 2026-12-19: "An enemy suffering from DoT imposed by the wearer" = it still had one of the wearer\'s DoTs when it was defeated (kit DoTs and Break Bleed / Burn / Shock / Wind Shear), whoever landed the kill.',
    'Confirmed by lee 2026-12-19: The Energy is ERR-boosted (lee\'s rule for light cones that "regenerate" Energy).',
  ]),
  baseStats: { hp: 1058.4, atk: 529.2, def: 396.9 },
  passive: {
    name: 'Chaos Elixir',
    text:
      "Increases the wearer's Break Effect by 20%. When the wearer uses their Ultimate, increases DoT dealt by the wearer by 24% for 2 turns. " +
      'When an enemy suffering from DoT imposed by the wearer is defeated, the wearer regenerates 4 Energy.',
    params: {
      be: [0.2, 0.25, 0.3, 0.35, 0.4],
      dot: [0.24, 0.3, 0.36, 0.42, 0.48],
      turns: [2, 2, 2, 2, 2],
      energy: [4, 4.5, 5, 5.5, 6],
    },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id !== self.id) return;
        buffSelf(ctx, { id: 'lc.solitaryHealing', name: 'Chaos Elixir', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dot'), when: { tags: ['dot'] } }] });
      });
      ctx.on('unitDefeated', ({ unit }) => {
        if (unit.side !== self.side && hasDotFrom(unit, self.id)) api.gainEnergy(self, ctx.lc('energy'));
      });
    },
  },
};

// ───────────── Version 2.0 ─────────────

export const itsShowtime: LightConeDef = {
  id: 'its-showtime',
  name: "It's Showtime",
  rarity: 4,
  path: 'nihility',
  meta: lcMeta(21041, '2.0', [], [
    'Confirmed by lee 2026-12-19: Every debuff the wearer inflicts (a refresh or one more stack too, and Weakness Break debuffs) gives 1 Trick stack and refreshes its 1 turn.',
    'Confirmed by lee 2026-12-19: Trick lasts 1 turn and counts down at the end of the wearer\'s turn; gained during her own turn it lasts through her next turn (engine rule).',
  ]),
  baseStats: { hp: 1058.4, atk: 476.28, def: 264.6 },
  passive: {
    name: 'Self-Amusement',
    text:
      "When the wearer inflicts a debuff on an enemy, gains a stack of Trick. Every stack of Trick increases the wearer's DMG dealt by 6%, stacking up to 3 time(s). " +
      'This effect lasts for 1 turn(s). When the wearer\'s Effect Hit Rate is 80% or higher, increases ATK by 20%.',
    params: { dmg: [0.06, 0.07, 0.08, 0.09, 0.1], stacks: [3, 3, 3, 3, 3], turns: [1, 1, 1, 1, 1], ehr: [0.8, 0.8, 0.8, 0.8, 0.8], atk: [0.2, 0.24, 0.28, 0.32, 0.36] },
    stats: (lc) => [{ stat: 'atkPct', value: (q) => (q.api.getStat(q.holder, 'effectHitRate') >= lc('ehr') - 1e-9 ? lc('atk') : 0) }],
    setup(ctx) {
      onDebuffInflicted(ctx, () => {
        buffSelf(ctx, { id: 'lc.itsShowtime', name: 'Trick', kind: 'buff', duration: ctx.lc('turns'), maxStacks: ctx.lc('stacks'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] });
      });
    },
  },
};

/** Reforged Remembrance: the four DoT statuses, each grants Prophet once per battle. */
const PROPHET_STATUSES = ['windShear', 'burn', 'shock', 'bleed'] as const;

export const reforgedRemembrance: LightConeDef = {
  id: 'reforged-remembrance',
  name: 'Reforged Remembrance',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(23022, '2.0', [], [
    'Confirmed by lee 2026-12-19: Any DMG from the wearer counts (her DoTs too). Black Swan\'s Arcana is Wind Shear, Burn, Shock and Bleed at once, so one hit on an enemy with Arcana gives all 4 stacks.',
    'Confirmed by lee 2026-12-19: The DEF ignore applies to all of the wearer\'s DoT DMG, Break DoTs included.',
  ]),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'Crystallize',
    text:
      "Increases the wearer's Effect Hit Rate by 40%. When the wearer deals DMG to an enemy inflicted with Wind Shear, Burn, Shock, or Bleed, each respectively grants 1 stack of Prophet, " +
      'stacking up to 4 time(s). In a single battle, only 1 stack of Prophet can be granted for each type of DoT. Every stack of Prophet increases wearer\'s ATK by 5% and enables the DoT dealt to ignore 7.2% of the target\'s DEF.',
    params: { ehr: [0.4, 0.45, 0.5, 0.55, 0.6], atk: [0.05, 0.06, 0.07, 0.08, 0.09], defIgnore: [0.072, 0.079, 0.086, 0.093, 0.1], stacks: [4, 4, 4, 4, 4] },
    stats: (lc) => [{ stat: 'effectHitRate', value: lc('ehr') }],
    setup(ctx) {
      const { self } = ctx;
      const granted = new Set<string>();
      ctx.on('afterHit', ({ result }) => {
        const r = result.request;
        if (r.source.id !== self.id || r.target.side === self.side || granted.size >= PROPHET_STATUSES.length) return;
        for (const st of PROPHET_STATUSES) {
          if (granted.has(st) || !hasStatus(r.target, st)) continue;
          granted.add(st);
          buffSelf(ctx, {
            id: 'lc.reforgedRemembrance',
            name: 'Prophet',
            kind: 'buff',
            dispellable: false,
            maxStacks: ctx.lc('stacks'),
            modifiers: [
              { stat: 'atkPct', value: ctx.lc('atk') },
              { stat: 'defIgnore', value: ctx.lc('defIgnore'), when: { tags: ['dot'] } },
            ],
          });
        }
      });
    },
  },
};

// ───────────── Version 2.1 ─────────────

const MIRAGE_FIZZLE = 'lc.mirageFizzle';

export const alongThePassingShore: LightConeDef = {
  id: 'along-the-passing-shore',
  name: 'Along the Passing Shore',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(23024, '2.1', [], [
    'Confirmed by lee 2026-12-18: Mirage Fizzle is put on the enemy after the hit that lands it, so the first hit on a fresh enemy does not get the DMG bonus; later hits and attacks do.',
    'Confirmed by lee 2026-12-19: The extra Ultimate DMG (+24%) only counts against Mirage Fizzle targets, like the main bonus.',
    'Confirmed by lee 2026-12-19: Mirage Fizzle is a debuff: it triggers Acheron\'s Talent and "after inflicting a debuff" effects.',
  ]),
  baseStats: { hp: 1058.4, atk: 635.04, def: 396.9 },
  passive: {
    name: 'Steerer',
    text:
      "Increases the wearer's CRIT DMG by 36%. When the wearer hits an enemy target, inflicts Mirage Fizzle on the enemy, lasting for 1 turn. Each time the wearer attacks, this effect " +
      'can only trigger 1 time on each target. The wearer deals 24% increased DMG to targets afflicted with Mirage Fizzle, and the DMG dealt by Ultimate additionally increases by 24%.',
    params: { critDmg: [0.36, 0.42, 0.48, 0.54, 0.6], dmg: [0.24, 0.28, 0.32, 0.36, 0.4], ultDmg: [0.24, 0.28, 0.32, 0.36, 0.4] },
    stats: (lc) => {
      const fizzled = (q: StatQuery) => !!q.hit && q.hit.target.buffs.some((b) => b.def.id === MIRAGE_FIZZLE && b.sourceId === q.holder.id);
      return [
        { stat: 'critDmg', value: lc('critDmg') },
        { stat: 'dmgBoost', value: lc('dmg'), when: { custom: fizzled } },
        { stat: 'dmgBoost', value: lc('ultDmg'), when: { tags: ['ult'], custom: fizzled } },
      ];
    },
    setup(ctx) {
      const { api, self } = ctx;
      // Once per target per attack: the list empties when the wearer starts an action.
      let fizzledThisAttack: UnitState[] = [];
      ctx.on('beforeAction', ({ unit }) => {
        if (unit.id === self.id) fizzledThisAttack = [];
      });
      ctx.on('afterHit', ({ result }) => {
        const t = result.request.target;
        if (result.request.source.id !== self.id || t.side === self.side || !t.alive || fizzledThisAttack.includes(t)) return;
        if (result.request.tags.includes('dot')) return;
        fizzledThisAttack.push(t);
        api.removeBuff(t, MIRAGE_FIZZLE);
        api.addBuff(t, { id: MIRAGE_FIZZLE, name: 'Mirage Fizzle', kind: 'debuff', duration: 1 }, { source: self });
      });
    },
  },
};

// ───────────── Version 2.2 ─────────────

export const boundlessChoreo: LightConeDef = {
  id: 'boundless-choreo',
  name: 'Boundless Choreo',
  rarity: 4,
  path: 'nihility',
  meta: lcMeta(21044, '2.2', [], [
    'Confirmed by lee 2026-12-19: Checked per hit: the target must be Slowed (any SPD-lowering debuff) or have a DEF-lowering debuff at that moment.',
  ]),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Scrutinize',
    text: "Increase the wearer's CRIT Rate by 8%. The wearer deals 24% more CRIT DMG to enemies that are currently Slowed or have reduced DEF.",
    params: { cr: [0.08, 0.1, 0.12, 0.14, 0.16], cd: [0.24, 0.3, 0.36, 0.42, 0.48] },
    stats: (lc) => [
      { stat: 'critRate', value: lc('cr') },
      { stat: 'critDmg', value: lc('cd'), when: { custom: (q: StatQuery) => !!q.hit && (hasStatus(q.hit.target, 'slow') || isDefReduced(q.hit.target)) } },
    ],
  },
};

// ───────────── 2.4 ─────────────

const UNARMORED = 'lc.thoseManySprings.unarmored';
const CORNERED = 'lc.thoseManySprings.cornered';

export const thoseManySprings: LightConeDef = {
  id: 'those-many-springs',
  name: 'Those Many Springs',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(
    23029,
    '2.4',
    [],
    [
      'Confirmed by lee 2026-12-19: Unarmored is rolled for every enemy the Basic ATK / Skill / Ultimate hit, not only the main target.',
      'Confirmed by lee 2026-12-19: the upgrade to Cornered is rolled right after Unarmored, in the same attack, when the enemy has a DoT from the wearer (Jiaoqiu\'s Ashen Roast counts, and it is applied first).',
      'Confirmed by lee 2026-12-19: Cornered replaces Unarmored (24% in total at S1) and lasts 2 turns from the upgrade; while it is up the wearer cannot inflict Unarmored on that enemy. Each wearer has their own Unarmored / Cornered.',
    ],
  ),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'Worldly Affairs Leave No Mark',
    text:
      "Increases the wearer's Effect Hit Rate by 60%. After the wearer uses Basic ATK, Skill, or Ultimate to attack an enemy, 60% base chance to inflict Unarmored: the enemy takes 10% more DMG for 2 turns. " +
      'If the enemy has a DoT from the wearer, 60% base chance to upgrade Unarmored to Cornered: 14% more DMG on top, for 2 turns. While Cornered, the wearer cannot inflict Unarmored on it.',
    params: {
      ehr: [0.6, 0.7, 0.8, 0.9, 1],
      chance: [0.6, 0.6, 0.6, 0.6, 0.6],
      unarmored: [0.1, 0.12, 0.14, 0.16, 0.18],
      turns: [2, 2, 2, 2, 2],
      upgrade: [0.6, 0.6, 0.6, 0.6, 0.6],
      cornered: [0.14, 0.16, 0.18, 0.2, 0.22],
    },
    stats: (lc) => [{ stat: 'effectHitRate', value: lc('ehr') }],
    setup(ctx) {
      const { api, self } = ctx;
      const mine = (u: UnitState, id: string) => u.buffs.some((b) => b.def.id === `${id}:${self.id}`);
      ctx.on('afterAttack', ({ unit, hits, slot }) => {
        if (unit.id !== self.id || !slot || ![...BASIC_SLOTS, ...SKILL_SLOTS, 'ult'].includes(slot)) return;
        for (const e of attackedEnemies(self, hits)) {
          if (!e.alive || mine(e, CORNERED)) continue;
          tryDebuff(ctx, e, {
            id: `${UNARMORED}:${self.id}`, name: 'Unarmored', kind: 'debuff', duration: ctx.lc('turns'),
            modifiers: [{ stat: 'vulnerability', value: ctx.lc('unarmored') }],
          }, ctx.lc('chance'));
          if (!mine(e, UNARMORED) || !hasDotFrom(e, self.id)) continue;
          const up = { id: `${CORNERED}:${self.id}`, name: 'Cornered', kind: 'debuff' as const, duration: ctx.lc('turns'), modifiers: [{ stat: 'vulnerability' as const, value: ctx.lc('unarmored') + ctx.lc('cornered') }] };
          if (tryDebuff(ctx, e, up, ctx.lc('upgrade'))) api.removeBuff(e, `${UNARMORED}:${self.id}`);
        }
      });
    },
  },
};

// ───────────── Version 2.7 ─────────────

export const longRoadLeadsHome: LightConeDef = {
  id: 'long-road-leads-home',
  name: 'Long Road Leads Home',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(23035, '2.7', [], [
    'Confirmed by lee 2026-12-20: triggers on every Weakness Break by anyone, including a Break from Fugue\'s Cloudflame Luster running out (a second stack).',
    'Confirmed by lee 2026-12-20: Charring rolls the wearer\'s EHR vs the enemy\'s Effect RES; one shared state on the enemy (two wearers share it), +1 stack per Break (max 2), refreshed to 2 enemy turns by the newest Break.',
    'Confirmed by lee 2026-12-20: Charring lands after the Break, so that Break\'s own DMG does not get it; later Break DMG (a Cloudflame Luster Break included) and Super Break DMG do. Break DoTs do not (DoT DMG).',
  ]),
  baseStats: { hp: 952.56, atk: 476.28, def: 661.5 },
  passive: {
    name: 'Rebirth',
    text:
      "Increases the wearer's Break Effect by 60%. When an enemy target's Weakness gets broken, there is a 100% base chance to inflict the \"Charring\" state on it, which increases its " +
      'Break DMG taken by 18%, lasting for 2 turn(s). This effect can stack 2 time(s).',
    params: { be: [0.6, 0.7, 0.8, 0.9, 1], chance: [1, 1, 1, 1, 1], vuln: [0.18, 0.21, 0.24, 0.27, 0.3], turns: [2, 2, 2, 2, 2], stacks: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      ctx.on('weaknessBreak', ({ target }) => {
        if (target.side === ctx.self.side || !target.alive) return;
        tryDebuff(
          ctx,
          target,
          {
            id: 'lc.charring', name: 'Charring', kind: 'debuff', duration: ctx.lc('turns'), maxStacks: ctx.lc('stacks'),
            modifiers: [{ stat: 'vulnerability', value: ctx.lc('vuln'), when: { tags: ['break', 'superBreak'] } }],
          },
          ctx.lc('chance'),
          { stacks: 1 },
        );
      });
    },
  },
};

// ───────────── Version 3.3 ─────────────

export const liesDanceOnTheBreeze: LightConeDef = {
  id: 'lies-dance-on-the-breeze',
  name: 'Lies Dance on the Breeze',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(23043, '3.3', [], [
    'Confirmed by lee 2026-12-22: After every attack of the wearer (Basic ATK, Skill, Ultimate, Follow-up ATK), Bamboozle and Theft are rolled separately on every enemy on the field, also on ones the attack did not hit.',
    'Confirmed by lee 2026-12-22: The 170 SPD check reads the wearer\'s SPD in battle (buffs included) after the attack.',
    'Confirmed by lee 2026-12-22: "Only the most recently inflicted instance takes effect": one Bamboozle and one Theft per enemy, shared by all wearers; a new one replaces the old. Bamboozle and Theft add up (-24% DEF at S1).',
  ]),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'Deceit',
    text:
      "Increases the wearer's SPD by 18%. After the wearer uses an attack, there is a 120% base chance to inflict \"Bamboozle\" on every enemy: DEF -16% for 2 turn(s). If the wearer's SPD is 170 or higher, " +
      'there is a 120% base chance to inflict "Theft" on every enemy: DEF -8% for 2 turn(s). When either is repeatedly inflicted, only the most recently inflicted instance takes effect.',
    params: { spd: [0.18, 0.21, 0.24, 0.27, 0.3], chance: [1.2, 1.2, 1.2, 1.2, 1.2], bamboozle: [0.16, 0.18, 0.2, 0.22, 0.24], theft: [0.08, 0.09, 0.1, 0.11, 0.12], turns: [2, 2, 2, 2, 2], spdNeeded: [170, 170, 170, 170, 170] },
    stats: (lc) => [{ stat: 'spdPct', value: lc('spd') }],
    setup(ctx) {
      const { api, self } = ctx;
      const inflict = (e: UnitState, id: string, name: string, def: number): void => {
        applyDebuff(ctx, e, { id, name, kind: 'debuff', duration: ctx.lc('turns'), modifiers: [{ stat: 'defReduction', value: def }] }, ctx.lc('chance'));
      };
      ctx.on('afterAttack', ({ unit }) => {
        if (unit.id !== self.id) return;
        const fast = api.total(self, 'spd') + 1e-9 >= ctx.lc('spdNeeded');
        for (const e of api.enemies(self)) {
          inflict(e, 'lc.liesDance.bamboozle', 'Bamboozle', ctx.lc('bamboozle'));
          if (fast) inflict(e, 'lc.liesDance.theft', 'Theft', ctx.lc('theft'));
        }
      });
    },
  },
};

// ───────────── Version 3.4 ─────────────

export const CHILL_OUT = 'lc.holidayThermaeEscapade';

export const holidayThermaeEscapade: LightConeDef = {
  id: 'holiday-thermae-escapade',
  name: 'Holiday Thermae Escapade',
  rarity: 4,
  path: 'nihility',
  meta: lcMeta(21061, '3.4', [], [
    'Confirmed by lee 2026-12-22: The Vulnerability is rolled once per enemy after each of the wearer\'s own attacks (Ultimates and follow-ups included), so the attack that applies it does not use it yet.',
    'Confirmed by lee 2026-12-22: "Effects of the same type cannot stack": one copy per enemy for all wearers; the bigger value wins, and an equal one refreshes the 2 turns (the enemy\'s own turns).',
  ]),
  baseStats: { hp: 1058.4, atk: 529.2, def: 330.75 },
  passive: {
    name: 'Chill Out',
    text:
      "Increases the wearer's DMG dealt by 16%. After the wearer attacks, there is a 100% base chance to inflict the attacked target with Vulnerability, " +
      'increasing the DMG they receive by 10% for 2 turn(s). Effects of the same type cannot stack.',
    params: { dmg: [0.16, 0.2, 0.24, 0.28, 0.32], chance: [1, 1, 1, 1, 1], vuln: [0.1, 0.115, 0.13, 0.145, 0.16], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'dmgBoost', value: lc('dmg') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (unit.id !== self.id) return;
        const value = ctx.lc('vuln');
        for (const e of attackedEnemies(self, hits)) {
          const old = api.getBuff(e, CHILL_OUT)?.data.value ?? 0;
          if (!e.alive || old > value) continue;
          // applyDebuff replaces an older copy, so a bigger value takes over.
          applyDebuff(ctx, e, { id: CHILL_OUT, name: 'Chill Out', kind: 'debuff', duration: ctx.lc('turns'), modifiers: [{ stat: 'vulnerability', value }] }, ctx.lc('chance'), { data: { value } });
        }
      });
    },
  },
};

// ───────────── Version 3.5 ─────────────

/** Debuff id of Why Does the Ocean Sing. */
export const ENTHRALLMENT = 'lc.enthrallment';

export const whyDoesTheOceanSing: LightConeDef = {
  id: 'why-does-the-ocean-sing',
  name: 'Why Does the Ocean Sing',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(23047, '3.5', [], [
    'Confirmed by lee 2026-12-22: Every debuff the wearer applies or refreshes rolls the 80% base chance (Effect Hit Rate and Effect RES count); landing again refreshes the 3 turns. Enthrallment itself does not trigger it.',
    'Confirmed by lee 2026-12-22: The DoT bonus is read live: 5% for each debuff from the wearer on that enemy right now, at most 6, Enthrallment included. A stacked debuff (Wind Shear) counts once. It is "DMG taken", for DoTs of all allies and Break DoTs too.',
    'Confirmed by lee 2026-12-22: SPD: after each attack that hits an Enthralled enemy, the attacker (character or memosprite, the wearer too) gets SPD +10% for 3 of their own turns; it refreshes and does not stack. An attack that causes Enthrallment itself already gives it.',
    'Confirmed by lee 2026-12-22: "Cannot stack": with two wearers the enemy has only one Enthrallment, the latest.',
  ]),
  baseStats: { hp: 952.56, atk: 635.04, def: 463.05 },
  passive: {
    name: 'Solo',
    text:
      "Increases the wearer's Effect Hit Rate by 40%. When the wearer inflicts a debuff on an enemy, 80% base chance for it to enter \"Enthrallment\" for 3 turn(s). Effects of the same type cannot stack. " +
      'In Enthrallment, for every debuff applied by the wearer, the DoT it takes increases by 5%, up to 6 time(s). When it is attacked by an ally, the attacker\'s SPD increases by 10% for 3 turn(s).',
    params: { ehr: [0.4, 0.45, 0.5, 0.55, 0.6], chance: [0.8, 0.8, 0.8, 0.8, 0.8], dot: [0.05, 0.0625, 0.075, 0.0875, 0.1], spd: [0.1, 0.125, 0.15, 0.175, 0.2] },
    stats: (lc) => [{ stat: 'effectHitRate', value: lc('ehr') }],
    setup(ctx) {
      const { api, self } = ctx;
      const fromWearer = (q: StatQuery) => q.holder.buffs.filter((b) => b.def.kind === 'debuff' && b.sourceId === self.id).length;
      onDebuffInflicted(ctx, (enemy, buff) => {
        if (buff.def.id === ENTHRALLMENT) return;
        applyDebuff(
          ctx,
          enemy,
          {
            id: ENTHRALLMENT, name: 'Enthrallment', kind: 'debuff', duration: 3,
            modifiers: [{ stat: 'vulnerability', value: (q) => ctx.lc('dot') * Math.min(6, fromWearer(q)), when: { tags: ['dot'] } }],
          },
          ctx.lc('chance'),
        );
      });
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (unit.side !== self.side || !attackedEnemies(unit, hits).some((e) => api.getBuff(e, ENTHRALLMENT)?.sourceId === self.id)) return;
        api.addBuff(attackerOf(unit, hits), { id: 'lc.solo', name: 'Solo', kind: 'buff', duration: 3, modifiers: [{ stat: 'spdPct', value: ctx.lc('spd') }] }, { source: self });
      });
    },
  },
};

// ───────────── Version 3.8 ─────────────

export const HER_FLAME = 'lc.neverForgetHerFlame';

export const neverForgetHerFlame: LightConeDef = {
  id: 'never-forget-her-flame',
  name: 'Never Forget Her Flame',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(23050, '3.8', [], [
    'Confirmed by lee 2026-12-23: The teammate is chosen once, at the start of the battle, by the same rule as The Dahlia\'s Dance Partner: her "Buff target" in the team planner, else whoever starts the fight with an attack Technique, else the highest Break Effect.',
    'Confirmed by lee 2026-12-23: "Break DMG" = the Break DMG tag: Weakness Break, Break DMG from abilities and Super Break; no Break DoTs.',
    'Confirmed by lee 2026-12-23: With several wearers each ally gets the bonus once.',
    'Confirmed by lee 2026-12-23: The Skill Point also comes when the Weakness is one the enemy already had. The first one can come before the first Ultimate, and the Ultimate resets it before its own Weaknesses land.',
  ]),
  baseStats: { hp: 1164.24, atk: 529.2, def: 463.05 },
  passive: {
    name: 'Immolation',
    text:
      "Increases the wearer's Break Effect by 60%. When entering combat, the wearer and the teammate who triggered combat (or the one with the highest Break Effect) deal 32% more Break DMG. Effects of the same type cannot stack. " +
      'When the wearer adds a Weakness to an enemy, recovers 1 Skill Point, once until the wearer uses the Ultimate.',
    params: { be: [0.6, 0.75, 0.9, 1.05, 1.2], dmg: [0.32, 0.42, 0.52, 0.62, 0.72] },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      const { api, self } = ctx;
      let ready = true;
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id === self.id) ready = true;
      });
      onWeaknessAdded(ctx, (by) => {
        if (by.id !== self.id || !ready) return;
        ready = false;
        api.gainSP(1, self);
      });
      ctx.on('battleStart', () => {
        const def: BuffDef = { id: HER_FLAME, name: 'Never Forget Her Flame', kind: 'buff', dispellable: false };
        for (const u of [self, combatStarter(ctx)]) {
          if (!u || (api.getBuff(u, HER_FLAME)?.data.dmg ?? 0) >= ctx.lc('dmg')) continue;
          api.addBuff(u, def, { source: self, field: true, data: { dmg: ctx.lc('dmg') }, modifiers: [{ stat: 'breakDmgBoost', value: ctx.lc('dmg') }] });
        }
      });
    },
  },
};

// ───────────── Version 4.3 ─────────────

/** Debuff id of Reforged in Hellfire. */
export const PURGATORY = 'lc.purgatory';

export const reforgedInHellfire: LightConeDef = {
  id: 'reforged-in-hellfire',
  name: 'Reforged in Hellfire',
  rarity: 5,
  path: 'nihility',
  meta: lcMeta(23059, '4.3', [], [
    "Confirmed by lee 2026-12-23: Purgatory lands after the Skill attack is over, so it does not help that attack. Mortenax Blade's extra Skill puts it on too. Every enemy the Skill hit gets it, always (no chance is listed), as a debuff.",
    "Confirmed by lee 2026-12-23: All allies, memosprites included, deal 30% more CRIT DMG to the target, the wearer 60%. Hits with a fixed CRIT DMG (Robin's Concerto) do not change. An enemy has one Purgatory at a time, from whoever put it on last.",
    "Confirmed by lee 2026-12-23: The 20 Energy ignore Energy Regeneration Rate and come at the wearer's first real turn of a wave (extra turns do not count).",
  ]),
  baseStats: { hp: 1375.92, atk: 423.36, def: 463.05 },
  passive: {
    name: 'Tempering',
    text:
      "Increases the wearer's Max HP by 30%. At the start of the wearer's turn, regenerates a fixed 20 Energy, 1 time each wave. After the wearer attacks with their Skill, the targets are in \"Purgatory\" for 2 turn(s): " +
      'they receive 30% more CRIT DMG, and another 30% more from the wearer.',
    params: { hp: [0.3, 0.375, 0.45, 0.525, 0.6], energy: [20, 20, 20, 20, 20], turns: [2, 2, 2, 2, 2], cd: [0.3, 0.375, 0.45, 0.525, 0.6], ownCd: [0.3, 0.375, 0.45, 0.525, 0.6] },
    stats: (lc) => [{ stat: 'hpPct', value: lc('hp') }],
    setup(ctx) {
      const { api, self } = ctx;
      let ready = true;
      ctx.on('waveStart', () => { ready = true; });
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id !== self.id || !ready) return;
        ready = false;
        api.gainEnergy(self, ctx.lc('energy'), { fixed: true });
      });
      ctx.on('afterAttack', ({ unit, slot, hits }) => {
        if (unit.id !== self.id || !slot || !SKILL_SLOTS.includes(slot)) return;
        for (const e of attackedEnemies(self, hits)) {
          if (e.alive) api.addBuff(e, { id: PURGATORY, name: 'Purgatory', kind: 'debuff', duration: ctx.lc('turns') }, { source: self });
        }
      });
      ctx.on('beforeHit', ({ req }) => {
        if (req.source.side !== self.side || !req.target.buffs.some((b) => b.def.id === PURGATORY && b.sourceId === self.id)) return;
        (req.extraModifiers ??= []).push({ stat: 'critDmg', value: ctx.lc('cd') + (req.source.id === self.id ? ctx.lc('ownCd') : 0) });
      });
    },
  },
};

export const NIHILITY_LIGHT_CONES: LightConeDef[] = [
  voidLightCone,
  loop,
  hiddenShadow,
  goodNightAndSleepWell,
  eyesOfThePrey,
  resolutionShinesAsPearlsOfSweat,
  fermata,
  weWillMeetAgain,
  inTheNameOfTheWorld,
  beforeTheTutorialMissionStarts,
  incessantRain,
  patienceIsAllYouNeed,
  solitaryHealing,
  itsShowtime,
  reforgedRemembrance,
  alongThePassingShore,
  boundlessChoreo,
  thoseManySprings,
  longRoadLeadsHome,
  liesDanceOnTheBreeze,
  holidayThermaeEscapade,
  whyDoesTheOceanSing,
  neverForgetHerFlame,
  reforgedInHellfire,
];
