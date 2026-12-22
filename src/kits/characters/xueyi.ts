/**
 * Xueyi — 4★ Destruction, Quantum. Archetype: Toughness-shredding Follow-Up DPS. 1.6.
 *
 * Shows: a counter fed by the Toughness she ACTUALLY removes (Karma: 1 per 10 Toughness, read from
 * DamageResult.toughnessDealt per hit), an overflow tally kept for later (A6), an Ultimate that ignores
 * Weakness and deals more DMG the more Toughness it will remove (worked out before the hit), and a
 * DMG bonus converted from her own Break Effect (A2).
 */
import { BREAK_EFFICIENCY_MULT_CAP } from '../../core/constants';
import { basic, flat, skill, ult } from '../../core/scaling';
import type { AbilityContext, CharacterKit, DamageResult, HitInfo, KitContext, UnitState } from '../../core/types';
import { attackerOf } from '../helpers';
import { autoTargetEnemy, openingToughness, randomEnemy } from '../runtime';

const KARMA = 'xueyi.karma';
const E4 = 'xueyi.e4';
const FUA_LABEL = 'Xueyi Karmic Perpetuation';
/** Basic ATK hit split (wiki hitsplit). */
const BASIC_SPLIT = [0.4, 0.6];

const num = (u: UnitState, key: string) => (u.data[key] as number | undefined) ?? 0;

function maxKarma(ctx: KitContext): number {
  return ctx.eidolon >= 6 ? 6 : ctx.param('talent', 'maxKarma');
}

function karma(ctx: KitContext): number {
  return ctx.api.getBuff(ctx.self, KARMA)?.stacks ?? 0;
}

function setKarma(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  api.removeBuff(self, KARMA);
  if (n > 0) api.addBuff(self, { id: KARMA, name: 'Karma', kind: 'neutral', dispellable: false, maxStacks: 99 }, { source: self, stacks: n });
}

/**
 * Gain Karma. Past the max, the extra goes to the A6 tally (max 6). Reaching the max queues the Talent
 * Follow-Up; Karma STAYS at the max until the Follow-Up has played (lee 2026-12-19), so anything gained
 * in the meantime (the rest of that attack, other attacks while it waits) goes to the tally.
 */
function gainKarma(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  if (n <= 0 || !self.alive) return;
  const max = maxKarma(ctx);
  let k = karma(ctx) + n;
  if (k > max) {
    if (ctx.traces.a6) self.data.xueyiTally = Math.min(6, num(self, 'xueyiTally') + (k - max));
    k = max;
  }
  setKarma(ctx, k);
  if (k >= max && !self.data.xueyiFuaQueued) {
    self.data.xueyiFuaQueued = true;
    api.queueFollowUp(self, { label: FUA_LABEL, tags: ['followUp'], run: () => talentFollowUp(ctx) });
  }
}

/** Talent Follow-Up: 3 hits on random enemies, 90% ATK each, 5 Toughness each. Adds no Karma. */
function talentFollowUp(ctx: KitContext): void {
  const { api, self } = ctx;
  self.data.xueyiInFua = true;
  for (let i = 0; i < 3; i++) {
    const t = randomEnemy(ctx);
    if (!t) break;
    api.dealDamage({
      source: self, target: t, label: FUA_LABEL, slot: 'talent', tags: ['followUp'], element: 'quantum', scaling: 'atk',
      multiplier: ctx.param('talent', 'dmg'), toughness: 5, ignoreWeakness: ctx.eidolon >= 2,
      extraModifiers: ctx.eidolon >= 1 ? [{ stat: 'dmgBoost', value: 0.4 }] : undefined,
    });
  }
  self.data.xueyiInFua = false;
  api.gainEnergy(self, 6);
  if (ctx.eidolon >= 2) api.heal(self, self, 0.05 * api.maxHp(self), 'Xueyi Klesha, Breached');
  // Karma resets only now that the Follow-Up has played; then A6 gives the tallied overflow back
  // (at E6 a full tally of 6 queues the next Follow-Up straight away).
  self.data.xueyiFuaQueued = false;
  setKarma(ctx, 0);
  const tally = num(self, 'xueyiTally');
  if (tally > 0) {
    self.data.xueyiTally = 0;
    gainKarma(ctx, tally);
  }
}

/** Toughness a hit really took off (0 if the target was already Broken, see DamageResult.toughnessDealt). */
function realToughness(r: DamageResult): number {
  if (r.toughnessDealt <= 0) return 0;
  if (r.causedBreak) return r.toughnessDealt;
  return r.request.target.broken ? 0 : r.toughnessDealt;
}

/** How much Toughness `toughness` would take off `target` right now (Break Efficiency included). */
function toughnessPreview(a: AbilityContext, target: UnitState, toughness: number): number {
  if (target.broken) return 0;
  const hit: HitInfo = { attacker: a.self, target, tags: ['ult'], element: 'quantum', slot: 'ult' };
  const eff = Math.min(1 + a.api.getStat(a.self, 'breakEfficiency', hit), BREAK_EFFICIENCY_MULT_CAP);
  return Math.min(target.toughness, toughness * eff);
}

export const xueyi: CharacterKit = {
  id: 'xueyi',
  name: 'Xueyi',
  rarity: 4,
  path: 'destruction',
  element: 'quantum',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.6',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1214',
      'https://static.nanoka.cc/hsr/4.7/en/character/1214.json',
      'https://honkai-star-rail.fandom.com/wiki/Xueyi',
      'https://honkai-star-rail.fandom.com/wiki/Divine_Castigation',
      'https://honkai-star-rail.fandom.com/wiki/Karmic_Perpetuation',
    ],
    notes: [
      'No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).',
      'Wiki: 1 Karma per 10 Toughness Xueyi removes. Wiki: the Ultimate gains 25% of its max DMG bonus per 10 Toughness it removes, capped at 40 (so 15% per 10, max 60% at Lv10).',
      'Wiki hit split: Basic ATK 40% + 60%. Toughness: Basic 10, Skill 20 main / 10 adjacent, Ultimate 40 (ignores Weakness), Follow-Up 5 per hit x3.',
      'Wiki: A2 does not count Break Effect converted from another character\'s stats (read with excludeConversion).',
      'The Technique hit (80% ATK to all enemies) reduces 20 Toughness if Xueyi is the one who starts the fight (lee 2026-12-22).',
      'Confirmed by lee 2026-12-19: Karma is NOT used up when the Follow-Up is queued. It stays capped at 8 (6 at E6) until the Follow-Up actually plays; Karma gained from the rest of the triggering attack or while it waits in the queue goes to the A6 tally (max 6). After the Follow-Up, Karma resets and the tally is added back right away (at E6 a tally of 6 chains straight into a second Follow-Up). Without A6 that extra Karma is lost.',
      'Confirmed by lee 2026-12-17: Karma from her own attacks = all the Toughness the attack really removed (Broken targets give 0), added up, then 1 Karma per full 10; the rest is dropped.',
      'Confirmed by lee 2026-12-19: Teammates: +1 Karma per attack that really removed Toughness (not per hit).',
      'Confirmed by lee 2026-12-19: Ultimate DMG bonus counts whole steps of 10 Toughness (25 Toughness left = 2 steps = +30%). Break Efficiency raises the Toughness removed.',
      'Confirmed by lee 2026-12-19: E4 Break Effect +40% is given before the Ultimate hit.',
      'Confirmed by lee 2026-12-19: Default policy: Skill when there is a Skill Point, else Basic ATK; Ultimate on the auto-battle target unless it is Broken, then on the unbroken enemy with the most Toughness.',
    ],
  },
  baseStats: { hp: 1058.4, atk: 599.76, def: 396.9, spd: 103 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Mara-Sunder Awl',
      text: 'Deals Quantum DMG equal to 100% of Xueyi\'s ATK to one enemy (2 hits, 40% + 60%).',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        const m = a.param('basic', 'dmg');
        for (const part of BASIC_SPLIT) if (a.target.alive) a.hit(a.target, m * part, { toughness: 10 * part });
      },
    },
    skill: {
      name: 'Iniquity Obliteration',
      text: 'Deals Quantum DMG equal to 140% of Xueyi\'s ATK to one enemy and 70% of her ATK to the enemies next to it.',
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: { dmg: skill(1.4), adj: skill(0.7) },
      run(a) {
        const adj = a.api.adjacent(a.target);
        a.hit(a.target, a.param('skill', 'dmg'), { toughness: 20 });
        for (const t of adj) if (t.alive) a.hit(t, a.param('skill', 'adj'), { toughness: 10 });
      },
    },
    ult: {
      name: 'Divine Castigation',
      text:
        'Deals Quantum DMG equal to 250% of Xueyi\'s ATK to one enemy. Ignores Weakness to reduce Toughness (Quantum Break when it Breaks). ' +
        'The more Toughness it removes, the more DMG: +15% per 10 Toughness, up to +60%.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 40 },
      params: { dmg: ult(2.5), per10: ult(0.15), maxBonus: ult(0.6) },
      run(a) {
        const t = a.target;
        if (a.eidolon >= 4) {
          a.api.addBuff(a.self, { id: E4, name: 'Karma, Severed', kind: 'buff', duration: 2, modifiers: [{ stat: 'breakEffect', value: 0.4 }] }, { source: a.self });
        }
        const removed = toughnessPreview(a, t, 40);
        let bonus = Math.min(a.param('ult', 'maxBonus'), a.param('ult', 'per10') * Math.floor(removed / 10 + 1e-9));
        // A4: +10% if the target has 50% or more of its Toughness.
        if (a.traces.a4 && t.maxToughness > 0 && t.toughness >= 0.5 * t.maxToughness - 1e-9) bonus += 0.1;
        a.hit(t, a.param('ult', 'dmg'), { toughness: 40, ignoreWeakness: true, extraModifiers: bonus > 0 ? [{ stat: 'dmgBoost', value: bonus }] : undefined });
      },
    },
    talent: {
      name: 'Karmic Perpetuation',
      text:
        'Xueyi gains 1 Karma per 10 Toughness she removes, and 1 Karma whenever a teammate\'s attack removes Toughness. At 8 Karma, she uses them all to launch a ' +
        'Follow-Up ATK: 3 hits on random enemies, 90% of her ATK as Quantum DMG each. It adds no Karma.',
      tags: ['followUp'],
      target: 'bounce',
      params: { dmg: skill(0.9), maxKarma: flat(8), teamKarma: flat(1) },
    },
    technique: {
      name: 'Summary Execution',
      text: 'At the start of the fight, deals Quantum DMG equal to 80% of Xueyi\'s ATK to all enemies.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.8) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { breakEffect: 0.373, hpPct: 0.18, quantumDmgBoost: 0.08 },
    a2: { name: 'Clairvoyant Loom', text: 'Xueyi\'s DMG + 100% of her Break Effect, up to 240%.' },
    a4: { name: 'Intrepid Rollerbearings', text: 'If the target has 50% or more of its Toughness, her Ultimate deals 10% more DMG.' },
    a6: { name: 'Perspicacious Mainframe', text: 'Karma past the max is tallied (up to 6) and given back after her Talent triggers.' },
  },

  eidolons: {
    1: { name: 'Dvesha, Inhibited', text: 'The Talent Follow-Up deals 40% more DMG.' },
    2: { name: 'Klesha, Breached', text: 'The Talent Follow-Up reduces Toughness regardless of Weakness (Quantum Break) and heals Xueyi for 5% of her Max HP.' },
    3: { name: 'Duḥkha, Ceased', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Karma, Severed', text: 'Using her Ultimate gives her Break Effect +40% for 2 turns.' },
    5: { name: 'Deva, Enthralled', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Saṃsāra, Mastered', text: 'Max Karma is 6.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    if (ctx.traces.a2) {
      api.addAura(self, 'xueyi.a2', (u) => u.id === self.id, [
        { stat: 'dmgBoost', value: (q) => Math.min(2.4, Math.max(0, q.api.getStat(self, 'breakEffect', undefined, { excludeConversion: true }))) },
      ]);
    }

    // Count the Toughness really removed per hit while the attack is going on.
    ctx.on('afterHit', ({ result }) => {
      const src = result.request.source;
      if (src.side !== self.side || result.request.target.side === self.side) return;
      const real = realToughness(result);
      if (real <= 0) return;
      if (src.id === self.id) {
        if (!self.data.xueyiInFua) self.data.xueyiToughness = num(self, 'xueyiToughness') + real;
      } else {
        self.data[`xueyiTeam:${src.id}`] = true;
      }
    });
    ctx.on('afterAttack', ({ unit, hits }) => {
      const attacker = attackerOf(unit, hits);
      if (unit.id === self.id) {
        const removed = num(self, 'xueyiToughness');
        self.data.xueyiToughness = 0;
        gainKarma(ctx, Math.floor(removed / 10 + 1e-9));
      } else if (self.data[`xueyiTeam:${attacker.id}`]) {
        delete self.data[`xueyiTeam:${attacker.id}`];
        gainKarma(ctx, ctx.param('talent', 'teamKarma'));
      }
    });

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      for (const e of api.enemies(self)) {
        api.dealDamage({ source: self, target: e, label: 'Xueyi Summary Execution', tags: ['technique'], element: 'quantum', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx) });
      }
    });
  },

  policy: {
    chooseAction(ctx) {
      const target = autoTargetEnemy(ctx);
      return ctx.api.sp > 0 ? { slot: 'skill', target } : { slot: 'basic', target };
    },
    wantsUlt(ctx) {
      const auto = autoTargetEnemy(ctx);
      if (!auto) return false;
      if (!auto.broken) return auto;
      const unbroken = ctx.api.enemies(ctx.self).filter((e) => !e.broken);
      return unbroken.reduce<UnitState | undefined>((b, e) => (!b || e.toughness > b.toughness ? e : b), undefined) ?? auto;
    },
  },
};
