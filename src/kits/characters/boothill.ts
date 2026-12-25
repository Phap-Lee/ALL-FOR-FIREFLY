/**
 * Boothill — 5★ The Hunt, Physical. Archetype: single-target Break DPS who duels one enemy. 2.2 (no
 * rework; same kit in 4.7 live and 4.7.55 beta).
 *
 * Shows:
 *  - A duel state ("Standoff") on both sides: a Taunt debuff (flag 'taunt') on the enemy plus a buff on
 *    Boothill, each making the other side take more DMG through `when.custom` checks on the attacker.
 *  - A Skill whose "current turn does not end": it grants an extra turn (api.queueExtraTurn), so an
 *    Ultimate that is ready can cut in before it (ruling from lee, 2026-12-18). In that extra turn the
 *    policy picks the Enhanced Basic ATK (slot 'enhancedBasic' with canUse), which gives no Skill Points.
 *  - A stack resource (Pocket Trickshot) gained when the dueled enemy is defeated or Weakness Broken by
 *    anyone, that raises the Enhanced Basic ATK's Toughness reduction.
 *  - "X% of Break DMG" hits with a cap on the Max Toughness used (DamageRequest.maxToughnessCap, 2.2).
 *  - A Weakness implant on the Ultimate (src/kits/weakness.ts), and CRIT from Break Effect (A2), which
 *    leaves out Break Effect converted from other characters (wiki note).
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, RotationPolicy, StatQuery, UnitState } from '../../core/types';
import { whenActionEnds } from '../helpers';
import { autoTargetEnemy, multiHit, oncePerTurn } from '../runtime';
import { implantWeakness, trackImplants } from '../weakness';

const STANDOFF = 'boothill.standoff';
const STANDOFF_FOE = 'boothill.standoffTarget';
const TRICKSHOT = 'boothill.pocketTrickshot';
const IMPLANT = 'boothill.physicalWeakness';
const E2_BE = 'boothill.e2';
/** self.data keys */
const FOE_ID = 'boothillStandoffFoe';
const TECH_LEFT = 'boothillTechniqueLeft';

export const pocketTrickshot = (self: UnitState): number => self.buffs.find((b) => b.def.id === TRICKSHOT)?.stacks ?? 0;
/** The enemy Boothill is dueling, if any. */
export function standoffFoe(api: KitContext['api'], self: UnitState): UnitState | undefined {
  const id = self.data[FOE_ID] as string | undefined;
  if (!id || !self.buffs.some((b) => b.def.id === STANDOFF)) return undefined;
  const u = api.unit(id);
  return u?.alive ? u : undefined;
}

/** Enhanced Basic ATK in a Standoff; otherwise Skill (on an enemy that is not Broken) when SP allows. */
const boothillPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const foe = standoffFoe(ctx.api, ctx.self);
    if (foe) return { slot: 'enhancedBasic', target: foe };
    if (ctx.api.sp > 0) {
      const auto = ctx.api.autoTarget(ctx.self);
      const pick = auto && !auto.broken ? auto : ctx.api.enemies(ctx.self).find((e) => !e.broken);
      return { slot: 'skill', target: pick ?? auto };
    }
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt(ctx) {
    return standoffFoe(ctx.api, ctx.self) ?? true;
  },
};

function implantPhysical(ctx: KitContext, target: UnitState, turns: number): void {
  const def: BuffDef = { id: IMPLANT, name: 'Physical Weakness (Boothill)', kind: 'debuff', duration: turns };
  implantWeakness(ctx, target, 'physical', def);
}

/** Standoff ends (duration over, or the attack that Broke or defeated the target is over): both sides lose it. */
function endStandoff(ctx: KitContext): void {
  const { api, self } = ctx;
  const id = self.data[FOE_ID] as string | undefined;
  self.data[FOE_ID] = undefined;
  const foe = id ? api.unit(id) : undefined;
  if (foe) api.removeBuff(foe, STANDOFF_FOE);
  api.removeBuff(self, STANDOFF);
}

export const boothill: CharacterKit = {
  id: 'boothill',
  name: 'Boothill',
  rarity: 5,
  signatureLightCone: 'sailing-towards-a-second-life',
  path: 'hunt',
  element: 'physical',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.2',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1315',
      'https://static.nanoka.cc/hsr/4.7/en/character/1315.json',
      "https://honkai-star-rail.fandom.com/wiki/Sizzlin'_Tango",
      'https://honkai-star-rail.fandom.com/wiki/Five_Peas_in_a_Pod',
    ],
    notes: [
      'Confirmed by lee 2026-12-25: the Standoff ends when the whole attack is over, not at the Break. One attack that Breaks and defeats the enemy gives 2 Pocket Trickshot with A6 for both (3 with Fugue\'s second bar), also when a later hit or the Talent defeats it, and E2 once. The 30% more DMG (E4: 42%) counts for all of its hits and the Talent.',
      'Confirmed by lee 2026-12-25: the stack of a Break counts at once for the Talent and E6 of the same attack, the stack of a defeat arrives after the attack and is kept for the next one.',
      'Confirmed by lee 2026-12-25: an attack of a teammate works the same way. Super Break and Additional DMG still belong to the attack. A defeat outside any attack (DoT at a turn start) ends the Standoff at once.',
      'No rework and no EX Eidolon: 4.7 live and 4.7.55 beta have the same kit.',
      'Wiki hit splits: Enhanced Basic ATK 6 equal hits, Ultimate 20% + 80%, Talent Break DMG 3 instances 20% + 20% + 60%.',
      'Standoff on the enemy is a Taunt and cannot be dispelled. The enemy in it takes 30% more DMG from Boothill (E4: 42%); Boothill takes 15% more DMG from it (E4: 3%).',
      'Talent Break DMG uses Physical Break DMG and the target\'s Max Toughness, capped at 16 x the Basic ATK\'s Toughness reduction (16 x 10 = 160).',
      'A2 counts only Boothill\'s own Break Effect (wiki: Break Effect converted from other characters, like Harmony Trailblazer E4, does not count).',
      'Pocket Trickshot is kept between battles in the game. Here each fight starts with 0 (E1: 1).',
      'Confirmed by lee 2026-12-18: the Skill grants an extra turn (wiki), so a ready Ultimate can go before the Enhanced Basic ATK. Like every extra turn here it is not a real turn (no buff countdowns, no turn start/end effects).',
      'Confirmed by lee 2026-12-18: the Talent Break DMG triggers when the Enhanced Basic ATK Breaks the target and counts the Pocket Trickshot stack that Break just gave (checked at the end of the attack).',
      'Confirmed by lee 2026-12-18: any ally Breaking or defeating the dueled enemy gives Boothill the Pocket Trickshot.',
      'Confirmed by lee 2026-12-18: E6\'s extra Break DMG hits adjacent enemies whether or not they are Broken (each with its own capped Max Toughness).',
      'Confirmed by lee 2026-12-22: when the Enhanced Basic ATK Breaks and defeats its target, the Talent still fires: the target\'s own part is skipped (pure overkill), E6\'s 70% still hits the adjacent enemies.',
      'Confirmed by lee 2026-12-19: Talent Break DMG with 0 Pocket Trickshot stacks deals nothing.',
      'Confirmed by lee 2026-12-19: Default policy: Skill on the auto-battle target (one that is not Broken) when SP allows, Enhanced Basic ATK while in a Standoff, Ultimate on the dueled enemy whenever ready.',
    ],
  },
  baseStats: { hp: 1203.048, atk: 620.928, def: 436.59, spd: 107 },
  ultResource: { key: 'energy', label: 'Energy', cost: 115, max: 115 },

  abilities: {
    basic: {
      name: 'Skullcrush Spurs',
      text: "Deals Physical DMG equal to 100% of Boothill's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.3, 0.7], { toughness: 10 });
      },
    },
    enhancedBasic: {
      name: 'Fanning the Hammer',
      text:
        "Deals Physical DMG equal to 220% of Boothill's ATK to the enemy in the Standoff (6 hits). Cannot recover Skill Points. " +
        'Each Pocket Trickshot stack raises its Toughness reduction by 50%. If the target is Weakness Broken, also deals the Talent\'s Break DMG.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 30,
      sp: 0,
      toughness: { main: 20 },
      params: { dmg: basic(2.2) },
      canUse: (ctx) => !!standoffFoe(ctx.api, ctx.self),
      run(a) {
        const { api, self } = a;
        const target = standoffFoe(api, self) ?? a.target;
        const tough = 20 * (1 + a.param('talent', 'toughPerStack') * pocketTrickshot(self));
        const dmg = a.param('enhancedBasic', 'dmg');
        const adj = api.adjacent(target); // read now: a defeated target has no neighbours any more
        for (let i = 0; i < 6; i++) {
          if (!target.alive) break;
          a.hit(target, dmg / 6, { toughness: tough / 6 });
        }
        // Also when the hits Broke and defeated the target: E6 still reaches its neighbours (lee 2026-12-22).
        if (target.broken) talentBreak(a, target, adj);
      },
    },
    skill: {
      name: "Sizzlin' Tango",
      text:
        'Forces Boothill and one enemy into a Standoff for 2 turns (counts down at the start of his turns): his Basic ATK is Enhanced and he cannot use his Skill. ' +
        'The enemy is Taunted and takes 30% more DMG from Boothill; Boothill takes 15% more DMG from it. When the enemy is defeated or Weakness Broken, ' +
        'Boothill gains 1 Pocket Trickshot and the Standoff ends after the attack. No Energy; grants an extra turn (an Ultimate can go before it).',
      tags: [],
      target: 'singleEnemy',
      energy: 0,
      params: { vuln: skill(0.3), selfVuln: flat(0.15), turns: flat(2) },
      canUse: (ctx) => !standoffFoe(ctx.api, ctx.self),
      run(a) {
        const { api, self } = a;
        const foe = a.target.side !== self.side ? a.target : autoTargetEnemy(a);
        if (!foe) return;
        endStandoff(a);
        const e4 = a.eidolon >= 4 ? 0.12 : 0;
        const byBoothill = (q: StatQuery) => q.hit?.attacker.id === self.id;
        api.addBuff(foe, {
          id: STANDOFF_FOE, name: 'Standoff', kind: 'debuff', dispellable: false, flags: ['taunt'],
          modifiers: [{ stat: 'vulnerability', value: a.param('skill', 'vuln') + e4, when: { custom: byBoothill } }],
        }, { source: self });
        const fromFoe = (q: StatQuery) => q.hit?.attacker.id === foe.id;
        const notFoe = (q: StatQuery) => !!q.hit && q.hit.attacker.side !== self.side && q.hit.attacker.id !== foe.id;
        api.addBuff(self, {
          id: STANDOFF, name: 'Standoff', kind: 'neutral', dispellable: false, duration: a.param('skill', 'turns'), tick: 'holderTurnStart',
          modifiers: [
            { stat: 'vulnerability', value: Math.max(0, a.param('skill', 'selfVuln') - e4), when: { custom: fromFoe } },
            // A4 Above Snakes: -30% DMG taken from enemies outside the Standoff.
            ...(a.traces.a4 ? [{ stat: 'dmgReduction' as const, value: 0.3, when: { custom: notFoe } }] : []),
          ],
        }, { source: self });
        self.data[FOE_ID] = foe.id;
        // Technique: the first Skill of the fight implants the Ultimate's Physical Weakness.
        if (self.data[TECH_LEFT]) {
          self.data[TECH_LEFT] = false;
          implantPhysical(a, foe, a.param('technique', 'turns'));
        }
        // "The current turn does not end": an extra turn for the Enhanced Basic ATK. A ready Ultimate goes first.
        api.queueExtraTurn(self, { label: "Boothill Sizzlin' Tango", sameTurn: true });
      },
    },
    ult: {
      name: "Dust Devil's Sunset Rodeo",
      text: 'Applies Physical Weakness to one enemy for 2 turns, deals Physical DMG equal to 400% of Boothill\'s ATK to it and delays its action by 40%.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: {
        dmg: ult(4),
        delay: table([0.3, 0.31, 0.32, 0.33, 0.34, 0.35, 0.3625, 0.375, 0.3875, 0.4, 0.41, 0.42, 0.43, 0.44, 0.45]),
        turns: flat(2),
      },
      run(a) {
        const { api, self } = a;
        const target = standoffFoe(api, self) ?? a.target;
        implantPhysical(a, target, a.param('ult', 'turns'));
        for (const part of [0.2, 0.8]) {
          if (!target.alive) break;
          a.hit(target, a.param('ult', 'dmg') * part, { toughness: 30 * part });
        }
        if (target.alive) api.delayAction(target, a.param('ult', 'delay'), self);
      },
    },
    talent: {
      name: 'Five Peas in a Pod',
      text:
        'Each Pocket Trickshot stack (up to 3) raises the Enhanced Basic ATK\'s Toughness reduction by 50%. If the target is Weakness Broken while the Enhanced Basic ATK ' +
        'is used, deals Break DMG equal to 70%/120%/170% of Boothill\'s Physical Break DMG for 1/2/3 stacks. Max Toughness counted: 16 x the Basic ATK\'s Toughness reduction.',
      tags: [],
      target: 'none',
      params: { one: skill(0.7), two: skill(1.2), three: skill(1.7), toughPerStack: flat(0.5), stacks: flat(3), toughCap: flat(16) },
    },
    technique: {
      name: '3-9× Smile',
      text: 'The first Skill in the next battle applies the same Physical Weakness as the Ultimate to the target for 2 turns.',
      tags: [],
      target: 'none',
      params: { turns: flat(2) },
    },
  },

  traces: {
    minor: { breakEffect: 0.373, atkPct: 0.18, hpPct: 0.1 },
    a2: { name: 'Ghost Load', text: 'CRIT Rate +10% of Break Effect (up to 30%) and CRIT DMG +50% of Break Effect (up to 150%).' },
    a4: { name: 'Above Snakes', text: 'While in a Standoff, Boothill takes 30% less DMG from enemies that are not in the Standoff.' },
    a6: { name: 'Point Blank', text: 'When in a Standoff and gaining Pocket Trickshot, regenerates 10 Energy (also when already at max stacks).' },
  },

  eidolons: {
    1: { name: "Dusty Trail's Lone Star", text: 'When the battle starts, gains 1 Pocket Trickshot. Boothill\'s DMG ignores 16% of the target\'s DEF.' },
    2: {
      name: 'Milestonemonger',
      text: 'When in a Standoff and gaining Pocket Trickshot (also past the max), recovers 1 Skill Point and gains Break Effect +30% for 2 turns. Once per turn.',
    },
    3: { name: "Marble Orchard's Guard", text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: {
      name: 'Cold Cuts Chef',
      text: 'The enemy in the Standoff takes 12% more DMG from Boothill; the DMG Boothill takes from it is 12% lower.',
    },
    5: { name: 'Stump Speech', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: {
      name: "Crowbar Hotel's Raccoon",
      text: 'The Talent\'s Break DMG also deals 40% of its multiplier to the target again and 70% of its multiplier to adjacent enemies, as Break DMG.',
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    trackImplants(ctx, IMPLANT);
    if (ctx.eidolon >= 1) api.addAura(self, 'boothill.e1', (u) => u.id === self.id, [{ stat: 'defIgnore', value: 0.16 }]);
    if (ctx.traces.a2) {
      const ownBe = () => Math.max(0, api.getStat(self, 'breakEffect', undefined, { excludeConversion: true }));
      api.addAura(self, 'boothill.a2', (u) => u.id === self.id, [
        { stat: 'critRate', value: () => Math.min(0.3, 0.1 * ownBe()), conversion: true },
        { stat: 'critDmg', value: () => Math.min(1.5, 0.5 * ownBe()), conversion: true },
      ]);
    }

    ctx.on('battleStart', () => {
      self.data[TECH_LEFT] = ctx.techniqueUsed;
      if (ctx.eidolon >= 1) gainTrickshot(ctx, false);
    });

    // Standoff over by duration: the enemy loses it too.
    ctx.on('buffRemoved', ({ buff }) => {
      if (buff.def.id === STANDOFF && buff.holderId === self.id && self.data[FOE_ID]) endStandoff(ctx);
    });

    // The dueled enemy is Broken or defeated (by anyone): Pocket Trickshot. The Standoff stays until the whole attack is over, so one attack can Break
    // and defeat the enemy for 2 (3 with Fugue's second bar). A defeat only counts at the end of the attack, so the Talent does not count its stack yet
    // (lee 2026-12-25). Also while he is off the field (Phainon's Territory), confirmed by lee 2026-12-22.
    const e2Once = oncePerTurn(ctx, 'boothillE2');
    const atEnd = whenActionEnds(ctx);
    const inDuel = (enemy: UnitState) => enemy.id === self.data[FOE_ID] && self.buffs.some((b) => b.def.id === STANDOFF);
    const foeDown = (enemy: UnitState) => {
      gainTrickshot(ctx, true, e2Once);
      atEnd(() => { if (self.data[FOE_ID] === enemy.id) endStandoff(ctx); });
    };
    ctx.on('weaknessBreak', ({ target }) => { if (inDuel(target)) foeDown(target); });
    ctx.on('unitDefeated', ({ unit }) => { if (inDuel(unit)) atEnd(() => foeDown(unit)); });
  },

  policy: boothillPolicy,
};

/** +1 Pocket Trickshot (up to 3). In a Standoff also A6 Energy and E2 (once per turn). */
function gainTrickshot(ctx: KitContext, inStandoff: boolean, e2Once?: () => boolean): void {
  const { api, self } = ctx;
  api.addBuff(self, { id: TRICKSHOT, name: 'Pocket Trickshot', kind: 'neutral', dispellable: false, maxStacks: ctx.param('talent', 'stacks') }, { source: self });
  if (!inStandoff) return;
  if (ctx.traces.a6) api.gainEnergy(self, 10);
  if (ctx.eidolon >= 2 && e2Once?.()) {
    api.gainSP(1, self);
    api.addBuff(self, { id: E2_BE, name: 'Milestonemonger', kind: 'buff', duration: 2, modifiers: [{ stat: 'breakEffect', value: 0.3 }] }, { source: self });
  }
}

/**
 * Talent: Physical Break DMG on a Broken target, in 3 parts (20/20/60). E6: +40% on it, 70% on adjacent enemies.
 * If the target is already defeated its own parts are skipped (they would only be overkill), the adjacent ones are not.
 */
function talentBreak(ctx: KitContext, target: UnitState, adjacent: UnitState[]): void {
  const { api, self } = ctx;
  const n = pocketTrickshot(self);
  if (n <= 0) return;
  const mult = ctx.param('talent', n >= 3 ? 'three' : n === 2 ? 'two' : 'one');
  const cap = ctx.param('talent', 'toughCap') * 10;
  const hit = (t: UnitState, m: number, label: string) =>
    api.dealDamage({ source: self, target: t, label, slot: 'talent', tags: ['break'], element: 'physical', scaling: 'atk', multiplier: m, maxToughnessCap: cap });
  for (const part of [0.2, 0.2, 0.6]) {
    if (!target.alive) break;
    hit(target, mult * part, 'Boothill Five Peas in a Pod');
  }
  if (ctx.eidolon < 6) return;
  if (target.alive) hit(target, mult * 0.4, "Boothill Crowbar Hotel's Raccoon");
  for (const adj of adjacent) if (adj.alive) hit(adj, mult * 0.7, "Boothill Crowbar Hotel's Raccoon");
}
