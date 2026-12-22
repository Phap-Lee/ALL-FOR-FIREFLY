/**
 * Dan Heng — 4★ Hunt, Wind. Archetype: single-target attacker that Slows.
 *
 * Shows: an effect that needs a CRIT (with averaged crits, the CRIT itself is rolled from CRIT Rate),
 * a Slow debuff other kits can recognise (flag 'slow'), an Ultimate that is stronger vs Slowed
 * enemies, a "next attack" buff with a cooldown, and an extra turn on an Ultimate kill (E4).
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { applyDebuff, autoTargetEnemy, hpPct, isSlowed, lowHpAggroCut, multiHit, rolls, splitHits } from '../runtime';

const TALENT = 'danheng.superiorityOfReach';

/** CRIT Rate (0 to 100%) of his next Skill hit on this enemy. */
function skillCritRate(ctx: KitContext, target: UnitState): number {
  const cr = ctx.api.getStat(ctx.self, 'critRate', { attacker: ctx.self, target, tags: ['skill'], element: 'wind', slot: 'skill' });
  return Math.min(1, Math.max(0, cr));
}

export const danHeng: CharacterKit = {
  id: 'danheng',
  name: 'Dan Heng',
  rarity: 4,
  path: 'hunt',
  element: 'wind',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1002', 'https://honkai-star-rail.fandom.com/wiki/Dan_Heng'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'All chances are rolled with the battle\'s seeded RNG (lee, 2026-12-17); base chances use Effect Hit Rate vs Effect RES. With averaged crits, each Skill hit\'s CRIT is rolled from its CRIT Rate before the Slow\'s own roll.',
      'Confirmed by lee 2026-12-22: every Skill hit that CRITs tries the Slow on its own (up to 4 tries per Skill).',
      'Confirmed by lee 2026-12-19: Talent triggers when an ally\'s ability targets him, including all-ally abilities (Asta\'s Ultimate). Its cooldown counts 2 of his real turns from the turn after it triggers.',
      'Confirmed by lee 2026-12-19: The Talent RES PEN is used up by his next attack (any attack, including the Ultimate).',
      'Confirmed by lee 2026-12-19: E4 "takes action again" after an Ultimate kill is an extra turn (not a real turn, so no buff countdowns).',
      'Confirmed by lee 2026-12-19: Any debuff flagged "slow" counts as Slowed for his Ultimate and A6.',
    ],
  },
  baseStats: { hp: 882, atk: 546.84, def: 396.9, spd: 110 },
  ultResource: { key: 'energy', label: 'Energy', cost: 100, max: 100 },

  abilities: {
    basic: {
      name: 'Cloudlancer Art: North Wind',
      text: 'Deals Wind DMG equal to 100% of Dan Heng\'s ATK to one enemy. (A6: +40% DMG vs Slowed enemies.)',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        const slowBonus = a.traces.a6 && isSlowed(a.target) ? [{ stat: 'dmgBoost' as const, value: 0.4 }] : [];
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.45, 0.55], { toughness: 10, extraModifiers: slowBonus });
      },
    },
    skill: {
      name: 'Cloudlancer Art: Torrent',
      text: 'Deals Wind DMG equal to 260% of Dan Heng\'s ATK to one enemy. On a CRIT, 100% base chance to Slow it: SPD -12% for 2 turns.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(2.6), slow: flat(0.12), turns: flat(2), chance: flat(1) },
      run(a) {
        const slow = a.param('skill', 'slow') + (a.eidolon >= 6 ? 0.08 : 0);
        const slowDef: BuffDef = {
          id: 'danheng.slow', name: 'Slow (Dan Heng)', kind: 'debuff', duration: a.param('skill', 'turns'), flags: ['slow'], modifiers: [{ stat: 'spdPct', value: -slow }],
        };
        // "When DMG dealt by Skill triggers CRIT Hit": every one of the 4 hits that CRITs tries the Slow on its own
        // (lee 2026-12-22). With averaged crits, each hit's CRIT is rolled here.
        splitHits([{ target: a.target, multiplier: a.param('skill', 'dmg'), toughness: 20, split: [0.3, 0.15, 0.15, 0.4] }], (target, multiplier, opts) => {
          // Read before the hit lands, like the hit's own CRIT: E1 looks at the enemy's HP at that moment.
          const rate = skillCritRate(a, target);
          const r = a.hit(target, multiplier, opts);
          const crit = r.isCrit === 'expected' ? rolls(a, rate) : r.isCrit;
          if (target.alive && crit) applyDebuff(a, target, slowDef, a.param('skill', 'chance'));
          return r;
        });
      },
    },
    ult: {
      name: 'Ethereal Dream',
      text: 'Deals Wind DMG equal to 400% of Dan Heng\'s ATK to one enemy; +120% multiplier if it is Slowed.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: { dmg: ult(4.0), slowBonus: ult(1.2) },
      run(a) {
        const mult = a.param('ult', 'dmg') + (isSlowed(a.target) ? a.param('ult', 'slowBonus') : 0);
        const r = a.hit(a.target, mult, { toughness: 30 });
        if (r.killed && a.eidolon >= 4) a.api.queueExtraTurn(a.self, { label: 'Roaring Dragon and Soaring Sun' });
      },
    },
    talent: {
      name: 'Superiority of Reach',
      text: 'When an ally\'s ability targets Dan Heng, his next attack gets 36% Wind RES PEN. Can trigger again after 2 turns (E2: 1).',
      tags: [],
      target: 'self',
      params: { resPen: skill(0.36), cooldown: flat(2) },
    },
    technique: {
      name: 'Splitting Spearhead',
      text: 'At the start of battle, ATK +40% for 3 turns.',
      tags: ['technique'],
      target: 'self',
      params: { atk: flat(0.4), turns: flat(3) },
    },
  },

  traces: {
    minor: { windDmgBoost: 0.224, atkPct: 0.18, defPct: 0.125 },
    a2: { name: 'Hidden Dragon', text: 'At 50% HP or lower, enemies are less likely to attack him.' },
    a4: { name: 'Faster Than Light', text: 'After attacking, 50% fixed chance of SPD +20% for 2 turns.' },
    a6: { name: 'High Gale', text: 'Basic ATK deals 40% more DMG to Slowed enemies.' },
  },

  eidolons: {
    1: { name: 'The Higher You Fly, the Harder You Fall', text: 'CRIT Rate +12% vs enemies at 50% HP or higher.' },
    2: { name: 'Quell the Venom Octet, Quench the Vice O\'Flame', text: 'Talent cooldown -1 turn.' },
    3: { name: 'Seen and Unseen', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Roaring Dragon and Soaring Sun', text: 'When his Ultimate defeats an enemy, he takes action again at once.' },
    5: { name: 'A Drop of Rain Feeds a Torrent', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'The Troubled Soul Lies in Wait', text: 'Skill Slow lowers SPD by 8% more.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.data.talentCooldown = 0;
    // A2: at 50% HP or lower, 50% less aggro (nanoka params 0.5, 0.5).
    if (ctx.traces.a2) lowHpAggroCut(ctx, 'danheng.a2', 0.5, 0.5);

    if (ctx.eidolon >= 1) {
      api.addAura(self, 'danheng.e1', (u) => u.id === self.id, [
        { stat: 'critRate', value: 0.12, when: { custom: (q) => !!q.hit && hpPct(ctx, q.hit.target) >= 0.5 } },
      ]);
    }

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      api.addBuff(
        self,
        { id: 'danheng.technique', name: 'Splitting Spearhead', kind: 'buff', duration: ctx.param('technique', 'turns'), modifiers: [{ stat: 'atkPct', value: ctx.param('technique', 'atk') }] },
        { source: self },
      );
    });

    // Talent: an ally's ability that targets him.
    ctx.on('beforeAction', (info) => {
      if (info.unit.id === self.id || info.unit.side !== self.side) return;
      if (!info.targets.some((t: UnitState) => t.id === self.id)) return;
      if ((self.data.talentCooldown as number) > 0 || api.getBuff(self, TALENT)) return;
      api.addBuff(
        self,
        { id: TALENT, name: 'Superiority of Reach', kind: 'buff', modifiers: [{ stat: 'windResPen', value: ctx.param('talent', 'resPen') }] },
        { source: self },
      );
      self.data.talentCooldown = ctx.param('talent', 'cooldown') - (ctx.eidolon >= 2 ? 1 : 0);
      self.data.cooldownStartsNextTurn = true;
    });
    ctx.on('turnEnd', ({ unit }) => {
      if (unit.id !== self.id) return;
      if (self.data.cooldownStartsNextTurn) self.data.cooldownStartsNextTurn = false;
      else if ((self.data.talentCooldown as number) > 0) self.data.talentCooldown = (self.data.talentCooldown as number) - 1;
    });

    ctx.on('afterAttack', (info) => {
      if (info.unit.id !== self.id) return;
      api.removeBuff(self, TALENT);
      // A4: 50% fixed chance of SPD +20% for 2 turns.
      if (ctx.traces.a4 && rolls(ctx, 0.5)) {
        api.addBuff(self, { id: 'danheng.a4', name: 'Faster Than Light', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: 0.2 }] }, { source: self });
      }
    });
  },

  policy: {
    chooseAction(ctx) {
      const target = autoTargetEnemy(ctx);
      return ctx.api.sp > 0 ? { slot: 'skill', target } : { slot: 'basic', target };
    },
    wantsUlt: () => true,
  },
};
