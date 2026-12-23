/**
 * The Hunt light cones.
 *
 * How to read one (see docs/kit-format.md section 7):
 *   - baseStats: Lv80 HP/ATK/DEF, added to the character's base before any % bonus.
 *   - passive.params: [S1, S2, S3, S4, S5] for every number in the text. ctx.lc('key') reads
 *     the value at the equipped Superimposition.
 *   - passive.stats: always-on modifiers (the engine only adds them on a matching Path).
 *   - passive.setup: event scripts for anything conditional ("when the wearer defeats ...").
 */
import type { LightConeDef, StatQuery, UnitState } from '../../core/types';
import { countDebuffs, didCrit, hpPct } from '../helpers';
import { BASIC_SLOTS, SKILL_SLOTS, buffSelf, lcMeta, onAttacked, onKill } from './common';
import { oncePerTurn } from '../runtime';

/** Stacks of "for every 10 SPD over 100", max 6. */
const spdStacks = (q: StatQuery) => Math.min(6, Math.max(0, Math.floor((q.api.total(q.holder, 'spd') - 100) / 10)));

// ───────────── 3 stars ─────────────

export const arrows: LightConeDef = {
  id: 'arrows',
  name: 'Arrows',
  rarity: 3,
  path: 'hunt',
  meta: lcMeta(20000, '1.0'),
  baseStats: { hp: 846.72, atk: 317.52, def: 264.6 },
  passive: {
    name: 'Crisis',
    text: "At the start of the battle, the wearer's CRIT Rate increases by 12% for 3 turn(s).",
    params: { critRate: [0.12, 0.15, 0.18, 0.21, 0.24] },
    setup(ctx) {
      ctx.on('battleStart', () =>
        buffSelf(ctx, { id: 'lc.arrows', name: 'Crisis', kind: 'buff', duration: 3, modifiers: [{ stat: 'critRate', value: ctx.lc('critRate') }] }),
      );
    },
  },
};

export const dartingArrow: LightConeDef = {
  id: 'darting-arrow',
  name: 'Darting Arrow',
  rarity: 3,
  path: 'hunt',
  meta: lcMeta(20007, '1.0'),
  baseStats: { hp: 740.88, atk: 370.44, def: 264.6 },
  passive: {
    name: 'War Cry',
    text: 'When the wearer defeats an enemy, increases ATK by 24% for 3 turn(s).',
    params: { atk: [0.24, 0.3, 0.36, 0.42, 0.48] },
    setup(ctx) {
      onKill(ctx, () =>
        buffSelf(ctx, { id: 'lc.dartingArrow', name: 'War Cry', kind: 'buff', duration: 3, modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] }),
      );
    },
  },
};

export const adversarial: LightConeDef = {
  id: 'adversarial',
  name: 'Adversarial',
  rarity: 3,
  path: 'hunt',
  meta: lcMeta(20014, '1.0'),
  baseStats: { hp: 740.88, atk: 370.44, def: 264.6 },
  passive: {
    name: 'Alliance',
    text: 'When the wearer defeats an enemy, increases SPD by 10% for 2 turn(s).',
    params: { spd: [0.1, 0.12, 0.14, 0.16, 0.18] },
    setup(ctx) {
      onKill(ctx, () =>
        buffSelf(ctx, { id: 'lc.adversarial', name: 'Alliance', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: ctx.lc('spd') }] }),
      );
    },
  },
};

// ───────────── 4 stars ─────────────

export const onlySilenceRemains: LightConeDef = {
  id: 'only-silence-remains',
  name: 'Only Silence Remains',
  rarity: 4,
  path: 'hunt',
  meta: lcMeta(21003, '1.0'),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Record',
    text: "Increases the wearer's ATK by 16%. If there are 2 or fewer enemies on the field, increases wearer's CRIT Rate by 12%.",
    params: { atk: [0.16, 0.2, 0.24, 0.28, 0.32], critRate: [0.12, 0.15, 0.18, 0.21, 0.24] },
    stats: (lc) => [
      { stat: 'atkPct', value: lc('atk') },
      // Counted live, so it turns on as enemies die.
      { stat: 'critRate', value: (q) => (q.api.enemies(q.holder).length <= 2 ? lc('critRate') : 0) },
    ],
  },
};

export const swordplay: LightConeDef = {
  id: 'swordplay',
  name: 'Swordplay',
  rarity: 4,
  path: 'hunt',
  meta: lcMeta(
    21010,
    '1.0',
    [],
    [
      'One stack per HIT, so a 3-hit Skill gives 3 stacks (confirmed by lee 2026-12-17).',
      'Confirmed by lee 2026-12-19: the stack lands on each hit before its damage, so a 4-hit Skill on a fresh target deals its hits at 1, 2, 3, 4 stacks. On a Blast/AoE each hit on a new target resets the count to 1. Additional DMG neither adds nor resets stacks.',
    ],
  ),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Answers of Their Own',
    text:
      'For each time the wearer hits the same target, DMG dealt increases by 8%, stacking up to 5 time(s). ' +
      'This effect will be dispelled when the wearer changes targets.',
    params: { dmg: [0.08, 0.1, 0.12, 0.14, 0.16] },
    setup(ctx) {
      const { api, self } = ctx;
      const id = 'lc.swordplay';
      // The stack lands as each hit starts, before its damage: hit 1 on a fresh target already has 1
      // stack (a 4-hit Skill deals its hits at 1, 2, 3, 4 stacks). Additional DMG and DoTs neither add
      // nor reset stacks (lee 2026-12-19).
      ctx.on('beforeHit', ({ req }) => {
        const t = req.target;
        if (req.source.id !== self.id || t.side === self.side || req.tags.includes('dot') || req.tags.includes('additional')) return;
        if (self.data.swordplayTarget !== t.id) {
          api.removeBuff(self, id);
          self.data.swordplayTarget = t.id;
        }
        buffSelf(ctx, { id, name: 'Answers of Their Own', kind: 'buff', maxStacks: 5, modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] });
      });
    },
  },
};

export const subscribeForMore: LightConeDef = {
  id: 'subscribe-for-more',
  name: 'Subscribe for More!',
  rarity: 4,
  path: 'hunt',
  meta: lcMeta(21017, '1.0', [], [
    'Confirmed by lee 2026-12-19: Energy is checked at each hit, before the Energy that ability gives, so Energy gained mid-attack counts for the later hits. Only Basic ATK and Skill DMG is boosted, not Additional DMG attached to them (Sushang\'s Sword Stance).',
  ]),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Like Before You Leave!',
    text:
      "The wearer's Basic ATK and Skill deals 24% more DMG. This effect increases by an extra 24% when the wearer's current Energy reaches its max level.",
    params: { dmg: [0.24, 0.3, 0.36, 0.42, 0.48], extra: [0.24, 0.3, 0.36, 0.42, 0.48] },
    stats: (lc) => [
      { stat: 'dmgBoost', value: lc('dmg'), when: { tags: ['basic', 'skill'] } },
      {
        stat: 'dmgBoost',
        value: (q) => {
          const max = q.api.maxEnergy(q.holder);
          return max > 0 && q.holder.energy >= max - 1e-9 ? lc('extra') : 0;
        },
        when: { tags: ['basic', 'skill'] },
      },
    ],
  },
};

export const riverFlowsInSpring: LightConeDef = {
  id: 'river-flows-in-spring',
  name: 'River Flows in Spring',
  rarity: 4,
  path: 'hunt',
  meta: lcMeta(21024, '1.0', [], [
    'Wiki gameplay notes: the effect is only lost when the hit takes HP (a shield that absorbs it all keeps it).',
  ]),
  baseStats: { hp: 846.72, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Stave Off the Lingering Cold',
    text:
      "After entering battle, increases the wearer's SPD by 8% and DMG by 12%. When the wearer takes DMG, this effect will disappear. " +
      "This effect will resume after the end of the wearer's next turn.",
    params: { spd: [0.08, 0.09, 0.1, 0.11, 0.12], dmg: [0.12, 0.15, 0.18, 0.21, 0.24] },
    setup(ctx) {
      const { api, self } = ctx;
      const id = 'lc.riverFlows';
      const apply = () =>
        buffSelf(ctx, {
          id,
          name: 'Stave Off the Lingering Cold',
          kind: 'buff',
          dispellable: false,
          modifiers: [
            { stat: 'spdPct', value: ctx.lc('spd') },
            { stat: 'dmgBoost', value: ctx.lc('dmg') },
          ],
        });
      ctx.on('battleStart', apply);
      ctx.on('attacked', ({ target, hpLost }) => {
        if (target.id !== self.id || hpLost <= 0) return;
        api.removeBuff(self, id);
        self.data.riverFlowsOff = true;
      });
      ctx.on('turnEnd', ({ unit }) => {
        if (unit.id !== self.id || !self.data.riverFlowsOff) return;
        self.data.riverFlowsOff = false;
        apply();
      });
    },
  },
};

export const returnToDarkness: LightConeDef = {
  id: 'return-to-darkness',
  name: 'Return to Darkness',
  rarity: 4,
  path: 'hunt',
  meta: lcMeta(
    21031,
    '1.0',
    [],
    [
      "In 'expected' crit mode each hit rolls the wearer's CRIT Rate to decide if it crit (helpers.didCrit, confirmed by lee 2026-12-17).",
      'Confirmed by lee 2026-12-19: "1 time per attack" caps successful dispels, not rolls: every CRIT hit of an attack rolls the fixed chance until a buff is dispelled, then the rest of that attack stops rolling.',
    ],
  ),
  baseStats: { hp: 846.72, atk: 529.2, def: 330.75 },
  passive: {
    name: 'Raging Waves',
    text:
      "Increases the wearer's CRIT Rate by 12%. After a CRIT Hit, there is a 16% fixed chance to dispel 1 buff on the target enemy. " +
      'This effect can only trigger 1 time per attack.',
    params: { critRate: [0.12, 0.15, 0.18, 0.21, 0.24], chance: [0.16, 0.2, 0.24, 0.28, 0.32] },
    stats: (lc) => [{ stat: 'critRate', value: lc('critRate') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAttack', ({ unit, hits }) => {
        if (unit.id !== self.id) return;
        // "1 time per attack" caps successful dispels: every CRIT hit rolls until one buff is
        // dispelled, then the rest of the attack stops rolling (lee 2026-12-19).
        for (const h of hits) {
          if (h.request.source.id !== self.id || h.request.target.side === self.side || h.damage <= 0) continue;
          if (!h.request.target.alive || !didCrit(api, h)) continue;
          if (api.rng() < ctx.lc('chance')) {
            api.dispel(h.request.target, 'buff', 1);
            return;
          }
        }
      });
    },
  },
};

// ───────────── 5 stars ─────────────

export const inTheNight: LightConeDef = {
  id: 'in-the-night',
  name: 'In the Night',
  rarity: 5,
  path: 'hunt',
  meta: {
    ...lcMeta(23001, '1.0'),
    sources: ['https://honkai-star-rail.fandom.com/wiki/In_the_Night', 'https://static.nanoka.cc/hsr/4.7/en/lightcone/23001.json'],
  },
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'Flowers and Butterflies',
    text:
      'CRIT Rate +18%. For every 10 SPD over 100, Basic ATK and Skill DMG +6% and Ultimate CRIT DMG +12%, up to 6 stacks.',
    params: {
      critRate: [0.18, 0.21, 0.24, 0.27, 0.3],
      basicSkillDmg: [0.06, 0.07, 0.08, 0.09, 0.1],
      ultCritDmg: [0.12, 0.14, 0.16, 0.18, 0.2],
    },
    stats: (lc) => [
      { stat: 'critRate', value: lc('critRate') },
      { stat: 'dmgBoost', value: (q) => spdStacks(q) * lc('basicSkillDmg'), when: { tags: ['basic', 'skill'] } },
      { stat: 'critDmg', value: (q) => spdStacks(q) * lc('ultCritDmg'), when: { tags: ['ult'] } },
    ],
  },
};

export const sleepLikeTheDead: LightConeDef = {
  id: 'sleep-like-the-dead',
  name: 'Sleep Like the Dead',
  rarity: 5,
  path: 'hunt',
  meta: lcMeta(
    23012,
    '1.0',
    [],
    [
      "In 'expected' crit mode each hit rolls the wearer's CRIT Rate to decide if it crit (helpers.didCrit, confirmed by lee 2026-12-17).",
      'Confirmed by lee 2026-12-19: it checks hit by hit: the first non-CRIT hit of a Basic ATK or Skill turns it on right away, and the remaining hits of that attack get the CRIT Rate.',
      'Confirmed by lee 2026-12-19: The 3-turn cooldown counts the wearer\'s real turns (it can trigger again on the 3rd turn after).',
    ],
  ),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'Sweet Dreams',
    text:
      "Increases the wearer's CRIT DMG by 30%. When the wearer's Basic ATK or Skill DMG does not result in a CRIT Hit, increases their " +
      'CRIT Rate by 36%, lasting for 1 turn(s). This effect can only trigger once every 3 turn(s).',
    params: { critDmg: [0.3, 0.35, 0.4, 0.45, 0.5], critRate: [0.36, 0.42, 0.48, 0.54, 0.6] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('critDmg') }],
    setup(ctx) {
      const { api, self } = ctx;
      self.data.sleepLikeTheDeadCd = 0;
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id) self.data.sleepLikeTheDeadCd = Math.max(0, (self.data.sleepLikeTheDeadCd as number) - 1);
      });
      // Checked hit by hit: the first Basic ATK / Skill hit that does not crit turns it on at once, so the
      // remaining hits of that same attack already get the CRIT Rate (lee 2026-12-19).
      ctx.on('afterHit', ({ result }) => {
        const req = result.request;
        if (req.source.id !== self.id || req.target.side === self.side || result.damage <= 0) return;
        if (!req.tags.includes('basic') && !req.tags.includes('skill')) return;
        if ((self.data.sleepLikeTheDeadCd as number) > 0 || didCrit(api, result)) return;
        self.data.sleepLikeTheDeadCd = 3;
        buffSelf(ctx, { id: 'lc.sleepLikeTheDead', name: 'Sweet Dreams', kind: 'buff', duration: 1, modifiers: [{ stat: 'critRate', value: ctx.lc('critRate') }] });
      });
    },
  },
};

export const cruisingInTheStellarSea: LightConeDef = {
  id: 'cruising-in-the-stellar-sea',
  name: 'Cruising in the Stellar Sea',
  rarity: 5,
  path: 'hunt',
  meta: lcMeta(24001, '1.0'),
  baseStats: { hp: 952.56, atk: 529.2, def: 463.05 },
  passive: {
    name: 'Chase',
    text:
      "Increases the wearer's CRIT Rate by 8%, and increases their CRIT Rate against enemies with HP percentage 50% or less by an extra 8%. " +
      'When the wearer defeats an enemy, their ATK is increased by 20% for 2 turn(s).',
    params: { critRate: [0.08, 0.1, 0.12, 0.14, 0.16], lowHpCritRate: [0.08, 0.1, 0.12, 0.14, 0.16], atk: [0.2, 0.25, 0.3, 0.35, 0.4] },
    stats: (lc) => [
      { stat: 'critRate', value: lc('critRate') },
      { stat: 'critRate', value: lc('lowHpCritRate'), when: { custom: (q) => !!q.hit && hpPct(q.api, q.hit.target) <= 0.5 } },
    ],
    setup(ctx) {
      onKill(ctx, () =>
        buffSelf(ctx, { id: 'lc.cruising', name: 'Chase', kind: 'buff', duration: 2, modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] }),
      );
    },
  },
};

// ───────────── Later versions ─────────────

export const iVentureForthToHunt: LightConeDef = {
  id: 'i-venture-forth-to-hunt',
  name: 'I Venture Forth to Hunt',
  rarity: 5,
  path: 'hunt',
  meta: {
    ...lcMeta(23031, '2.5'),
    sources: ['https://theriagames.com/honkai-star-rail/guides/i-venture-forth-to-hunt', 'https://static.nanoka.cc/hsr/4.7/en/lightcone/23031.json'],
  },
  baseStats: { hp: 952.56, atk: 635.04, def: 463.05 },
  passive: {
    name: 'Intimidation',
    text:
      'CRIT Rate +15%. When the wearer launches a Follow-up attack, gain 1 Luminflux (max 2). Each stack makes the ' +
      "wearer's Ultimate DMG ignore 27% of the target's DEF. 1 stack is removed at the end of the wearer's turn.",
    params: {
      critRate: [0.15, 0.175, 0.2, 0.225, 0.25],
      defIgnore: [0.27, 0.3, 0.33, 0.36, 0.39],
    },
    stats: (lc) => [{ stat: 'critRate', value: lc('critRate') }],
    setup(ctx) {
      const { api, self } = ctx;
      const id = 'lc.luminflux';
      ctx.on('afterAttack', ({ unit, tags }) => {
        if (unit.id !== self.id || !tags.includes('followUp')) return;
        api.addBuff(
          self,
          {
            id,
            name: 'Luminflux',
            kind: 'buff',
            maxStacks: 2,
            modifiers: [{ stat: 'defIgnore', value: ctx.lc('defIgnore'), when: { tags: ['ult'] } }],
          },
          { source: self },
        );
      });
      ctx.on('turnEnd', ({ unit }) => {
        if (unit.id !== self.id) return;
        const b = api.getBuff(self, id);
        if (!b) return;
        b.stacks -= 1;
        if (b.stacks <= 0) api.removeBuff(self, id);
      });
    },
  },
};

// ───────────── Version 1.4 ─────────────

export const worrisomeBlissful: LightConeDef = {
  id: 'worrisome-blissful',
  name: 'Worrisome, Blissful',
  rarity: 5,
  path: 'hunt',
  meta: lcMeta(23016, '1.4', [], [
    'Confirmed by lee 2026-12-17: Tame goes on every enemy hit by the wearer\'s Follow-Up ATK (Topaz\'s Skill, A2 Basic ATK and Numby count, as they are her Follow-Up ATKs), after that attack, so it helps the next hits.',
    'Confirmed by lee 2026-12-19: Tame is a debuff with no duration that cannot be dispelled.',
  ]),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'One At A Time',
    text:
      "Increases the wearer's CRIT Rate by 18% and Follow-Up ATK DMG by 30%. After the wearer uses a Follow-Up ATK, the target gets 1 stack of Tame (max 2). " +
      'When allies hit an enemy with Tame, each stack increases the CRIT DMG dealt by 12%.',
    params: {
      cr: [0.18, 0.21, 0.24, 0.27, 0.3],
      fua: [0.3, 0.35, 0.4, 0.45, 0.5],
      cd: [0.12, 0.14, 0.16, 0.18, 0.2],
      stacks: [2, 2, 2, 2, 2],
    },
    stats: (lc) => [
      { stat: 'critRate', value: lc('cr') },
      { stat: 'dmgBoost', value: lc('fua'), when: { tags: ['followUp'] } },
    ],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAttack', ({ unit, tags, hits }) => {
        if (unit.id !== self.id || !tags.includes('followUp')) return;
        const foes = new Set(hits.filter((h) => h.request.tags.includes('followUp')).map((h) => h.request.target));
        for (const e of foes) {
          if (!e.alive || e.side === self.side) continue;
          api.addBuff(e, { id: 'lc.tame', name: 'Tame', kind: 'debuff', dispellable: false, maxStacks: ctx.lc('stacks') }, { source: self, stacks: 1 });
        }
      });
      ctx.on('beforeHit', ({ req }) => {
        if (req.source.side !== self.side) return;
        const t = req.target.buffs.find((b) => b.def.id === 'lc.tame' && b.sourceId === self.id);
        if (t) (req.extraModifiers ??= []).push({ stat: 'critDmg', value: ctx.lc('cd') * t.stacks });
      });
    },
  },
};

export const baptismOfPureThought: LightConeDef = {
  id: 'baptism-of-pure-thought',
  name: 'Baptism of Pure Thought',
  rarity: 5,
  path: 'hunt',
  meta: lcMeta(
    23020,
    '1.6',
    [],
    [
      'Confirmed by lee 2026-12-17: Disputation is given when the Ultimate starts, so it already boosts that Ultimate\'s DMG.',
      'Wiki: if the Ultimate is used in the wearer\'s turn, Disputation does not count down at the end of that turn (engine rule).',
      'Confirmed by lee 2026-12-19: The per-debuff CRIT DMG counts the debuffs on the target of each hit, read at the hit.',
    ],
  ),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'Mental Training',
    text:
      "Increases the wearer's CRIT DMG by 20%. For every debuff on the target, the wearer's CRIT DMG against it +8%, up to 3 times. When the wearer uses their Ultimate on an enemy, " +
      'they get Disputation for 2 turns: DMG +36%, and their Follow-Up ATKs ignore 24% of the target\'s DEF.',
    params: {
      cd: [0.2, 0.23, 0.26, 0.29, 0.32],
      perDebuff: [0.08, 0.09, 0.1, 0.11, 0.12],
      maxDebuffs: [3, 3, 3, 3, 3],
      dmg: [0.36, 0.42, 0.48, 0.54, 0.6],
      defIgnore: [0.24, 0.28, 0.32, 0.36, 0.4],
      turns: [2, 2, 2, 2, 2],
    },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx) {
      const { api, self } = ctx;
      api.addAura(self, 'lc.baptismOfPureThought', (u) => u.id === self.id, [
        { stat: 'critDmg', value: (q) => (q.hit ? Math.min(ctx.lc('maxDebuffs'), countDebuffs(q.hit.target)) * ctx.lc('perDebuff') : 0) },
      ]);
      ctx.on('beforeAttack', ({ unit, slot, targets }) => {
        if (unit.id !== self.id || slot !== 'ult' || !targets.some((t) => t.side !== self.side)) return;
        buffSelf(ctx, {
          id: 'lc.disputation', name: 'Disputation', kind: 'buff', duration: ctx.lc('turns'),
          modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }, { stat: 'defIgnore', value: ctx.lc('defIgnore'), when: { tags: ['followUp'] } }],
        });
      });
    },
  },
};

// ───────────── Version 2.0 ─────────────

export const finalVictor: LightConeDef = {
  id: 'final-victor',
  name: 'Final Victor',
  rarity: 4,
  path: 'hunt',
  meta: lcMeta(21037, '2.0', [], [
    'Confirmed by lee 2026-12-19: Good Fortune is gained per CRIT hit (expected crit mode rolls the wearer\'s CRIT Rate for each hit), so later hits of the same attack already use it.',
    'Confirmed by lee 2026-12-19: Removed at the end of the wearer\'s real turns only, so stacks from Follow-Up ATKs and Ultimates outside her turn carry into her next turn.',
  ]),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Wager',
    text:
      "Increases the wearer's ATK by 12%. When the wearer lands a CRIT hit on enemies, gains 1 stack of Good Fortune. This can stack up to 4 time(s). " +
      "Every stack of Good Fortune increases the wearer's CRIT DMG by 8%. Good Fortune will be removed at the end of the wearer's turn.",
    params: { atk: [0.12, 0.14, 0.16, 0.18, 0.2], cd: [0.08, 0.09, 0.1, 0.11, 0.12], stacks: [4, 4, 4, 4, 4] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      const { api, self } = ctx;
      const ID = 'lc.finalVictor';
      ctx.on('afterHit', ({ result }) => {
        const r = result.request;
        if (r.source.id !== self.id || r.target.side === self.side || r.tags.includes('dot')) return;
        if (!didCrit(api, result)) return;
        buffSelf(ctx, { id: ID, name: 'Good Fortune', kind: 'buff', dispellable: false, maxStacks: ctx.lc('stacks'), modifiers: [{ stat: 'critDmg', value: ctx.lc('cd') }] });
      });
      ctx.on('turnEnd', ({ unit }) => {
        if (unit.id === self.id) api.removeBuff(self, ID);
      });
    },
  },
};

// ───────────── Version 2.2 ─────────────

export const sailingTowardsASecondLife: LightConeDef = {
  id: 'sailing-towards-a-second-life',
  name: 'Sailing Towards a Second Life',
  rarity: 5,
  path: 'hunt',
  meta: lcMeta(23027, '2.2', [], [
    'Confirmed by lee 2026-12-19: with a Break Effect bonus that needs SPD (Talia: SPD 145 or more), each bonus counts for the other when its own threshold is met without it (150% Break Effect without Talia\'s +20% -> this SPD counts toward 145; 145 SPD without this bonus -> Talia\'s +20% counts toward 150%). Only the fully circular case (each needs the other) stays off. The reentrancy guard gives exactly this two-pass result without looping.',
    'Confirmed by lee 2026-12-19 (replaces the 2026-12-18 ruling): the DEF ignore applies to the initial Weakness Break DMG, kit Break DMG (Boothill\'s Talent, Ruan Mei\'s Rebloom) and Super Break DMG. Break DoTs (Bleed, Burn, Shock, Wind Shear) are DoT DMG and the delayed Freeze / Entanglement damage is Additional DMG, so neither counts as Break DMG.',
    'Confirmed by lee 2026-12-19: The SPD bonus is checked live: it turns on and off as the wearer\'s Break Effect crosses 150%.',
  ]),
  baseStats: { hp: 1058.4, atk: 582.12, def: 463.05 },
  passive: {
    name: 'Rough Water',
    text:
      "Increases the wearer's Break Effect by 60%. The Break DMG dealt by the wearer ignores 20% of the target's DEF. When the wearer's Break Effect in battle is at 150% or greater, " +
      'increases their SPD by 12%.',
    params: { be: [0.6, 0.7, 0.8, 0.9, 1], threshold: [1.5, 1.5, 1.5, 1.5, 1.5], defIgnore: [0.2, 0.23, 0.26, 0.29, 0.32], spd: [0.12, 0.14, 0.16, 0.18, 0.2] },
    stats: (lc) => {
      // Guard: Break Effect that depends on SPD (Talia: "SPD 145 or more") would read this SPD bonus
      // again and loop forever. While this check is reading Break Effect, the bonus counts as 0.
      let reading = false;
      const spdBonus = (q: StatQuery): number => {
        if (reading) return 0;
        reading = true;
        try {
          return q.api.getStat(q.holder, 'breakEffect') >= lc('threshold') - 1e-9 ? lc('spd') : 0;
        } finally {
          reading = false;
        }
      };
      return [
        { stat: 'breakEffect', value: lc('be') },
        { stat: 'defIgnore', value: lc('defIgnore'), when: { tags: ['break', 'superBreak'] } },
        { stat: 'spdPct', value: spdBonus },
      ];
    },
  },
};

// ───────────── 2.5 ─────────────

export const shadowedByNight: LightConeDef = {
  id: 'shadowed-by-night',
  name: 'Shadowed by Night',
  rarity: 4,
  path: 'hunt',
  meta: lcMeta(
    21047,
    '2.5',
    undefined,
    [
      'Confirmed by lee 2026-12-19: "Break DMG" is the Weakness Break hit, Super Break and kit Break DMG (Boothill\'s Talent, Ruan Mei\'s Rebloom). Break DoTs and the delayed Freeze / Entanglement damage are DoT DMG and do not trigger it.',
      'Confirmed by lee 2026-12-19: "Once per turn" is the wearer\'s own turn (lee\'s 2026-12-17 rule for light cones): the battle-start SPD uses the trigger until the wearer\'s first turn starts, so a Break before then gives no new SPD.',
    ],
  ),
  baseStats: { hp: 846.72, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Concealment',
    text: "Increases the wearer's Break Effect by 28%. When entering battle or after dealing Break DMG, increases SPD by 8% for 2 turns. Can only trigger once per turn.",
    params: { be: [0.28, 0.35, 0.42, 0.49, 0.56], spd: [0.08, 0.09, 0.1, 0.11, 0.12], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'breakEffect', value: lc('be') }],
    setup(ctx) {
      const { api, self } = ctx;
      const once = oncePerTurn(ctx, 'lc.shadowedByNight');
      const trigger = () => {
        if (!self.alive || !once()) return;
        buffSelf(ctx, { id: 'lc.shadowedByNight', name: 'Concealment', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'spdPct', value: ctx.lc('spd') }] });
      };
      ctx.on('battleStart', trigger);
      ctx.on('weaknessBreak', ({ breaker }) => {
        if (breaker.id === self.id) trigger();
      });
      ctx.on('afterHit', ({ result }) => {
        const { source, tags } = result.request;
        if (source.id === self.id && tags.some((t) => t === 'break' || t === 'superBreak')) trigger();
      });
    },
  },
};

// ───────────── Version 3.4 ─────────────

export const HRUNTING_LIMIT = 'lc.theHellWhereIdealsBurn.limit';
export const HRUNTING_SKILL = 'lc.theHellWhereIdealsBurn.skill';

export const theHellWhereIdealsBurn: LightConeDef = {
  id: 'the-hell-where-ideals-burn',
  name: 'The Hell Where Ideals Burn',
  rarity: 5,
  path: 'hunt',
  meta: lcMeta(23046, '3.4', [], [
    'Confirmed by lee 2026-12-22: The Skill Point limit is checked once, when the battle starts, after limit bonuses such as Archer\'s (+2) and Sparkle\'s. The ATK bonus then stays for the whole battle.',
    'Confirmed by lee 2026-12-22: The +10% ATK comes after each Skill (it does not boost the Skill that gives it) and never expires. Every Skill of Archer\'s chain counts.',
  ]),
  baseStats: { hp: 952.56, atk: 582.12, def: 529.2 },
  passive: {
    name: 'Hrunting',
    text:
      "Increases the wearer's CRIT Rate by 16%. When entering combat, if the allies' Skill Points limit is 6 or higher, increases the wearer's ATK by 40%. " +
      "After each use of the wearer's Skill, increases the wearer's ATK by 10%, stacking up to 4 time(s).",
    params: { cr: [0.16, 0.2, 0.24, 0.28, 0.32], limit: [6, 6, 6, 6, 6], atk: [0.4, 0.5, 0.6, 0.7, 0.8], perSkill: [0.1, 0.125, 0.15, 0.175, 0.2], stacks: [4, 4, 4, 4, 4] },
    stats: (lc) => [{ stat: 'critRate', value: lc('cr') }],
    setup(ctx) {
      ctx.on('battleStart', () => {
        if (ctx.api.maxSp < ctx.lc('limit')) return;
        buffSelf(ctx, { id: HRUNTING_LIMIT, name: 'Hrunting', kind: 'buff', dispellable: false, modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] });
      });
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== ctx.self.id || !slot || !SKILL_SLOTS.includes(slot)) return;
        buffSelf(ctx, { id: HRUNTING_SKILL, name: 'Hrunting (Skill)', kind: 'buff', dispellable: false, maxStacks: ctx.lc('stacks'), modifiers: [{ stat: 'atkPct', value: ctx.lc('perSkill') }] });
      });
    },
  },
};

export const seeYouAtTheEnd: LightConeDef = {
  id: 'see-you-at-the-end',
  name: 'See You at the End',
  rarity: 4,
  path: 'hunt',
  meta: lcMeta(21062, '3.4'),
  baseStats: { hp: 952.56, atk: 529.2, def: 396.9 },
  passive: {
    name: 'Persistence',
    text: "Increases the wearer's CRIT DMG by 24%. The Skill DMG and Follow-Up ATK DMG dealt by the wearer increase by 24%.",
    params: { cd: [0.24, 0.28, 0.32, 0.36, 0.4], dmg: [0.24, 0.28, 0.32, 0.36, 0.4] },
    stats: (lc) => [
      { stat: 'critDmg', value: lc('cd') },
      { stat: 'dmgBoost', value: lc('dmg'), when: { tags: ['skill', 'followUp'] } },
    ],
  },
};

// ───────────── Version 4.1 ─────────────

export const UMBRA_DEVOURER = 'lc.theFinaleOfALie.umbraDevourer';

export const theFinaleOfALie: LightConeDef = {
  id: 'the-finale-of-a-lie',
  name: 'The Finale of a Lie',
  rarity: 5,
  path: 'hunt',
  meta: lcMeta(23056, '4.1', [], [
    'The S2 and S4 DMG taken are 22.5% and 27.5% (nanoka); the wiki rounds them to 23% and 28%.',
    'Confirmed by lee 2026-12-23: A Follow-Up ATK counts when it is over. The enhanced one of Ashveil\'s Ultimate counts as 1, however many instances it has.',
    'Confirmed by lee 2026-12-23: Every attack that is a Follow-Up ATK counts, e.g. Topaz\'s Skill and Numby\'s turns.',
    'Confirmed by lee 2026-12-23: The count goes on for the whole battle (4th, 8th, 12th ...), also while "Umbra Devourer" is active; a new one only restarts its 3 turns, which are the wearer\'s own.',
    'Confirmed by lee 2026-12-23: "Effects of the same type cannot stack": with several wearers the DMG taken counts once (the biggest one). CRIT Rate and ATK are each wearer\'s own.',
    'Confirmed by lee 2026-12-23: The DMG taken is not a debuff on the enemies: it does not count for debuff counts and stops together with "Umbra Devourer".',
    'Confirmed by lee 2026-12-23: "At the start of battle" comes after the battle-start damage of the wearer\'s own Technique, so that damage does not get it (as with every light cone in the sim).',
  ]),
  baseStats: { hp: 846.72, atk: 635.04, def: 529.2 },
  passive: {
    name: 'Subsume',
    text:
      'Increases the wearer\'s CRIT Rate by 18%. At the start of battle and for every 4 Follow-Up ATKs the wearer uses, gains "Umbra Devourer" for 3 turns: ' +
      'ATK +40% and all enemies take 20% more DMG. Effects of the same type cannot stack.',
    params: { cr: [0.18, 0.21, 0.24, 0.27, 0.3], every: [4, 4, 4, 4, 4], turns: [3, 3, 3, 3, 3], atk: [0.4, 0.5, 0.6, 0.7, 0.8], vuln: [0.2, 0.225, 0.25, 0.275, 0.3] },
    stats: (lc) => [{ stat: 'critRate', value: lc('cr') }],
    setup(ctx) {
      const { api, self } = ctx;
      // The DMG taken it gives is stored on the wearer, so that with several wearers only the biggest one counts.
      self.data[UMBRA_DEVOURER] = ctx.lc('vuln');
      const gain = () => buffSelf(ctx, { id: UMBRA_DEVOURER, name: 'Umbra Devourer', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'atkPct', value: ctx.lc('atk') }] });
      ctx.on('battleStart', gain);
      let used = 0;
      ctx.on('afterAttack', ({ unit, tags }) => {
        if (unit.id !== self.id || !tags.includes('followUp')) return;
        used += 1;
        if (used % ctx.lc('every') === 0) gain();
      });
      const leads = () => {
        const holders = api.allies(self, { includeDeparted: true }).filter((u) => !!u.data[UMBRA_DEVOURER] && !!api.getBuff(u, UMBRA_DEVOURER));
        return holders.reduce<UnitState | undefined>((best, u) => (!best || Number(u.data[UMBRA_DEVOURER]) > Number(best.data[UMBRA_DEVOURER]) ? u : best), undefined)?.id === self.id;
      };
      api.addAura(self, `${UMBRA_DEVOURER}.${self.id}`, (u) => u.side !== self.side && leads(), [{ stat: 'vulnerability', value: ctx.lc('vuln') }]);
    },
  },
};

// ───────────── Version 4.5 ─────────────

export const OVERTAKE = 'lc.raceToTheHorizon.overtake';

export const raceToTheHorizon: LightConeDef = {
  id: 'race-to-the-horizon',
  name: 'Race to the Horizon',
  rarity: 4,
  path: 'hunt',
  meta: lcMeta(22008, '4.5', [], [
    'Confirmed by lee 2026-12-23: One stack per Follow-Up ATK, after its DMG. A new stack restarts the 2 turns of all of them.',
  ]),
  baseStats: { hp: 846.72, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Overtake',
    text: "Increases the wearer's ATK by 12%. After the wearer uses a Follow-Up ATK, CRIT DMG +3% for 2 turns, up to 10 stacks.",
    params: { atk: [0.12, 0.15, 0.18, 0.21, 0.24], cd: [0.03, 0.035, 0.04, 0.045, 0.05], turns: [2, 2, 2, 2, 2], stacks: [10, 10, 10, 10, 10] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      ctx.on('afterAttack', ({ unit, tags }) => {
        if (unit.id === ctx.self.id && tags.includes('followUp')) {
          buffSelf(ctx, { id: OVERTAKE, name: 'Overtake', kind: 'buff', duration: ctx.lc('turns'), maxStacks: ctx.lc('stacks'), modifiers: [{ stat: 'critDmg', value: ctx.lc('cd') }] });
        }
      });
    },
  },
};

export const HUNT_LIGHT_CONES: LightConeDef[] = [
  arrows,
  dartingArrow,
  adversarial,
  onlySilenceRemains,
  swordplay,
  subscribeForMore,
  riverFlowsInSpring,
  returnToDarkness,
  inTheNight,
  sleepLikeTheDead,
  cruisingInTheStellarSea,
  iVentureForthToHunt,
  worrisomeBlissful,
  baptismOfPureThought,
  finalVictor,
  sailingTowardsASecondLife,
  shadowedByNight,
  theHellWhereIdealsBurn,
  seeYouAtTheEnd,
  theFinaleOfALie,
  raceToTheHorizon,
];
