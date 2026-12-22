/**
 * Yunli — 5★ Destruction, Physical. Archetype: Counter DPS. 2.4 (no rework; same kit in 4.7 live and
 * 4.7.55 beta).
 *
 * Shows:
 *  - A Counter (Follow-up ATK) queued from the `attacked` event, one per enemy attack (Clara pattern).
 *  - An Ultimate that deals no damage itself: it puts Yunli in "Parry" and Taunts every enemy until the
 *    end of the next turn on the timeline. If she is attacked meanwhile, her Counter becomes the big
 *    "Intuit: Cull"; if nobody attacks her, "Intuit: Slash" goes off when that turn ends.
 *  - Damage that counts as two kinds at once: Intuit hits carry both 'ult' and 'followUp' tags
 *    (wiki: "considered both Ultimate DMG and Follow-Up Attack DMG"), so Ultimate DMG bonuses and
 *    Follow-up DMG bonuses both apply.
 *  - A 240 Energy bar with a 120 Energy Ultimate (two Ultimates fit in the bar).
 *  - A policy that reads the turn order (api.turnOrder) to press the Ultimate just before an enemy acts.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, DamageTag, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { randomEnemy, splitHits } from '../runtime';

const PARRY = 'yunli.parry';
const TAUNT = 'yunli.taunt';
/** self.data keys */
const CULL_NEXT = 'yunliCullNext'; // A2: the next Slash is a Cull
const ULT_CD = 'yunliUltCritDmg'; // CRIT DMG for the next Counter, from the Ultimate

export const inParry = (self: UnitState): boolean => self.buffs.some((b) => b.def.id === PARRY);

/**
 * Ultimate timing: hold it until the next turn on the timeline is an enemy's (that enemy is Taunted and
 * attacks her, so she gets a Cull), unless the bar is full (240), which would waste Energy. Never while
 * Parry is already up. Skill when there is a Skill Point, else Basic ATK.
 */
const yunliPolicy: RotationPolicy = {
  chooseAction: (ctx) => (ctx.api.sp > 0 ? { slot: 'skill' } : { slot: 'basic' }),
  wantsUlt(ctx) {
    const { api, self } = ctx;
    if (inParry(self)) return false;
    if (self.energy + 1e-9 >= api.maxEnergy(self)) return true;
    const next = api.turnOrder().find((u) => u.kind !== 'summon');
    return !!next && next.side !== self.side;
  },
};

/** The two Intuit Counters. Both are Ultimate DMG and Follow-up (Counter) DMG at the same time. */
const INTUIT_TAGS: DamageTag[] = ['ult', 'followUp', 'counter'];
const TALENT_TAGS: DamageTag[] = ['talent', 'followUp', 'counter'];

/** E6: the enemy that is acting while Parry is up (set on enemyAction, checked when its turn ends). */
const E6_ACTOR = 'yunli.e6Actor';

function endParry(ctx: KitContext): void {
  const { api, self } = ctx;
  delete self.data[E6_ACTOR];
  api.removeBuff(self, PARRY);
  for (const e of api.enemies(self)) {
    const t = api.getBuff(e, TAUNT);
    if (t && t.sourceId === self.id) api.removeBuff(e, TAUNT);
  }
}

/** Modifiers every Counter of hers gets: the Ultimate's "next Counter" CRIT DMG and E2 DEF ignore. */
function counterMods(ctx: KitContext, intuit: boolean, technique = false): StatModifier[] {
  const mods: StatModifier[] = [];
  // The Technique's Cull never gets (or uses up) the Ultimate's CRIT DMG (lee 2026-12-19).
  const cd = technique ? 0 : Number(ctx.self.data[ULT_CD] ?? 0);
  if (cd > 0) mods.push({ stat: 'critDmg', value: cd });
  if (ctx.eidolon >= 2) mods.push({ stat: 'defIgnore', value: 0.2 });
  if (intuit && ctx.eidolon >= 1) mods.push({ stat: 'dmgBoost', value: 0.2 });
  if (intuit && ctx.eidolon >= 6) mods.push({ stat: 'critRate', value: 0.15 }, { stat: 'physicalResPen', value: 0.2 });
  return mods;
}

/** A6 True Sunder: "When using a Counter, ATK +30% for 1 turn". Added before the Counter's hits. */
function trueSunder(ctx: KitContext): void {
  if (!ctx.traces.a6) return;
  ctx.api.addBuff(ctx.self, { id: 'yunli.a6', name: 'True Sunder', kind: 'buff', duration: 1, modifiers: [{ stat: 'atkPct', value: 0.3 }] }, { source: ctx.self });
}

/** Talent Counter: main target + adjacent (Blast). */
function talentCounter(ctx: KitContext, attacker: UnitState): void {
  const { api, self } = ctx;
  self.data[`counterPending:${attacker.id}`] = false;
  if (!self.alive) return;
  const main = attacker.alive ? attacker : randomEnemy(ctx);
  if (!main) return;
  trueSunder(ctx);
  const extraModifiers = counterMods(ctx, false);
  self.data[ULT_CD] = 0;
  const adj = api.adjacent(main);
  const req = { source: self, label: 'Yunli Flashforge', slot: 'talent' as const, tags: TALENT_TAGS, element: 'physical' as const, scaling: 'atk' as const, extraModifiers };
  api.dealDamage({ ...req, target: main, multiplier: ctx.param('talent', 'dmg'), toughness: 10 });
  for (const e of adj) if (e.alive) api.dealDamage({ ...req, target: e, multiplier: ctx.param('talent', 'adj'), toughness: 10 });
  api.gainEnergy(self, ctx.param('talent', 'energy'));
}

/**
 * Intuit: Slash / Cull. Main target + adjacent, then (Cull) 6 bounces on random enemies (E1: 9).
 * `techniqueBonus`: Technique's "+80% DMG for this attack".
 */
function intuit(ctx: KitContext, kind: 'slash' | 'cull', target: UnitState | undefined, techniqueBonus = 0): void {
  const { api, self } = ctx;
  if (target) self.data[`counterPending:${target.id}`] = false;
  if (!self.alive) return;
  const main = target?.alive ? target : randomEnemy(ctx);
  if (!main) return;
  trueSunder(ctx);
  const technique = techniqueBonus > 0;
  const extraModifiers = counterMods(ctx, true, technique);
  if (technique) extraModifiers.push({ stat: 'dmgBoost', value: techniqueBonus });
  else self.data[ULT_CD] = 0;
  const label = kind === 'cull' ? 'Yunli Intuit: Cull' : 'Yunli Intuit: Slash';
  const req = { source: self, label, slot: 'ult' as const, tags: INTUIT_TAGS, element: 'physical' as const, scaling: 'atk' as const, extraModifiers };
  const adj = api.adjacent(main);
  // Cull's Blast is 8 hits (wiki), Slash 1. Adjacent enemies are hit once, by the last hit of the Blast,
  // before the bounces start (lee 2026-12-22).
  const split = kind === 'cull' ? [0.12, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12, 0.16] : [1];
  splitHits([
    { target: main, multiplier: ctx.param('ult', 'dmg'), toughness: 20, split },
    ...adj.map((e) => ({ target: e, multiplier: ctx.param('ult', 'adj'), toughness: 10, split: split.map((_, i) => (i === split.length - 1 ? 1 : 0)) })),
  ], (t, multiplier, opts) => api.dealDamage({ ...req, target: t, multiplier, ...opts }));
  if (kind === 'cull') {
    const bounces = ctx.param('ult', 'bounces') + (ctx.eidolon >= 1 ? 3 : 0);
    for (let i = 0; i < bounces; i++) {
      const t = randomEnemy(ctx);
      if (!t) break;
      api.dealDamage({ ...req, target: t, multiplier: ctx.param('ult', 'bounce'), toughness: 2.5 });
    }
  }
  // The Technique's Cull gives no Energy (lee 2026-12-19).
  if (techniqueBonus <= 0) api.gainEnergy(self, 10);
  if (ctx.eidolon >= 4) {
    api.addBuff(self, { id: 'yunli.e4', name: "Artisan's Ironsong", kind: 'buff', duration: 1, modifiers: [{ stat: 'effectRes', value: 0.5 }] }, { source: self });
  }
}

function queueIntuit(ctx: KitContext, kind: 'slash' | 'cull', target: UnitState | undefined, techniqueBonus = 0): void {
  if (target) ctx.self.data[`counterPending:${target.id}`] = true;
  ctx.api.queueFollowUp(ctx.self, {
    label: kind === 'cull' ? 'Yunli Intuit: Cull' : 'Yunli Intuit: Slash',
    tags: INTUIT_TAGS,
    run: () => intuit(ctx, kind, target, techniqueBonus),
  });
}

/** Parry ends with a Counter from the Talent (or E6): Cull on the attacker. */
function parryCull(ctx: KitContext, attacker: UnitState): void {
  endParry(ctx);
  queueIntuit(ctx, 'cull', attacker);
}

export const yunli: CharacterKit = {
  id: 'yunli',
  name: 'Yunli',
  rarity: 5,
  signatureLightCone: 'dance-at-sunset',
  path: 'destruction',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1221',
      'https://static.nanoka.cc/hsr/4.7/en/character/1221.json',
      'https://honkai-star-rail.fandom.com/wiki/Earthbind,_Etherbreak',
    ],
    notes: [
      'No rework and no EX Eidolon: 4.7 live and 4.7.55 beta have the same kit.',
      'Max Energy 240, Ultimate costs 120 (wiki). She starts at 50% of the bar = 120, so she can use her Ultimate right away.',
      'Wiki: Intuit DMG is both Ultimate DMG and Follow-up ATK DMG; triggering Intuit is NOT "using an Ultimate" and the Ultimate is not an attack.',
      'Wiki: summon turns do not end Parry (summons have no turnStart/turnEnd here, so that holds).',
      'Her damage depends on being hit: put enemies that attack in the enemy line.',
      'A4 (resist Crowd Control while in Parry) does nothing here: enemies do not use crowd control. The 20% DMG reduction works.',
      'E4 (+50% Effect RES) does nothing yet for the same reason.',
      'Confirmed by lee 2026-12-19: Ultimate Toughness is 20 to the main target and 10 to adjacent (nanoka; the wiki infobox says 10 main); each Cull bounce 2.5.',
      'Confirmed by lee 2026-12-19: a Talent Counter gives 10 Energy (nanoka; the wiki Talent page says 5), plus 15 when attacked; each Intuit gives 10.',
      'Confirmed by lee 2026-12-19: Parry ends at the end of the next REAL turn of anyone (extra turns are not turns). If no Counter came, Slash goes off right then.',
      'Confirmed by lee 2026-12-19: one Counter per enemy attack; an AoE that hits Yunli and others gives one Counter.',
      'Confirmed by lee 2026-12-19: E6 also launches Cull when an enemy attack hits only other allies during Parry; an enemy whose turn is skipped (Frozen, kept Broken by Ruan Mei) does not.',
      'Confirmed by lee 2026-12-19: E6 counts ANY ability an enemy actively uses during Parry, not only attacks (buffs, heals, shields, summons): Cull on that enemy and Parry ends.',
      'Confirmed by lee 2026-12-19: the Technique casts Cull on a random enemy at battle start with +80% DMG, gives NO Energy, and does not use up the A2 "next Slash is Cull".',
      'Confirmed by lee 2026-12-19: the Technique Cull does NOT get the Ultimate\'s +100% CRIT DMG (and does not use it up). It still counts as a Counter and Ultimate DMG, deals full Cull Toughness, and triggers A6, E1, E2, E4 and E6.',
      'Confirmed by lee 2026-12-19: default policy is Skill when there is a Skill Point, else Basic ATK; Ultimate when the next turn on the timeline is an enemy\'s, or when the bar is full (240).',
      'Confirmed by lee 2026-12-22: E6 on an enemy ability that is not an attack (buff, heal, shield, summon): Cull goes off when that enemy\'s action ends, not when it starts. An attack on another ally still triggers it at the hit.',
    ],
  },
  baseStats: { hp: 1358.28, atk: 679.14, def: 460.845, spd: 94 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 240 },

  abilities: {
    basic: {
      name: 'Galespin Summersault',
      text: "Deals Physical DMG equal to 100% of Yunli's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    skill: {
      name: 'Bladeborne Quake',
      text: "Restores HP equal to 30% of Yunli's ATK plus 200. Deals Physical DMG equal to 120% of Yunli's ATK to one designated enemy and 60% to adjacent enemies.",
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: {
        dmg: skill(1.2),
        adj: skill(0.6),
        heal: table([0.2, 0.2125, 0.225, 0.2375, 0.25, 0.26, 0.27, 0.28, 0.29, 0.3, 0.31, 0.32, 0.33, 0.34, 0.35]),
        healFlat: table([50, 80, 102.5, 125, 140, 155, 166.25, 177.5, 188.75, 200, 211.25, 222.5, 233.75, 245, 256.25]),
      },
      run(a) {
        const { api, self } = a;
        api.heal(self, self, a.param('skill', 'heal') * api.total(self, 'atk') + a.param('skill', 'healFlat'), 'Yunli Bladeborne Quake');
        const adj = api.adjacent(a.target);
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        for (const t of adj) if (t.alive) a.hit(t, a.param('skill', 'adj'), { toughness: 10 });
      },
    },
    ult: {
      name: 'Earthbind, Etherbreak',
      text:
        'Consumes 120 Energy. Yunli gains Parry and Taunts all enemies until the end of the next ally\'s or enemy\'s turn. Her next Counter has +100% CRIT DMG. ' +
        'If her Talent Counter triggers during Parry, she launches "Intuit: Cull" instead and Parry ends. If no Counter triggers, she launches "Intuit: Slash" on a random enemy when Parry ends. ' +
        "Slash: 220% of ATK to the target and 110% to adjacent enemies. Cull: the same, then 6 more hits of 72% of ATK on random enemies. Intuit DMG counts as Ultimate DMG (and Follow-up ATK DMG).",
      tags: [],
      target: 'self',
      energy: 5,
      params: { dmg: ult(2.2), adj: ult(1.1), bounce: ult(0.72), bounces: flat(6), critDmg: ult(1.0) },
      run(a) {
        const { api, self } = a;
        const reduction: StatModifier[] = a.traces.a4 ? [{ stat: 'dmgReduction', value: 0.2 }] : [];
        api.addBuff(self, { id: PARRY, name: 'Parry', kind: 'buff', dispellable: false, modifiers: reduction }, { source: self });
        const taunt: BuffDef = { id: TAUNT, name: 'Taunted (Yunli)', kind: 'debuff', dispellable: false, flags: ['taunt'] };
        for (const e of api.enemies(self)) api.addBuff(e, taunt, { source: self });
        self.data[ULT_CD] = a.param('ult', 'critDmg');
      },
    },
    talent: {
      name: 'Flashforge',
      text:
        "When Yunli is attacked by an enemy, she regenerates 15 more Energy and Counters the attacker: Physical DMG equal to 120% of Yunli's ATK to it and 60% to adjacent enemies. " +
        'If the attacker is gone, she Counters a random enemy.',
      tags: ['followUp', 'counter', 'talent'],
      target: 'blast',
      energy: 10,
      toughness: { main: 10, adjacent: 10 },
      params: { dmg: skill(1.2), adj: skill(0.6), energy: flat(10), bonusEnergy: flat(15) },
    },
    technique: {
      name: 'Posterior Precedence',
      text: 'After entering battle, immediately casts "Intuit: Cull" on a random enemy, with +80% DMG for this attack.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.8) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, hpPct: 0.18, critRate: 0.067 },
    a2: { name: 'Fiery Wheel', text: 'After each "Intuit: Slash", the next "Intuit: Slash" is replaced by "Intuit: Cull".' },
    a4: { name: 'Demon Quell', text: 'While in Parry, resists Crowd Control debuffs and DMG taken -20%.' },
    a6: { name: 'True Sunder', text: 'When using a Counter, ATK +30% for 1 turn.' },
  },

  eidolons: {
    1: { name: 'Weathered Blade Does Not Sully', text: '"Intuit: Slash" and "Intuit: Cull" DMG +20%. "Intuit: Cull" deals 3 more hits.' },
    2: { name: 'First Luster Breaks Dawn', text: 'Counters ignore 20% of the target\'s DEF.' },
    3: { name: 'Mastlength Twirls Mountweight', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: "Artisan's Ironsong", text: 'After "Intuit: Slash" or "Intuit: Cull", Effect RES +50% for 1 turn.' },
    5: { name: 'Blade of Old Outlasts All', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: {
      name: 'Walk in Blade, Talk in Zither',
      text: 'While Parry is up, an enemy using an ability (attacking Yunli or not) triggers "Intuit: Cull" and ends Parry. Intuit hits get +15% CRIT Rate and +20% Physical RES PEN.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      self.data[CULL_NEXT] = false;
      self.data[ULT_CD] = 0;
      if (ctx.techniqueUsed) queueIntuit(ctx, 'cull', undefined, ctx.param('technique', 'dmg'));
    });

    ctx.on('attacked', ({ attacker, target }) => {
      if (!self.alive || target.side !== self.side || attacker.side === self.side) return;
      const pending = !!self.data[`counterPending:${attacker.id}`];
      if (target.id === self.id) {
        api.gainEnergy(self, ctx.param('talent', 'bonusEnergy'));
        if (pending) return;
        if (inParry(self)) {
          parryCull(ctx, attacker);
          return;
        }
        self.data[`counterPending:${attacker.id}`] = true;
        api.queueFollowUp(self, { label: 'Yunli Flashforge', tags: TALENT_TAGS, run: () => talentCounter(ctx, attacker) });
        return;
      }
      // E6: an enemy that acts while Parry is up triggers Cull even if it did not hit Yunli.
      if (ctx.eidolon >= 6 && inParry(self) && !pending) parryCull(ctx, attacker);
    });

    // E6: an enemy that actively uses any ability (attack, buff, heal, shield, summon) while Parry is up
    // triggers Cull, even if it never hits Yunli (lee 2026-12-19). Attacks on other allies are handled in
    // 'attacked' above; anything else is caught when the enemy's (extra) turn ends. An enemy whose turn is
    // skipped (Frozen, kept Broken by Rebloom) never fires enemyAction, so it does not count.
    ctx.on('enemyAction', ({ unit }) => {
      if (ctx.eidolon >= 6 && self.alive && inParry(self) && unit.side !== self.side) self.data[E6_ACTOR] = unit.id;
    });
    const e6Check = (unit: UnitState): boolean => {
      if (self.data[E6_ACTOR] !== unit.id) return false;
      delete self.data[E6_ACTOR];
      if (!self.alive || !inParry(self)) return false;
      parryCull(ctx, unit);
      return true;
    };
    ctx.on('extraTurnEnd', ({ unit }) => {
      e6Check(unit);
    });

    // Parry lasts until the end of the next (real) turn. No Counter by then: Intuit: Slash (A2: Cull every other time).
    ctx.on('turnEnd', ({ unit }) => {
      if (e6Check(unit)) return;
      if (!self.alive || !inParry(self)) return;
      endParry(ctx);
      const cull = ctx.traces.a2 && !!self.data[CULL_NEXT];
      if (ctx.traces.a2) self.data[CULL_NEXT] = !cull;
      queueIntuit(ctx, cull ? 'cull' : 'slash', randomEnemy(ctx));
    });
  },

  policy: yunliPolicy,
};
