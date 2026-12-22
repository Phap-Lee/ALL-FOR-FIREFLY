/**
 * Yukong — 4★ Harmony, Imaginary. Archetype: ATK / CRIT buffer. 1.1.
 *
 * Shows: a team buff held as stacks on the buffer that ALLY turns use up ("Roaring Bowstrings":
 * every ally's turn end removes 1 stack, except the turn Yukong used her Skill), an Ultimate
 * whose extra buff only applies if those stacks are up and lasts as long as they do, and an
 * Enhanced Basic ATK on a 1-turn cooldown (Talent).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, UnitState } from '../../core/types';
import { autoTargetEnemy, multiHit } from '../runtime';
import { isTeamUnit } from '../helpers';

const RB = 'yukong.roaringBowstrings';
const TALENT_CD = 'yukong.talentCooldown';

const rbStacks = (self: UnitState) => (self.alive ? (self.buffs.find((b) => b.def.id === RB)?.stacks ?? 0) : 0);

function gainBowstrings(ctx: KitContext, n: number): void {
  ctx.api.addBuff(ctx.self, { id: RB, name: 'Roaring Bowstrings', kind: 'buff', maxStacks: 2, dispellable: false }, { source: ctx.self, stacks: n });
}

/** Lose 1 stack; at 0 the Ultimate's CRIT buff (tied to the stacks) ends too. */
function loseBowstring(ctx: KitContext): void {
  const inst = ctx.api.getBuff(ctx.self, RB);
  if (!inst) return;
  if (inst.stacks > 1) {
    inst.stacks -= 1;
    return;
  }
  ctx.api.removeBuff(ctx.self, RB);
  ctx.self.data.yukongUltCrit = false;
}

export const yukong: CharacterKit = {
  id: 'yukong',
  name: 'Yukong',
  rarity: 4,
  path: 'harmony',
  element: 'imaginary',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.1',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1207', 'https://honkai-star-rail.fandom.com/wiki/Yukong'],
    notes: [
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework ("enhanced") version and no EX Eidolon, same numbers in both.',
      'A2 (resist 1 debuff) does nothing here: enemies do not debuff allies.',
      'Confirmed by lee 2026-12-19: real turns use up a stack (memosprites included since 2026-12-22, see below). Extra turns, follow-ups, Ultimates and summon turns (Lightning-Lord) do not. The turn she casts her Skill does not use one; an E6 Ultimate stack gained during her own turn without the Skill IS used up when that turn ends.',
      'Confirmed by lee 2026-12-19: A6 gives +2 Energy (boosted by Energy Regeneration Rate) every time an ally takes action while Roaring Bowstrings is up: real and extra turns, Ultimates, follow-ups and Counters, Yukong\'s own included (also the Skill that turns it on). Confirmed by lee 2026-12-22: actions of summons (Lightning-Lord, Numby, ...) and memosprites count too.',
      'Confirmed by lee 2026-12-19: The Ultimate\'s CRIT Rate/CRIT DMG buff lasts as long as Roaring Bowstrings: it ends when the last stack is used up (community rule, the text gives no duration).',
      'Confirmed by lee 2026-12-19: Talent Enhanced Basic ATK: 100% + 80% ATK with double Toughness (20), in 3 hits of 20/20/60% (wiki, 2026-12-22). Its 1-turn cooldown counts on Yukong\'s turns, so it is ready every other turn.',
      'Confirmed by lee 2026-12-19: E2: an ally reaching full Energy gives Yukong 5 Energy (boosted by ERR), once per ally until her next Ultimate.',
      'Confirmed by lee 2026-12-19: E6: the extra stack is gained before the Ultimate checks for Roaring Bowstrings, so at E6 the CRIT buff always applies.',
      'Confirmed by lee 2026-12-19: Default policy: Basic ATK when the Talent is ready and Roaring Bowstrings is still up, otherwise Skill if there is a Skill Point. Ultimate only while Roaring Bowstrings is up (any time at E6).',
      'Confirmed by lee 2026-12-22: a memosprite\'s own real turn uses up 1 Roaring Bowstrings stack when it ends (this replaces "characters only" from 2026-12-19). Summons (Lightning-Lord, Numby, Fuyuan) and extra turns (Little Ica) still do not.',
      'Confirmed by lee 2026-12-22: a memosprite that leaves the field during its own turn (Netherwing\'s Wings Sweep the Ruins, or 0 HP) has no turn end, so it uses up no Roaring Bowstrings stack. A turn it finishes normally does.',
    ],
  },
  baseStats: { hp: 917.28, atk: 599.76, def: 374.85, spd: 107 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },

  abilities: {
    basic: {
      name: 'Arrowslinger',
      text: 'Deals Imaginary DMG equal to 100% of Yukong\'s ATK to one enemy. (Talent: every other turn it also deals 80% more and twice the Toughness.)',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        const { api, self } = a;
        const enhanced = !api.getBuff(self, TALENT_CD);
        if (!enhanced) {
          a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
          return;
        }
        const mult = a.param('basic', 'dmg') + a.param('talent', 'dmg');
        multiHit(a, a.target, mult, [0.2, 0.2, 0.6], { toughness: 10 * (1 + a.param('talent', 'toughness')), label: 'Yukong Arrowslinger (Seven Layers, One Arrow)' });
        api.addBuff(self, { id: TALENT_CD, name: 'Seven Layers, One Arrow (cooldown)', kind: 'neutral', duration: a.param('talent', 'cooldown'), dispellable: false }, { source: self });
      },
    },
    skill: {
      name: 'Emboldening Salvo',
      text:
        'Yukong gains 2 Roaring Bowstrings (max 2). While it is up, all allies\' ATK +80%. Every time an ally\'s turn ends, she loses 1 stack, ' +
        'except at the end of the turn in which she used this Skill.',
      tags: [],
      target: 'allAllies',
      energy: 30,
      params: { stacks: flat(2), atk: skill(0.8) },
      run(a) {
        gainBowstrings(a, a.param('skill', 'stacks'));
        a.self.data.yukongSkillTurn = true;
      },
    },
    ult: {
      name: 'Diving Kestrel',
      text: 'If Roaring Bowstrings is up, all allies also get CRIT Rate +28% and CRIT DMG +65%. Deals Imaginary DMG equal to 380% of Yukong\'s ATK to one enemy.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: {
        dmg: ult(3.8),
        cr: table([0.21, 0.217, 0.224, 0.231, 0.238, 0.245, 0.25375, 0.2625, 0.27125, 0.28, 0.287, 0.294, 0.301, 0.308, 0.315]),
        cd: ult(0.65),
      },
      run(a) {
        const { self } = a;
        if (a.eidolon >= 6) gainBowstrings(a, 1);
        if (rbStacks(self) > 0) self.data.yukongUltCrit = true;
        a.hit(a.target, a.param('ult', 'dmg'), { toughness: 30 });
        if (a.eidolon >= 2) self.data.yukongE2Used = {};
      },
    },
    talent: {
      name: 'Seven Layers, One Arrow',
      text: 'Basic ATK also deals Imaginary DMG equal to 80% of Yukong\'s ATK and has 100% more Toughness Reduction. Can trigger again after 1 turn.',
      tags: [],
      target: 'none',
      params: { dmg: skill(0.8), toughness: flat(1), cooldown: flat(1) },
    },
    technique: {
      name: 'Windchaser',
      text: 'At the start of battle, Yukong gains 2 Roaring Bowstrings.',
      tags: [],
      target: 'self',
      params: { stacks: flat(2) },
    },
  },

  traces: {
    minor: { imaginaryDmgBoost: 0.224, hpPct: 0.18, atkPct: 0.1 },
    a2: { name: 'Archerion', text: 'Resists 1 debuff, again after 2 turns. (No effect here.)' },
    a4: { name: 'Bowmaster', text: 'While Yukong is on the field, all allies\' Imaginary DMG +12%.' },
    a6: { name: 'Majestas', text: 'While Roaring Bowstrings is up, Yukong regenerates 2 Energy every time an ally takes action.' },
  },

  eidolons: {
    1: { name: 'Aerial Marshal', text: 'At the start of battle, all allies\' SPD +10% for 2 turns.' },
    2: { name: 'Skyward Command', text: 'When an ally\'s Energy is full, Yukong regenerates 5 Energy. Once per ally, reset when she uses her Ultimate.' },
    3: { name: 'Torrential Fusillade', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Zephyrean Echoes', text: 'While Roaring Bowstrings is up, Yukong deals 30% more DMG.' },
    5: { name: 'August Deadshot', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Bowstring Thunderclap', text: 'Using her Ultimate gives her 1 Roaring Bowstrings right away.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isTeam = (u: UnitState) => u.side === self.side;

    // Roaring Bowstrings: ATK for the team while up; the Ultimate's CRIT buff while up after an Ult.
    api.addAura(self, 'yukong.rb', isTeam, [
      { stat: 'atkPct', value: () => (rbStacks(self) > 0 ? ctx.param('skill', 'atk') : 0) },
      { stat: 'critRate', value: () => (rbStacks(self) > 0 && self.data.yukongUltCrit ? ctx.param('ult', 'cr') : 0) },
      { stat: 'critDmg', value: () => (rbStacks(self) > 0 && self.data.yukongUltCrit ? ctx.param('ult', 'cd') : 0) },
    ]);
    if (ctx.traces.a4) api.addAura(self, 'yukong.a4', isTeam, [{ stat: 'imaginaryDmgBoost', value: 0.12 }]);
    if (ctx.eidolon >= 4) api.addAura(self, 'yukong.e4', (u) => u.id === self.id, [{ stat: 'dmgBoost', value: () => (rbStacks(self) > 0 ? 0.3 : 0) }]);

    ctx.on('battleStart', () => {
      if (ctx.techniqueUsed) gainBowstrings(ctx, ctx.param('technique', 'stacks'));
      if (ctx.eidolon >= 1) {
        for (const u of api.allies(self)) {
          api.addBuff(u, { id: 'yukong.e1', name: 'Aerial Marshal', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: 0.1 }] }, { source: self });
        }
      }
    });

    // A6: +2 Energy for every ally action while Roaring Bowstrings is up: turns, extra turns,
    // Ultimates, follow-ups and Counters (lee 2026-12-19). Her own Skill that turns it on counts,
    // and so do actions of summons and memosprites (lee 2026-12-22).
    if (ctx.traces.a6) {
      const counts = new Set(['turn', 'extraTurn', 'ult', 'followUp', 'counter']);
      ctx.on('afterAction', ({ unit, kind }) => {
        if (unit.side !== self.side) return;
        if (!counts.has(kind)) return;
        if (rbStacks(self) > 0) api.gainEnergy(self, 2);
      });
    }

    // Every ally's real turn end (characters and memosprites, not summons) uses up 1 stack, except the end of Yukong's own Skill turn.
    ctx.on('turnEnd', ({ unit }) => {
      if (unit.side !== self.side || !isTeamUnit(unit)) return;
      if (unit.id === self.id && self.data.yukongSkillTurn) {
        self.data.yukongSkillTurn = false;
        return;
      }
      loseBowstring(ctx);
    });

    // E2: an ally hits full Energy -> Yukong +5 Energy, once per ally until her next Ultimate.
    if (ctx.eidolon >= 2) {
      ctx.on('energyChanged', ({ unit, delta }) => {
        if (delta <= 0 || unit.side !== self.side || unit.kind !== 'character') return;
        const max = api.maxEnergy(unit);
        if (max <= 0 || unit.energy < max - 1e-9) return;
        const used = (self.data.yukongE2Used as Record<string, boolean> | undefined) ?? {};
        self.data.yukongE2Used = used;
        if (used[unit.id]) return;
        used[unit.id] = true;
        api.gainEnergy(self, 5);
      });
    }
  },

  policy: {
    chooseAction(ctx) {
      const { api, self } = ctx;
      const talentReady = !api.getBuff(self, TALENT_CD);
      if (talentReady && rbStacks(self) > 0) return { slot: 'basic', target: autoTargetEnemy(ctx) };
      if (api.sp > 0) return { slot: 'skill' };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: (ctx) => ctx.eidolon >= 6 || rbStacks(ctx.self) > 0,
  },
};
