/**
 * Trailblazer (Finality) — 5★ Finality, Wind. The male Trailblazer's sixth Path (5.0 BETA, nanoka build 4.8.51). Archetype: enabler of the Path of Finality.
 * Gives enemies the team's Weaknesses, fills the team's Finality Energy with them, makes one ally the "Doomsday Harbinger" and hits every enemy with a
 * Follow-Up ATK for every 6 Charge during Finality Chorus.
 *
 * Shows (5.0 engine additions, see docs/ENGINE.md 5zh):
 *  - A Finality kit: `finality`, the ability slot 'finalitySkill', the Leader's own way to gain Finality Energy.
 *  - Contra-Time DMG (the tag 'contraTime' on normal hits) and an ability's Contra-Break DMG (`dealContraBreak`).
 *  - A Finality state that depends on a teammate's state (`setFinalityState`, kept in sync).
 *
 * The Trailblazer's Eidolons come free with the story, so the UI starts this kit at E6 (`defaultEidolon: 6`).
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import { ELEMENTS } from '../../core/types';
import type { BuffDef, CharacterKit, Element, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { dealContraBreak, finalityState, FINALITY_TRACE, FIREFLY_AFTERFLARE, isFinalityStateBuff, setFinalityState, SUPER_BREAK_GUESSES, SUPER_BREAK_NOTE } from '../finality';
import { isAttackDamage } from '../helpers';
import { pickRandom } from '../runtime';
import { implantWeakness, trackImplants, weaknessCount } from '../weakness';

const NAME = 'Trailblazer (Finality)';
/** Buff ids */
export const HARBINGER = 'trailblazer-finality.harbinger';
export const FUA_BOOST = 'trailblazer-finality.a2';
export const E1_VULN = 'trailblazer-finality.e1';
export const E4_BOOST = 'trailblazer-finality.e4';
export const E6_CRIT = 'trailblazer-finality.e6';
export const implantId = (el: Element) => `trailblazer-finality.weakness.${el}`;
/** self.data keys: Charge, triggers of the Finality Energy rule since the last turn, triggers of A4 in this Finality Chorus. */
export const CHARGE = 'tbfCharge';
const ENERGY_USES = 'tbfEnergyUses';
const A4_USES = 'tbfA4Uses';

/** Weaknesses that the extra hit of the Follow-Up ATK and E6 ask for. */
const MANY_WEAKNESSES = 3;

const count = (u: UnitState, key: string): number => Number(u.data[key] ?? 0);

/** The ally who is the "Doomsday Harbinger" now. */
export function harbingerOf(ctx: Pick<KitContext, 'api' | 'self'>): UnitState | undefined {
  return ctx.api.allies(ctx.self, { includeDeparted: true }).find((u) => u.buffs.some((b) => b.def.id === HARBINGER && b.sourceId === ctx.self.id));
}

/**
 * Who should be the Harbinger: the ally in data.skillTargetId (picked in the team planner), else a Finality teammate (their state is the one that matters), else
 * the teammate with the highest ATK, else the Trailblazer.
 */
export function harbingerTarget(ctx: KitContext): UnitState {
  const { api, self } = ctx;
  const others = api.allies(self).filter((u) => u.id !== self.id && u.kind === 'character');
  const preferred = self.data.skillTargetId as string | undefined;
  const byAtk = others.reduce<UnitState | undefined>((b, u) => (!b || api.total(u, 'atk') > api.total(b, 'atk') ? u : b), undefined);
  return others.find((u) => u.id === preferred) ?? others.find((u) => u.path === 'finality') ?? byAtk ?? self;
}

/** Talent: 1 random Weakness for the target, the Types of the team first. Types it does not have yet go before ones it has, which only refresh. */
function implantTeamWeakness(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  const missing = ELEMENTS.filter((el) => !target.weaknesses.includes(el));
  const team = new Set(api.allies(self, { includeDeparted: true }).filter((u) => u.kind === 'character').map((u) => u.element));
  const ofTeam = missing.filter((el) => team.has(el));
  const element = pickRandom(ctx, ofTeam.length > 0 ? ofTeam : missing.length > 0 ? missing : [...ELEMENTS])!;
  const def: BuffDef = { id: implantId(element), name: `${element.charAt(0).toUpperCase()}${element.slice(1)} Weakness (${NAME})`, kind: 'debuff', duration: ctx.param('talent', 'turns') };
  implantWeakness(ctx, target, element, def);
}

/** One hit on `target`: `atk` x ATK as Contra-Time DMG, or `contraBreak` as Contra-Break DMG while the Trailblazer is in that state. */
function strike(ctx: KitContext, target: UnitState, slot: 'basic' | 'ult' | 'talent', toughness: number, keys: { atk: string; contraBreak: string }): void {
  const label = `${NAME} ${trailblazerFinality.abilities[slot]!.name}`;
  if (finalityState(ctx.self) === 'contraBreak') {
    dealContraBreak(ctx, target, ctx.param(slot, keys.contraBreak), { label, slot, toughness });
    return;
  }
  ctx.api.dealDamage({
    source: ctx.self, target, label, slot, tags: [slot === 'talent' ? 'followUp' : slot, 'contraTime'], element: 'wind', scaling: 'atk', multiplier: ctx.param(slot, keys.atk), toughness,
  });
}

/** Talent: the Follow-Up ATK for 6 Charge. */
function followUp(ctx: KitContext): void {
  const { api, self } = ctx;
  const foes = api.enemies(self);
  if (ctx.traces.a2) {
    const stat = finalityState(self) === 'contraBreak' ? 'breakEffect' : 'dmgBoost';
    api.addBuff(self, { id: FUA_BOOST, name: "Unseal Yesterday's Script", kind: 'buff', dispellable: false, modifiers: [{ stat, value: 1 }] }, { source: self });
  }
  if (ctx.eidolon >= 6) {
    const def: BuffDef = {
      id: E6_CRIT, name: 'Yes, Time Is What We Are', kind: 'neutral', modifiers: [{ stat: 'critDmgTaken', value: (q) => (weaknessCount(q.holder) >= MANY_WEAKNESSES ? 1 : 0) }],
    };
    for (const t of foes) api.addBuff(t, def, { source: self });
  }
  for (const t of foes) if (t.alive) strike(ctx, t, 'talent', 20, { atk: 'dmg', contraBreak: 'contraBreak' });
  for (const t of foes) if (t.alive && weaknessCount(t) >= MANY_WEAKNESSES) strike(ctx, t, 'talent', 5, { atk: 'extra', contraBreak: 'extraContraBreak' });
  api.gainEnergy(self, 5);
  api.removeBuff(self, FUA_BOOST);
  for (const t of foes) api.removeBuff(t, E6_CRIT);
}

/** "While in any Finality state, when Charge reaches 6, consumes 6." Charge that was saved up before the state counts too. */
function useCharge(ctx: KitContext): void {
  const { api, self } = ctx;
  const cost = ctx.param('talent', 'cost');
  const launch = () => api.queueFollowUp(self, { label: `${NAME} Frozen Time, Flow Anew!`, tags: ['followUp'], run: () => followUp(ctx) });
  while (finalityState(self) && count(self, CHARGE) >= cost && launch()) self.data[CHARGE] = count(self, CHARGE) - cost;
}

/** The Harbinger stays the Harbinger, so the Skill is only needed for the first one, or when the ally picked in the team planner can be targeted (again). */
function needsHarbinger(ctx: KitContext): boolean {
  const now = harbingerOf(ctx);
  return !now || (now.id !== ctx.self.data.skillTargetId && harbingerTarget(ctx).id === ctx.self.data.skillTargetId);
}

const withFirefly = ({ api, self }: KitContext): boolean => api.allies(self, { includeDeparted: true }).some((u) => u.defId === FIREFLY_AFTERFLARE);

/**
 * Next to Firefly • Afterflare the Skill whenever there is a Skill Point (lee 2026-12-25). Else the Skill only to name a (new) Harbinger, and the Basic ATK for the
 * Charge. Ultimate as soon as it is ready.
 */
const trailblazerPolicy: RotationPolicy = {
  chooseAction: (ctx) => (ctx.api.sp > 0 && (withFirefly(ctx) || needsHarbinger(ctx)) ? { slot: 'skill', target: harbingerTarget(ctx) } : { slot: 'basic' }),
  wantsUlt: () => true,
  // Finality Chorus without a Harbinger wastes a part of it. With no Skill Point to name one, waiting does not help.
  wantsFinalitySkill: (ctx) => !!harbingerOf(ctx) || ctx.api.sp === 0,
};

export const trailblazerFinality: CharacterKit = {
  id: 'trailblazer-finality',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'voyage-begins-where-roads-end',
  defaultEidolon: 6,
  buffTarget: { uses: 'Skill', auto: 'Finality teammate, else highest ATK' },
  path: 'finality',
  element: 'wind',
  finality: { countdownSpd: 80 },
  meta: {
    gameVersion: '5.0 beta (4.8.51)',
    releasedIn: '5.0',
    status: 'beta',
    sources: [
      'https://hsr.nanoka.cc/character/8011',
      'https://static.nanoka.cc/hsr/4.8.51/en/character/8011.json',
    ],
    guesses: [...SUPER_BREAK_GUESSES],
    notes: [
      SUPER_BREAK_NOTE,
      'BETA: numbers from nanoka build 4.8.51 (2026-12-25), they can change until release. The damage formulas come from a leak lee found (SeeleLeaks).',
      'Male Trailblazer, nanoka id 8011. The female one (8012) has the same kit.',
      'Energy (nanoka sp_base): Basic 20, Skill 30, Ultimate 5, Follow-Up ATK 5. Max Energy 110.',
      'Toughness (nanoka): Basic 10, Ultimate 20 to all, Follow-Up ATK 20 to all and 5 with the extra hit.',
      'Starts at E6 like the other Trailblazer kits.',
      'Confirmed by lee 2026-12-25: the Finality character in slot 1 is the Leader. Only the Leader\'s Finality Energy rule and countdown SPD count.',
      'Confirmed by lee 2026-12-25: the Finality Skill is used like an Ultimate and takes no turn. At SPD 80 Finality Chorus lasts 125 AV.',
      'Confirmed by lee 2026-12-25: base Contra-Time DMG bonuses of several characters add up and are a multiplier of their own.',
      'Confirmed by lee 2026-12-25: Contra-Break DMG of an ability is dealt in full to enemies without the Weakness, with the normal 0.9 while they are not Broken. Weakness Break Efficiency raises it.',
      'Confirmed by lee 2026-12-25: Break DMG that is "upgraded" uses the Contra-Break formula with Max Toughness and no Type multiplier.',
      'Confirmed by lee 2026-12-25: Finality Leader: with no Finality character in slot 1, the first one in the lineup is the Leader.',
      'Confirmed by lee 2026-12-25: The Finality Skill cannot be used during Finality Chorus: a bar that fills up again waits until it is over.',
      'Confirmed by lee 2026-12-25: Finality Energy starts at 0 and is empty after the Finality Skill. Only the "Finality Energy Acquisition Rate" speeds it up, not Energy Regeneration Rate. "Fixed" amounts ignore it.',
      'Confirmed by lee 2026-12-25: The Finality Countdown keeps its SPD of 80 whatever happens: Action Advance, SPD buffs and delays do not reach it.',
      'Confirmed by lee 2026-12-25: With several Finality characters in the team, their Skills, Ultimates, Traces and Eidolons all fill the same bar. Only the Leader\'s own Finality Energy rule works, and only the Leader uses a Finality Skill.',
      'Confirmed by lee 2026-12-25: Contra-Break DMG of an ability is no Basic ATK, Skill, Ultimate or Follow-Up ATK DMG (like Elation DMG), so "Follow-Up ATK DMG +X%" or "Ultimate CRIT DMG" effects do not count for it. The attack is still a Basic ATK, Ultimate or Follow-Up ATK.',
      'Confirmed by lee 2026-12-25: Contra-Time DMG is still Basic ATK, Ultimate or Follow-Up ATK DMG and keeps every normal bonus.',
      'Confirmed by lee 2026-12-25: Outside Finality Chorus the Trailblazer\'s abilities already deal Contra-Time DMG, because their text says so. The base Contra-Time DMG bonus counts there too.',
      'Confirmed by lee 2026-12-25: for now Phainon\'s Territory does not stop the Finality Countdown.',
      'Confirmed by lee 2026-12-25: The state is checked all the time, not only when Finality Chorus begins: if the Harbinger changes, or enters Contra-Break later, the Trailblazer follows at once.',
      'Confirmed by lee 2026-12-25: Skill: "Contra-Break" and "other Finality states" mean the Trailblazer\'s own state. The +40% come and go with it, the CRIT Rate always stays. There is no time limit, and only characters can be the Harbinger, not memosprites.',
      'Confirmed by lee 2026-12-25: Talent: Charge has no maximum and is saved up outside Finality Chorus. Entering a state with 12 Charge launches two Follow-Up ATKs.',
      'Confirmed by lee 2026-12-25: Talent: "takes action" = Basic ATK, Skill and Ultimate, 1 Charge each. Follow-Up ATKs and the Finality Skill give none.',
      'Confirmed by lee 2026-12-25: Talent: the Weakness comes before the first hit of the attack, so this hit already counts as hitting a Weakness. Basic ATK, Ultimate and Follow-Up ATK give 1 to every enemy they hit, without a chance to miss.',
      'Confirmed by lee 2026-12-25: Talent: Types the enemy does not have go first: team Types, then any other. With all 7 a random one is refreshed. Every Type is a debuff of its own with its own 3 turns, and the enemy\'s RES stays the same.',
      'Confirmed by lee 2026-12-25: Talent: the extra 100% is a second hit with 5 Toughness, after the first hit has landed on every enemy.',
      'Confirmed by lee 2026-12-25: Skill: +20% CRIT Rate.',
      'Confirmed by lee 2026-12-25: Finality Energy rule: 100 per attack, also with several enemies or hits. Attacks of memosprites and the Trailblazer count as well, Additional DMG and DoTs do not. Only works while the Trailblazer is the Leader.',
      'Confirmed by lee 2026-12-25: Finality Skill: +10% SPD and the extra Contra-Time DMG taken last exactly as long as Finality Chorus, also for enemies that arrive later and for a new Harbinger. The number of Weaknesses is read at every hit.',
      'Confirmed by lee 2026-12-25: A4: 25 per attack, Basic ATK, Ultimate and Follow-Up ATK alike.',
      'Confirmed by lee 2026-12-25: E1 and E4 come before the attack, so both already count for it. E1 always lands. For E4 the Weakness of this attack counts.',
      'Confirmed by lee 2026-12-25: E6: the CRIT DMG only counts for this Follow-Up ATK, also when it triggers a Weakness Break that is upgraded to Contra-Break DMG.',
      'Confirmed by lee 2026-12-25: Hit split: the beta names none, so every attack is one hit per enemy.',
      'Confirmed by lee 2026-12-25: Auto-play: next to Firefly • Afterflare the Skill whenever there is a Skill Point, on the Harbinger. Without her the Skill only names the Harbinger, then Basic ATK every turn. Ultimate as soon as it is ready. The Finality Skill as soon as the bar is full and there is a Harbinger, before Ultimates that are ready at the same time.',
      'Confirmed by lee 2026-12-25: Auto-play: without a pick in the team planner the Harbinger is a Finality teammate, else the teammate with the highest ATK.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1009.008, atk: 543.312, def: 582.12, spd: 106 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },

  abilities: {
    basic: {
      name: 'The Splitting of a Second',
      text: "Deals Wind Contra-Time DMG equal to 100% of the Trailblazer's ATK to one enemy. Finality: Contra-Break: deals 200% Wind Contra-Break DMG instead.",
      tags: ['basic', 'contraTime'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1), contraBreak: basic(2) },
      run(a) {
        strike(a, a.target, 'basic', 10, { atk: 'dmg', contraBreak: 'contraBreak' });
      },
    },
    skill: {
      name: 'Rewind! The Moment of Truth',
      text:
        'Makes one ally character the "Doomsday Harbinger" and increases their CRIT Rate by 20%. Only the newest target is the Harbinger. While the Trailblazer is in Finality: Contra-Break, ' +
        "the Harbinger's Break Effect +40%. In any other Finality state, the Harbinger's DMG +40%.",
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: { critRate: skill(0.2), breakEffect: skill(0.4), dmgBoost: skill(0.4) },
      run(a) {
        const { api, self, target } = a;
        const old = harbingerOf(a);
        if (old && old !== target) api.removeBuff(old, HARBINGER);
        const whileIn = (contraBreak: boolean, value: number) => () => {
          const state = finalityState(self);
          return state && (state === 'contraBreak') === contraBreak ? value : 0;
        };
        api.addBuff(target, { id: HARBINGER, name: 'Doomsday Harbinger', kind: 'buff', dispellable: false }, {
          source: self,
          modifiers: [
            { stat: 'critRate', value: a.param('skill', 'critRate') },
            { stat: 'breakEffect', value: whileIn(true, a.param('skill', 'breakEffect')) },
            { stat: 'dmgBoost', value: whileIn(false, a.param('skill', 'dmgBoost')) },
          ],
        });
      },
    },
    ult: {
      name: 'Blaze Beyond Bounds',
      text:
        "Gains a fixed 100 Finality Energy and deals Wind Contra-Time DMG equal to 200% of the Trailblazer's ATK to all enemies. Finality: Contra-Break: deals 200% Wind Contra-Break DMG instead.",
      tags: ['ult', 'contraTime'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 20, all: 20 },
      params: { dmg: ult(2), contraBreak: ult(2), finalityEnergy: flat(100) },
      run(a) {
        const { api, self } = a;
        const foes = api.enemies(self);
        api.gainFinalityEnergy(self, a.param('ult', 'finalityEnergy'), { fixed: true });
        if (a.eidolon >= 1) {
          const def: BuffDef = { id: E1_VULN, name: 'Terra Innominata, Falsely Mirrored', kind: 'debuff', duration: 3, modifiers: [{ stat: 'vulnerability', value: 0.1, when: { tags: ['contraTime'] } }] };
          for (const t of foes) api.addBuff(t, def, { source: self });
        }
        for (const t of foes) strike(a, t, 'ult', 20, { atk: 'dmg', contraBreak: 'contraBreak' });
      },
    },
    talent: {
      name: 'Frozen Time, Flow Anew!',
      text:
        "The Trailblazer's attacks give their targets 1 random Weakness for 3 turns, Types of characters in the team first. Taking action gives 1 Charge (not for Follow-Up ATKs). In any Finality state, 6 Charge are consumed for a " +
        "Follow-Up ATK on all enemies: Wind Contra-Time DMG equal to 200% of the Trailblazer's ATK, and 100% more to enemies with at least 3 Weaknesses. Finality: Contra-Break: 300% Wind Contra-Break DMG, and 100% more to them.",
      tags: ['followUp', 'contraTime'],
      target: 'none',
      params: { dmg: skill(2), extra: skill(1), contraBreak: skill(3), extraContraBreak: skill(1), turns: flat(3), cost: flat(6) },
    },
    finalitySkill: {
      name: 'Contratemporal Traversal',
      text:
        'Activates Finality Chorus. During it, the SPD of the Trailblazer and the "Doomsday Harbinger" +10%, and enemies with at least 3 / 5 / 7 Weaknesses take 10% / 15% / 25% more Contra-Time DMG. ' +
        'As the Leader: outside Finality Chorus, an ally\'s attack that hits an enemy\'s Weakness Type gives 100 Finality Energy, up to 5 times until the start of the Trailblazer\'s next turn. Max 1000. The countdown has 80 base SPD.',
      tags: [],
      target: 'none',
      energy: 0,
      params: { spd: flat(0.1), vuln3: skill(0.1), vuln5: skill(0.15), vuln7: skill(0.25), finalityEnergy: flat(100), uses: flat(5) },
    },
    technique: {
      name: 'This Is "My" Finality!',
      text: 'At the start of the next battle, gains a fixed 250 Finality Energy, and a fixed 250 more if the Trailblazer is the Finality Leader.',
      tags: [],
      target: 'none',
      params: { finalityEnergy: flat(250), leader: flat(250) },
    },
  },

  traces: {
    minor: { critRate: 0.187, critDmg: 0.133, spdFlat: 9 },
    a2: { name: "Unseal Yesterday's Script", text: "During the Talent's Follow-Up ATK, DMG +100%. In Finality: Contra-Break, Break Effect +100% instead." },
    a4: { name: "Embrace Tomorrow's Stars", text: 'In any Finality state, attacking gives a fixed 25 Finality Energy, up to 4 times per Finality Chorus.' },
    a6: { name: 'Onward! To the Journey That Is Yours', text: 'Using the Basic ATK gives 1 more Charge.' },
  },

  eidolons: {
    1: { name: 'Terra Innominata, Falsely Mirrored', text: 'Using the Ultimate makes enemies take 10% more Contra-Time DMG for 3 turns.' },
    2: { name: 'Golden Gaze, Inexorably Tethered', text: 'In any Finality state, CRIT Rate +20% and CRIT DMG +50%.' },
    3: { name: 'To Step in the Same River Twice', text: 'Skill +2, Talent +2, Finality Skill +1.', levelBoosts: { skill: 2, talent: 2, finalitySkill: 1 } },
    4: { name: 'To "You" Who Treads This Trail', text: 'Attacking an enemy with at least 2 Weaknesses gives a 15% Contra-Time DMG Boost for 3 turns.' },
    5: { name: 'To "Me" Who Closes This Course', text: 'Ultimate +2, Basic ATK +1, Finality Skill +1.', levelBoosts: { ult: 2, basic: 1, finalitySkill: 1 } },
    6: { name: 'Yes, Time Is What We Are', text: "During the Talent's Follow-Up ATK, enemies with at least 3 Weaknesses receive 100% more CRIT DMG." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.data[FINALITY_TRACE] = true;
    const me = (u: UnitState) => u.id === self.id;
    for (const el of ELEMENTS) trackImplants(ctx, implantId(el));

    // Innate Trace: during Finality Chorus the state follows the Harbinger's.
    let syncing = false;
    const syncState = () => {
      if (syncing) return;
      syncing = true;
      const harbinger = harbingerOf(ctx);
      const follows = harbinger && !me(harbinger) && finalityState(harbinger) === 'contraBreak';
      setFinalityState(ctx, !api.finalityChorus ? undefined : follows ? 'contraBreak' : 'contraTime');
      syncing = false;
    };
    ctx.on('finalityChorusStart', () => {
      self.data[A4_USES] = 0;
      syncState();
      useCharge(ctx);
    });
    ctx.on('finalityChorusEnd', syncState);
    const onChange = ({ buff }: { buff: Parameters<typeof isFinalityStateBuff>[0] }) => {
      if (buff.def.id === HARBINGER || (isFinalityStateBuff(buff) && buff.holderId !== self.id)) syncState();
    };
    ctx.on('buffApplied', onChange);
    ctx.on('buffRemoved', onChange);
    api.addAura(self, 'trailblazer-finality.innate', (u) => u.side === self.side, [{ stat: 'contraTimeBase', value: 0.15 }]);

    // Talent: every attack gives a Weakness to everyone it hits, right before its first hit (only the Basic ATK has a single target). So this also covers the Joint
    // Follow-Up ATK with Firefly • Afterflare. E4 comes at the same moment, so it already counts for this attack (lee 2026-12-25).
    const given = new Set<UnitState>();
    ctx.on('beforeHit', ({ req }) => {
      if (!me(req.source) || req.target.side === self.side || req.notAnAttack || !isAttackDamage(req) || given.has(req.target)) return;
      const targets = req.slot === 'basic' ? [req.target] : api.enemies(self).filter((t) => !given.has(t));
      for (const t of targets) {
        given.add(t);
        implantTeamWeakness(ctx, t);
      }
      if (ctx.eidolon >= 4 && targets.some((t) => weaknessCount(t) >= 2)) {
        api.addBuff(self, { id: E4_BOOST, name: 'To "You" Who Treads This Trail', kind: 'buff', duration: 3, modifiers: [{ stat: 'contraTimeBoost', value: 0.15 }] }, { source: self });
      }
    });
    ctx.on('afterAttack', ({ unit }) => { if (me(unit)) given.clear(); });

    // Talent: Charge.
    ctx.on('afterAction', ({ unit, slot, kind, notAnAction }) => {
      if (!me(unit) || kind === 'followUp' || notAnAction) return; // Follow-Up ATKs and the Finality Skill give no Charge (lee 2026-12-25)
      self.data[CHARGE] = count(self, CHARGE) + 1 + (ctx.traces.a6 && slot === 'basic' ? 1 : 0);
      useCharge(ctx);
    });

    // Finality Skill: the part that lasts for the whole Finality Chorus.
    const chorus = () => api.finalityChorus && api.finalityLeader === self;
    api.addAura(self, 'trailblazer-finality.chorusSpd', (u) => me(u) || harbingerOf(ctx) === u, [{ stat: 'spdPct', value: () => (chorus() ? ctx.param('finalitySkill', 'spd') : 0) }]);
    const taken = (enemy: UnitState): number => {
      const n = weaknessCount(enemy);
      return !chorus() || n < 3 ? 0 : ctx.param('finalitySkill', n >= 7 ? 'vuln7' : n >= 5 ? 'vuln5' : 'vuln3');
    };
    api.addAura(self, 'trailblazer-finality.chorusVuln', (u) => u.side !== self.side, [{ stat: 'vulnerability', value: (q) => taken(q.holder), when: { tags: ['contraTime'] } }]);

    // The Leader's Finality Energy rule.
    ctx.on('turnStart', ({ unit }) => {
      if (me(unit)) self.data[ENERGY_USES] = 0;
    });
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.side !== self.side || api.finalityLeader !== self || api.finalityChorus || count(self, ENERGY_USES) >= ctx.param('finalitySkill', 'uses')) return;
      if (!hits.some(({ request: r }) => isAttackDamage(r) && !r.notAnAttack && r.target.weaknesses.includes(r.element))) return;
      self.data[ENERGY_USES] = count(self, ENERGY_USES) + 1;
      api.gainFinalityEnergy(self, ctx.param('finalitySkill', 'finalityEnergy'));
    });

    if (ctx.traces.a4) {
      ctx.on('afterAttack', ({ unit }) => {
        if (!me(unit) || !finalityState(self) || count(self, A4_USES) >= 4) return;
        self.data[A4_USES] = count(self, A4_USES) + 1;
        api.gainFinalityEnergy(self, 25, { fixed: true });
      });
    }
    if (ctx.eidolon >= 2) {
      const inState = (value: number) => () => (finalityState(self) ? value : 0);
      api.addAura(self, 'trailblazer-finality.e2', me, [{ stat: 'critRate', value: inState(0.2) }, { stat: 'critDmg', value: inState(0.5) }]);
    }

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      const leads = api.finalityLeader === self;
      api.gainFinalityEnergy(self, ctx.param('technique', 'finalityEnergy') + (leads ? ctx.param('technique', 'leader') : 0), { fixed: true });
    });
  },

  policy: trailblazerPolicy,
};
