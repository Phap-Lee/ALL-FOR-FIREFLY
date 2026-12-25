/**
 * Himeko • Nova — 5★ Erudition, Fire. Archetype: main DPS whose best attack can be used by the whole team, 4.4.
 * No rework and no EX Eidolon (nanoka 4.8 live, the same numbers as 4.7).
 *
 * How she works:
 *  - She lends the team one "Assist Skill" (a shared pool of uses). A teammate who uses it gives up the action of that turn, and
 *    "Starblazer" attacks with HER ATK in an Extra Turn right after it. It counts as Himeko • Nova using her Skill.
 *  - A Trailblaze Companion who uses it gets the turn back as an extra turn (A4) and switches her into a protocol: "Verdict" (her own
 *    DMG) or "Decimation" (team CRIT DMG). Both launch free Assist Skills, 2 between two of her Ultimates.
 *  - Her normal Skill refills the pool and gives the team DMG for 3 turns, during which the pool also refills by itself.
 *  - Her Ultimate alternates 6 beams (they collect "Source Energy") with pulses (they spend it).
 *
 * Shows (4.4 engine additions): `api.offerAssistSkill` / `api.queueAssistSkill`, the ability slot `assistSkill` and `countsAs`.
 */
import { basic, flat, skill, table } from '../../core/scaling';
import type { AbilityContext, CharacterKit, DamageRequest, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { isDeparted } from '../../core/types';
import { isCompanion, protocolOf, type Protocol } from '../companions';
import { attackedEnemies, isTeamUnit, OWN_TURN_FIRST, TERRITORY } from '../helpers';
import { autoTargetEnemy, randomEnemy, splitHits } from '../runtime';

const NAME = 'Himeko • Nova';
/** Buff ids */
export const SEMAPHORE = 'himekonova.semaphore';
export const VISIOSCAPE = 'himekonova.visioscape';
export const PROTOCOL: Record<Protocol, string> = { verdict: 'himekonova.verdict', decimation: 'himekonova.decimation' };
/** self.resources keys */
export const ASSIST_USES = 'assistUses';
export const SOURCE = 'sourceEnergy';
/** self.data keys. The two counters go on where they stopped when the protocol changes back. */
export const FREE_USED = 'himekonovaFreeAssists';
export const VERDICT_ULTS = 'himekonovaVerdictUlts';
export const DECIMATION_CHARGE = 'himekonovaDecimationCharge';
/** An Assist Skill was used in this battle (E4). */
const ASSISTED = 'himekonovaAssisted';
/** Two picks in the team planner: the ids of who used an Assist Skill since the uses were last recovered. */
const USED_BY = 'himekonovaUsedBy';
/** Beams of the current Ultimate are waiting for the next enemies: it is not over, so free Assist Skills wait for its end. */
const BEAMS_WAIT = 'himekonovaBeamsWait';
export const ULT_LABEL = `${NAME} We, Too, Stride the Stars`;

const A2_ENERGY = 5;
const A6 = { source: 3, bounce: 0.3 };
const E1 = { free: 1, ults: 1, charge: 3, bounces: 1 };
const E2 = { cap: 2, final: 0.3 };
const E4_SELF = 0.1;
const E6 = { resPen: 0.2, cap: 6, assistDmg: 0.75, pulse: 1.6 };

const num = (ctx: Pick<KitContext, 'self'>, key: string): number => Number(ctx.self.data[key] ?? 0);
export const assistUses = (self: UnitState): number => self.resources[ASSIST_USES] ?? 0;
export const sourceEnergy = (self: UnitState): number => self.resources[SOURCE] ?? 0;
export const protocolNow = (self: UnitState): Protocol | undefined =>
  (['verdict', 'decimation'] as const).find((p) => self.buffs.some((b) => b.def.id === PROTOCOL[p]));
const hasBuff = (u: UnitState, id: string): boolean => u.buffs.some((b) => b.def.id === id);

// ───────────── The pool of Assist Skill uses ─────────────

const usesCap = (ctx: KitContext): number => (ctx.eidolon >= 2 ? E2.cap : 1);

function recoverUses(ctx: KitContext, n: number): void {
  ctx.self.resources[ASSIST_USES] = Math.min(usesCap(ctx), assistUses(ctx.self) + n);
  ctx.self.data[USED_BY] = [];
}
const usedBy = (self: UnitState): string[] => (self.data[USED_BY] as string[] | undefined) ?? [];

function gainSource(ctx: KitContext, n: number): void {
  ctx.self.resources[SOURCE] = Math.min(sourceCap(ctx), sourceEnergy(ctx.self) + n);
}
const sourceCap = (ctx: KitContext): number => (ctx.eidolon >= 6 ? E6.cap : ctx.param('ult', 'maxSource'));

/**
 * Auto-play. She: Skill first, and the Assist Skill in every turn while Navigator's Semaphore is up (or without a Skill Point).
 * Teammates with a pick in the team planner: see pickedWants. Without one: every Trailblaze Companion (A4 gives their turn back).
 * Without another Companion in the team everybody uses it, except who needs their own turns (OWN_TURN_FIRST, Robin • Summeretto). From E2 on everybody gets the turn
 * back, so the others help too, but leave the last use to a Companion.
 */
function wantsAssist(ctx: KitContext, user: UnitState, extraTurn: boolean): boolean {
  const { api, self } = ctx;
  const uses = assistUses(self);
  if (user.id === self.id) return (hasBuff(self, SEMAPHORE) || api.sp < 1) && (ctx.traces.a2 || uses > 0);
  // The extra turn A4 gives is for an ability of their own.
  if (extraTurn || uses < 1) return false;
  const picks = [self.data.skillTargetId as string | undefined, self.data.secondTargetId as string | undefined].filter(Boolean);
  const turnBack = ctx.traces.a4 && (ctx.eidolon >= 2 || isCompanion(user));
  if (picks.length > 0) return pickedWants(ctx, user, picks, turnBack);
  if (isCompanion(user)) return true;
  const others = api.allies(self).filter((u) => u.id !== self.id && isCompanion(u));
  if (others.length === 0) return turnBack || !user.data[OWN_TURN_FIRST];
  return turnBack && uses > 1;
}

/**
 * With one or two picks (lee 2026-12-25): they use it in every turn, but two picks share, so each takes 1 until the uses are recovered.
 * Anybody else only takes a use that would go to waste, when Himeko • Nova is the next character to have a turn, and only if they get
 * their own turn back.
 */
function pickedWants(ctx: KitContext, user: UnitState, picks: (string | undefined)[], turnBack: boolean): boolean {
  const { api, self } = ctx;
  if (picks.length > 1 && usedBy(self).includes(user.id)) return false;
  if (picks.includes(user.id)) return true;
  const next = api.turnOrder().find((u) => u.kind === 'character');
  return turnBack && next?.id === self.id;
}

function useAssist(ctx: KitContext, user: UnitState, extraTurn: boolean): void {
  const { api, self } = ctx;
  const own = user.id === self.id;
  if (!own || !ctx.traces.a2) self.resources[ASSIST_USES] = assistUses(self) - 1;
  api.note(user, `${user.name}: uses the Assist Skill of ${NAME}`);
  if (!own) {
    self.data[USED_BY] = [...usedBy(self), user.id];
    api.gainEnergy(user, ctx.param('talent', 'energy'), { by: self });
    if (ctx.traces.a4 && !extraTurn && (isCompanion(user) || ctx.eidolon >= 2)) api.queueExtraTurn(user, { front: true });
  }
  // In front of that extra turn: the attack comes first.
  api.queueAssistSkill(self, { user, front: true });
}

// ───────────── The attack ─────────────

/** Talent: all her attacks ignore Weakness Types. */
const STRIKE: Partial<DamageRequest> = { ignoreWeakness: true };

function assistAttack(a: AbilityContext): void {
  const { api, self } = a;
  const user = api.assistSkill?.user;
  // Only the one she uses in her own turn is the strong version, a free one is not (lee 2026-12-23).
  const own = user?.id === self.id;
  const next = user ? protocolOf(user) : undefined;
  if (next) enterProtocol(a, next);
  self.data[ASSISTED] = true;
  // A Coup de Main (Cerydra) plays the attack twice, but it was used once.
  if (a.eidolon >= 6 && !api.isCopy(self)) gainSource(a, 1);
  for (const e of api.enemies(self)) a.hit(e, a.param('assistSkill', own ? 'dmgOwn' : 'dmg'), { toughness: 10, ...STRIKE });
  const bounces = a.param('assistSkill', own ? 'bouncesOwn' : 'bounces') + ((own || !user) && a.eidolon >= 1 ? E1.bounces : 0);
  for (let i = 0; i < bounces; i++) {
    const target = randomEnemy(a);
    if (!target) break;
    a.hit(target, a.param('assistSkill', own ? 'bounceOwn' : 'bounce'), { toughness: 5, ...STRIKE });
  }
}

// ───────────── Companion Protocols ─────────────

function enterProtocol(ctx: KitContext, next: Protocol): void {
  const { api, self } = ctx;
  if (protocolNow(self) === next) return;
  for (const id of Object.values(PROTOCOL)) api.removeBuff(self, id);
  const verdict = next === 'verdict';
  api.addBuff(
    self,
    {
      id: PROTOCOL[next], name: `Companion Protocol: ${verdict ? 'Verdict' : 'Decimation'}`, kind: 'buff', dispellable: false,
      // Decimation's CRIT DMG is for the whole team: an aura in setup.
      modifiers: verdict
        ? [{ stat: 'dmgBoost', value: ctx.param('assistSkill', 'verdictDmg') }, { stat: 'dmgBoost', value: ctx.param('assistSkill', 'verdictUlt'), when: { tags: ['ult'] } }]
        : [],
    },
    { source: self },
  );
}

const needed = (ctx: KitContext, p: Protocol): number =>
  p === 'verdict' ? ctx.param('assistSkill', 'verdictUlts') - (ctx.eidolon >= 1 ? E1.ults : 0) : ctx.param('assistSkill', 'charge') - (ctx.eidolon >= 1 ? E1.charge : 0);

/** The most a counter can hold: 9 Charge or 2 Ultimates on every Eidolon, although E1 needs fewer for a free Assist Skill (lee 2026-12-24). */
const counterCap = (ctx: KitContext, p: Protocol): number => ctx.param('assistSkill', p === 'verdict' ? 'verdictUlts' : 'charge');

/** The counter of the active protocol goes up; a full one launches a free Assist Skill, or waits until her Ultimate allows new ones or is over. */
function count(ctx: KitContext, p: Protocol, n: number): void {
  if (protocolNow(ctx.self) !== p) return;
  const key = p === 'verdict' ? VERDICT_ULTS : DECIMATION_CHARGE;
  ctx.self.data[key] = Math.min(counterCap(ctx, p), num(ctx, key) + n);
  launchFree(ctx);
}

/** It goes before everything that waits in the action queue (lee 2026-12-24). */
function launchFree(ctx: KitContext): void {
  const { api, self } = ctx;
  if (self.data[BEAMS_WAIT]) return;
  const p = protocolNow(self);
  if (!p || num(ctx, FREE_USED) >= ctx.param('assistSkill', 'free') + (ctx.eidolon >= 1 ? E1.free : 0)) return;
  const key = p === 'verdict' ? VERDICT_ULTS : DECIMATION_CHARGE;
  if (num(ctx, key) < needed(ctx, p)) return;
  // What is left over stays for the next one.
  self.data[key] = num(ctx, key) - needed(ctx, p);
  self.data[FREE_USED] = num(ctx, FREE_USED) + 1;
  api.queueAssistSkill(self, { cause: p, first: true });
  // From E1 on 2 stored Ultimates are enough for two.
  launchFree(ctx);
}

// ───────────── The Ultimate ─────────────

type Strike = (target: UnitState, multiplier: number, opts: Partial<DamageRequest>) => ReturnType<KitContext['api']['dealDamage']>;

/**
 * Starblazer: a pulse whenever Source Energy is full, else a beam. After the last beam one more pulse, then the Final Hit. If the field is
 * empty before that, the beams that are left wait for the next enemies.
 */
function starblazer(ctx: KitContext, beams: number, strike: Strike): void {
  const { api, self } = ctx;
  const foes = () => api.enemies(self);
  while (beams > 0 && foes().length > 0) {
    if (sourceEnergy(self) >= sourceCap(ctx)) {
      pulse(ctx, strike);
      continue;
    }
    // The 2nd beam of every three lands in 4 hits (wiki).
    const split = (ctx.param('ult', 'beams') - beams--) % 3 === 1 ? [0.25, 0.25, 0.25, 0.25] : [1];
    splitHits(foes().map((target) => ({ target, multiplier: ctx.param('ult', 'beam'), toughness: 2, split })), strike);
    gainSource(ctx, ctx.eidolon >= 6 ? 2 : 1);
  }
  if (beams === 0 && foes().length > 0 && sourceEnergy(self) > 0) pulse(ctx, strike);
  for (let i = 0; i < ctx.param('ult', 'finalHits'); i++) {
    const target = randomEnemy(ctx);
    if (target) strike(target, ctx.param('ult', 'final'), { toughness: 4 });
  }
  if (beams === 0) return;
  self.data[BEAMS_WAIT] = true;
  api.queueFollowUp(self, {
    label: `${ULT_LABEL} (${beams} beams left)`,
    tags: ['ult'],
    slot: 'ult',
    kind: 'ult',
    run: () => {
      self.data[BEAMS_WAIT] = false;
      starblazer(ctx, beams, (target, multiplier, opts) =>
        api.dealDamage({ source: self, target, label: ULT_LABEL, slot: 'ult', tags: ['ult'], element: 'fire', scaling: 'atk', multiplier, ...STRIKE, ...opts }));
    },
  }, { front: true });
}

/** Orbital Annihilation Pulse: all Source Energy at once. The random hits land before the hit on everyone (wiki). */
function pulse(ctx: KitContext, strike: Strike): void {
  const { api, self } = ctx;
  const spent = sourceEnergy(self);
  self.resources[SOURCE] = 0;
  const bounce = ctx.param('ult', 'bounce') + (ctx.traces.a6 && spent >= A6.source ? A6.bounce : 0);
  for (let i = 0; i < spent && spent > 1; i++) {
    const target = randomEnemy(ctx);
    if (target) strike(target, bounce, { toughness: 2 });
  }
  for (const e of api.enemies(self)) strike(e, ctx.param('ult', 'pulse'), { toughness: 2 });
  if (ctx.eidolon >= 6 && spent >= E6.cap) for (const e of api.enemies(self)) strike(e, E6.pulse, { toughness: 0 });
}

/** The Assist Skill in her own turns is decided in wantsAssist, before this is asked. */
const himekoPolicy: RotationPolicy = {
  chooseAction(ctx) {
    if (!hasBuff(ctx.self, SEMAPHORE) && ctx.api.sp >= 1) return { slot: 'skill' };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const himekoNova: CharacterKit = {
  id: 'himekonova',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'a-star-that-lights-the-night',
  path: 'erudition',
  element: 'fire',
  meta: {
    gameVersion: '4.8',
    releasedIn: '4.4',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1510',
      'https://static.nanoka.cc/hsr/4.8/en/character/1510.json',
      'https://honkai-star-rail.fandom.com/wiki/Trailblaze,_By_Your_Side',
      'https://honkai-star-rail.fandom.com/wiki/Upraise_the_Vanward_Cresset',
      'https://honkai-star-rail.fandom.com/wiki/We,_Too,_Stride_the_Stars',
    ],
    // TODO: if somebody posts a test of an E0 Bronya's Skill on Himeko's own Assist Skill, check the order note below against it.
    notes: [
      "Confirmed by lee 2026-12-23: Order when somebody uses it: that turn ends first, with all its countdowns, then Starblazer attacks, then the user gets the extra turn from A4. Both cut in front of everything that waits. So a buff on Himeko that lasts until the end of her turn (Bronya's Skill) is already gone when her own Assist Skill hits. Bronya's needs E6 (1 more turn) to cover it; Sunday's 2 turns and Sparkle's Skill do.",
      "Confirmed by lee 2026-12-23: Assist Skill uses are ONE pool for the whole team: 1 use (E2: at most 2). The battle starts with 1, also at E2.",
      "Confirmed by lee 2026-12-23: Navigator's Semaphore, \"at the start of every turn\": the start of HIMEKO's own real turns, not everyone's. The use comes back before the 3 turns count down, so one Skill gives 3 of them. The same for E2's extra use.",
      "Confirmed by lee 2026-12-23: Whoever uses it, the attack is ONE action of Himeko: her ATK and buffs, her damage in the results, Skill DMG. Her \"after using a Skill\" effects (light cones, relics) trigger every time, on free ones too. For the user it is no Skill and no attack.",
      "Confirmed by lee 2026-12-23: Himeko gets the 18 Energy from every Assist Skill, also from teammates' and free ones. The user gets 4. Energy Regeneration Rate raises both: neither is on the wiki's list of effects it does not raise, and the text does not say \"a fixed 4\".",
      "Confirmed by lee 2026-12-23: With A2 she can use her own Assist Skill even when the pool is empty.",
      "Confirmed by lee 2026-12-23: Talent: RES PEN +20%, CRIT DMG +80% and ignoring Weakness Types are on from the start of the battle, for all her attacks. Only E4 waits for the first Assist Skill and then stays: 20% for the others and 10% more for her. (nanoka's short text ties the Talent to the Assist Skill; in test fights it makes no difference, because she uses one before her first attack.)",
      "Confirmed by lee 2026-12-23: A free Assist Skill is the weaker version (160% + 3 x 24%): only the one Himeko • Nova uses in her own turn is 200% + 4 x 32%. E1's extra random hit is for her own and the free ones, because she launches them, not for those a teammate uses. It is as big as the others of that version: 4 x 24% on a free one, 5 x 32% on her own.",
      "Confirmed by lee 2026-12-23: A Companion's protocol is on before the attack, so that attack already profits. It has no end: it stays until the other protocol replaces it. Verdict's two DMG bonuses add up to +200% for her Ultimate.",
      "Confirmed by lee 2026-12-23: Verdict counts Ultimates of the other characters, when they are over. Decimation counts every enemy an ally attack hits, once per attack and enemy, killed ones too: her attacks, follow-ups, memosprites and summons all count, DoTs and Additional DMG alone do not. Only the active protocol counts, the other counter waits.",
      "Confirmed by lee 2026-12-23: When the 2 free ones are used up, the counter stops at its maximum and the next free one starts right after her Ultimate.",
      "Confirmed by lee 2026-12-24, against the kit text (\"consumes all Charge\"): a free Assist Skill from Decimation only takes the Charge it needs, and the rest stays. So from E1 on (6 needed): 5 Charge + 5 enemies hit = 9, and 3 are left after the free one. What is left never expires, also not with the other protocol.",
      "Confirmed by lee 2026-12-24: The counters stop at 9 Charge and at 2 Ultimates on every Eidolon, although E1 needs only 6 and 1. When the free ones are used up they fill up to that maximum and wait for her Ultimate. From E1 on, 2 stored Ultimates then launch two free ones back to back.",
      "Confirmed by lee 2026-12-24: A free Assist Skill plays as soon as its counter is full: right after the action that filled it, before every Ultimate, follow-up and extra turn that waits, also the extra turn A4 gives a teammate (it used to wait at the back of the action queue). Only beams of her own Ultimate that wait for the next enemies come before it.",
      "Confirmed by lee 2026-12-23: Cerydra's Coup de Main works on the Assist Skill if Himeko has Peerage, whoever uses it and also on a free one: the attack plays twice, with 18 Energy and one Sail each. The use, the user's 4 Energy and E6's Source Energy count once.",
      "Confirmed by lee 2026-12-23: Her Territory is always up while she is on the field, and only one can exist: Phainon cannot transform and Castorice cannot summon Netherwing in her team.",
      "Confirmed by lee 2026-12-23: Characters who act by themselves cannot use the Assist Skill: Gilgamesh always, Mydei in Vendetta. Memosprites cannot use it either.",
      "Confirmed by lee 2026-12-23: Auto-play, Himeko: Skill when Navigator's Semaphore is not up (and there is a Skill Point), else the Assist Skill in every turn. She never uses her Basic ATK as long as A2 is on. Ultimate as soon as it is ready.",
      "Confirmed by lee 2026-12-23: Auto-play, teammates without a pick in the team planner: every Trailblaze Companion whose turn comes while a use is left. With no other Companion in the team, every teammate does. At E2 the others help too, but leave the last use to a Companion. Only in real turns, never in an extra turn.",
      "Confirmed by lee 2026-12-25: Picks in the team planner: 1 teammate, from E2 on up to 2. They use it in every real turn of their own while a use is left. With two picks it is first come, first served, but each uses only 1 until Himeko • Nova recovers uses; a single pick may use both. Himeko's own and the free ones are not affected. Gilgamesh cannot be picked.",
      "Confirmed by lee 2026-12-25: The picks have priority, but a use must not go to waste: another teammate takes one that is left if Himeko • Nova is the next character to have a turn after them.",
      'Confirmed by lee 2026-12-25: "The next character": enemies, summons and memosprites between that turn and hers do not matter.',
      'Confirmed by lee 2026-12-25: With two picks, one who has used theirs does not take the last use either, also right before her turn.',
      'Confirmed by lee 2026-12-25: A teammate who is not picked never gives up their turn for a use that is left. So at E0 and E1 only Trailblaze Companions take it (A4 gives their turn back), from E2 on everybody.',
      'Confirmed by lee 2026-12-25: A Companion who takes a use that is left also switches her protocol to theirs, although they were not picked.',
      "Confirmed by lee 2026-12-23: Auto-play, Ultimate: a Pulse as soon as Source Energy is full (3, E6: 6), else a beam: Pulse, 3 beams, Pulse, 3 beams, Pulse, Final Hit. Source Energy left over stays for the next Ultimate.",
      "Confirmed by lee 2026-12-23: If a beam or Pulse defeats everyone, no Final Hit is spent on the empty field. The beams that are left are fired at the next enemies as soon as they arrive, before anything else, with a Pulse and the one Final Hit of this Ultimate. With no beam left the Final Hit is lost.",
      "Confirmed by lee 2026-12-23: A2's 5 Energy are checked after Semaphore gave its use back, so she gets them in nearly every turn with Semaphore. Energy Regeneration Rate raises them.",
      "Confirmed by lee 2026-12-23: \"All allies\" (Semaphore's DMG, Decimation's CRIT DMG, E4's RES PEN) includes memosprites. E6's +75% Assist Skill DMG is always on.",
      "Confirmed by lee 2026-12-23: Technique: her Skill at the start of EVERY wave costs no Skill Point, refills all uses, starts Semaphore again and gives its 30 Energy. The sim has one wave so far; respawning enemies are no new wave.",
      "Confirmed by lee 2026-12-25: That Skill is the very first thing that happens, at the start of the battle and of every new wave, whatever her place in the team is. So the opening Techniques of teammates already deal 20% more DMG (Navigator's Semaphore).",
      "Confirmed by lee 2026-12-25: \"The very first thing\" is taken literally: also before every teammate's effect at battle start, and before Aha enters with the first Punchline. Only what is always on (stats, Traces, Eidolons, light cones and relics that need no trigger) is there already.",
      "Confirmed by lee 2026-12-25: Next to Hearthlorn (Technique on) she is not the First Mate yet when that Skill plays, so it does not trigger The Course Through Fog. Her next Skill does, and so does her Assist Skill, which counts as a Skill.",
      'No rework ("enhanced") kit and no EX Eidolon on nanoka; 4.7 and 4.8 have the same numbers.',
      'Energy (nanoka sp_base): Basic ATK 20, Skill 30, Ultimate 5, Assist Skill 18 for her, whoever uses it. The teammate who uses it gets 4.',
      'Toughness (nanoka show_stance_list / 3, wiki): Basic ATK 10; Assist Skill 10 to all + 5 per random hit; Ultimate: beam 2, pulse 2 to all + 2 per random hit, Final Hit 4 per hit. The Skill and the Technique reduce none.',
      'The Ultimate adds up to the tooltip: 6 beams, 3 pulses with 3 Source Energy and the Final Hit are 762% on one enemy without A6\'s bonus, 252% on the others.',
      'Hit split (wiki): the 2nd beam of every three lands as 4 x 25%.',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1125.432, atk: 756.756, def: 485.1, spd: 98 },
  ultResource: { key: 'energy', label: 'Energy', cost: 150, max: 150 },

  abilities: {
    basic: {
      name: 'Enkindle the First Lodestar',
      text: "Deals Fire DMG equal to 100% of Himeko • Nova's ATK to one enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, ...STRIKE });
      },
    },
    skill: {
      name: 'Upraise the Vanward Cresset',
      text:
        'Immediately recovers all Assist Skill uses and gains "Navigator\'s Semaphore" for 3 turns (it counts down at the start of her turns). While she has it, all allies\' DMG +20%, ' +
        'and at the start of every turn 1 Assist Skill use is recovered.',
      tags: [],
      target: 'self',
      energy: 30,
      params: { dmg: skill(0.2), turns: flat(3) },
      run(a) {
        recoverUses(a, usesCap(a));
        a.api.addBuff(a.self, { id: SEMAPHORE, name: "Navigator's Semaphore", kind: 'buff', dispellable: false, duration: a.param('skill', 'turns'), tick: 'holderTurnStart' }, { source: a.self });
      },
    },
    ult: {
      name: 'We, Too, Stride the Stars',
      text:
        'Takes control of "Starblazer" for 6 "Hyperluminal Particle Beams": each deals Fire DMG equal to 32% of her ATK to all enemies and gives 1 "Source Energy" (max 3). ' +
        '"Orbital Annihilation Pulse" consumes all Source Energy: 20% to all enemies, and with more than 1 point one random hit of 30% per point. ' +
        'After the last beam a Pulse follows, then the Final Hit: 3 random hits of 80%. If a beam or a Pulse defeats everyone, the Final Hit comes at once.',
      tags: ['ult'],
      target: 'allEnemies',
      energy: 5,
      toughness: { main: 2, all: 2 },
      params: { beams: flat(6), beam: skill(0.32), maxSource: flat(3), pulse: skill(0.2), bounce: skill(0.3), finalHits: flat(3), final: skill(0.8) },
      run(a) {
        if (a.traces.a6) gainSource(a, A6.source);
        starblazer(a, a.param('ult', 'beams'), (t, multiplier, opts) => a.hit(t, multiplier, { ...STRIKE, ...opts }));
      },
    },
    assistSkill: {
      name: 'Trailblaze, By Your Side',
      text:
        "Used by a teammate: Fire DMG equal to 160% of Himeko • Nova's ATK to all enemies and 3 random hits of 24%. Used by Himeko • Nova: 200% and 4 random hits of 32%. A free one is the weaker version. " +
        'Another Trailblaze Companion as the user also gives her one Special Effect. "Verdict" (Trailblazer, Dan Heng, Sunday): her DMG +100% and her Ultimate DMG +100% more; after teammates used 2 Ultimates she launches a free Assist Skill. ' +
        '"Decimation" (March 7th, Evernight, Welt, Himeko): all allies\' CRIT DMG +100% and their Skill CRIT DMG +100% more; every enemy hit by allies is 1 Charge, at 9 Charge she launches a free Assist Skill. ' +
        'At most 2 free ones until she uses her Ultimate again.',
      tags: ['skill'],
      target: 'allEnemies',
      countsAs: 'skill',
      energy: 18,
      toughness: { main: 10, all: 10 },
      params: {
        dmg: skill(1.6), bounces: flat(3), bounce: skill(0.24),
        dmgOwn: skill(2), bouncesOwn: flat(4),
        bounceOwn: table([0.18, 0.194, 0.208, 0.222, 0.236, 0.25, 0.2675, 0.285, 0.3025, 0.32, 0.334, 0.348, 0.362, 0.376, 0.39]),
        free: flat(2),
        verdictDmg: skill(1), verdictUlt: skill(1), verdictUlts: flat(2),
        decimation: skill(1), decimationSkill: skill(1), charge: flat(9),
      },
      displayName(ctx) {
        const use = ctx.api.assistSkill;
        if (!use || use.user?.id === ctx.self.id) return undefined;
        return `Trailblaze, By Your Side (${use.user ? `used by ${use.user.name}` : 'free'})`;
      },
      run: assistAttack,
    },
    talent: {
      name: 'Of Fire and Far Faring',
      text:
        'While she is on the field the Territory "Starblazer Visioscape" is up and the team has 1 Assist Skill use. Using the Assist Skill counts as Himeko • Nova using her Skill. She gains All-Type RES PEN +20% and CRIT DMG +80%, ' +
        'her attacks ignore Weakness Types when they reduce Toughness. Other characters who use the Assist Skill regenerate 4 Energy.',
      tags: [],
      target: 'none',
      params: { critDmg: skill(0.8), resPen: skill(0.2), energy: flat(4) },
    },
    technique: {
      name: 'Starcharter Cruise',
      text: 'After entering combat, uses her Skill 1 time at the start of each wave.',
      tags: ['technique'],
      target: 'none',
      params: {},
    },
  },

  // From E2 on there are 2 uses and everybody gets the turn back, so two teammates can share them (lee 2026-12-25).
  buffTarget: { label: 'Assist Skill user', uses: 'who you pick goes first', auto: 'Trailblaze Companions first, else everyone', secondFrom: 2, spendsTurn: true },

  traces: {
    minor: { atkPct: 0.28, critRate: 0.12, fireDmgBoost: 0.08 },
    a2: { name: 'Whither, the Last and First Men?', text: 'Her own Assist Skill does not consume uses. If the uses are at the cap when her turn starts, she regenerates 5 Energy.' },
    a4: { name: "Hark! The Express's Pulse Roars", text: 'Another Trailblaze Companion who uses the Assist Skill gains 1 extra turn, in which their Ultimate can be used. That extra turn cannot give another one.' },
    a6: { name: 'The Silver Rail, Hushed in Antiquity', text: 'Her Ultimate gives 3 Source Energy at once. A Pulse with 3 or more Source Energy: the random hits deal 60% instead of 30%.' },
  },

  eidolons: {
    1: { name: 'That Which We Stride Is the Trailblaze', text: 'One more free Assist Skill (3). "Verdict" needs 1 Ultimate less, "Decimation" 3 Charge less. An Assist Skill she launches has 1 more random hit.' },
    2: { name: 'The Colors We Never Strike', text: 'Assist Skill uses: cap 2, and "Navigator\'s Semaphore" recovers 1 more at the start of each turn. Ultimate and Assist Skill deal 130% of the original DMG. A4\'s extra turn also works for characters who are no Trailblaze Companion.' },
    3: { name: 'We Who Are Starborn Muse Starward', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Let No Skyward Hand Stay Unheld', text: "The Talent's All-Type RES PEN applies to all allies, and Himeko • Nova gets 10% more." },
    5: { name: 'To Cross the Cosmos and Beyond', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'Ours Is the Oath to Sail Starward', text: 'Fire RES PEN +20%, Source Energy cap 6. Assist Skill DMG +75%, and every Assist Skill gives 1 Source Energy. Beams give 1 more. A Pulse with 6 Source Energy also deals 160% to all enemies.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const me = (u: UnitState) => u.id === self.id;
    const onField = () => self.alive && !isDeparted(self);
    const team = (u: UnitState) => u.side === self.side && isTeamUnit(u) && onField();
    self.data[TERRITORY] = true;
    self.data[FREE_USED] = 0;
    self.data[ASSISTED] = false;
    self.data[BEAMS_WAIT] = false;
    self.data[USED_BY] = [];
    self.resources[ASSIST_USES] = 1;
    self.resources[SOURCE] = 0;

    api.offerAssistSkill(self, {
      wants: (user, extraTurn) => wantsAssist(ctx, user, extraTurn),
      use: (user, extraTurn) => useAssist(ctx, user, extraTurn),
    });

    // Auras: Semaphore, Decimation, the Talent.
    api.addAura(self, SEMAPHORE, (u) => team(u) && hasBuff(self, SEMAPHORE), [{ stat: 'dmgBoost', value: ctx.param('skill', 'dmg') }]);
    api.addAura(self, PROTOCOL.decimation, (u) => team(u) && hasBuff(self, PROTOCOL.decimation), [
      { stat: 'critDmg', value: ctx.param('assistSkill', 'decimation') },
      { stat: 'critDmg', value: ctx.param('assistSkill', 'decimationSkill'), when: { tags: ['skill'] } },
    ]);
    // The Talent is on from the start of the battle; E4 (its RES PEN for the team, 10% more for her) from the first Assist Skill on (lee 2026-12-23).
    const resPen = ctx.param('talent', 'resPen');
    api.addAura(self, VISIOSCAPE, me, [{ stat: 'critDmg', value: ctx.param('talent', 'critDmg') }, { stat: 'resPen', value: resPen }]);
    if (ctx.eidolon >= 4) {
      const assisted = () => self.data[ASSISTED] === true;
      api.addAura(self, `${VISIOSCAPE}.e4`, (u) => team(u) && !me(u) && assisted(), [{ stat: 'resPen', value: resPen }]);
      api.addAura(self, `${VISIOSCAPE}.e4self`, (u) => me(u) && assisted(), [{ stat: 'resPen', value: E4_SELF }]);
    }
    const assistHit = { custom: (q: { hit?: { slot?: string } }) => q.hit?.slot === 'assistSkill' };
    api.addAura(self, 'himekonova.eidolons', me, [
      ...(ctx.eidolon >= 2 ? [{ stat: 'finalDmgBoost' as const, value: E2.final, when: { tags: ['ult' as const] } }, { stat: 'finalDmgBoost' as const, value: E2.final, when: assistHit }] : []),
      ...(ctx.eidolon >= 6 ? [{ stat: 'fireResPen' as const, value: E6.resPen }, { stat: 'dmgBoost' as const, value: E6.assistDmg, when: assistHit }] : []),
    ]);

    // Technique: before every other opening effect of the wave (lee 2026-12-25).
    ctx.on('waveOpening', () => {
      if (ctx.techniqueUsed) api.useAbility(self, 'skill');
    });

    ctx.on('turnStart', ({ unit }) => {
      if (!me(unit)) return;
      // Before Semaphore counts down, so its last turn start still recovers a use (wiki).
      if (hasBuff(self, SEMAPHORE)) recoverUses(ctx, ctx.eidolon >= 2 ? 2 : 1);
      if (ctx.traces.a2 && assistUses(self) >= usesCap(ctx)) api.gainEnergy(self, A2_ENERGY);
    });

    // Companion Protocols.
    ctx.on('afterAttack', (info) => {
      if (info.unit.side === self.side && info.assist?.cause !== 'decimation') count(ctx, 'decimation', attackedEnemies(self, info.hits).length);
    });
    ctx.on('afterAction', ({ unit, slot, kind }) => {
      if (slot !== 'ult' || kind !== 'ult' || unit.side !== self.side || unit.kind !== 'character') return;
      if (me(unit)) {
        self.data[FREE_USED] = 0;
        launchFree(ctx);
      } else count(ctx, 'verdict', 1);
    });
  },

  policy: himekoPolicy,
};
