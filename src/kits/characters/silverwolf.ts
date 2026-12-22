/**
 * Silver Wolf — 5★ Nihility, Quantum. Archetype: debuffer who implants Weaknesses. Limited, 1.1.
 * Kit version: the 3.4 "Novaflare" rework (nanoka "enhanced" kit), which is what the live game uses
 * now: AoE Ultimate, Weakness implant that prefers the first character's Type, Energy at battle start
 * and turn start (A4), ATK from Effect Hit Rate (A6).
 *
 * Shows: adding a Weakness to an enemy (src/kits/weakness.ts), moving it to another enemy when the
 * holder dies, three random "Bug" debuffs, and effects that count the debuffs on a target (E1/E4/E6).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, Element, KitContext, UnitState } from '../../core/types';
import { additionalDamage, applyDebuff, debuffChance, multiHit, openingToughness, rolls } from '../runtime';
import { attackedEnemies, countDebuffs, pickRandom } from '../helpers';
import { implantWeakness, isNativeWeakness, trackImplants } from '../weakness';

const IMPLANT = 'silverwolf.implant';
const ALL_RES = 'silverwolf.allRes';
const ULT_DEF = 'silverwolf.ultDef';
export const SILVER_WOLF_BUGS = ['silverwolf.bugAtk', 'silverwolf.bugDef', 'silverwolf.bugSpd'] as const;

/** The implant debuff: the Weakness, plus -20% RES to it unless the enemy has that Weakness natively. */
function implantDef(target: UnitState, element: Element, resDown: number, turns: number): BuffDef {
  const name = `Weakness Implant (${element.charAt(0).toUpperCase()}${element.slice(1)})`;
  const mods = isNativeWeakness(target, element) ? [] : [{ stat: `${element}Res` as const, value: -resDown }];
  return { id: IMPLANT, name, kind: 'debuff', duration: turns, modifiers: mods };
}

/**
 * Which Type to implant (rule from lee, 2026-12-17): the first character in the lineup whose Type the
 * enemy is not natively weak to, checking slot 1, then 2, 3, 4. If the enemy is weak to every team
 * Type, she implants slot 1's Type anyway, without the RES reduction (implantDef leaves it out).
 */
function pickImplant(ctx: KitContext, target: UnitState): Element | undefined {
  const team = ctx.api.allies(ctx.self).filter((u) => u.kind === 'character' && u.element);
  const free = team.find((u) => !isNativeWeakness(target, u.element!));
  return (free ?? team[0])?.element;
}

/** Talent "Bug": one of three debuffs (see implantBug for how the type is picked). */
function bugDef(ctx: KitContext, which: number): BuffDef {
  const turns = ctx.param('talent', 'turns') + (ctx.traces.a2 ? 1 : 0);
  if (which === 0) return { id: SILVER_WOLF_BUGS[0], name: 'Bug: ATK down', kind: 'debuff', duration: turns, modifiers: [{ stat: 'atkPct', value: -ctx.param('talent', 'atk') }] };
  if (which === 1) return { id: SILVER_WOLF_BUGS[1], name: 'Bug: DEF down', kind: 'debuff', duration: turns, modifiers: [{ stat: 'defReduction', value: ctx.param('talent', 'def') }] };
  return { id: SILVER_WOLF_BUGS[2], name: 'Bug: SPD down', kind: 'debuff', duration: turns, flags: ['slow'], modifiers: [{ stat: 'spdPct', value: -ctx.param('talent', 'spd') }] };
}

/**
 * Roll a Bug onto `target` with a base chance (Effect Hit Rate vs Effect RES).
 * The type is picked at random among the Bugs the target does NOT have yet; only when it has all 3
 * is it picked among all 3, refreshing that one (lee 2026-12-19).
 */
export function implantBug(ctx: KitContext, target: UnitState, baseChance: number): void {
  if (!target.alive) return;
  const missing = [0, 1, 2].filter((i) => !target.buffs.some((b) => b.def.id === SILVER_WOLF_BUGS[i]));
  const pool = missing.length > 0 ? missing : [0, 1, 2];
  const which = pool[Math.min(pool.length - 1, Math.floor(ctx.api.rng() * pool.length))]!;
  applyDebuff(ctx, target, bugDef(ctx, which), baseChance);
}

export const silverWolf: CharacterKit = {
  id: 'silverwolf',
  name: 'Silver Wolf',
  rarity: 5,
  signatureLightCone: 'incessant-rain',
  path: 'nihility',
  element: 'quantum',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.1',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1006', 'https://honkai-star-rail.fandom.com/wiki/Silver_Wolf'],
    notes: [
      'Confirmed by lee 2026-12-22: Default policy: Skill whenever there is a Skill Point, else Basic ATK; Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-19: a Bug is picked at random among the types the target does not have yet; only when all 3 are already on it is one of the 3 picked at random and refreshed.',
      'Confirmed by lee 2026-12-19: E2 Vulnerability +20% is a permanent, undispellable debuff put on enemies as they enter battle, so it counts for debuff counts (her E1/E4/E6, Good Night and Sleep Well, Pioneer Diver of Dead Waters, Dr. Ratio, ...).',
      'lee 2026-12-17: the implant goes to the first lineup slot (1, 2, 3, 4) whose Type the enemy is not natively weak to; if it is weak to all of them, slot 1\'s Type with no RES reduction. Implants never move to another enemy when the holder dies; a respawned enemy starts with none. Skilling the same enemy again re-applies the same Type and its RES -20% for 3 more turns.',
      'Skill and Ultimate apply their debuffs BEFORE their damage, so the hit already uses them, and a fresh implant lets the Skill hit reduce Toughness (confirmed by lee 2026-12-17).',
      'Live kit = the 3.4 Novaflare rework (nanoka enhanced["1"]); the 4.7 live and 4.7.55 beta data are the same.',
      'An implanted Weakness lets that Type reduce Toughness but keeps the enemy\'s normal RES to it (10% by default in the app, set per enemy); the Skill\'s -20% RES to that Type comes on top.',
      'No EX Eidolon on nanoka.',
      'Confirmed by lee 2026-12-19: The implant (with its Type RES -20%), the All-Type RES down, the Ultimate DEF down and each Bug type count as separate debuffs.',
      'Confirmed by lee 2026-12-19: Talent and E2 Bugs: one roll per enemy hit by the attack (the AoE Ultimate rolls for every enemy). E2 also rolls after her own attacks, on top of the Talent roll.',
      'Confirmed by lee 2026-12-19: E1: debuffs are counted on every enemy the Ultimate hit (after its DEF down and Talent Bugs), 7 Energy each, at most 5 in total per Ultimate. Energy is boosted by Energy Regeneration Rate.',
      'Confirmed by lee 2026-12-19: E4: per enemy hit by the Ultimate, one 20% ATK Additional DMG per debuff it has, at most 5 per enemy.',
      'Confirmed by lee 2026-12-22: the E2 Vulnerability always lands (no Effect Hit Rate roll), as the battle starts and on enemies that join later. For Acheron it counts as a debuff being inflicted both times: 1 Slashed Dream at battle start (with the other battle-start debuffs) and 1 per group of enemies that joins later.',
    ],
  },
  baseStats: { hp: 1047.816, atk: 640.332, def: 460.845, spd: 107 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },

  abilities: {
    basic: {
      name: 'System Warning',
      text: 'Deals Quantum DMG equal to 100% of Silver Wolf\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.25, 0.25, 0.5], { toughness: 10 });
      },
    },
    skill: {
      name: 'Allow Changes?',
      text:
        '120% base chance to implant 1 Weakness of a team Type on one enemy (first character\'s Type first) and lower its RES to that Type by 20% for 3 turns; ' +
        '100% base chance to lower its All-Type RES by 13% for 2 turns. Deals Quantum DMG equal to 196% of Silver Wolf\'s ATK to it.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: {
        dmg: skill(1.96),
        implantChance: table([0.8, 0.84, 0.88, 0.92, 0.96, 1, 1.05, 1.1, 1.15, 1.2, 1.24, 1.28, 1.32, 1.36, 1.4]),
        implantTurns: flat(3),
        typeRes: flat(0.2),
        resChance: flat(1),
        allRes: table([0.105, 0.1075, 0.11, 0.1125, 0.115, 0.1175, 0.120625, 0.12375, 0.126875, 0.13, 0.1325, 0.135, 0.1375, 0.14, 0.1425]),
        resTurns: flat(2),
      },
      run(a) {
        const { target } = a;
        const el = pickImplant(a, target);
        if (el) {
          // Roll the base chance here (EHR vs Effect RES, seeded RNG); the implant helper always lands.
          if (rolls(a, debuffChance(a, target, a.param('skill', 'implantChance')))) {
            implantWeakness(a, target, el, implantDef(target, el, a.param('skill', 'typeRes'), a.param('skill', 'implantTurns')));
          }
        }
        applyDebuff(a, target, {
          id: ALL_RES, name: 'All-Type RES down (Silver Wolf)', kind: 'debuff', duration: a.param('skill', 'resTurns'),
          modifiers: [{ stat: 'resReduction', value: a.param('skill', 'allRes') }],
        }, a.param('skill', 'resChance'));
        a.hit(target, a.param('skill', 'dmg'), { toughness: 20 });
      },
    },
    ult: {
      name: 'User Banned',
      text: '120% base chance to lower the DEF of all enemies by 45% for 3 turns, and deals Quantum DMG equal to 380% of Silver Wolf\'s ATK to all enemies.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: {
        dmg: ult(3.8),
        chance: table([0.8, 0.84, 0.88, 0.92, 0.96, 1, 1.05, 1.1, 1.15, 1.2, 1.24, 1.28, 1.32, 1.36, 1.4]),
        def: table([0.36, 0.369, 0.378, 0.387, 0.396, 0.405, 0.41625, 0.4275, 0.43875, 0.45, 0.459, 0.468, 0.477, 0.486, 0.495]),
        turns: flat(3),
      },
      run(a) {
        const foes = a.api.enemies(a.self);
        for (const e of foes) {
          applyDebuff(a, e, {
            id: ULT_DEF, name: 'DEF down (User Banned)', kind: 'debuff', duration: a.param('ult', 'turns'),
            modifiers: [{ stat: 'defReduction', value: a.param('ult', 'def') }],
          }, a.param('ult', 'chance'));
        }
        for (const e of foes) if (e.alive) a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
      },
    },
    talent: {
      name: 'Awaiting System Response...',
      text:
        'Three Bugs: ATK -10%, DEF -12%, SPD -6%. After every attack, 100% base chance to implant 1 random Bug on each enemy hit for 3 turns. ' +
        '(The game text also moves an implanted Weakness to another enemy when its holder dies; lee ruled 2026-12-17 that it does not, so it is left out.)',
      tags: [],
      target: 'none',
      params: {
        atk: skill(0.1),
        def: skill(0.12),
        spd: skill(0.06),
        chance: ult(1),
        turns: flat(3),
      },
    },
    technique: {
      name: 'Force Quit Program',
      text: 'At the start of battle, deals Quantum DMG equal to 80% of Silver Wolf\'s ATK to all enemies and reduces their Toughness regardless of Weakness (Quantum Break).',
      tags: ['technique'],
      target: 'allEnemies',
      params: { dmg: flat(0.8), toughness: flat(20) },
    },
  },

  attackTechnique: true,

  traces: {
    minor: { atkPct: 0.28, effectHitRate: 0.18, quantumDmgBoost: 0.08 },
    a2: { name: 'Generate', text: 'Bugs last 1 more turn. Each time an enemy is Weakness Broken, 100% base chance to implant a random Bug on it.' },
    a4: { name: 'Inject', text: 'At the start of battle, regenerates 20 Energy. At the start of her turn, regenerates 5 Energy.' },
    a6: { name: 'Side Note', text: 'For every 10% Effect Hit Rate, ATK +10%, up to +50%.' },
  },

  eidolons: {
    1: { name: 'Social Engineering', text: 'After her Ultimate, regenerates 7 Energy for every debuff on the targets, up to 5 times per Ultimate.' },
    2: { name: 'Zombie Network', text: 'Enemies take 20% more DMG from the moment they enter battle. When an ally attacks an enemy, 100% base chance to implant a random Bug on it.' },
    3: { name: 'Payload', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'Bounce Attack', text: 'After her Ultimate, deals Quantum Additional DMG equal to 20% of her ATK for every debuff on each target, up to 5 times per target.' },
    5: { name: 'Brute Force Attack', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: { name: 'Overlay Network', text: 'Deals 20% more DMG to an enemy for every debuff it has, up to +100%.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    trackImplants(ctx, IMPLANT);

    // A6: ATK +10% per 10% Effect Hit Rate, up to +50% (whole steps of 10%).
    if (ctx.traces.a6) {
      api.addAura(self, 'silverwolf.a6', (u) => u.id === self.id, [
        { stat: 'atkPct', value: (q) => Math.min(0.5, Math.floor(q.api.getStat(self, 'effectHitRate') / 0.1 + 1e-9) * 0.1) },
      ]);
    }
    // E2: a permanent, undispellable Vulnerability debuff on every enemy entering battle; it counts as a debuff. E6: +20% DMG per debuff on the target, up to +100%.
    const e2 = (e: UnitState) => {
      if (ctx.eidolon < 2 || !e.alive || e.side === self.side) return;
      api.addBuff(e, { id: 'silverwolf.e2', name: 'Zombie Network (Vulnerability)', kind: 'debuff', dispellable: false, modifiers: [{ stat: 'vulnerability', value: 0.2 }] }, { source: self });
    };
    ctx.on('unitSpawned', ({ unit }) => e2(unit));
    if (ctx.eidolon >= 6) {
      api.addAura(self, 'silverwolf.e6', (u) => u.id === self.id, [
        { stat: 'dmgBoost', value: (q) => (q.hit ? Math.min(1, 0.2 * countDebuffs(q.hit.target)) : 0) },
      ]);
    }

    ctx.on('battleStart', () => {
      for (const e of api.enemies(self)) e2(e);
      if (ctx.traces.a4) api.gainEnergy(self, 20);
      if (!ctx.techniqueUsed) return;
      for (const e of api.enemies(self)) {
        api.dealDamage({
          source: self, target: e, label: 'Silver Wolf Force Quit Program', tags: ['technique'], element: 'quantum', scaling: 'atk',
          multiplier: ctx.param('technique', 'dmg'), toughness: openingToughness(ctx, ctx.param('technique', 'toughness')), ignoreWeakness: true,
        });
      }
    });

    // A4: 5 Energy when her (real) turn starts.
    ctx.on('turnStart', ({ unit }) => {
      if (unit.id === self.id && ctx.traces.a4) api.gainEnergy(self, 5);
    });

    // A2: Bug on each enemy that gets Weakness Broken.
    if (ctx.traces.a2) {
      ctx.on('weaknessBreak', ({ target }) => {
        if (target.side !== self.side) implantBug(ctx, target, 1);
      });
    }

    ctx.on('afterAttack', ({ unit, slot, hits }) => {
      if (unit.side !== self.side) return;
      const hitFoes = attackedEnemies(self, hits).filter((t) => t.alive);
      // Talent: after her own attacks, a Bug on each enemy the attack hit.
      if (unit.id === self.id) for (const t of hitFoes) implantBug(ctx, t, ctx.param('talent', 'chance'));
      // E2: after ANY ally's attack (hers included), another Bug roll on each enemy it hit.
      if (ctx.eidolon >= 2) for (const t of hitFoes) implantBug(ctx, t, 1);
      if (unit.id !== self.id || slot !== 'ult') return;
      if (ctx.eidolon >= 1) {
        const total = Math.min(5, hitFoes.reduce((s, t) => s + countDebuffs(t), 0));
        if (total > 0) api.gainEnergy(self, 7 * total);
      }
      if (ctx.eidolon >= 4) {
        for (const t of hitFoes) {
          const n = Math.min(5, countDebuffs(t));
          for (let i = 0; i < n && t.alive; i++) additionalDamage(ctx, t, 0.2, 'Silver Wolf Bounce Attack', { element: 'quantum' });
        }
      }
    });
  },
};
