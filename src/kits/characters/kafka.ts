/**
 * Kafka — 5★ Nihility, Lightning. Archetype: DoT detonator. 1.2 (live kit = her rework, nanoka "enhanced").
 *
 * Shows: DoT detonation (api.detonateDots: every DoT on the target, from anyone, deals X% of a
 * normal tick right now), a Follow-Up ATK that triggers on TEAMMATES' attacks with a limited
 * number of uses that partly refills at the end of her turn, an aura that only reaches allies
 * above an Effect Hit Rate threshold (A2), and "DMG from her Shock" (DamageRequest.dotId, E4).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { attackedEnemies, hasStatus } from '../helpers';
import { applyDebuff, multiHit, openingToughness, splitHits } from '../runtime';

const SHOCK = 'kafka.shock';
const FUA_LEFT = 'kafkaFuaLeft';

/** Kafka's Shock (Ultimate, Talent and Technique all apply this one). E6: +156% and +1 turn. */
function shockDef(ctx: KitContext): BuffDef {
  return {
    id: SHOCK,
    name: 'Shock (Kafka)',
    kind: 'debuff',
    duration: ctx.param('ult', 'turns') + (ctx.eidolon >= 6 ? 1 : 0),
    flags: ['dot', 'shock'],
    dot: { element: 'lightning', multiplier: ctx.param('ult', 'dot') + (ctx.eidolon >= 6 ? 1.56 : 0), scaling: 'atk' },
  };
}

/** E1: DoT taken +30% for 2 turns, 100% base chance, on every enemy her attack is about to hit. */
function e1Vuln(ctx: KitContext, targets: UnitState[]): void {
  if (ctx.eidolon < 1) return;
  for (const t of targets) {
    if (t.side === ctx.self.side || !t.alive) continue;
    applyDebuff(ctx, t, { id: 'kafka.e1', name: 'Da Capo', kind: 'debuff', duration: 2, modifiers: [{ stat: 'vulnerability', value: 0.3, when: { tags: ['dot'] } }] }, 1);
  }
}

const fuaLeft = (self: UnitState) => (self.data[FUA_LEFT] as number | undefined) ?? 0;

/** Talent Follow-Up ATK on `target`: 140% ATK, Shock, A6 detonation at 80%. */
function talentFollowUp(ctx: KitContext, wanted: UnitState): void {
  const { api, self } = ctx;
  const target = wanted.alive ? wanted : api.autoTarget(self);
  if (!target) return;
  // Queued follow-ups do not fire beforeAttack, so E1 is applied here, before the hit.
  e1Vuln(ctx, [target]);
  splitHits(
    [{ target, multiplier: ctx.param('talent', 'dmg'), toughness: 10, split: [0.15, 0.15, 0.15, 0.15, 0.15, 0.25] }],
    (t, multiplier, opts) => api.dealDamage({
      source: self, target: t, label: 'Kafka Gentle but Cruel', slot: 'talent', tags: ['followUp'],
      element: 'lightning', scaling: 'atk', multiplier, ...opts,
    }),
  );
  api.gainEnergy(self, 10);
  if (!target.alive) return;
  applyDebuff(ctx, target, shockDef(ctx), ctx.param('talent', 'chance'));
  if (ctx.traces.a6 && target.alive) api.detonateDots(target, 0.8, { by: self, label: 'Kafka Thorns' });
}

export const kafka: CharacterKit = {
  id: 'kafka',
  name: 'Kafka',
  rarity: 5,
  signatureLightCone: 'patience-is-all-you-need',
  path: 'nihility',
  element: 'lightning',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.2',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1005', 'https://honkai-star-rail.fandom.com/wiki/Kafka'],
    guesses: [
      'Two separate actions can still leave 2 copies waiting, e.g. a teammate\'s Ultimate that cuts in before the first copy plays (one per attack, as before). lee\'s one-place-in-the-queue rule was applied per action (asked lee 2026-12-22).',
    ],
    notes: [
      'Uses her reworked kit (nanoka enhanced["1"], the wiki\'s "Enhanced" tab): Skill detonates DoTs on all its targets, the Follow-Up ATK has 2 uses and also detonates (A6), A2 gives allies with 75%+ Effect Hit Rate +100% ATK. Same numbers in 4.7 live and 4.7.55 beta. No EX Eidolon.',
      'Confirmed by lee 2026-12-17: Ultimate = hit, then Shock, then every DoT on each enemy hit goes off at 120% (the new Shock too). E1 lands on every enemy her Skill, Ultimate and Follow-Up hit BEFORE the hits and detonations.',
      'Detonated DoT damage uses each DoT owner\'s stats and is credited to that owner (Sampo\'s Wind Shear detonated by Kafka shows as Sampo\'s DoT damage).',
      'Base-chance effects (Shock, E1) are rolled against Effect Hit Rate and Effect RES with the seeded RNG.',
      'Confirmed by lee 2026-12-17: Talent: only TEAMMATES\' attacks trigger it, not Kafka\'s own. Any attack counts (Basic, Skill, Ultimate, Follow-Up, summon attacks logged as the owner\'s). One Follow-Up per teammate attack, on that attack\'s main target (or the auto-battle target if it died).',
      'Confirmed by lee 2026-12-19: Talent uses: she starts the battle with 2. Her real turn end gives 1 back (max 2); the A6 refund after her Ultimate is also capped at 2.',
      'Confirmed by lee 2026-12-22: A joint attack (Aglaea + Garmentmaker) queues only 1: both halves end before the first copy can play, and a follow-up holds one place in the queue per action. The unused charge stays for the next action. The same goes for a trigger lost while Kafka is off the field (Phainon\'s Territory).',
      'Confirmed by lee 2026-12-19: If an enemy resists the Ultimate\'s Shock, its other DoTs still go off at 120%.',
      'Confirmed by lee 2026-12-19: Skill: the DoTs go off after the Skill\'s hits (main target 75%, adjacent 50%).',
      'Confirmed by lee 2026-12-19: A4 counts any Shock (Kafka\'s, Serval\'s, the Lightning Break Shock, Patience Is All You Need\'s Erode).',
      'Confirmed by lee 2026-12-19: Default policy: Skill when there is a Skill Point, else Basic ATK. Ultimate whenever it is ready.',
    ],
  },
  baseStats: { hp: 1086.624, atk: 679.14, def: 485.1, spd: 100 },
  ultResource: { key: 'energy', label: 'Energy', cost: 120, max: 120 },

  abilities: {
    basic: {
      name: 'Midnight Tumult',
      text: 'Deals Lightning DMG equal to 100% of Kafka\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.5, 0.5], { toughness: 10 });
      },
    },
    skill: {
      name: 'Caressing Moonlight',
      text:
        'Deals Lightning DMG equal to 160% of Kafka\'s ATK to one enemy and 60% to adjacent enemies. ' +
        'Then all DoTs on the main target deal 75% of their DMG at once, and on the adjacent enemies 50%.',
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 20, adjacent: 10 },
      params: {
        dmg: skill(1.6),
        detonateMain: table([0.6, 0.615, 0.63, 0.645, 0.66, 0.675, 0.69375, 0.7125, 0.73125, 0.75, 0.765, 0.78, 0.795, 0.81, 0.825]),
        adj: skill(0.6),
        detonateAdj: table([0.4, 0.41, 0.42, 0.43, 0.44, 0.45, 0.4625, 0.475, 0.4875, 0.5, 0.51, 0.52, 0.53, 0.54, 0.55]),
      },
      run(a) {
        const { api, self } = a;
        const adj = api.adjacent(a.target);
        // 3 hits; adjacent enemies are hit once, by the last one (lee 2026-12-22).
        splitHits([
          { target: a.target, multiplier: a.param('skill', 'dmg'), toughness: 20, split: [0.2, 0.3, 0.5] },
          ...adj.map((target) => ({ target, multiplier: a.param('skill', 'adj'), toughness: 10, split: [0, 0, 1] })),
        ], a.hit);
        if (a.target.alive) api.detonateDots(a.target, a.param('skill', 'detonateMain'), { by: self, label: 'Kafka Caressing Moonlight' });
        for (const t of adj) if (t.alive) api.detonateDots(t, a.param('skill', 'detonateAdj'), { by: self, label: 'Kafka Caressing Moonlight' });
      },
    },
    ult: {
      name: 'Twilight Trill',
      text:
        'Deals Lightning DMG equal to 80% of Kafka\'s ATK to all enemies, with a 100% base chance to Shock them for 2 turns ' +
        '(Lightning DoT equal to 290% of her ATK at the start of each of their turns). Then all their DoTs deal 120% of their DMG at once.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: {
        dmg: ult(0.8),
        chance: flat(1),
        turns: flat(2),
        dot: table([1.16, 1.26875, 1.3775, 1.48625, 1.595, 1.758125, 1.975625, 2.2475, 2.57375, 2.9, 3.041375, 3.18275, 3.324125, 3.4655, 3.606875]),
        detonate: table([1, 1.02, 1.04, 1.06, 1.08, 1.1, 1.125, 1.15, 1.175, 1.2, 1.22, 1.24, 1.26, 1.28, 1.3]),
      },
      run(a) {
        const { api, self } = a;
        const foes = api.enemies(self);
        for (const t of foes) a.hit(t, a.param('ult', 'dmg'), { toughness: 20 });
        for (const t of foes) if (t.alive) applyDebuff(a, t, shockDef(a), a.param('ult', 'chance'));
        for (const t of foes) if (t.alive) api.detonateDots(t, a.param('ult', 'detonate'), { by: self, label: 'Kafka Twilight Trill' });
        if (a.traces.a6) self.data[FUA_LEFT] = Math.min(2, fuaLeft(self) + 1);
      },
    },
    talent: {
      name: 'Gentle but Cruel',
      text:
        'After a teammate attacks an enemy, Kafka launches a Follow-Up ATK dealing Lightning DMG equal to 140% of her ATK to the main target, ' +
        'with a 100% base chance to Shock it (as her Ultimate) for 2 turns. Up to 2 uses; 1 comes back at the end of each of her turns.',
      tags: ['followUp'],
      target: 'singleEnemy',
      energy: 10,
      toughness: { main: 10 },
      params: {
        dmg: table([0.42, 0.518, 0.616, 0.714, 0.812, 0.91, 1.0325, 1.155, 1.2775, 1.4, 1.498, 1.596, 1.694, 1.792, 1.89]),
        chance: flat(1),
        uses: flat(2),
        refill: flat(1),
      },
    },
    technique: {
      name: 'Mercy Is Not Forgiveness',
      text: 'At the start of battle, deals Lightning DMG equal to 50% of Kafka\'s ATK to all enemies, with a 100% base chance to Shock them (as her Ultimate) for 2 turns.',
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.5), chance: flat(1) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { atkPct: 0.28, effectHitRate: 0.18, hpPct: 0.1 },
    a2: { name: 'Torture', text: 'Allies with 75% or more Effect Hit Rate get ATK +100%.' },
    a4: { name: 'Plunder', text: 'When an enemy is defeated while Shocked, Kafka regenerates 5 Energy.' },
    a6: {
      name: 'Thorns',
      text: 'Her Ultimate gives back 1 Talent use. The Talent\'s Follow-Up ATK makes all DoTs on its target deal 80% of their DMG at once.',
    },
  },

  eidolons: {
    1: { name: 'Da Capo', text: 'Her attacks have a 100% base chance to make the target take 30% more DoT for 2 turns.' },
    2: { name: 'Fortississimo', text: 'While Kafka is on the field, all allies deal 33% more DoT.' },
    3: { name: 'Capriccio', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Recitativo', text: 'When an enemy takes DMG from Kafka\'s Shock, she regenerates 2 Energy.' },
    5: { name: 'Doloroso', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: { name: 'Leggiero', text: 'The Shock from her Ultimate, Technique and Talent: DMG multiplier +156% and lasts 1 more turn.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isTeam = (u: UnitState) => u.side === self.side;
    self.data[FUA_LEFT] = ctx.param('talent', 'uses');

    if (ctx.traces.a2) {
      api.addAura(self, 'kafka.a2', isTeam, [{ stat: 'atkPct', value: (q) => (q.api.getStat(q.holder, 'effectHitRate') >= 0.75 - 1e-9 ? 1 : 0) }]);
    }
    if (ctx.eidolon >= 2) api.addAura(self, 'kafka.e2', isTeam, [{ stat: 'dmgBoost', value: 0.33, when: { tags: ['dot'] } }]);

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      for (const e of api.enemies(self)) {
        api.dealDamage({ source: self, target: e, label: 'Kafka Mercy Is Not Forgiveness', tags: ['technique'], element: 'lightning', scaling: 'atk', multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx) });
      }
      for (const e of api.enemies(self)) applyDebuff(ctx, e, shockDef(ctx), ctx.param('technique', 'chance'));
    });

    // Talent: a teammate's attack on an enemy -> Follow-Up ATK, while uses are left.
    ctx.on('afterAttack', ({ unit, targets, hits }) => {
      if (unit.id === self.id || unit.side !== self.side || !self.alive) return;
      const hitFoes = attackedEnemies(unit, hits);
      if (hitFoes.length === 0 || fuaLeft(self) <= 0) return;
      const main = targets.find((t) => t.side !== self.side) ?? hitFoes[0]!;
      const queued = api.queueFollowUp(self, { label: 'Kafka Gentle but Cruel', tags: ['followUp'], run: () => talentFollowUp(ctx, main) }, { oncePerAction: true });
      if (queued) self.data[FUA_LEFT] = fuaLeft(self) - 1;
    });
    ctx.on('turnEnd', ({ unit }) => {
      if (unit.id === self.id) self.data[FUA_LEFT] = Math.min(ctx.param('talent', 'uses'), fuaLeft(self) + ctx.param('talent', 'refill'));
    });

    // E1: DoT vulnerability on every enemy her Basic/Skill/Ult will hit, before the hits
    // (her Follow-Up applies it in talentFollowUp).
    if (ctx.eidolon >= 1) {
      ctx.on('beforeAttack', ({ unit, targets }) => {
        if (unit.id === self.id) e1Vuln(ctx, targets);
      });
    }

    if (ctx.traces.a4) {
      ctx.on('unitDefeated', ({ unit }) => {
        if (unit.side !== self.side && hasStatus(unit, 'shock')) api.gainEnergy(self, 5);
      });
    }

    if (ctx.eidolon >= 4) {
      ctx.on('afterHit', ({ result }) => {
        if (result.request.dotId === SHOCK && result.request.source.id === self.id) api.gainEnergy(self, 2);
      });
    }
  },

  policy: {
    chooseAction: (ctx) => (ctx.api.sp > 0 ? { slot: 'skill' } : { slot: 'basic', target: ctx.api.autoTarget(ctx.self) }),
    wantsUlt: () => true,
  },
};
