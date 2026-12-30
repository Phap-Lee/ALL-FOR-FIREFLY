/**
 * The Dahlia — 5★ Nihility, Fire. Archetype: Super Break support. She and one teammate are "Dance Partners": their attacks on Broken
 * enemies deal Super Break DMG, and she answers the partner's attacks with a Follow-Up ATK. Her Zone raises everyone's Weakness
 * Break Efficiency and lets Super Break work on enemies that are not Broken yet. 3.8. No rework and no EX Eidolon (nanoka 4.7 live).
 *
 * Shows:
 *  - A rule that changes OTHER kits' effects: her Zone buff carries UNBROKEN_SUPER_BREAK_FLAG, and every Super Break source of the
 *    team asks `superBreakToughness` (helpers.ts) how much of a hit it may convert.
 *  - Fixed Toughness Reduction: `api.reduceToughness(..., { fixed: true })`.
 *  - One debuff that implants several Weaknesses and lowers DEF (`implantWeaknesses`), and reacting to any ally's implant
 *    (`onWeaknessAdded`).
 *  - A Follow-Up ATK whose every hit turns into Super Break right away, next to a Super Break once per attack.
 */
import { flat, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, DamageResult, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { UNBROKEN_SUPER_BREAK_FLAG, isDeparted } from '../../core/types';
import { attackedEnemies, attackerOf, combatStarter, convertsUnbroken, highestBreakEffect, pickRandom, superBreakToughness } from '../helpers';
import { autoTargetEnemy, oncePerTurn } from '../runtime';
import { implantWeaknesses, onWeaknessAdded, trackImplants } from '../weakness';

const NAME = 'The Dahlia';
/** Buff ids */
export const ZONE = 'thedahlia.zone';
export const WILT = 'thedahlia.wilt';
export const DANCE_PARTNER = 'thedahlia.dancePartner';
export const A2_BE = 'thedahlia.yetAnotherFuneral';
export const A6_SPD = 'thedahlia.outgrowTheOld';
export const E4_VULN = 'thedahlia.e4';
/** Timeline label */
export const FOLLOW_UP = "The Dahlia Who's Afraid of Constance?";
/** self.data keys */
const A2_THIS_TURN = 'dahliaA2Used';
const FOLLOW_UPS = 'dahliaFollowUps';

const isPartner = (u: UnitState): boolean => u.buffs.some((b) => b.def.id === DANCE_PARTNER);
/** The other Dance Partner. */
export function partnerOf(ctx: Pick<KitContext, 'api' | 'self'>): UnitState | undefined {
  return ctx.api.allies(ctx.self, { includeDeparted: true }).find((u) => u.id !== ctx.self.id && isPartner(u));
}

function makePartners(ctx: KitContext, partner: UnitState | undefined): void {
  const def: BuffDef = { id: DANCE_PARTNER, name: 'Dance Partner', kind: 'buff', dispellable: false };
  for (const u of [ctx.self, partner]) if (u && !isPartner(u)) ctx.api.addBuff(u, def, { source: ctx.self, field: true });
}

function deployZone(ctx: KitContext): void {
  const def: BuffDef = { id: ZONE, name: 'Lick... Enkindled Betrayal (Zone)', kind: 'buff', dispellable: false, tick: 'holderTurnStart', flags: [UNBROKEN_SUPER_BREAK_FLAG] };
  ctx.api.addBuff(ctx.self, def, { source: ctx.self, duration: ctx.param('skill', 'turns') });
}

/** Wilt: DEF down, and Weakness to the Types of both Dance Partners. */
function inflictWilt(ctx: KitContext, enemy: UnitState, turns: number): void {
  const types = [...new Set([ctx.self, partnerOf(ctx)].flatMap((u) => (u?.element ? [u.element] : [])))];
  implantWeaknesses(ctx, enemy, types, { id: WILT, name: 'Wilt', kind: 'debuff', duration: turns, modifiers: [{ stat: 'defReduction', value: ctx.param('ult', 'defDown') }] });
}

/** Super Break in the element of whoever attacks (`source`). */
function superBreak(ctx: KitContext, source: UnitState, target: UnitState, multiplier: number, toughness: number, label: string): void {
  if (!target.alive || toughness <= 0) return;
  ctx.api.dealDamage({ source, target, label: `${NAME} ${label}`, tags: ['superBreak'], element: source.element ?? 'fire', scaling: 'atk', multiplier, toughness });
}

function followUp(ctx: KitContext): void {
  const { api, self } = ctx;
  const used = Number(self.data[FOLLOW_UPS] ?? 0) + 1;
  self.data[FOLLOW_UPS] = used;
  // A4: with the 1st, 3rd, 5th ... Follow-up.
  if (ctx.traces.a4 && used % 2 === 1) api.gainSP(1, self);
  if (ctx.eidolon >= 4) {
    for (const e of api.enemies(self)) api.addBuff(e, { id: E4_VULN, name: 'Pity Its Heart Gnawed by Worms', kind: 'debuff', duration: 2, modifiers: [{ stat: 'vulnerability', value: 0.12 }] }, { source: self });
  }
  if (ctx.eidolon >= 6) for (const u of [self, partnerOf(ctx)]) if (u) api.advanceAction(u, 0.2, self);
  const hits = ctx.param('talent', 'hits') + (ctx.eidolon >= 4 ? 5 : 0);
  for (let i = 0; i < hits; i++) {
    const target = pickRandom(api, api.enemies(self));
    if (!target) break;
    const result = api.dealDamage({
      source: self, target, label: FOLLOW_UP, slot: 'talent', tags: ['followUp'], element: 'fire', scaling: 'atk', multiplier: ctx.param('talent', 'dmg'), toughness: 3,
    });
    api.gainEnergy(self, 2);
    superBreak(ctx, self, target, ctx.param('talent', 'hitSuperBreak'), superBreakToughness(api, result), 'Follow-Up Super Break');
  }
}

/** Skill when the Zone is gone, else Basic ATK. */
const dahliaPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const target = autoTargetEnemy(ctx);
    return ctx.api.sp > 0 && !ctx.api.getBuff(ctx.self, ZONE) ? { slot: 'skill', target } : { slot: 'basic', target };
  },
  wantsUlt: () => true,
};

export const theDahlia: CharacterKit = {
  id: 'thedahlia',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'never-forget-her-flame',
  path: 'nihility',
  element: 'fire',
  buffTarget: { uses: 'Dance Partner', auto: 'who starts the fight, else highest Break Effect' },
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.8',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1321',
      'https://static.nanoka.cc/hsr/4.7/en/character/1321.json',
      'https://honkai-star-rail.fandom.com/wiki/The_Dahlia',
      'https://www.prydwen.gg/star-rail/characters/the-dahlia',
      'https://www.icy-veins.com/honkai-star-rail/the-dahlia-profile',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka.',
      'Energy (nanoka sp_base, wiki): Basic 20, Skill 30, Ultimate 5, Follow-Up ATK 2 per hit (10, 20 at E4). Max Energy 130.',
      'Toughness: Basic 10, Skill 10 to each target, Ultimate 20 split evenly like its damage (wiki), Follow-Up ATK 3 per hit.',
      'Super Break uses the attacker\'s Type and Break Effect, like every other Super Break source.',
      'Confirmed by lee 2026-12-23: Dance Partner: your "Buff target" in the team planner stands for the teammate who triggers combat. Nothing picked: the teammate whose attack Technique starts the fight, else the highest Break Effect (higher ATK on a tie), read at the start of the battle.',
      'Confirmed by lee 2026-12-23: A Dance Partner who is off the field for a while (Moze, Phainon\'s Territory) stays the Dance Partner; no second one is chosen. One who is defeated is replaced at once by the teammate with the highest Break Effect.',
      'Confirmed by lee 2026-12-23: Auto-play: Skill only when the Zone has run out and there is a Skill Point, else Basic ATK. Ultimate as soon as it is ready. Skill and Basic ATK go to the fight\'s normal target.',
      'Confirmed by lee 2026-12-23: Zone, Toughness of enemies that are not Broken: the hit converts what it really takes off the bar (nothing without the Weakness), the hit that Breaks the enemy included. Toughness beyond an empty bar is lost.',
      'Confirmed by lee 2026-12-23: Zone: it works for every Super Break source of the team: her own, Trailblazer (Harmony), Fugue, Firefly A4, Rappa A4.',
      'Confirmed by lee 2026-12-23: Zone: the Skill deploys it before its damage, so that attack already profits. It stays in Phainon\'s Territory.',
      'Confirmed by lee 2026-12-23: Talent, 60% Super Break: once per attack for each enemy, for all its hits together. Attacks of the partner\'s memosprite do not count, and her own Follow-Up ATK does (on top of the 200% per hit).',
      'Confirmed by lee 2026-12-23: Talent, Follow-Up ATK: "once per turn" = once per turn of The Dahlia (reset at the start of her own turn). It answers every kind of attack of the partner (Basic ATK, Skill, Ultimate, Follow-Up ATK), not Additional DMG or DoTs.',
      'Confirmed by lee 2026-12-23: Talent, Follow-Up ATK: every hit goes to a random enemy, the first one included.',
      'Confirmed by lee 2026-12-23: Energy of the Follow-Up ATK is boosted by Energy Regeneration Rate.',
      'Confirmed by lee 2026-12-23: Ultimate: Wilt lands before the damage and always lands (no chance roll). It gives the Types of the two Dance Partners at that moment.',
      'Confirmed by lee 2026-12-23: A2: Break Effect follows hers live (without Break Effect that is itself converted). It reaches characters, not memosprites. The 1 / 3 turns are counted on each ally\'s own turns; a new trigger replaces the old one.',
      'Confirmed by lee 2026-12-23: A2: "not repeatedly within one turn" = once in the turn of whichever unit is acting. Heals from her own light cone or relics do not trigger it.',
      'Confirmed by lee 2026-12-23: A4: the 1st, 3rd, 5th ... Follow-Up ATK recovers the Skill Point.',
      'Confirmed by lee 2026-12-23: A6, SPD: for the ally who adds the Weakness, whatever its Type, also when the enemy already had it. Phainon\'s Territory is a field effect and does not count. The Dahlia gets it herself with Wilt.',
      'Confirmed by lee 2026-12-23: A6, after the attack: every enemy that got a Weakness in that attack takes the 20 Toughness, from the Fire character who attacked. The 10% Max Energy go to that same character, once per attack, fixed, never above 50% of their maximum.',
      'Confirmed by lee 2026-12-23: Fixed Toughness Reduction (A6, E1) is not part of the attack: it can Break an enemy but turns into no Super Break. Neither Weakness Break Efficiency nor the enemy\'s Weaknesses matter.',
      'Confirmed by lee 2026-12-23: E1: the 60% go to attacks of all ally characters, Dance Partners get 100% (60% + 40%).',
      'Confirmed by lee 2026-12-23: E1: the 25% are of the attacker\'s Type and do not need that Weakness. An enemy that is Broken at that moment does not use up its one time. 10 and 300 are in the same Toughness points as everywhere in the sim.',
      'Confirmed by lee 2026-12-23: E2: enemies already there at the start of the battle count as entering the field.',
      'Confirmed by lee 2026-12-23: E4: the DMG taken debuff lands before the hits. E6: the 20% advance comes at the start of the Follow-Up ATK.',
      'Confirmed by lee 2026-12-23: Technique: the attack that starts the fight takes 20 Toughness (Rappa 30) with that character\'s Weakness Break Efficiency. Because the Zone is already up, what it takes converts on enemies that are not Broken: 60% from the Technique, the Talent\'s share for a Dance Partner (E1: for anyone) and Fugue\'s Talent. Without an attack Technique in the team there is only the Zone.',
      'Confirmed by lee 2026-12-23: Basic ATK, Skill and Ultimate are one hit per enemy (no hit split listed).',
      'Confirmed by lee 2026-12-23: The attack that starts the fight never triggers the Follow-Up ATK and never uses E1\'s 25%, and it converts only what it really took off the bar. Known differences to the live game, kept on purpose: Firefly\'s Technique does use E1\'s 25% there, and a breaking hit on an enemy with a very small bar converts its full Toughness.',
      'Confirmed by lee 2026-12-30: A6 with Firefly • Afterflare (5.0 beta): her Contra-Toughness only gives the SPD. The 20 Toughness Reduction and the 10% Max Energy need an attack, and Finality Chorus starts without one. It is no real Weakness, so nothing else that asks for an added Weakness reacts to it.',
    ],
    guesses: [],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1086.624, atk: 679.14, def: 606.375, spd: 96 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },

  abilities: {
    basic: {
      name: 'Fiddle... Fissured Memory',
      text: "Deals Fire DMG equal to 100% of The Dahlia's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: table([0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4]) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    skill: {
      name: 'Lick... Enkindled Betrayal',
      text:
        "Deploys a Zone for 3 turns, counted at the start of her turns, then deals Fire DMG equal to 160% of The Dahlia's ATK to one designated enemy and adjacent targets. While the Zone lasts, all allies' Weakness Break Efficiency +50%, and " +
        'Toughness taken from enemies that are not Weakness Broken can also be converted into Super Break DMG.',
      tags: ['skill'],
      target: 'blast',
      energy: 30,
      toughness: { main: 10, adjacent: 10 },
      params: {
        dmg: table([0.8, 0.88, 0.96, 1.04, 1.12, 1.2, 1.3, 1.4, 1.5, 1.6, 1.68, 1.76, 1.84, 1.92, 2]),
        turns: flat(3),
        efficiency: flat(0.5),
      },
      run(a) {
        deployZone(a);
        const adjacent = a.api.adjacent(a.target);
        for (const t of [a.target, ...adjacent]) if (t.alive) a.hit(t, a.param('skill', 'dmg'), { toughness: 10 });
      },
    },
    ult: {
      name: 'Wallow... Entombed Ash',
      text:
        "Inflicts \"Wilt\" on all enemies for 4 turns: DEF -18% and Weakness to the Types of all Dance Partners. Then deals Fire DMG equal to 300% of The Dahlia's ATK, split evenly across all enemies.",
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: {
        dmg: table([1.8, 1.92, 2.04, 2.16, 2.28, 2.4, 2.55, 2.7, 2.85, 3, 3.12, 3.24, 3.36, 3.48, 3.6]),
        turns: flat(4),
        defDown: table([0.08, 0.09, 0.1, 0.11, 0.12, 0.13, 0.1425, 0.155, 0.1675, 0.18, 0.19, 0.2, 0.21, 0.22, 0.23]),
      },
      run(a) {
        const foes = a.api.enemies(a.self);
        for (const t of foes) inflictWilt(a, t, a.param('ult', 'turns'));
        for (const t of foes) a.hit(t, a.param('ult', 'dmg') / foes.length, { toughness: 20 / foes.length });
      },
    },
    talent: {
      name: "Who's Afraid of Constance?",
      text:
        'When entering combat, regenerates 35 Energy and becomes "Dance Partners" with the teammate who triggered combat (or the one with the highest Break Effect). After a Dance Partner attacks a Weakness Broken enemy, the Toughness of that ' +
        "attack is converted into 1 instance of 60% Super Break DMG. After the other Dance Partner attacks, The Dahlia launches a Follow-Up ATK: 5 hits of 30% of her ATK on random enemies, each converting its Toughness into 200% Super Break DMG " +
        'on Weakness Broken enemies. Once per turn.',
      tags: ['followUp'],
      target: 'none',
      toughness: { main: 3 },
      params: {
        dmg: table([0.15, 0.165, 0.18, 0.195, 0.21, 0.225, 0.24375, 0.2625, 0.28125, 0.3, 0.315, 0.33, 0.345, 0.36, 0.375]),
        hits: flat(5),
        hitSuperBreak: table([1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.625, 1.75, 1.875, 2, 2.1, 2.2, 2.3, 2.4, 2.5]),
        superBreak: table([0.3, 0.33, 0.36, 0.39, 0.42, 0.45, 0.4875, 0.525, 0.5625, 0.6, 0.63, 0.66, 0.69, 0.72, 0.75]),
        energy: flat(35),
      },
    },
    technique: {
      name: 'The Heart Makes the Finest Tomb',
      text: "At the start of the next battle, deploys the Skill's Zone, and the Toughness taken by the attack that starts the fight is converted into 1 instance of 60% Super Break DMG.",
      tags: [],
      target: 'none',
      params: { superBreak: flat(0.6) },
    },
  },

  traces: {
    minor: { breakEffect: 0.373, effectRes: 0.18, spdFlat: 5 },
    a2: {
      name: 'Yet Another Funeral',
      text: "When entering combat, other characters' Break Effect +24% of The Dahlia's Break Effect + 50% for 1 turn. When a teammate heals or shields her, it triggers again for 3 turns (not repeatedly within one turn).",
    },
    a4: { name: 'Lament, Lost Soul', text: 'Using the Follow-Up ATK recovers 1 Skill Point, once for every 2 uses.' },
    a6: {
      name: 'Outgrow the Old, Espouse the New',
      text:
        'When an ally adds a Weakness to an enemy, their SPD +30% for 2 turns. If a Fire character added a Weakness during an attack, after it each of those enemies takes a fixed 20 Fire Toughness Reduction, and the character regenerates 10% of Max Energy (up to 50% of Max Energy).',
    },
  },

  eidolons: {
    1: {
      name: 'When a Bud Readies to Bloom',
      text:
        "The Talent's 60% Super Break DMG applies to all ally characters, and is 40% higher for Dance Partners. After a Dance Partner attacks, the enemies hit take a fixed Toughness Reduction of 25% of their Max Toughness (10 to 300), once per enemy; resets when the enemy takes a killing blow.",
    },
    2: { name: 'Fresh, Ethereal, and Beloved', text: 'While The Dahlia is on the field, all enemies\' All-Type RES -20%. Enemies that enter the field get "Wilt" for 3 turns.' },
    3: { name: 'Pity Its Petals Thin as Mist', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Pity Its Heart Gnawed by Worms', text: 'The Follow-Up ATK hits 5 more times. Using it makes all enemies take 12% more DMG for 2 turns.' },
    5: { name: 'Fallen, Decayed, and Despised', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'And Yet, Always, Deathly Beautiful', text: "Dance Partners' Break Effect +150%. The Follow-Up ATK advances the action of all Dance Partners by 20%." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const ally = (u: UnitState) => u.side === self.side;
    trackImplants(ctx, WILT);

    // "Whenever there is no other Dance Partner on the field": a partner who only left the field for a while (Moze) keeps the buff and
    // stays, so this finds somebody new only after a defeat.
    const replacePartner = () => {
      if (!self.alive || partnerOf(ctx)) return;
      makePartners(ctx, highestBreakEffect(api, api.allies(self).filter((u) => u.kind === 'character' && u.id !== self.id)));
    };
    // At the moment of the defeat, so an Ultimate right after it already gives the new partner's Type (lee 2026-12-23) ...
    ctx.on('unitDefeated', ({ unit }) => {
      if (ally(unit)) replacePartner();
    });
    ctx.on('turnStart', () => {
      self.data[A2_THIS_TURN] = false;
      replacePartner(); // ... or later, if nobody else was on the field at that moment.
    });

    // Zone.
    api.addAura(self, `${ZONE}.efficiency`, (u) => ally(u) && !!api.getBuff(self, ZONE), [{ stat: 'breakEfficiency', value: ctx.param('skill', 'efficiency') }]);

    // Talent (and E1): Super Break once per attack and enemy.
    const talentMultiplier = (u: UnitState) => (isPartner(u) || ctx.eidolon >= 1 ? ctx.param('talent', 'superBreak') : 0) + (isPartner(u) && ctx.eidolon >= 1 ? 0.4 : 0);
    const converts = new WeakMap<DamageResult, number>();
    ctx.on('afterHit', ({ result }) => {
      const { source, target, tags, reduceToughness } = result.request;
      if (!ally(source) || ally(target) || tags.some((t) => t === 'dot' || t === 'superBreak' || t === 'technique' || (t === 'break' && !reduceToughness))) return;
      const toughness = superBreakToughness(api, result);
      if (toughness > 0) converts.set(result, toughness);
    });
    // "Once per turn" = once per turn of The Dahlia (lee 2026-12-23, his rule for this wording).
    const followUpReady = oncePerTurn(ctx, 'dahlia.followUp');
    /** Enemies that already took E1's fixed Toughness Reduction. */
    const pruned = new Set<string>();
    ctx.on('unitDefeated', ({ unit }) => pruned.delete(unit.id));
    ctx.on('afterAttack', ({ unit, hits }) => {
      const attacker = attackerOf(unit, hits);
      if (!ally(attacker) || attacker.kind !== 'character' || !self.alive) return;
      const partner = isPartner(attacker);
      const multiplier = talentMultiplier(attacker);
      if (multiplier > 0) {
        const totals = new Map<UnitState, number>();
        for (const h of hits) if (h.request.source.id === attacker.id && converts.has(h)) totals.set(h.request.target, (totals.get(h.request.target) ?? 0) + converts.get(h)!);
        for (const [target, toughness] of totals) superBreak(ctx, attacker, target, multiplier, toughness, 'Talent Super Break');
      }
      if (!partner) return;
      const struck = attackedEnemies(attacker, hits);
      if (ctx.eidolon >= 1) {
        for (const e of struck) {
          if (!e.alive || e.broken || pruned.has(e.id) ) continue;
          pruned.add(e.id);
          api.reduceToughness(attacker, e, Math.min(300, Math.max(10, 0.25 * e.maxToughness)), { fixed: true });
        }
      }
      // The other Dance Partner's attack: her Follow-Up ATK, once per turn.
      if (attacker.id === self.id || struck.length === 0 || isDeparted(self) || !followUpReady()) return;
      api.queueFollowUp(self, { label: FOLLOW_UP, tags: ['followUp'], slot: 'talent', run: () => followUp(ctx) });
    });

    // A2: Break Effect for the others.
    if (ctx.traces.a2) {
      const funeral = (turns: number) => {
        const def: BuffDef = {
          id: A2_BE, name: 'Yet Another Funeral', kind: 'buff',
          modifiers: [{ stat: 'breakEffect', conversion: true, value: () => 0.5 + 0.24 * api.getStat(self, 'breakEffect', undefined, { excludeConversion: true }) }],
        };
        for (const u of api.allies(self)) if (u.kind === 'character' && u.id !== self.id) api.addBuff(u, def, { source: self, duration: turns });
      };
      const again = (from: UnitState | undefined) => {
        if (!from || from.id === self.id || !ally(from) || self.data[A2_THIS_TURN]) return;
        self.data[A2_THIS_TURN] = true;
        funeral(3);
      };
      ctx.on('waveStart', ({ wave }) => {
        // Unless a teammate's Technique already healed or shielded her: then the 3-turn version is running.
        if (wave === 1 && !api.allies(self).some((u) => api.getBuff(u, A2_BE))) funeral(1);
      });
      ctx.on('healed', ({ source, target }) => {
        if (target.id === self.id) again(source);
      });
      ctx.on('buffApplied', ({ buff }) => {
        if (buff.holderId === self.id && buff.def.flags?.includes('shield')) again(api.unit(buff.sourceId));
      });
    }

    // A6: SPD for whoever adds a Weakness; Toughness and Energy after a Fire character's attack that added one.
    if (ctx.traces.a6) {
      const implanted = new Map<string, Set<UnitState>>();
      ctx.on('beforeAction', ({ unit }) => implanted.set(unit.id, new Set()));
      ctx.on('afterAction', ({ unit }) => implanted.delete(unit.id));
      const speedUp = (by: UnitState) =>
        api.addBuff(by, { id: A6_SPD, name: 'Outgrow the Old, Espouse the New', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: 0.3 }] }, { source: self });
      onWeaknessAdded(ctx, (by, enemy) => {
        speedUp(by);
        implanted.get(by.id)?.add(enemy);
      });
      // 5.0 beta: Contra-Toughness that counts as a Weakness. No attack applied it, so only the SPD, no Toughness Reduction and no Energy.
      ctx.on('contraToughnessApplied', ({ by, layer }) => {
        if (ally(by) && layer.countsAsWeakness) speedUp(by);
      });
      ctx.on('afterAttack', ({ unit }) => {
        const enemies = implanted.get(unit.id);
        if (!enemies || enemies.size === 0 || unit.kind !== 'character' || unit.element !== 'fire') return;
        for (const e of enemies) api.reduceToughness(unit, e, 20, { fixed: true, element: 'fire' });
        enemies.clear();
        const max = api.maxEnergy(unit);
        const energy = Math.min(0.1 * max, 0.5 * max - unit.energy);
        if (energy > 0) api.gainEnergy(unit, energy, { fixed: true });
      });
    }

    if (ctx.eidolon >= 2) {
      api.addAura(self, 'thedahlia.e2', (u) => !ally(u) && !isDeparted(self), [{ stat: 'resReduction', value: 0.2 }]);
      ctx.on('unitSpawned', ({ unit }) => {
        if (!ally(unit)) inflictWilt(ctx, unit, 3);
      });
    }
    if (ctx.eidolon >= 6) api.addAura(self, 'thedahlia.e6', (u) => ally(u) && isPartner(u), [{ stat: 'breakEffect', value: 1.5 }]);

    ctx.on('battleStart', () => {
      makePartners(ctx, combatStarter(ctx, self.data.skillTargetId as string | undefined));
      api.gainEnergy(self, ctx.param('talent', 'energy'));
      if (ctx.techniqueUsed) deployZone(ctx);
      if (ctx.eidolon >= 2) for (const e of api.enemies(self)) inflictWilt(ctx, e, 3);
    });
    // The attack that starts the fight: 60% from the Technique, and the Talent's share if it was a Dance Partner (or anyone, E1).
    ctx.on('openingAttack', ({ unit, hits }) => {
      if (!ally(unit) || !convertsUnbroken(api, unit)) return;
      for (const { target, toughness } of hits) {
        if (ctx.techniqueUsed) superBreak(ctx, unit, target, ctx.param('technique', 'superBreak'), toughness, 'Technique Super Break');
        const multiplier = talentMultiplier(unit);
        if (multiplier > 0) superBreak(ctx, unit, target, multiplier, toughness, 'Talent Super Break');
      }
    });
  },

  policy: dahliaPolicy,
};
