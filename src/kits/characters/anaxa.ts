/**
 * Anaxa — 5★ Erudition, Wind. Archetype: Weakness-implant DPS. Every hit he lands gives the enemy a random new
 * Weakness; an enemy with 5 or more Weakness Types gets "Qualitative Disclosure", which makes his Basic ATK or
 * Skill on it trigger one more free Skill (an extra turn). His Ultimate gives every enemy all seven Weaknesses
 * ("Sublimation"). 3.2. No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).
 *
 * Shows:
 *  - Weakness implants with the shared helpers in weakness.ts: one debuff per element (each with its own 3-turn
 *    duration) and one debuff that gives all seven at once (`implantWeaknesses`, added for Sublimation).
 *  - A state kept in sync with the enemy's Weakness count (Qualitative Disclosure, re-checked whenever a buff
 *    on an enemy changes).
 *  - A free extra Skill earned when his Basic ATK or Skill ENDS with the main target in Qualitative Disclosure
 *    (lee 2026-12-21), queued as an extra turn at the front of the queue.
 *  - `finalDmgBoost` (E6 "130% of the original DMG", on every kind of damage he deals, Break DMG included).
 *  - "For each attackable enemy on the field, DMG +20%" passed as a per-hit modifier.
 */
import { flat, table } from '../../core/scaling';
import { ELEMENTS } from '../../core/types';
import type { BuffDef, CharacterKit, Element, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { pickRandom } from '../helpers';
import { odeScale, onOde } from '../odes';
import { autoTargetEnemy } from '../runtime';
import { implantWeakness, implantWeaknesses, trackImplants, weaknessCount } from '../weakness';

const NAME = 'Anaxa';
export const DISCLOSURE = 'anaxa.qualitativeDisclosure';
export const SUBLIMATION = 'anaxa.sublimation';
export const E1_DEF = 'anaxa.e1';
export const E4_ATK = 'anaxa.e4';
/** Ode to Reason (Cyrene, 3.7): the 3 more Skill hits, and True Knowledge (team buff, held by Anaxa). */
export const REASON = 'anaxa.odeToReason';
export const TRUE_KNOWLEDGE = 'anaxa.trueKnowledge';
export const implantId = (el: Element) => `anaxa.weakness.${el}`;
/** self.data keys. */
const EXTRA_QUEUE = 'anaxaExtraQueue';
const EXTRA_NOW = 'anaxaExtraNow';
/** The main target of the Basic ATK / Skill running now, and whether it has been in Qualitative Disclosure. */
const MAIN_TARGET = 'anaxaMainTarget';
const MAIN_DISCLOSED = 'anaxaMainDisclosed';
const E1_DONE = 'anaxaE1Done';
const KNOWLEDGE_NEXT = 'anaxaKnowledgeNext';
/** Free extra Skills earned while Ode to Reason was active: they keep its +3 hits (lee 2026-12-23). */
const REASON_EXTRAS = 'anaxaReasonExtras';
const REASON_NOW = 'anaxaReasonNow';

const ELEMENT_NAMES: Record<Element, string> = {
  physical: 'Physical', fire: 'Fire', ice: 'Ice', lightning: 'Lightning', wind: 'Wind', quantum: 'Quantum', imaginary: 'Imaginary',
};

export const hasDisclosure = (u: UnitState, anaxa: UnitState): boolean => u.buffs.some((b) => b.def.id === DISCLOSURE && b.sourceId === anaxa.id);
const extraNow = (u: UnitState): string | undefined => u.data[EXTRA_NOW] as string | undefined;
/** Enemy aimed at by the free extra Skill: the one it was earned on, else a random enemy (Talent text). */
function extraTarget(ctx: KitContext): UnitState | undefined {
  const id = extraNow(ctx.self);
  const u = id ? ctx.api.unit(id) : undefined;
  return u && u.alive ? u : pickRandom(ctx.api, ctx.api.enemies(ctx.self));
}

/** Talent: 1 Weakness of a random Type, Types the enemy does not have first, for 3 turns. */
function implantRandom(ctx: KitContext, target: UnitState): void {
  if (!target.alive || target.side === ctx.self.side) return;
  const missing = ELEMENTS.filter((el) => !target.weaknesses.includes(el));
  const el = pickRandom(ctx.api, missing.length > 0 ? missing : ELEMENTS);
  if (!el) return;
  implantElement(ctx, target, el);
}
function implantElement(ctx: KitContext, target: UnitState, el: Element): void {
  const def: BuffDef = { id: implantId(el), name: `${ELEMENT_NAMES[el]} Weakness (Anaxa)`, kind: 'debuff', duration: ctx.param('talent', 'turns') };
  implantWeakness(ctx, target, el, def);
}

/** "While Anaxa is on the field, enemies with at least 5 different Weakness Types are in Qualitative Disclosure." */
function refreshDisclosure(ctx: KitContext, enemy: UnitState): void {
  const { api, self } = ctx;
  if (!enemy.alive || enemy.side === self.side) return;
  const want = self.alive && weaknessCount(enemy) >= ctx.param('talent', 'types');
  const has = hasDisclosure(enemy, self);
  if (want && !has) api.addBuff(enemy, { id: DISCLOSURE, name: 'Qualitative Disclosure', kind: 'debuff', dispellable: false }, { source: self });
  else if (!want && has) api.removeBuff(enemy, DISCLOSURE);
}

/**
 * The free extra Skill when he is not already in one, Skill with Skill Points, else Basic ATK. Single-target
 * choices go to an enemy in Qualitative Disclosure first (to earn the extra Skill), else auto-battle's pick.
 */
const anaxaPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (extraNow(ctx.self)) return { slot: 'skill', target: extraTarget(ctx) };
    const disclosed = ctx.api.enemies(ctx.self).find((e) => hasDisclosure(e, ctx.self));
    const target = disclosed ?? autoTargetEnemy(ctx);
    if (ctx.api.sp > 0) return { slot: 'skill', target };
    return { slot: 'basic', target };
  },
  wantsUlt: () => true,
};

export const anaxa: CharacterKit = {
  id: 'anaxa',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'life-should-be-cast-to-flames',
  path: 'erudition',
  element: 'wind',
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.2',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1405',
      'https://static.nanoka.cc/hsr/4.7/en/character/1405.json',
      'https://honkai-star-rail.fandom.com/wiki/Tetrad_Wisdom_Reigns_Thrice',
      'https://honkai-star-rail.fandom.com/wiki/Fractal,_Exiles_Fallacy',
      'https://honkai-star-rail.fandom.com/wiki/Sprouting_Life_Sculpts_Earth',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 live and the 4.7.55 beta have the same numbers. Wiki Change History: no kit changes since 3.2.',
      'The additional Skill is an automatic extra turn right after the Basic ATK or Skill (lee 2026-12-21: checked when that attack ends); an Ultimate cannot go between them, and Ultimates cast during it wait behind it.',
      'Toughness (nanoka, wiki): Basic 10; Skill 10 on the first hit, 5 on each bounce; Ultimate 20 to all.',
      'Energy (nanoka, wiki): Basic 20 (+10 with Roaming Signifier), Skill 30, Ultimate 5. Max Energy 140. Skill costs 1 Skill Point.',
      'Qualitative Disclosure is an unremovable debuff (wiki). Every hit = one Weakness: the Skill gives up to 5, the Ultimate 1 per enemy.',
      'Confirmed by lee 2026-12-21: Policy: Skill whenever there is a Skill Point (else Basic ATK), aimed at an enemy in Qualitative Disclosure if there is one, else auto-battle\'s target. Ultimate as soon as it is ready.',
      'Confirmed by lee 2026-12-21: The extra Skill is checked when his Basic ATK or Skill FINISHES: if the main target is in Qualitative Disclosure by then (also from Weaknesses that attack implanted), he gets it, at the front of the queue (a random enemy if the target died).',
      'Confirmed by lee 2026-12-21: The extra Skill gives the normal 30 Energy, costs no Skill Point and counts as a Skill for everything (E1, E4, light cones), but cannot earn another extra Skill.',
      'Confirmed by lee 2026-12-21: Each Talent Weakness is its own debuff with its own 3-turn countdown (enemy\'s turns); re-implanting a Type refreshes it; with all 7 present a random one is refreshed. Implanted Weaknesses keep the enemy\'s normal RES.',
      'Confirmed by lee 2026-12-21: Only his Basic ATK, Skill and Ultimate hits implant Weaknesses (plus E2 when an enemy enters).',
      'Confirmed by lee 2026-12-21: Sublimation is one debuff giving all 7 Weaknesses until the enemy\'s turn starts. Enemies with any Control RES keep their turn (here: Elite and Boss); others lose it.',
      'Confirmed by lee 2026-12-21: Sublimation and the Talent / Technique Weaknesses count as "implanted by the wearer" for Life Should Be Cast to Flames (his Ultimate applies Sublimation before its damage).',
      'Confirmed by lee 2026-12-21: Roaming Signifier (A2) Energy is boosted by Energy Regeneration Rate; the 30 Energy checks Qualitative Disclosure at the start of his real turns only.',
      'Confirmed by lee 2026-12-21: Imperative Hiatus (A4) counts Erudition characters at battle start (Anaxa included): exactly 1 = his CRIT DMG +140%; 2 or more = all allies (memosprites too) +50% DMG. E6: both.',
      'Confirmed by lee 2026-12-21: Qualitative Shift (A6) reads the target\'s Weakness count as each hit lands (the Talent implants after the hit, so the next hit sees the new one).',
      'Confirmed by lee 2026-12-21: E1: +1 Skill Point once per battle after his first Skill (the extra Skill counts); DEF -16% for 2 turns on every enemy any of his Skills hits, no chance roll.',
      'Confirmed by lee 2026-12-21: E2: every enemy at the start and every later arrival gets 1 Talent Weakness and -20% All-Type RES for the whole fight (not a debuff).',
      'Confirmed by lee 2026-12-21: E4: the +30% ATK stack lands as the Skill starts (Skill 1 has 1 stack, the chained extra Skill 2).',
      'Confirmed by lee 2026-12-21: E6: x1.3 on ALL his damage (finalDmgBoost stat), Break DMG, Super Break and Break DoTs included.',
      'Confirmed by lee 2026-12-21: Technique on: every enemy starts with a Wind Weakness from Anaxa for 3 turns (the "attacker" is taken to be Anaxa).',
      'Ode to Reason (3.7) works only with Cyrene in the team. Its text is in her Memosprite Skill, its rules are in the notes of cyrene.ts.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 970.2, atk: 756.756, def: 557.865, spd: 97 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },

  abilities: {
    basic: {
      name: 'Pain, Brews Truth',
      text: "Deals Wind DMG equal to 100% of Anaxa's ATK to one designated enemy.",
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
      name: 'Fractal, Exiles Fallacy',
      text:
        "Deals Wind DMG equal to 70% of Anaxa's ATK to one designated enemy, then 4 more instances of 70% to random enemies, preferring enemies not yet hit by this Skill. " +
        'For each attackable enemy on the field, this Skill deals 20% more DMG.',
      tags: ['skill'],
      target: 'singleEnemy',
      // Paid in run(): the extra Skill from the Talent is free.
      sp: 0,
      energy: 30,
      toughness: { main: 10 },
      params: {
        dmg: table([0.35, 0.385, 0.42, 0.455, 0.49, 0.525, 0.56875, 0.6125, 0.65625, 0.7, 0.735, 0.77, 0.805, 0.84, 0.875]),
        bounces: flat(4),
        perEnemy: flat(0.2),
      },
      canUse: (ctx) => !!extraNow(ctx.self) || ctx.api.sp > 0,
      run(a) {
        const { api, self } = a;
        if (!extraNow(self)) api.gainSP(-1, self);
        const foes = api.enemies(self);
        const mods: StatModifier[] = [{ stat: 'dmgBoost', value: a.param('skill', 'perEnemy') * foes.length }];
        const mult = a.param('skill', 'dmg');
        const hitOnce = new Set<UnitState>();
        if (a.target.alive && a.target.side !== self.side) {
          a.hit(a.target, mult, { toughness: 10, extraModifiers: mods });
          hitOnce.add(a.target);
        }
        for (let i = 0; i < a.param('skill', 'bounces') + (api.getBuff(self, REASON) || (extraNow(self) && self.data[REASON_NOW]) ? 3 : 0); i++) {
          const alive = api.enemies(self);
          const fresh = alive.filter((e) => !hitOnce.has(e));
          const t = pickRandom(api, fresh.length > 0 ? fresh : alive);
          if (!t) break;
          a.hit(t, mult, { toughness: 5, extraModifiers: mods });
          hitOnce.add(t);
        }
      },
    },
    ult: {
      name: 'Sprouting Life Sculpts Earth',
      text:
        'Inflicts "Sublimation" on all enemies, then deals Wind DMG equal to 160% of Anaxa\'s ATK to all enemies. Sublimation gives Physical, Fire, Ice, Lightning, Wind, Quantum and ' +
        'Imaginary Weaknesses until the start of the target\'s turn; targets without Control RES cannot act.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: table([0.8, 0.88, 0.96, 1.04, 1.12, 1.2, 1.3, 1.4, 1.5, 1.6, 1.68, 1.76, 1.84, 1.92, 2]) },
      run(a) {
        const { api, self } = a;
        for (const e of api.enemies(self)) {
          const controlRes = e.rank === 'elite' || e.rank === 'boss';
          const def: BuffDef = controlRes
            ? { id: SUBLIMATION, name: 'Sublimation', kind: 'debuff', duration: 1, tick: 'holderTurnStart' }
            : { id: SUBLIMATION, name: 'Sublimation', kind: 'debuff', duration: 1, flags: ['skipTurn', 'cc'] };
          implantWeaknesses(a, e, ELEMENTS, def);
        }
        for (const e of api.enemies(self)) a.hit(e, a.param('ult', 'dmg'), { toughness: 20 });
      },
    },
    talent: {
      name: 'Tetrad Wisdom Reigns Thrice',
      text:
        'Each hit Anaxa lands gives the target 1 Weakness of a random Type for 3 turns, Types it does not have first. Enemies with 5 or more Weakness Types are in "Qualitative Disclosure": ' +
        'Anaxa deals 30% more DMG to them, and after his Basic ATK or Skill on them he uses 1 more Skill on the target (no Skill Point; it cannot trigger this again; a random enemy if the target is gone).',
      tags: [],
      target: 'none',
      params: {
        dmg: table([0.18, 0.192, 0.204, 0.216, 0.228, 0.24, 0.255, 0.27, 0.285, 0.3, 0.312, 0.324, 0.336, 0.348, 0.36]),
        turns: flat(3),
        types: flat(5),
      },
    },
    technique: {
      name: 'Prism of the Pupil',
      text: 'After entering battle, Anaxa applies 1 Weakness of the attacker\'s Type to every enemy for 3 turns.',
      tags: ['technique'],
      target: 'none',
      params: { turns: flat(3) },
    },
  },

  traces: {
    minor: { windDmgBoost: 0.224, critRate: 0.12, hpPct: 0.1 },
    a2: { name: 'Roaming Signifier', text: 'Basic ATK regenerates 10 more Energy. At the start of his turn, if no enemy is in Qualitative Disclosure, regenerates 30 Energy.' },
    a4: {
      name: 'Imperative Hiatus',
      text: "With 1 Erudition character in the team, Anaxa's CRIT DMG +140%. With 2 or more, all allies' DMG dealt +50%.",
    },
    a6: { name: 'Qualitative Shift', text: 'For each Weakness Type the target has (max 7), his DMG ignores 4% of its DEF.' },
  },

  eidolons: {
    1: { name: 'Magician, Isolated by Stars', text: 'After his first Skill, recovers 1 Skill Point. Skill hits lower the target\'s DEF by 16% for 2 turns.' },
    2: { name: 'Soul, True to History', text: 'When an enemy enters the battlefield, it gets 1 Talent Weakness and -20% All-Type RES.' },
    3: { name: 'Pupil, Etched into Cosmos', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Blaze, Plunged to Canyon', text: 'When using Skill, ATK +30% for 2 turns, stacking up to 2 times.' },
    5: { name: 'Embryo, Set Beyond Vortex', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'Everything Is in Everything', text: 'Anaxa deals 130% of the original DMG. Both Imperative Hiatus effects apply, whatever the team.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    for (const el of ELEMENTS) trackImplants(ctx, implantId(el));
    trackImplants(ctx, SUBLIMATION);
    const isEnemy = (u: UnitState | undefined): u is UnitState => !!u && u.side !== self.side;

    // Talent: every hit of his Basic ATK / Skill / Ultimate implants a Weakness.
    ctx.on('afterHit', ({ result }) => {
      const req = result.request;
      if (req.source.id !== self.id || !isEnemy(req.target)) return;
      if (!req.tags.some((t) => t === 'basic' || t === 'skill' || t === 'ult')) return;
      if (req.tags.some((t) => t === 'break' || t === 'superBreak' || t === 'dot' || t === 'additional')) return;
      implantRandom(ctx, req.target);
      // The extra Skill is checked when the attack ends: remember that the main target reached Disclosure.
      if (req.target.id === self.data[MAIN_TARGET] && hasDisclosure(req.target, self)) self.data[MAIN_DISCLOSED] = true;
      // E1: Skill hits lower DEF by 16% for 2 turns.
      if (ctx.eidolon >= 1 && req.tags.includes('skill') && req.target.alive) {
        api.addBuff(req.target, { id: E1_DEF, name: 'Magician, Isolated by Stars', kind: 'debuff', duration: 2, modifiers: [{ stat: 'defReduction', value: 0.16 }] }, { source: self });
      }
    });

    // Qualitative Disclosure follows the Weakness count: re-check when any buff on an enemy changes.
    ctx.on('buffApplied', ({ buff }) => {
      if (buff.def.id === DISCLOSURE) return;
      const holder = api.unit(buff.holderId);
      if (isEnemy(holder)) refreshDisclosure(ctx, holder);
    });
    ctx.on('buffRemoved', ({ buff }) => {
      if (buff.def.id === DISCLOSURE) return;
      const holder = api.unit(buff.holderId);
      if (isEnemy(holder)) refreshDisclosure(ctx, holder);
    });
    ctx.on('unitSpawned', ({ unit }) => {
      if (!isEnemy(unit)) return;
      if (ctx.eidolon >= 2) implantRandom(ctx, unit);
      refreshDisclosure(ctx, unit);
    });

    // Talent: +30% DMG vs Qualitative Disclosure.
    api.addAura(self, 'anaxa.talent', (u) => u.id === self.id, [
      { stat: 'dmgBoost', value: ctx.param('talent', 'dmg'), when: { custom: (q) => !!q.hit && hasDisclosure(q.hit.target, self) } },
    ]);

    // Talent: the free extra Skill. lee 2026-12-21: checked when his Basic ATK or Skill FINISHES, so Weaknesses
    // that attack implanted count (the main target in Disclosure at the start, or after any of its hits).
    ctx.on('beforeAttack', ({ unit, slot, targets }) => {
      if (unit.id !== self.id || extraNow(self) || (slot !== 'basic' && slot !== 'skill')) return;
      const main = targets[0];
      self.data[MAIN_TARGET] = main && isEnemy(main) ? main.id : undefined;
      self.data[MAIN_DISCLOSED] = !!main && isEnemy(main) && hasDisclosure(main, self);
    });
    ctx.on('afterAttack', ({ unit }) => {
      if (unit.id !== self.id || self.data[MAIN_TARGET] === undefined) return;
      const main = self.data[MAIN_TARGET] as string;
      const earned = !!self.data[MAIN_DISCLOSED];
      self.data[MAIN_TARGET] = undefined;
      self.data[MAIN_DISCLOSED] = false;
      if (!earned) return;
      // Front of the queue, ahead of any Ultimate (a random enemy if the target is gone, see the policy).
      const queue = (self.data[EXTRA_QUEUE] as string[] | undefined) ?? [];
      queue.push(main);
      self.data[EXTRA_QUEUE] = queue;
      self.data[REASON_EXTRAS] = [...((self.data[REASON_EXTRAS] as boolean[] | undefined) ?? []), !!api.getBuff(self, REASON)];
      api.queueExtraTurn(self, { label: 'Anaxa Fractal, Exiles Fallacy (Talent)', front: true });
    });
    ctx.on('extraTurnStart', ({ unit }) => {
      if (unit.id !== self.id) return;
      const queue = (self.data[EXTRA_QUEUE] as string[] | undefined) ?? [];
      self.data[EXTRA_NOW] = queue.shift();
      self.data[REASON_NOW] = (self.data[REASON_EXTRAS] as boolean[] | undefined)?.shift() ?? false;
      self.data[EXTRA_QUEUE] = queue;
    });
    ctx.on('extraTurnEnd', ({ unit }) => {
      if (unit.id === self.id) self.data[EXTRA_NOW] = undefined;
    });

    // Ode to Reason (Cyrene, 3.7).
    onOde(ctx, () => {
      api.gainSP(1, self);
      api.addBuff(self, { id: REASON, name: 'Ode to Reason', kind: 'buff', duration: 1 }, { source: self });
      self.data[KNOWLEDGE_NEXT] = true;
      api.advanceAction(self, 1, self);
    });
    ctx.on('beforeAction', ({ unit, slot }) => {
      if (unit.id !== self.id || !self.data[KNOWLEDGE_NEXT] || (slot !== 'basic' && slot !== 'skill')) return;
      self.data[KNOWLEDGE_NEXT] = false;
      api.addBuff(self, { id: TRUE_KNOWLEDGE, name: 'True Knowledge', kind: 'buff', duration: 1, tick: 'holderTurnStart' }, { source: self });
    });
    api.addAura(self, `${TRUE_KNOWLEDGE}.team`, (u) => u.side === self.side && u.kind === 'character' && u.path === 'erudition' && !!api.getBuff(self, TRUE_KNOWLEDGE), [
      { stat: 'atkPct', value: () => 0.6 * odeScale(ctx) },
      { stat: 'dmgBoost', value: () => 0.4 * odeScale(ctx), when: { tags: ['skill'] } },
    ]);

    // E1 Skill Point, E4 ATK stack, A2 Basic ATK Energy.
    ctx.on('beforeAction', ({ unit, slot }) => {
      if (unit.id !== self.id || slot !== 'skill' || ctx.eidolon < 4) return;
      api.addBuff(self, { id: E4_ATK, name: 'Blaze, Plunged to Canyon', kind: 'buff', duration: 2, maxStacks: 2, modifiers: [{ stat: 'atkPct', value: 0.3 }] }, { source: self });
    });
    ctx.on('afterAction', ({ unit, slot }) => {
      if (unit.id !== self.id) return;
      if (slot === 'skill' && ctx.eidolon >= 1 && !self.data[E1_DONE]) {
        self.data[E1_DONE] = true;
        api.gainSP(1, self);
      }
      if (slot === 'basic' && ctx.traces.a2) api.gainEnergy(self, 10);
    });
    if (ctx.traces.a2) {
      ctx.on('turnStart', ({ unit }) => {
        if (unit.id === self.id && !api.enemies(self).some((e) => hasDisclosure(e, self))) api.gainEnergy(self, 30);
      });
    }

    // A6: DEF ignore per Weakness Type on the target (max 7).
    if (ctx.traces.a6) {
      api.addAura(self, 'anaxa.a6', (u) => u.id === self.id, [{ stat: 'defIgnore', value: (q) => (q.hit ? 0.04 * Math.min(7, weaknessCount(q.hit.target)) : 0) }]);
    }

    // E2: All-Type RES -20% on every enemy while he is on the field.
    if (ctx.eidolon >= 2) api.addAura(self, 'anaxa.e2', (u) => u.side !== self.side, [{ stat: 'resReduction', value: 0.2 }]);

    // E6: 130% of the original DMG, for every kind of damage he deals (Break DMG, Super Break, DoTs too, lee 2026-12-21).
    if (ctx.eidolon >= 6) api.addAura(self, 'anaxa.e6', (u) => u.id === self.id, [{ stat: 'finalDmgBoost', value: 0.3 }]);

    ctx.on('battleStart', () => {
      // A4 (E6: both effects, whatever the team).
      const eru = api.allies(self, { includeDeparted: true }).filter((u) => u.kind === 'character' && u.path === 'erudition').length;
      if (ctx.traces.a4) {
        if (eru === 1 || ctx.eidolon >= 6) api.addAura(self, 'anaxa.a4.cd', (u) => u.id === self.id, [{ stat: 'critDmg', value: 1.4 }]);
        if (eru >= 2 || ctx.eidolon >= 6) api.addAura(self, 'anaxa.a4.dmg', (u) => u.side === self.side && (u.kind === 'character' || u.kind === 'memosprite'), [{ stat: 'dmgBoost', value: 0.5 }]);
      }
      for (const e of api.enemies(self)) {
        if (ctx.eidolon >= 2) implantRandom(ctx, e);
        if (ctx.techniqueUsed && self.element) implantElement(ctx, e, self.element);
        refreshDisclosure(ctx, e);
      }
    });
  },

  policy: anaxaPolicy,
};
