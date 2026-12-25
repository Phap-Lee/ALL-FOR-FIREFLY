/**
 * Luocha as reworked in the 5.0 BETA — 5★ Abundance, Imaginary. The live kit is in luocha.ts; the "Beta changes" checkbox in the
 * team slot switches between them (BETA_KITS in src/kits/index.ts).
 *
 * New: Abyss Flower stacks up to 4 and can be saved while the Zone is up, so the Zone can follow on itself. The Ultimate heals while the Zone is active,
 * enemies in the Zone lose ATK, and during Finality Chorus he is in the state Finality: Contra-Time.
 *
 * Shows (docs/kit-format.md 3zh): a "Contra-Time Overture" of a healer: a listener on `finalityChorusStart` that buffs the first character and uses his
 * Skill's effect.
 */
import { basic, flat, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { FINALITY_TRACE, setFinalityState } from '../finality';
import { canBeSelected, attackedEnemies, attackerOf, isTeamUnit, needsHeal } from '../helpers';
import { autoTargetEnemy, hpPct, multiHit } from '../runtime';

const NAME = 'Luocha';
export const FLOWER = 'luocha-rework.abyssFlower';
export const ZONE = 'luocha-rework.zone';
const AUTO_CD = 'luocha-rework.autoCooldown';
const E4_WEAKEN = 'luocha-rework.e4';
export const OVERTURE = 'luocha-rework.overture';
/** Auto-play: this many Skill Points are enough to use the Skill while the Zone is up. */
const SPARE_SP = 4;

const flowers = (self: UnitState): number => self.buffs.find((b) => b.def.id === FLOWER)?.stacks ?? 0;
const zoneActive = (self: UnitState) => self.alive && self.buffs.some((b) => b.def.id === ZONE);

function lowestHpAlly(ctx: KitContext, only: (u: UnitState) => boolean = () => true): UnitState {
  return ctx.api.allies(ctx.self).filter((u) => canBeSelected(u) && only(u)).reduce((b, u) => (hpPct(ctx, u) < hpPct(ctx, b) ? u : b), ctx.self);
}

/** E4: the Zone makes every enemy Weakened (deal 12% less DMG). A real debuff, it always lands. */
function weaken(ctx: KitContext, e: UnitState): void {
  const def: BuffDef = { id: E4_WEAKEN, name: 'Weakened (Luocha)', kind: 'debuff', flags: ['weaken'], modifiers: [{ stat: 'weaken', value: 0.12 }] };
  ctx.api.addBuff(e, def, { source: ctx.self });
}

/** Talent: open the Zone. */
function deployZone(ctx: KitContext): void {
  const { api, self } = ctx;
  // Counts down at the START of his turns (lee 2026-12-19): opened on turn 1, it is gone when turn 3 begins.
  api.addBuff(self, { id: ZONE, name: 'Cycle of Life (Zone)', kind: 'neutral', duration: ctx.param('talent', 'turns'), tick: 'holderTurnStart', dispellable: false }, { source: self });
  if (ctx.eidolon >= 4) for (const e of api.enemies(self)) weaken(ctx, e);
}

function setFlowers(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  api.removeBuff(self, FLOWER);
  if (n > 0) api.addBuff(self, { id: FLOWER, name: 'Abyss Flower', kind: 'neutral', maxStacks: ctx.param('talent', 'max'), dispellable: false }, { source: self, stacks: n });
}

/** 2 Abyss Flower open the Zone, unless it is up already. Called after every new Abyss Flower and when the Zone ends. */
function openIfReady(ctx: KitContext): void {
  const cost = ctx.param('talent', 'stacks');
  if (!ctx.self.alive || zoneActive(ctx.self) || flowers(ctx.self) < cost) return;
  setFlowers(ctx, flowers(ctx.self) - cost);
  deployZone(ctx);
}

function gainFlower(ctx: KitContext): void {
  setFlowers(ctx, Math.min(ctx.param('talent', 'max'), flowers(ctx.self) + 1));
  openIfReady(ctx);
}

/**
 * The Skill's effect, used by the Skill itself, by the automatic trigger at 50% HP and by the Contra-Time Overture:
 * heal, E2 (Outgoing Healing or a Shield), and +1 Abyss Flower.
 */
function prayer(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  if (!target.alive) return;
  let amount = ctx.param('skill', 'atk') * api.total(self, 'atk') + ctx.param('skill', 'flat');
  if (ctx.eidolon >= 2) {
    if (hpPct(ctx, target) < 0.5) {
      // +30% Outgoing Healing for this heal. api.heal adds his normal Outgoing Healing, so scale on top of it.
      const hb = api.getStat(self, 'healBoost');
      amount *= (1 + hb + 0.3) / (1 + hb);
    } else {
      const shield = (0.18 * api.total(self, 'atk') + 240) * (1 + api.getStat(self, 'shieldBoost'));
      api.addBuff(target, { id: 'luocha-rework.e2', name: 'Bestowal From the Pure', kind: 'buff', duration: 2, flags: ['shield'] }, { source: self, data: { shield } });
    }
  }
  api.heal(self, target, amount, `${NAME} Prayer of Abyss Flower`);
  // Enemies here do not debuff allies, so the dispel of A2 never matters yet.
  if (ctx.traces.a2) api.dispel(target, 'debuff', Infinity);
  gainFlower(ctx);
}

/** The Skill's effect without the Skill (at 50% HP, Contra-Time Overture). It counts as a Skill cast: no Skill Point, but the Skill's Energy. */
function freePrayer(ctx: KitContext, target: UnitState): void {
  ctx.api.gainEnergy(ctx.self, luochaRework.abilities.skill.energy ?? 30);
  prayer(ctx, target);
}

export const luochaRework: CharacterKit = {
  id: 'luocha',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'echoes-of-the-coffin',
  path: 'abundance',
  element: 'imaginary',
  meta: {
    gameVersion: '5.0 beta (4.8.51)',
    releasedIn: '1.1',
    status: 'beta',
    sources: ['https://hsr.nanoka.cc/character/1203', 'https://static.nanoka.cc/hsr/4.8.51/en/character/1203.json'],
    guesses: [],
    notes: [
      'BETA: the 5.0 rework ("enhanced" kit on nanoka, build 4.8.51 of 2026-12-25). Everything the rework does not change follows the live kit and its confirmed rules.',
      'nanoka\'s data file has a 10% in the parameters of his Innate Trace (skill 1120330) that its text does not use. Nothing is built for it.',
      'A2 and A6 do nothing here: enemies put no debuffs or Crowd Control on allies.',
      'Confirmed by lee 2026-12-25: Abyss Flower: opening the Zone uses exactly 2. The Zone that ends opens again in the same moment, and E1, E4 and A4 go on without a gap.',
      'Confirmed by lee 2026-12-25: Ultimate: DMG, then the Abyss Flower, then the heal. It only heals when the Zone was up before the Ultimate, so not when this Abyss Flower opens it. The heal reaches memosprites too.',
      'Confirmed by lee 2026-12-25: Contra-Time Overture: "the first character in the team" = slot 1, whoever that is, also Luocha himself. SPD +20% of base SPD, and "1 turn" ends with the next turn of that character that starts after it.',
      'Confirmed by lee 2026-12-25: Contra-Time Overture: the Skill effect counts as a Skill cast like the automatic one: 30 Energy, 1 Abyss Flower, A2 and E2. It does not touch the cooldown of the automatic one.',
      'Confirmed by lee 2026-12-25: A4: "ATK reduced by 20%" is a part of the Zone and no debuff, so it does not count for effects that count debuffs. E4 Weakened stays a debuff like in the live kit.',
      'Confirmed by lee 2026-12-25: Auto-play: Skill while the Zone is down. While it is up, Skill only with fewer than 2 Abyss Flower and at least 4 Skill Points, or for an ally at 50% HP or lower while the automatic heal is on cooldown. Else Basic ATK.',
      'Confirmed by lee 2026-12-25: Auto-play: Ultimate as soon as it is ready, also while the Zone is up (it heals then), but not with 4 Abyss Flower.',
    ],
  },
  baseStats: { hp: 1280.664, atk: 756.756, def: 363.825, spd: 101 },
  ultResource: { key: 'energy', label: 'Energy', cost: 100, max: 100 },

  abilities: {
    basic: {
      name: 'Thorns of the Abyss',
      text: 'Deals Imaginary DMG equal to 100% of Luocha\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.3, 0.3, 0.4], { toughness: 10 });
      },
    },
    skill: {
      name: 'Prayer of Abyss Flower',
      text:
        'Heals one ally for 60% of Luocha\'s ATK + 800 and gives Luocha 1 Abyss Flower. ' +
        'When any ally drops to 50% HP or lower, this effect triggers on them by itself (no Skill Point); it can trigger again after 2 turns.',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: {
        atk: table([0.4, 0.425, 0.45, 0.475, 0.5, 0.52, 0.54, 0.56, 0.58, 0.6, 0.62, 0.64, 0.66, 0.68, 0.7]),
        flat: table([200, 320, 410, 500, 560, 620, 665, 710, 755, 800, 845, 890, 935, 980, 1025]),
        threshold: flat(0.5),
        cooldown: flat(2),
      },
      run(a) {
        prayer(a, a.target);
      },
    },
    ult: {
      name: 'Death Wish',
      text:
        'Removes 1 buff from every enemy, deals Imaginary DMG equal to 200% of Luocha\'s ATK to all enemies, and gives Luocha 1 Abyss Flower. ' +
        'If the Zone was already active, then heals all allies for 28% of his ATK + 240.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: {
        dmg: ult(2.0),
        dispel: flat(1),
        atk: table([0.14, 0.154, 0.168, 0.182, 0.196, 0.21, 0.2275, 0.245, 0.2625, 0.28, 0.294, 0.308, 0.322, 0.336, 0.35]),
        flat: table([120, 135, 150, 165, 180, 192, 204, 216, 228, 240, 252, 264, 276, 288, 300]),
      },
      run(a) {
        const zoneWasUp = zoneActive(a.self);
        const foes = a.api.enemies(a.self);
        for (const e of foes) a.api.dispel(e, 'buff', a.param('ult', 'dispel'));
        for (const e of foes) if (e.alive) a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
        // E6: fixed 100% chance, All-Type RES -20% for 2 turns.
        if (a.eidolon >= 6) {
          for (const e of a.api.enemies(a.self)) {
            a.api.addBuff(e, { id: 'luocha-rework.e6', name: 'Reunion With the Dust', kind: 'debuff', duration: 2, modifiers: [{ stat: 'resReduction', value: 0.2 }] }, { source: a.self });
          }
        }
        gainFlower(a);
        // Only with a Zone that was there before the Ultimate, not with one that this Abyss Flower opens (lee 2026-12-25).
        if (zoneWasUp) {
          const amount = a.param('ult', 'atk') * a.api.total(a.self, 'atk') + a.param('ult', 'flat');
          for (const u of a.api.allies(a.self)) if (isTeamUnit(u)) a.api.heal(a.self, u, amount, `${NAME} Death Wish`);
        }
      },
    },
    talent: {
      name: 'Cycle of Life',
      text:
        'Abyss Flower stacks up to 4 times. Without a Zone, Luocha uses 2 of them to open one for 2 turns; if he has 2 or more when it ends, it opens again. ' +
        'When an ally attacks an enemy in the Zone, the attacker heals for 18% of Luocha\'s ATK + 240. ' +
        'Contra-Time Overture: the first character in the team gains SPD +20% and ATK +30% for 1 turn, then the Skill\'s effect triggers on the ally with the lowest HP percentage, without Skill Points.',
      tags: [],
      target: 'none',
      params: {
        stacks: flat(2),
        max: flat(4),
        atk: table([0.12, 0.1275, 0.135, 0.1425, 0.15, 0.156, 0.162, 0.168, 0.174, 0.18, 0.186, 0.192, 0.198, 0.204, 0.21]),
        flat: table([60, 96, 123, 150, 168, 186, 199.5, 213, 226.5, 240, 253.5, 267, 280.5, 294, 307.5]),
        turns: flat(2),
        overtureSpd: flat(0.2),
        overtureAtk: flat(0.3),
      },
    },
    technique: {
      name: 'Mercy of a Fool',
      text: 'At the start of battle, the Talent triggers right away (the Zone opens).',
      tags: [],
      target: 'none',
      params: {},
    },
  },

  traces: {
    minor: { atkPct: 0.28, hpPct: 0.18, defPct: 0.125 },
    a2: { name: 'Cleansing Revival', text: 'When the Skill\'s effect triggers, dispels all debuffs from that ally.' },
    a4: { name: 'Sanctified', text: 'Enemies in the Zone have 20% less ATK. When an ally attacks an enemy in the Zone, all other allies heal for 7% of Luocha\'s ATK + 93.' },
    a6: { name: 'Through the Valley', text: 'Chance to resist Crowd Control debuffs +70%, teammates +40%. (No effect here.)' },
  },

  eidolons: {
    1: { name: 'Ablution of the Quick', text: 'While the Zone is up, all allies\' ATK +20%.' },
    2: { name: 'Bestowal From the Pure', text: 'Skill effect on an ally under 50% HP: Outgoing Healing +30%. At 50% HP or more: a Shield of 18% of his ATK + 240 for 2 turns.' },
    3: { name: 'Surveyal by the Fool', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Heavy Lies the Crown', text: 'While the Zone is up, enemies are Weakened and deal 12% less DMG.' },
    5: { name: 'Cicatrix \'Neath the Pain', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Reunion With the Dust', text: 'Ultimate: fixed 100% chance to lower all enemies\' All-Type RES by 20% for 2 turns.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.data[FINALITY_TRACE] = true;

    if (ctx.eidolon >= 1) api.addAura(self, 'luocha-rework.e1', (u) => u.side === self.side, [{ stat: 'atkPct', value: () => (zoneActive(self) ? 0.2 : 0) }]);

    ctx.on('battleStart', () => {
      if (ctx.techniqueUsed) deployZone(ctx);
    });

    // Innate Trace: Finality: Contra-Time and the Contra-Time Overture.
    ctx.on('finalityChorusStart', () => {
      if (!self.alive) return;
      setFinalityState(ctx, 'contraTime');
      const first = api.allies(self, { includeDeparted: true }).find((u) => u.kind === 'character');
      if (first) {
        api.addBuff(first, {
          id: OVERTURE, name: 'Contra-Time Overture (Luocha)', kind: 'buff', duration: 1,
          modifiers: [{ stat: 'spdPct', value: ctx.param('talent', 'overtureSpd') }, { stat: 'atkPct', value: ctx.param('talent', 'overtureAtk') }],
        }, { source: self });
      }
      freePrayer(ctx, lowestHpAlly(ctx, (u) => u.kind === 'character'));
    });
    ctx.on('finalityChorusEnd', () => setFinalityState(ctx, undefined));

    // A4: a part of the Zone itself, no debuff on the enemies.
    if (ctx.traces.a4) api.addAura(self, 'luocha-rework.a4', (u) => u.side !== self.side, [{ stat: 'atkPct', value: () => (zoneActive(self) ? -0.2 : 0) }]);

    // Zone closes: it opens again with 2 Abyss Flower, else E4 Weakened goes with it. Enemies that join while it is up get Weakened too.
    ctx.on('buffRemoved', ({ buff }) => {
      if (buff.def.id !== ZONE || buff.holderId !== self.id) return;
      openIfReady(ctx);
      if (zoneActive(self)) return;
      for (const e of api.enemies(self)) if (e.buffs.some((b) => b.def.id === E4_WEAKEN && b.sourceId === self.id)) api.removeBuff(e, E4_WEAKEN);
    });
    if (ctx.eidolon >= 4) {
      ctx.on('unitSpawned', ({ unit }) => {
        if (unit.side !== self.side && zoneActive(self)) weaken(ctx, unit);
      });
    }

    // Talent Zone: an ally attacking an enemy heals (A4: the others heal a little too).
    // A joint attack is two attacks (memomaster, then memosprite), so it sets this off twice (lee 2026-12-22).
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.side !== self.side || !zoneActive(self) || attackedEnemies(unit, hits).length === 0) return;
      const attacker = attackerOf(unit, hits);
      const atk = api.total(self, 'atk');
      api.heal(self, attacker, ctx.param('talent', 'atk') * atk + ctx.param('talent', 'flat'), `${NAME} Cycle of Life`);
      if (ctx.traces.a4) {
        for (const u of api.allies(self)) if (u.id !== attacker.id) api.heal(self, u, 0.07 * atk + 93, `${NAME} Sanctified`);
      }
    });

    // Skill auto-trigger: an ally at 50% HP or lower gets the Skill effect, then a 2-turn cooldown.
    // A downed ally is skipped (the trigger never saves anyone from a lethal hit).
    const tryAuto = (target: UnitState) => {
      if (!self.alive || !target.alive || target.side !== self.side) return;
      if (api.getBuff(self, AUTO_CD)) return;
      if (hpPct(ctx, target) > ctx.param('skill', 'threshold') + 1e-9) return;
      // Crowd Controlled (a turn-skipping debuff such as Freeze or Entanglement): no trigger.
      if (self.buffs.some((b) => b.def.flags?.includes('skipTurn') || b.def.flags?.includes('cc'))) return;
      // The cooldown counts down at the start of his turns (lee 2026-12-19).
      api.addBuff(self, { id: AUTO_CD, name: 'Prayer of Abyss Flower (cooldown)', kind: 'neutral', duration: ctx.param('skill', 'cooldown'), tick: 'holderTurnStart', dispellable: false }, { source: self });
      freePrayer(ctx, target);
    };
    ctx.on('attacked', ({ target }) => tryAuto(target));
    // HP costs (Arlan) are not enemy hits: check the team after every action too.
    ctx.on('afterAction', () => {
      const low = lowestHpAlly(ctx);
      tryAuto(low);
    });
  },

  policy: {
    chooseAction(ctx) {
      const { api, self } = ctx;
      const hurt = needsHeal(ctx, 0.5);
      const autoReady = !api.getBuff(self, AUTO_CD);
      // While the Zone is up he only saves Abyss Flower for the next one with Skill Points the team can spare.
      const saving = flowers(self) < ctx.param('talent', 'stacks') && api.sp >= SPARE_SP;
      if (api.sp > 0 && (!zoneActive(self) || saving)) return { slot: 'skill', target: hurt ?? lowestHpAlly(ctx, (u) => u.kind === 'character') };
      if (api.sp > 0 && !autoReady && hurt) return { slot: 'skill', target: hurt };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    // Any time, except when its Abyss Flower would be lost.
    wantsUlt: (ctx) => flowers(ctx.self) < ctx.param('talent', 'max'),
  },
};
