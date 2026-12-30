/**
 * The battle engine. Implements BattleApi (src/core/types.ts) so kit scripts can act on the
 * battle, and runs the turn loop on top of the AV Timeline.
 *
 * Reading order if you are new to this file:
 *   1. constructor / addCharacter / addEnemy: how units are created
 *   2. run(): the main loop (who acts next, move time, take the turn, resolve the queue)
 *   3. characterTurn / enemyTurn: what happens inside one turn
 *   4. dealDamage: one hit, including Toughness, Weakness Break and kills
 *   5. triggerBreak / enemy turn start: Break effects (Bleed, Burn, Freeze, ...)
 *
 * A new interpretation that still needs checking gets a GUESS comment. None are open now.
 */

import {
  ACTION_GAUGE,
  AHA_BASE_SPD,
  AHA_SPD_SHARES,
  BREAK_DEBUFF_BASE_CHANCE,
  CONVERTED_SUPER_BREAK_BASE,
  BREAK_DELAY,
  BREAK_EFFECT_DURATION,
  BREAK_EFFICIENCY_MULT_CAP,
  CERTIFIED_BANGER_START,
  CERTIFIED_BANGER_TURNS,
  ENEMY_BASE_RES,
  ENERGY_BASIC,
  ENERGY_KILL,
  ENERGY_SKILL,
  ENERGY_ULT,
  ENTANGLEMENT_DELAY,
  ENTANGLEMENT_MAX_STACKS,
  FINALITY_ENERGY_MAX,
  FREEZE_THAW_ADVANCE,
  IMPRISONMENT_DELAY,
  IMPRISONMENT_SPD_DOWN,
  SP_MAX_DEFAULT,
  SP_START,
  WIND_SHEAR_MAX_STACKS,
  WIND_SHEAR_STACKS_ELITE,
  WIND_SHEAR_STACKS_NORMAL,
  cycleAt,
} from '../core/constants';
import {
  breakDamage,
  breakDotDamage,
  computeHit,
  contraBreakDamage,
  elationDamage,
  superBreakDamage,
  weakenMultiplier,
  type CritMode,
  type DefenderZones,
} from '../core/damage';
import { buildStaticSheet, scaleModifiers, sumStat, type ModifierSource } from '../core/stats';
import type {
  AbilityContext,
  AbilityDef,
  AbilitySlot,
  ActionInfo,
  ActionKind,
  AhaInstant,
  AddBuffOptions,
  BaseStats,
  BattleApi,
  BattleEventName,
  BattleEvents,
  BattleLogEntry,
  BuffDef,
  BuffInstance,
  CharacterBuild,
  CharacterKit,
  ContraToughness,
  DamageBreakdown,
  DamageRequest,
  DamageResult,
  DamageTag,
  Element,
  EnemyDef,
  ExtraToughness,
  EventHandler,
  HitInfo,
  KitContext,
  LightConeDef,
  MemospriteAction,
  MemospriteDef,
  QueuedAbility,
  QueuedAction,
  QueueFollowUpOptions,
  RelicSetDef,
  RotationPolicy,
  StatKey,
  StatModifier,
  StatQuery,
  StatReadOptions,
  TargetPriority,
  TargetType,
  UnitState,
  SummonDef,
  AssistOffer,
  AssistUse,
} from '../core/types';
import { BREAK_UPGRADE_FLAG, CONTRA_BREAK_STATE_FLAG, CANNOT_ACT_FLAG, CANNOT_BE_ADVANCED_FLAG, cannotAct, CERTIFIED_BANGER_FLAG, COUP_DE_MAIN_FLAG, DEPARTED_FLAG, DIRECT_UPGRADE_FLAG, isDeparted, NO_ALLY_ADVANCE_FLAG, PATH_TAUNT, ULT_AS_FOLLOW_UP_FLAG, WEAKNESS_PROTECTED_FLAG, ZERO_DEF_FLAG } from '../core/types';
import { damageTypeOf } from '../core/damageType';
import { isAttackDamage } from '../kits/helpers';
import { createAbilityContext, createKitContext, createLightConeContext, defaultPolicy } from '../kits/runtime';
import { Timeline } from './timeline';
import type { HpEvent, SimAction, SimEvent, TurnMark } from './sim-types';

/**
 * Energy an ally gets when hit by an enemy attack, when the enemy does not set `hitEnergy`.
 * In the game each enemy attack gives 5, 10, 15, 20 or 25 (confirmed by lee); 10 is the
 * training dummy's value.
 */
export const ENEMY_HIT_ENERGY = 10;

/** Safety limit on actions in one turn (abilities with endsTurn: false, like Qingque's Skill). */
const MAX_ACTIONS_PER_TURN = 20;

/** Target types that mean "used on enemies" (Coup de Main, 3.5). */
const ENEMY_TARGETS: ReadonlySet<TargetType> = new Set<TargetType>(['singleEnemy', 'blast', 'allEnemies', 'bounce']);

export interface BattleOptions {
  /** 'expected' (average crits, deterministic) is best for comparing teams. */
  critMode?: 'expected' | 'rolled';
  seed?: number;
  maxSp?: number;
  /** Stop when time passes this AV. */
  maxAv: number;
  /** How auto-battle picks single-target attacks. Default 'lowestHpPct'. */
  targeting?: TargetPriority;
  /**
   * Who uses their Ultimate first when several are ready: positions in the team (0 = first member), highest priority
   * first. Left out = automatic: first ready, first used (team order on a tie), and an Ultimate that gives teammates
   * Energy waits for the ones that get it (holdEnergyUlts).
   */
  ultOrder?: number[];
}

export interface TeamMemberInput {
  kit: CharacterKit;
  build: CharacterBuild;
  lightCone?: LightConeDef;
  /** Definitions of the relic sets in build.relicSets. */
  relicSets?: RelicSetDef[];
  /**
   * Who a kit with `buffTarget` buffs: a position in the team (0 = first member). It arrives in the kit as
   * `self.data.skillTargetId`. Left out = the kit's automatic pick.
   */
  buffTarget?: number;
  /** A second pick, `self.data.secondTargetId`, for kits with `buffTarget.secondFrom` (Himeko • Nova from E2 on). Ignored below that Eidolon. */
  secondTarget?: number;
}

export interface EnemyInput {
  def: EnemyDef;
  /** Needed when the same enemy appears twice. Defaults to def.id. */
  id?: string;
  /**
   * When this enemy dies, a fresh copy of it takes its place in the line (like the endless
   * reinforcements in Pure Fiction). Used to test on-kill effects such as Seele's Resurgence.
   */
  respawn?: boolean;
  /** How many times it may come back. Leave out for no limit. */
  maxRespawns?: number;
}

/** Where an enemy stands and where it came from, kept for the results. */
export interface EnemySpawnInfo {
  /** Position in the enemy line, 0 = leftmost. A respawn takes the position of the one it replaces. */
  line: number;
  /** 0 for the enemy present at the start, 1 for its first respawn, and so on. */
  generation: number;
  spawnedAt: number;
  defeatedAt?: number;
  killerId?: string;
}

/** Engine-only data about a unit that kits do not see. */
interface Internal {
  slot: number;
  level: number;
  base: BaseStats;
  modifiers: StatModifier[];
  taunt: number;
  kit?: CharacterKit;
  build?: CharacterBuild;
  /** Team position of the ally picked as buff target (TeamMemberInput.buffTarget). */
  buffTarget?: number;
  /** The same for TeamMemberInput.secondTarget. */
  secondTarget?: number;
  ctx?: KitContext;
  policy?: RotationPolicy;
  enemy?: EnemyDef;
  /** For enemies: the input it was made from (used to respawn it) and its place in the line. */
  enemyInput?: EnemyInput;
  spawn?: EnemySpawnInfo;
  /** For summons (Lightning-Lord): what it does and who owns it. */
  summon?: { def: SummonDef; owner: UnitState };
  /** For memosprites (3.0): what it does and its memomaster. */
  memo?: { def: MemospriteDef; owner: UnitState };
  /** For characters: the always-on stat sources by label (a memosprite inherits most of them, 3.0). */
  sheet?: ModifierSource[];
  /** Buff instance ids applied during this unit's current turn (they skip one countdown). */
  freshBuffs: Set<BuffInstance>;
}

interface Aura {
  sourceId: string;
  id: string;
  appliesTo: (u: UnitState) => boolean;
  modifiers: StatModifier[];
}

/** The action currently being resolved, so hits know which SimEvent to add to. */
interface ActionRecord {
  event: SimEvent;
  kit?: CharacterKit;
  slot?: AbilitySlot;
  mainTarget?: UnitState;
  hits: DamageResult[];
  hitTargets: Set<UnitState>;
  /** The action of a summon on its own turn (Lightning-Lord, the Souldragon). Only for the damage type in the results. */
  bySummon?: boolean;
  /**
   * The attack going on inside an ability: what beforeAttack / afterAttack report, and its hits so far. A joint attack
   * is two of these in one action (see memospriteHalf).
   */
  attack?: { info: ActionInfo; tags: readonly DamageTag[]; hits: DamageResult[] };
  /** The second half of a joint follow-up (4.4) is part of the action of this record. */
  partOf?: ActionRecord;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** "Direct DMG" (5.0 glossary): Basic ATK, Skill, Ultimate, Follow-Up ATK and Assist Skill DMG (an Assist Skill is tagged 'skill'). */
const DIRECT_DMG: readonly DamageTag[] = ['basic', 'skill', 'ult', 'followUp', 'counter'];
/** Damage with a formula of its own, or no part of an ability's own DMG: never Direct DMG. */
const NOT_DIRECT_DMG: readonly DamageTag[] = ['dot', 'break', 'superBreak', 'additional', 'trueDmg', 'elation'];

const BREAK_BUFF = {
  physical: 'break.bleed',
  fire: 'break.burn',
  lightning: 'break.shock',
  wind: 'break.windShear',
  ice: 'break.freeze',
  quantum: 'break.entanglement',
  imaginary: 'break.imprisonment',
} as const satisfies Record<Element, string>;
/** The Break debuffs that are DoTs: Bleed, Burn, Shock and Wind Shear. */
const BREAK_DOTS = new Set<string>([BREAK_BUFF.physical, BREAK_BUFF.fire, BREAK_BUFF.lightning, BREAK_BUFF.wind]);

const hasFlag = (u: UnitState, flag: string): boolean => u.buffs.some((b) => b.def.flags?.includes(flag));

/** The buff BattleApi.departTeammates puts on every teammate (3.4). */
const OFF_FIELD_BUFF = 'engine.departedByTeammate';

/**
 * How many steps of the action queue may meet fresh respawns while no Action Value passes. After that the replacements wait for the next
 * turn. Endless fodder plus Energy for every kill can otherwise pay for the next Ultimate forever (4.2, Evanescia E6 against 5 respawning
 * mobs). Every normal fight stays far below it.
 */
const MAX_RESPAWN_CHAIN = 50;

/** One entry of Battle.actionQueue. */
type QueuedEntry =
  /** `during` = the action that was playing when it was queued (QueueFollowUpOptions.oncePerAction). */
  | { type: 'followUp'; unit: UnitState; action: QueuedAction; during?: ActionRecord }
  | { type: 'extraTurn'; unit: UnitState; label?: string; allowUlt: boolean; sameTurn?: boolean; ultFirst?: boolean; onStart?: () => void; onEnd?: () => void }
  | { type: 'ult'; unit: UnitState }
  /** An extra turn of Aha (4.0). `unit` = Aha. */
  | { type: 'aha'; unit: UnitState; instant: AhaInstant }
  /** One Elation Skill without Aha (4.2). */
  | { type: 'elationSkill'; unit: UnitState; fixedPunchline?: number | (() => number); before?: () => void; after?: () => void }
  /** An Assist Skill (4.4). `unit` = its owner. `first` = it plays before every other entry, wherever it stands. */
  | { type: 'assist'; unit: UnitState; use: AssistUse; first?: boolean }
  /** The Finality Skill (5.0). `unit` = the Leader. */
  | { type: 'finality'; unit: UnitState }
  /** One step of queueAbilities (4.8). */
  | { type: 'ability'; unit: UnitState; step: QueuedAbility };

export class Battle implements BattleApi {
  readonly timeline = new Timeline();
  readonly units: UnitState[] = [];
  readonly events: SimEvent[] = [];
  /** HP and shield changes on allies (damage taken, heals, shields), for the survival results. */
  readonly hpEvents: HpEvent[] = [];
  /** Starts and ends of the turns on the allies' side, for the timeline. */
  readonly turnMarks: TurnMark[] = [];
  readonly log: BattleLogEntry[] = [];

  private _sp = SP_START;
  private _maxSp: number;
  private readonly internal = new Map<string, Internal>();
  private readonly auras: Aura[] = [];
  private readonly handlers = new Map<BattleEventName, EventHandler<BattleEventName>[]>();
  /**
   * Everything waiting to act after the current action, in the order it was queued:
   * follow-ups, extra turns and Ultimates share ONE first-in, first-out line.
   */
  private readonly actionQueue: QueuedEntry[] = [];
  /** Gauges frozen by departTeammates (3.4): unit id -> distance it still had to cover. */
  private readonly frozenGauges = new Map<string, number>();
  /** Unit whose extra turn (granted with allowUlt: false) is being played right now. */
  private ultLockedBy: UnitState | undefined;
  private current: ActionRecord | undefined;
  /** HP-loss packets (3.2, see asOneHpLoss): the current packet id and how deep the open packets go. */
  private hpPacketId = 0;
  private hpPacketDepth = 0;
  private actingUnit: UnitState | undefined;
  /** The turn that has a start mark and no end mark yet (see takeTurn). */
  private openTurn: { unit: UnitState; extra: boolean } | undefined;
  /** 3.5: the unit playing the free copy of a Coup de Main right now. */
  private copying: UnitState | undefined;
  /** Skill Points paid for a Coup de Main when the Skill was pressed (before the copy), and by whom; the original pays nothing more. */
  private coupPaid: { unit: UnitState; sp: number } | undefined;
  /** 4.4, Assist Skills: who lends one to the team, and the one being played. */
  private readonly assistOffers: { owner: UnitState; offer: AssistOffer }[] = [];
  private _assistSkill: AssistUse | undefined;
  /** 4.0, the Path of Elation: Aha's unit on the timeline (only with an Elation Skill in the team) and the team's Punchline. */
  private aha: UnitState | undefined;
  /** addAhaSpd: more SPD for Aha until the next Aha Instant ends. */
  private ahaSpdBoost = 0;
  private _punchline = 0;
  private _ahaInstant: AhaInstant | undefined;
  /** Fixed Punchline of a single Elation Skill without Aha (queueElationSkill). */
  private soloPunchline: number | undefined;
  /** Numbers the Certified Banger buffs, so each one keeps its own duration. */
  private bangers = 0;
  /** 5.0, the Path of Finality: the team's Finality Energy, and the Finality Chorus going on (its countdown stands on the timeline). */
  private _finalityEnergy = 0;
  private chorus: { leader: UnitState; countdown: UnitState } | undefined;
  private readonly random: () => number;
  private readonly critMode: CritMode;
  private readonly maxAv: number;
  private readonly targeting: TargetPriority;
  private readonly ultOrder: number[] | undefined;
  private started = false;
  /** Enemies that died and will come back once the current action has finished. */
  private readonly pendingRespawns: UnitState[] = [];
  private chain = { av: 0, steps: 0 };

  constructor(opts: BattleOptions) {
    this._maxSp = opts.maxSp ?? SP_MAX_DEFAULT;
    this.random = mulberry32(opts.seed ?? 1);
    this.critMode = opts.critMode === 'rolled' ? 'crit' : 'expected';
    this.maxAv = opts.maxAv;
    this.targeting = opts.targeting ?? 'lowestHpPct';
    this.ultOrder = opts.ultOrder;
  }

  // =====================================================================
  // Setup
  // =====================================================================

  addCharacter(m: TeamMemberInput): UnitState {
    const slot = this.units.filter((u) => u.side === 'ally' && u.kind === 'character').length;
    const { base, sources } = buildStaticSheet(m.kit, m.build, m.lightCone, m.relicSets ?? []);
    const modifiers = sources.flatMap((x) => x.modifiers);
    const id = this.uniqueId(m.kit.id);
    const res = m.kit.ultResource;
    const unit: UnitState = {
      id,
      defId: m.kit.id,
      name: m.kit.name,
      side: 'ally',
      kind: 'character',
      element: m.kit.element,
      path: m.kit.path,
      level: 80,
      ...(m.kit.participantId !== undefined ? { participantId: m.kit.participantId } : {}),
      hp: 0,
      energy: 0,
      resources: {},
      toughness: 0,
      maxToughness: 0,
      broken: false,
      weaknesses: [],
      alive: true,
      buffs: [],
      data: {},
    };
    this.internal.set(id, {
      slot,
      level: 80,
      base,
      modifiers,
      taunt: m.kit.taunt ?? PATH_TAUNT[m.kit.path],
      kit: m.kit,
      build: m.build,
      buffTarget: m.buffTarget,
      secondTarget: m.secondTarget,
      sheet: sources,
      freshBuffs: new Set(),
    });
    this.units.push(unit);
    unit.hp = this.maxHp(unit);
    if (res.key === 'energy') unit.energy = res.start ?? res.max * 0.5;
    else {
      unit.energy = 0;
      unit.resources[res.key] = res.start ?? 0;
    }
    const ctx = createKitContext(this, unit, m.kit, m.build, (e, h) => this.on(e, h));
    const meta = this.internal.get(id)!;
    meta.ctx = ctx;
    meta.policy = m.kit.policy ?? defaultPolicy;
    this.timeline.add(id, this.total(unit, 'spd'), slot);
    // Scripts run after every unit exists, in start().
    return unit;
  }

  addEnemy(e: EnemyInput): UnitState {
    const line = this.units.filter((u) => u.side === 'enemy').length;
    return this.createEnemy(e, line, 0, this.units.length);
  }

  /**
   * Builds one enemy unit and puts it on the timeline with a full Action Gauge, so its first turn
   * comes 10000 / SPD AV after it appears. `insertAt` is its index in this.units, which decides
   * who stands next to whom (adjacent() and Blast read the enemy line in that order).
   */
  private createEnemy(e: EnemyInput, line: number, generation: number, insertAt: number): UnitState {
    const id = this.uniqueId(e.id ?? e.def.id);
    const d = e.def;
    const unit: UnitState = {
      id,
      defId: d.id,
      name: d.name,
      side: 'enemy',
      kind: 'enemy',
      level: d.level,
      hp: d.baseStats.hp,
      energy: 0,
      resources: {},
      toughness: d.toughness,
      maxToughness: d.toughness,
      broken: false,
      weaknesses: [...d.weaknesses],
      nativeWeaknesses: [...d.weaknesses],
      rank: d.rank,
      alive: true,
      buffs: [],
      data: {},
    };
    const modifiers: StatModifier[] = [];
    if (d.effectRes) modifiers.push({ stat: 'effectRes', value: d.effectRes });
    this.internal.set(id, {
      slot: line,
      level: d.level,
      base: { hp: d.baseStats.hp, atk: d.baseStats.atk, def: d.baseStats.def ?? 200 + 10 * d.level, spd: d.baseStats.spd },
      modifiers,
      taunt: 0,
      enemy: d,
      enemyInput: e,
      spawn: { line, generation, spawnedAt: this.timeline.av },
      freshBuffs: new Set(),
    });
    this.units.splice(insertAt, 0, unit);
    // Ties: the game breaks them with the hidden decimals of SPD and AV (confirmed by lee), and
    // the timeline already keeps full precision (SPD is never rounded). Only an exact tie, which
    // needs identical SPD and gauge, falls back to this order: allies first, then enemies.
    this.timeline.add(id, this.total(unit, 'spd'), 100 + line);
    return unit;
  }

  /** Rank of an enemy unit ('normal' = fodder), or undefined for allies. */
  enemyRank(u: UnitState): EnemyDef['rank'] | undefined {
    return this.internal.get(u.id)?.enemy?.rank;
  }

  /** Line position, respawn count and death time of an enemy, or undefined for allies. */
  spawnInfo(u: UnitState): EnemySpawnInfo | undefined {
    return this.internal.get(u.id)?.spawn;
  }

  /**
   * Brings back the enemies queued in pendingRespawns. Each new copy stands right after the
   * dead one in this.units, so it takes the same place in the line.
   * Confirmed by lee (2026-12-19): reinforcements enter once the action that killed them has finished, before any
   * queued follow-up, Ultimate or extra turn (so Seele's Resurgence turn can target them).
   * Confirmed by lee (2026-12-17): they enter with a full Action Gauge and are not affected by
   * Techniques or other battle-start effects that the first enemies got.
   */
  private flushRespawns(): void {
    const entered: UnitState[] = [];
    while (this.pendingRespawns.length > 0) {
      const dead = this.pendingRespawns.shift()!;
      const m = this.meta(dead);
      if (!m.enemyInput || !m.spawn) continue;
      const unit = this.createEnemy(m.enemyInput, m.spawn.line, m.spawn.generation + 1, this.units.indexOf(dead) + 1);
      const created = this.meta(unit);
      if (created.enemy?.setup && this.started) created.enemy.setup(this.enemyContext(unit));
      this.log.push({ type: 'note', av: this.av, unitId: unit.id, text: `${unit.name} enters the battle (respawn ${created.spawn!.generation})` });
      this.emit('unitSpawned', { unit, replaces: dead });
      entered.push(unit);
    }
    if (entered.length > 0) this.emit('enemiesEntered', { units: entered });
  }

  /** Counts the queue's steps at one moment of the timeline (see MAX_RESPAWN_CHAIN). */
  private respawnsMayEnter(): boolean {
    if (this.chain.av !== this.av) this.chain = { av: this.av, steps: 0 };
    return ++this.chain.steps <= MAX_RESPAWN_CHAIN;
  }

  private uniqueId(base: string): string {
    let id = base;
    let n = 2;
    while (this.internal.has(id)) id = `${base}#${n++}`;
    return id;
  }

  private meta(u: UnitState): Internal {
    const m = this.internal.get(u.id);
    if (!m) throw new Error(`Unknown unit ${u.id}`);
    return m;
  }

  // =====================================================================
  // Events
  // =====================================================================

  on<E extends BattleEventName>(event: E, handler: EventHandler<E>): void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler as EventHandler<BattleEventName>);
    this.handlers.set(event, list);
  }

  private emit<E extends BattleEventName>(event: E, payload: BattleEvents[E]): void {
    for (const h of this.handlers.get(event) ?? []) (h as EventHandler<E>)(payload);
  }

  // =====================================================================
  // Main loop
  // =====================================================================

  /** Run kit/LC/relic setup scripts, fire waveOpening, battleStart and waveStart, and allow Ultimates before turn 1. */
  start(members: TeamMemberInput[] = []): void {
    if (this.started) return;
    this.started = true;
    this.assignBuffTargets();
    for (const u of this.units) {
      const m = this.meta(u);
      if (m.kit && m.ctx) {
        m.kit.setup?.(m.ctx);
        const member = members.find((x) => x.kit === m.kit);
        if (member?.lightCone && m.build?.lightCone && member.lightCone.path === m.kit.path) {
          member.lightCone.passive.setup?.(createLightConeContext(m.ctx, member.lightCone, m.build.lightCone.superimposition));
        }
        for (const eq of m.build?.relicSets ?? []) {
          const set = member?.relicSets?.find((s) => s.id === eq.id);
          if (!set) continue;
          set.bonuses[2].setup?.(m.ctx);
          if (eq.pieces === 4) set.bonuses[4]?.setup?.(m.ctx);
        }
      }
      if (m.enemy?.setup) {
        m.enemy.setup(this.enemyContext(u));
      }
    }
    // Before anything else, so every other opening effect already profits from it (lee 2026-12-25, Himeko • Nova's Technique).
    this.emit('waveOpening', { wave: 1 });
    this.enterElation();
    this.emit('battleStart', {});
    this.emit('waveStart', { wave: 1 });
    const starter = this.units.find((u) => u.alive && u.side === 'ally' && u.kind === 'character' && this.startsFight(u));
    if (starter) {
      // Nothing else reduces Toughness before the first turn, so what is missing now is the opening attack's work.
      const hits = this.enemies(starter).map((target) => ({ target, toughness: target.maxToughness - target.toughness })).filter((h) => h.toughness > 1e-9);
      this.emit('openingAttack', { unit: starter, hits });
    }
    this.resolveQueue();
  }

  /**
   * Hand every kit the teammate(s) picked as its buff target. A position with nobody (else) on it, or with somebody who can never do it
   * (BuffTargetDef.spendsTurn), counts as not picked. No pick left = the automatic pick.
   */
  private assignBuffTargets(): void {
    const team = this.units.filter((u) => u.side === 'ally' && u.kind === 'character');
    for (const u of team) {
      const { buffTarget, secondTarget, kit, build } = this.meta(u);
      const rules = kit!.buffTarget;
      const pick = (at: number | undefined): string | undefined => {
        const target = at === undefined ? undefined : team[at];
        const cannot = rules?.spendsTurn && target && this.meta(target).kit!.actsAutomatically === true;
        return target && target !== u && !cannot ? target.id : undefined;
      };
      const first = pick(buffTarget);
      if (first) u.data.skillTargetId = first;
      const second = rules?.secondFrom !== undefined && build!.eidolon >= rules.secondFrom ? pick(secondTarget) : undefined;
      if (second) u.data.secondTargetId = second;
    }
  }

  /** Run until the AV limit or until every enemy is defeated. */
  run(): void {
    this.start();
    for (let guard = 0; guard < 100_000; guard++) {
      this.flushRespawns(); // the ones MAX_RESPAWN_CHAIN held back
      if (this.enemiesOf('ally').length === 0) return;
      const next = this.timeline.peek();
      if (!next) return;
      if (this.timeline.av + next.inAv > this.maxAv + 1e-9) return;
      this.timeline.elapse(next.inAv);
      const unit = this.unit(next.id)!;
      this.takeTurn(unit, false);
      this.resolveQueue();
    }
    throw new Error('Battle loop guard hit: something keeps granting turns forever.');
  }

  /**
   * After any action, play the queue one entry at a time, oldest first, until it is empty.
   * Follow-ups, extra turns and Ultimates all wait in the same line (confirmed by lee,
   * 2026-12-17; a follow-up counts as an automatic attack in an extra turn):
   *  - An Ultimate that becomes ready during an extra turn or follow-up waits for it to end.
   *  - Two extra turns triggered with an Ultimate pressed in between play as
   *    extra turn 1 -> Ultimate -> extra turn 2.
   * Anything triggered while an entry plays joins the back of the line.
   * One entry jumps the line: an Assist Skill queued with `first`.
   * `goOn` (3.4): stop as soon as it answers false; the rest of the line waits.
   */
  private resolveQueue(goOn?: () => boolean): void {
    for (let guard = 0; guard < 1000; guard++) {
      if (goOn && !goOn()) return;
      if (this.respawnsMayEnter()) this.flushRespawns();
      if (this.enemiesOf('ally').length === 0) return;
      // Ultimates that became ready during the action that just ended join the line now.
      this.queueReadyUlts();
      // Teammates a Territory sent away (3.4, Phainon) cannot act: their entries stay in line until they are back.
      // An Assist Skill queued with `first` goes before all of them (lee 2026-12-24, Himeko • Nova's free ones).
      const first = this.actionQueue.findIndex((x) => x.type === 'assist' && x.first && !cannotAct(x.unit));
      const at = first >= 0 ? first : this.actionQueue.findIndex((x) => (x.type === 'aha' ? this.elationCast().length > 0 : !cannotAct(x.unit)));
      if (at < 0) return;
      const next = this.actionQueue.splice(at, 1)[0]!;
      if (next.type === 'followUp') {
        if (next.unit.alive && !next.action.cancelled?.()) {
          const { unit, action } = next;
          // An automatic use of the Skill (Seele) can start a Coup de Main too (lee 2026-12-22).
          if (action.uses) this.withCoupDeMain(unit, action.uses, () => this.runFollowUp(unit, action));
          else this.runFollowUp(unit, action);
        }
      } else if (next.type === 'extraTurn' && next.ultFirst && this.ultIsWanted(next.unit)) {
        // 4.8: "an extra turn in which the Ultimate can be used": the Ultimate first, the extra turn stays right behind it.
        const waiting = this.actionQueue.findIndex((x) => x.type === 'ult' && x.unit === next.unit);
        if (waiting >= 0) this.actionQueue.splice(waiting, 1);
        this.actionQueue.unshift({ ...next, ultFirst: false });
        this.castQueuedUlt(next.unit);
      } else if (next.type === 'extraTurn') {
        if (next.unit.alive) {
          const prevLock = this.ultLockedBy;
          if (!next.allowUlt) this.ultLockedBy = next.unit;
          next.onStart?.();
          this.takeTurn(next.unit, true);
          next.onEnd?.();
          this.ultLockedBy = prevLock;
        }
      } else if (next.type === 'aha') {
        this.playAhaInstant(next.instant);
      } else if (next.type === 'elationSkill') {
        if (next.unit.alive) next.before?.();
        this.playElationSkill(next.unit, typeof next.fixedPunchline === 'function' ? next.fixedPunchline() : next.fixedPunchline);
        if (next.unit.alive) next.after?.();
      } else if (next.type === 'finality') {
        this.useFinalitySkill(next.unit);
      } else if (next.type === 'assist') {
        this.playAssistSkill(next.unit, next.use);
      } else if (next.type === 'ability') {
        if (next.unit.alive) {
          next.step.before?.();
          this.performAbility(next.unit, next.step.slot, next.step.target?.(), 'linked', next.step.cause);
          next.step.after?.();
        }
      } else {
        this.castQueuedUlt(next.unit);
      }
    }
    throw new Error('Queue guard hit: follow-ups or ults keep triggering each other.');
  }

  /** One turn, with its start and end marks for the timeline. */
  private takeTurn(unit: UnitState, extra: boolean): void {
    // Characters and memosprites. Summons and Aha add their own marks (summonTurn, playAhaInstant); enemies get none.
    if (unit.side !== 'ally' || (unit.kind !== 'character' && unit.kind !== 'memosprite')) {
      this.playTurn(unit, extra);
      return;
    }
    // A turn can hold another one: an extra turn may play between two Skills of Archer's chain.
    const outer = this.openTurn;
    this.openTurn = { unit, extra };
    this.markTurn('start');
    this.playTurn(unit, extra);
    this.markTurn('end');
    this.openTurn = outer;
  }

  /** Adds a mark for the open turn. After 'end' it is closed, so a turn that was cut short is not ended twice. */
  private markTurn(phase: 'start' | 'end'): void {
    if (!this.openTurn) return;
    const { unit, extra } = this.openTurn;
    this.addTurnMark(extra ? 'extraTurn' : 'turn', phase, unit);
    if (phase === 'end') this.openTurn = undefined;
  }

  private addTurnMark(kind: TurnMark['kind'], phase: TurnMark['phase'], unit: UnitState, credit = this.creditOf(unit)): void {
    this.turnMarks.push({ av: this.av, kind, phase, actorId: credit.id, name: unit.name, at: this.events.length });
  }

  /**
   * One turn. Extra turns are NOT real turns (rule from lee, 2026-12-17, for every kit unless a
   * kit says otherwise): no Action Gauge reset, no turnStart/turnEnd events (so "once per turn"
   * effects do not reset), no buff countdowns, and no turn-start effects (DoTs, Break effects,
   * Toughness recovery). Kits that need to know about them listen to extraTurnStart/extraTurnEnd.
   */
  private playTurn(unit: UnitState, extra: boolean): void {
    if (unit === this.aha) {
      this.timeline.resetGauge(unit.id);
      this.playAhaInstant({});
      return;
    }
    if (unit === this.chorus?.countdown) {
      this.endChorus();
      return;
    }
    if (unit.kind === 'summon') {
      this.summonTurn(unit);
      return;
    }
    if (unit.kind === 'memosprite') {
      this.memospriteTurn(unit, extra);
      return;
    }
    const prevActing = this.actingUnit;
    this.actingUnit = unit;
    if (extra) {
      this.emit('extraTurnStart', { unit });
      if (unit.side === 'enemy') this.enemyTurn(unit, true);
      else this.characterTurn(unit, true);
      if (unit.alive) this.emit('extraTurnEnd', { unit });
      this.actingUnit = prevActing;
      return;
    }

    // The gauge resets when the turn begins, so "advance self after acting" lands on the new gauge.
    this.timeline.resetGauge(unit.id);
    this.meta(unit).freshBuffs.clear();
    this.emit('turnStart', { unit });
    this.tickBuffs('sourceTurnStart', unit);

    if (unit.side === 'enemy') this.enemyTurn(unit, false);
    else {
      this.characterTurn(unit, false);
      this.playUltsPressedInTurn();
    }

    if (unit.alive) {
      this.emit('turnEnd', { unit });
      this.tickBuffs('holderTurnEnd', unit);
      this.tickBuffs('sourceTurnEnd', unit);
    }
    this.actingUnit = prevActing;
  }

  private characterTurn(unit: UnitState, extra: boolean): void {
    if (!extra) {
      this.triggerKitDots(unit);
      if (!unit.alive) return;
      // Durations that count at turn start tick AFTER the DoTs above have triggered.
      this.tickBuffs('holderTurnStart', unit);
    }
    const m = this.meta(unit);
    const ctx = m.ctx!;
    // 4.4: an Assist Skill takes the place of the turn's action. The attack itself waits in the queue until the turn is over.
    const auto = m.kit!.actsAutomatically;
    const assist = auto === true || auto?.(ctx) ? undefined : this.assistOffers.find((x) => x.owner.alive && !cannotAct(x.owner) && x.offer.wants(unit, extra));
    if (assist) {
      assist.offer.use(unit, extra);
      return;
    }
    // Usually one action per turn. An ability with endsTurn: false (Qingque's Skill) lets the unit
    // choose again in the same turn; the guard stops a policy that never picks a turn-ending action.
    for (let i = 0; i < MAX_ACTIONS_PER_TURN; i++) {
      let choice = (m.policy ?? defaultPolicy).chooseAction(ctx);
      // Fall back to Basic ATK when the chosen ability needs SP we do not have.
      const ability = m.kit!.abilities[choice.slot];
      if (!ability || this.spCost(choice.slot, ability) > this._sp || (ability.canUse && !ability.canUse(ctx))) {
        choice = { slot: 'basic', target: choice.target };
      }
      this.useInTurn(unit, choice.slot, choice.target, extra ? 'extraTurn' : 'turn');
      const used = m.kit!.abilities[choice.slot]!;
      if (this.turnIsOver(unit, used, ctx)) return;
      if (!extra) this.playUltsPressedInTurn();
      if (cannotAct(unit)) return;
      if (used.queueBetween) {
        // 3.4 (Archer): Ultimates and follow-ups that became ready play between two Skills of the same turn.
        // They may end the chain: no Skill Points left, no enemies left, or a Territory took the unit off the field.
        this.resolveQueue();
        if (cannotAct(unit) || this.turnIsOver(unit, used, ctx)) return;
      }
    }
  }

  /**
   * The ability chosen in a turn. With Coup de Main (3.5, COUP_DE_MAIN_FLAG, Cerydra's Peerage) a Skill on enemies is
   * played twice: a copy, then the original, for one payment when the Skill is pressed. If the original cannot be used
   * any more (Boothill is in a Standoff after the copy, no enemies left) it is lost.
   */
  private useInTurn(unit: UnitState, slot: AbilitySlot, wanted: UnitState | undefined, kind: ActionKind): void {
    const m = this.meta(unit);
    const ability = m.kit!.abilities[slot]!;
    const usable = () => !ability.canUse || ability.canUse(m.ctx!);
    this.withCoupDeMain(unit, slot, () => this.performAbility(unit, slot, wanted, kind), usable);
  }

  /** Runs `play` once, or twice when the unit's Coup de Main applies to this ability. */
  private withCoupDeMain(unit: UnitState, slot: AbilitySlot, play: () => void, usable: () => boolean = () => true): void {
    const m = this.meta(unit);
    const ability = m.kit!.abilities[slot]!;
    const doubled =
      unit.buffs.some((b) => b.def.flags?.includes(COUP_DE_MAIN_FLAG)) && (slot === 'skill' || slot === 'enhancedSkill' || slot === 'assistSkill') &&
      ENEMY_TARGETS.has(ability.target) && ability.isAttack?.(m.ctx!) !== false;
    if (!doubled) {
      play();
      return;
    }
    this.emit('coupDeMain', { unit, phase: 'start' });
    this.copying = unit;
    this.coupPaid = { unit, sp: 0 };
    try {
      play();
      this.copying = undefined;
      // The copy may have cleared the field: its replacements arrive before the original is used.
      this.flushRespawns();
      if (unit.alive && !cannotAct(unit) && this.enemies(unit).length > 0 && this.usableWhenPaid(usable)) play();
    } finally {
      this.copying = undefined;
      this.coupPaid = undefined;
    }
    this.emit('coupDeMain', { unit, phase: 'end' });
  }

  /** `usable` for the original of a Coup de Main: its Skill Points are already paid, so they count as still there. */
  private usableWhenPaid(usable: () => boolean): boolean {
    const sp = this._sp;
    this._sp += this.coupPaid?.sp ?? 0;
    try {
      return usable();
    } finally {
      this._sp = sp;
    }
  }

  /** BattleApi.offerAssistSkill (4.4). */
  offerAssistSkill(owner: UnitState, offer: AssistOffer): void {
    this.assistOffers.push({ owner, offer });
  }

  /** BattleApi.queueAssistSkill (4.4). */
  queueAssistSkill(owner: UnitState, opts?: AssistUse & { front?: boolean; first?: boolean }): void {
    this.queueReadyUlts();
    const entry: QueuedEntry = { type: 'assist', unit: owner, use: { user: opts?.user, cause: opts?.cause }, first: opts?.first };
    if (opts?.front) this.actionQueue.unshift(entry);
    else this.actionQueue.push(entry);
  }

  get assistSkill(): AssistUse | undefined {
    return this._assistSkill;
  }

  /** The attack of an Assist Skill: an ability of its owner in an Extra Turn, whoever pressed it. */
  private playAssistSkill(owner: UnitState, use: AssistUse): void {
    if (!owner.alive) return;
    this._assistSkill = use;
    this.withCoupDeMain(owner, 'assistSkill', () => this.performAbility(owner, 'assistSkill', undefined, 'extraTurn'));
    this._assistSkill = undefined;
  }

  /** BattleApi.isCopy (3.5). */
  isCopy(unit: UnitState): boolean {
    return this.copying === unit;
  }

  /** BattleApi.useAbility (3.5). */
  useAbility(unit: UnitState, slot: AbilitySlot, target?: UnitState): void {
    this.performAbility(unit, slot, target, 'technique');
  }

  /** After an action: does the unit's turn end here? (AbilityDef.endsTurn, a downed unit, no enemies left.) */
  private turnIsOver(unit: UnitState, used: AbilityDef, ctx: KitContext): boolean {
    const ends = typeof used.endsTurn === 'function' ? used.endsTurn(ctx) : used.endsTurn !== false;
    return ends || !unit.alive || this.enemiesOf('ally').length === 0;
  }

  /** Default SP change: Basic +1, Skill -1, everything else 0, unless the ability says otherwise. */
  private spDelta(slot: AbilitySlot, ability: AbilityDef): number {
    if (ability.sp !== undefined) return ability.sp;
    if (slot === 'basic') return 1;
    if (slot === 'skill') return -1;
    return 0;
  }
  private spCost(slot: AbilitySlot, ability: AbilityDef): number {
    return Math.max(0, -this.spDelta(slot, ability));
  }

  private defaultEnergy(slot: AbilitySlot): number {
    if (slot === 'basic' || slot === 'enhancedBasic' || slot === 'linkBasic') return ENERGY_BASIC;
    if (slot === 'skill' || slot === 'enhancedSkill') return ENERGY_SKILL;
    if (slot === 'ult') return ENERGY_ULT;
    return 0;
  }

  private simActionFor(slot: AbilitySlot | undefined, kind: ActionKind): SimAction {
    if (kind === 'followUp' || kind === 'counter') return 'followup';
    if (slot === 'basic' || slot === 'enhancedBasic' || slot === 'linkBasic') return 'basic';
    if (slot === 'skill' || slot === 'enhancedSkill' || slot === 'assistSkill') return 'skill';
    if (slot === 'ult') return 'ult';
    if (slot === 'elationSkill') return 'elation';
    return 'other';
  }

  private pickTarget(unit: UnitState, ability: AbilityDef, wanted?: UnitState): UnitState {
    // A Departed ally cannot be an ability target (lee 2026-12-19). A single-ally ability aimed at one
    // goes to the first other ally in lineup order who is not Departed, else the caster (abilities with
    // `excludesSelf` use Basic ATK instead, see performAbility). Confirmed by lee 2026-12-19.
    if (wanted && wanted.alive && wanted.side === unit.side && wanted.id !== unit.id && isDeparted(wanted)) {
      return this.allies(unit).find((u) => u.id !== unit.id && u.kind === 'character') ?? unit;
    }
    if (wanted && wanted.alive) return wanted;
    if (ability.target === 'self' || ability.target === 'none') return unit;
    if (ability.target === 'singleAlly' || ability.target === 'allAllies') return unit;
    const foes = this.enemies(unit);
    if (foes.length === 0) return unit;
    if (ability.target === 'blast') return this.blastTarget(foes);
    return this.autoTarget(unit) ?? unit;
  }

  /**
   * Single-target auto-battle choice, set per fight with BattleOptions.targeting.
   * Ties always go to the enemy first in line (leftmost).
   * Confirmed by lee (2026-12-19): 'lowestHpPct' (lowest HP %) is the default.
   */
  autoTarget(of: UnitState): UnitState | undefined {
    const foes = this.enemies(of);
    const pct = (u: UnitState) => u.hp / this.maxHp(u);
    const rankOrder = { normal: 0, elite: 1, boss: 2 } as const;
    const rank = (u: UnitState) => rankOrder[this.meta(u).enemy?.rank ?? 'normal'];
    const better: (a: UnitState, b: UnitState) => boolean =
      this.targeting === 'lowestHp'
        ? (a, b) => a.hp < b.hp
        : this.targeting === 'highestRank'
          ? (a, b) => rank(a) > rank(b) || (rank(a) === rank(b) && pct(a) < pct(b))
          : (a, b) => pct(a) < pct(b);
    return foes.reduce<UnitState | undefined>((best, u) => (!best || better(u, best) ? u : best), undefined);
  }

  /**
   * Auto-battle choice for the centre of a Blast (rules confirmed by lee, 2026-12-16):
   *  1) Aim at the biggest enemy: an Elite or Boss is picked over Normal enemies, even if it
   *     sits at the edge (Elite left of two Normals: the Elite is the centre).
   *  2) Among those, hit as many enemies as possible.
   *  3) Still tied: the one nearest the middle of the line.
   * Confirmed by lee (2026-12-19): "biggest" is read from the enemy rank, not from raw HP numbers.
   */
  private blastTarget(foes: UnitState[]): UnitState {
    const rankOrder = { normal: 0, elite: 1, boss: 2 } as const;
    const rank = (u: UnitState) => rankOrder[this.meta(u).enemy?.rank ?? 'normal'];
    const top = Math.max(...foes.map(rank));
    const middle = (foes.length - 1) / 2;
    let best: UnitState | undefined;
    let bestScore = [-1, -Infinity];
    foes.forEach((u, i) => {
      if (rank(u) !== top) return;
      const score = [1 + this.adjacent(u).length, -Math.abs(i - middle)];
      if (score[0]! > bestScore[0]! || (score[0] === bestScore[0] && score[1]! > bestScore[1]!)) {
        best = u;
        bestScore = score;
      }
    });
    return best ?? foes[0]!;
  }

  private targetsFor(unit: UnitState, ability: AbilityDef, main: UnitState): UnitState[] {
    switch (ability.target) {
      case 'blast':
        return [main, ...this.adjacent(main)];
      case 'allEnemies':
        return this.enemies(unit);
      case 'allAllies':
        return this.allies(unit);
      case 'none':
        return [];
      case 'singleAlly':
        return ability.adjacentAllies ? [main, ...this.adjacent(main).filter((u) => u.kind !== 'summon')] : [main];
      default:
        return [main];
    }
  }

  /** Use an ability: SP, run its script (or the default hit), energy, and log it. */
  performAbility(unit: UnitState, slot: AbilitySlot, wanted: UnitState | undefined, kind: ActionKind, cause?: string): void {
    const m = this.meta(unit);
    const kit = m.kit!;
    const ability = kit.abilities[slot];
    if (!ability) throw new Error(`${kit.id} has no ability "${slot}"`);
    // A single-ally ability aimed at a Departed teammate with nobody else to take it, that cannot be used on
    // the caster (March 7th (The Hunt)'s Skill): Basic ATK instead (lee 2026-12-19).
    if (ability.excludesSelf && slot !== 'basic' && kit.abilities.basic && wanted && wanted.side === unit.side && isDeparted(wanted) && !this.allies(unit).some((u) => u.id !== unit.id && u.kind === 'character')) {
      this.performAbility(unit, 'basic', this.autoTarget(unit), kind);
      return;
    }
    const target = this.pickTarget(unit, ability, wanted);
    const targets = this.targetsFor(unit, ability, target);
    // displayName (3.1): one slot that plays two abilities (Mydei's Kingslayer / Godslayer) names the one used.
    const shownName = ability.displayName?.(m.ctx!) ?? ability.name;
    const copy = this.isCopy(unit);
    const info: ActionInfo = { unit, kind, ...((typeof ability.notCounted === 'function' ? ability.notCounted(m.ctx!) : ability.notCounted) ? {} : { slot: ability.countsAs ?? slot }), ...(slot === 'assistSkill' && this._assistSkill ? { assist: this._assistSkill } : {}), label: `${kit.name} ${shownName}${copy ? ' (Coup de Main)' : ''}${cause ? ` (${cause})` : ''}`, targets, targetType: ability.target, ...(copy ? { copy } : {}), ...(ability.spentSpBefore?.(m.ctx!) ? { spentSpBefore: true } : {}), ...(slot === 'finalitySkill' ? { notAnAction: true } : {}) };

    const prev = this.current;
    this.current = this.newRecord(unit, this.simActionFor(slot, kind), info.label, targets, kit, slot, target, {
      tags: ability.tags,
      targetType: ability.target,
      // An Elation Skill in an extra turn of Aha (4.0) or without Aha (4.2) is marked the same way.
      extraTurn: kind === 'extraTurn' || (kind === 'ahaInstant' && (!this._ahaInstant || this._ahaInstant.fixedPunchline !== undefined)),
    });
    this.logAction(unit, kind, slot, info.label);

    if (kind === 'turn' || kind === 'extraTurn') {
      const d = this.spDelta(slot, ability);
      if (d !== 0) this.gainSP(d, unit);
    }

    const isAttack = (ability.isAttack?.(m.ctx!) ?? ability.tags.length > 0) && targets.some((t) => t.side !== unit.side);
    this.emit('beforeAction', info);
    if (isAttack) {
      this.current.attack = { info, tags: ability.tags, hits: [] };
      this.emit('beforeAttack', info);
    }

    if (slot === 'finalitySkill') this.beginChorus(unit);
    const actx = createAbilityContext(m.ctx!, kit, slot, target);
    if (ability.run) ability.run(actx);
    else this.defaultAbility(actx, ability, slot, targets);

    if (kind !== 'followUp') this.gainEnergy(unit, ability.energy ?? this.defaultEnergy(slot));

    this.endAttack();
    this.emit('afterAction', info);
    this.finishRecord();
    this.current = prev;
  }

  /** The ability's attack is over: afterAttack. */
  private endAttack(): void {
    const attack = this.current?.attack;
    if (!attack) return;
    // Tags of the whole attack = the ability's tags plus every tag its hits carried.
    const tags = [...new Set([...attack.tags, ...attack.hits.flatMap((h) => h.request.tags)])];
    this.emit('afterAttack', { ...attack.info, tags, hits: attack.hits });
    this.current!.attack = undefined;
  }

  /**
   * BattleApi.memospriteHalf: a joint attack is two attacks inside one action (lee 2026-12-22). The memomaster's attack
   * ends here (afterAttack), then the memosprite's begins (beforeAttack); its afterAttack comes at the end of the
   * ability. beforeAction / afterAction still fire once, for the memomaster.
   */
  memospriteHalf(memo: UnitState, pickTargets: () => UnitState[], hit: (targets: UnitState[]) => void): void {
    const rec = this.current;
    const first = rec?.attack;
    if (!rec || !first) throw new Error('memospriteHalf only works inside an ability that attacks');
    this.endAttack();
    const targets = memo.alive ? pickTargets() : [];
    if (targets.length === 0) return;
    // No slot: the memosprite uses no ability of its own, so "uses a Basic ATK / Skill" effects count the action once.
    const { slot: _castByMemomaster, ...info } = { ...first.info, unit: memo, targets };
    this.emit('beforeAttack', info);
    rec.attack = { info, tags: first.tags, hits: [] };
    hit(targets);
  }

  /** What an ability does when it has no script: hit using params.dmg (and params.adj for Blast). */
  private defaultAbility(a: AbilityContext, ability: AbilityDef, slot: AbilitySlot, targets: UnitState[]): void {
    if (!ability.params['dmg']) return;
    const main = a.param(slot, 'dmg');
    const adj = ability.params['adj'] ? a.param(slot, 'adj') : main;
    const tough = ability.toughness;
    for (const t of targets) {
      if (t.side === a.self.side) continue;
      const isMain = t === a.target || ability.target === 'allEnemies';
      const toughness = ability.target === 'allEnemies' ? (tough?.all ?? tough?.main) : isMain ? tough?.main : tough?.adjacent;
      a.hit(t, isMain ? main : adj, { toughness: toughness ?? 0 });
    }
  }

  private runFollowUp(unit: UnitState, action: QueuedAction): void {
    const prev = this.current;
    const foes = this.enemies(unit);
    const kind: ActionKind = action.kind ?? 'followUp';
    const copy = this.isCopy(unit);
    const label = `${action.label}${copy ? ' (Coup de Main)' : ''}`;
    const info: ActionInfo = { unit, kind, label, targets: foes, ...(action.uses ? { slot: action.uses } : {}), ...(copy ? { copy } : {}) };
    this.current = this.newRecord(unit, action.slot ? this.simActionFor(action.slot, kind) : 'followup', label, [], this.meta(unit).kit, action.slot, undefined, { tags: action.tags });
    this.logAction(unit, kind, action.slot, label);
    this.emit('beforeAction', info);
    if (action.joint) {
      this.playJointParts(info, action);
      this.emit('afterAction', info);
      this.current = prev;
      return;
    }
    action.run();
    // A follow-up that hit an enemy is an attack: "after the wearer attacks" / "after a
    // Follow-up ATK" effects (Wind-Soaring Valorous, Duran, Feixiao's Flying Aureus, ...) see it.
    // Added by the kit thread 2026-12-17: before this, follow-ups never fired afterAttack.
    // Hits that are "not considered as launching an attack" (4.2, Silver Wolf LV.999's Top Loot Box) do not make it one.
    const hits = this.current.hits;
    const hitFoes = [...this.current.hitTargets].filter((t) => hits.some((h) => h.request.target === t && !h.request.notAnAttack));
    if (hitFoes.length > 0) {
      const tags = [...new Set([...(action.tags ?? []), ...hits.flatMap((h) => h.request.tags)])];
      this.emit('afterAttack', { ...info, targets: hitFoes, tags, hits });
    }
    this.emit('afterAction', info);
    this.finishRecord();
    this.current = prev;
  }

  /** QueuedAction.joint (4.4): the first part uses the record runFollowUp opened, every other one gets its own. */
  private playJointParts(info: ActionInfo, action: QueuedAction): void {
    const first = this.current!;
    // The record was opened for the unit that queued it; the first part may belong to its partner.
    if (first.hits.length === 0) this.events.splice(this.events.indexOf(first.event), 1);
    for (const part of action.joint!.parts) {
      const foes = this.enemies(part.unit);
      if (!part.unit.alive || cannotAct(part.unit) || foes.length === 0) continue;
      this.current = this.newRecord(part.unit, 'followup', part.label, [], this.meta(part.unit).kit, undefined, undefined, { tags: action.tags });
      this.current.partOf = first;
      part.run();
      const { hits, hitTargets } = this.current;
      if (hitTargets.size > 0) {
        const tags = [...new Set([...(action.tags ?? []), ...hits.flatMap((h) => h.request.tags)])];
        this.emit('afterAttack', { ...info, unit: part.unit, label: part.label, targets: [...hitTargets], tags, hits });
      }
      this.finishRecord();
    }
    action.joint!.after?.();
  }

  // ---------------------------------------------------------------------
  // Ultimates
  // ---------------------------------------------------------------------

  private ultReady(u: UnitState): boolean {
    const m = this.meta(u);
    if (!m.kit || !u.alive) return false;
    const r = m.kit.ultResource;
    const have = r.key === 'energy' ? u.energy : (u.resources[r.key] ?? 0);
    if (have + 1e-9 < r.cost) return false;
    const ult = m.kit.abilities.ult;
    if (ult.canUse && !ult.canUse(m.ctx!)) return false;
    return true;
  }

  /**
   * An extra turn granted with allowUlt: false locks the unit's Ultimate from the moment it is
   * granted (still waiting in the queue) until that extra turn is over (Seele's Resurgence).
   */
  private ultLocked(u: UnitState): boolean {
    if (this.ultLockedBy === u) return true;
    return this.actionQueue.some((x) => x.type === 'extraTurn' && x.unit === u && !x.allowUlt);
  }

  /**
   * 3.4 (AbilityDef.pressedInTurn, Phainon): the acting ally has used an ability but its turn has not ended. If such an
   * Ultimate is ready, play the line up to and including it now. Without one nothing changes: the line waits for the
   * end of the turn, as for everyone else.
   */
  private playUltsPressedInTurn(): void {
    const waiting = () =>
      this.units.some((u) => u.side === 'ally' && u.alive && !cannotAct(u) && this.meta(u).kit?.abilities.ult?.pressedInTurn && this.ultIsWanted(u));
    if (waiting()) this.resolveQueue(waiting);
  }

  /** Would this Ultimate go off right now? */
  private ultIsWanted(u: UnitState): boolean {
    return !cannotAct(u) && this.ultReady(u) && !this.ultLocked(u) && this.wantsUlt(u) !== false;
  }

  /** The policy's answer: false = hold it, true = auto target, a unit = aim at that unit. */
  private wantsUlt(u: UnitState): boolean | UnitState {
    const m = this.meta(u);
    return (m.policy ?? defaultPolicy).wantsUlt?.(m.ctx!) ?? true;
  }

  /**
   * "Press" every Ultimate that is ready and wanted right now: each one joins the back of the
   * action queue, in team order. A unit never has two Ultimates waiting at once.
   * Called at the end of every action and right before a follow-up or extra turn is queued,
   * so an Ultimate that filled up before that trigger stands in front of it.
   * Then the ones that have to wait for a teammate's Ultimate step back behind it (lee 2026-12-22).
   */
  private queueReadyUlts(): void {
    const joining = this.units.filter(
      (u) =>
        u.side === 'ally' && !cannotAct(u) && this.ultReady(u) && !this.ultLocked(u) &&
        !this.actionQueue.some((x) => x.type === 'ult' && x.unit === u) &&
        this.wantsUlt(u) !== false,
    );
    // 5.0: the Finality Skill goes in front of Ultimates that filled up at the same moment, so they are used during Finality Chorus.
    const leader = this.finalityLeader;
    if (leader && this.finalityIsWanted(leader) && !this.actionQueue.some((x) => x.type === 'finality')) this.actionQueue.push({ type: 'finality', unit: leader });
    for (const unit of joining) this.actionQueue.push({ type: 'ult', unit });
    if (!this.ultOrder) this.holdEnergyUlts();
    else if (joining.length > 0) this.sortUltsByOrder(this.ultOrder, joining);
  }

  /**
   * Automatic order: an Ultimate that gives teammates Energy (AbilityDef.givesTeamEnergy) steps back to right behind the
   * last waiting Ultimate it has to wait for, so the Energy lands on a bar that was just emptied. Nobody else moves.
   */
  private holdEnergyUlts(): void {
    // Last one first, so two givers waiting for the same ally keep their order behind it.
    const givers = this.actionQueue.filter((x) => x.type === 'ult' && this.meta(x.unit).kit?.abilities.ult.givesTeamEnergy).reverse();
    // One round per giver: a giver may wait for another giver that steps back itself (Tingyun buffing Sunday).
    for (let round = 0; round < givers.length; round++) {
      for (const giver of givers) {
        const last = Math.max(...this.actionQueue.map((x, i) => (x.type === 'ult' && this.waitsForUltOf(giver.unit, x.unit) ? i : -1)));
        const at = this.actionQueue.indexOf(giver);
        if (last < at) continue;
        this.actionQueue.splice(at, 1);
        this.actionQueue.splice(last, 0, giver); // everything moved up one place, so this is right behind it
      }
    }
  }

  /**
   * Who an Energy giver waits for (lee 2026-12-22):
   *  - Energy for one ally (Tingyun, Sunday): only that ally.
   *  - Energy for the whole team (Huohuo): everyone, except other Energy givers (those go in the order they filled up).
   */
  private waitsForUltOf(giver: UnitState, other: UnitState): boolean {
    if (giver === other) return false;
    const ultOf = (u: UnitState) => this.meta(u).kit?.abilities.ult;
    if (ultOf(giver)?.target !== 'singleAlly') return !ultOf(other)?.givesTeamEnergy;
    if (this.wantsUlt(giver) !== other) return false;
    // Two givers aimed at each other would wait forever: the one that filled up first goes first.
    return !(ultOf(other)?.givesTeamEnergy && this.wantsUlt(other) === giver);
  }

  /**
   * Custom order (BattleOptions.ultOrder, set in the team planner). It is strict: when a higher Ultimate joins, the lower
   * ones still waiting step back behind it. It does not pull the new one forward: that one filled up after the
   * follow-ups and extra turns already in line, so it plays after them.
   */
  private sortUltsByOrder(order: number[], joined: UnitState[]): void {
    const rank = (u: UnitState): number => {
      const at = order.indexOf(this.meta(u).slot);
      return at >= 0 ? at : order.length + this.meta(u).slot; // not in the list: after everyone who is
    };
    const best = Math.min(...joined.map(rank));
    const moving = this.actionQueue.filter((x) => x.type === 'ult' && (joined.includes(x.unit) || rank(x.unit) > best));
    for (const x of moving) this.actionQueue.splice(this.actionQueue.indexOf(x), 1);
    this.actionQueue.push(...moving.sort((a, b) => rank(a.unit) - rank(b.unit)));
  }

  /**
   * Cast an Ultimate whose turn in the queue has come. It is checked again first: if the unit
   * died, lost the Energy, got locked or no longer wants it, the entry is dropped (it is pressed
   * again later, at the back of the line, once it is ready and wanted).
   */
  private castQueuedUlt(u: UnitState): void {
    if (!this.ultReady(u) || this.ultLocked(u)) return;
    const wants = this.wantsUlt(u);
    if (wants === false) return;
    const m = this.meta(u);
    const r = m.kit!.ultResource;
    if (r.key === 'energy') {
      u.energy -= r.cost;
      this.emit('energyChanged', { unit: u, delta: -r.cost });
    } else {
      u.resources[r.key] = (u.resources[r.key] ?? 0) - r.cost;
    }
    this.emit('ultUsed', { unit: u });
    this.performAbility(u, 'ult', wants === true ? undefined : wants, 'ult');
  }

  // ---------------------------------------------------------------------
  // Enemy turn: Break effects tick, Toughness comes back, then it acts
  // ---------------------------------------------------------------------

  private enemyTurn(unit: UnitState, extra: boolean): void {
    let skip = false;

    // 1) Break DoTs and other Break effects that resolve at turn start (not in extra turns).
    for (const b of extra ? [] : [...unit.buffs]) {
      if (!unit.alive) return;
      const id = b.def.id;
      if (id === BREAK_BUFF.physical || id === BREAK_BUFF.fire || id === BREAK_BUFF.lightning || id === BREAK_BUFF.wind) {
        this.breakTick(unit, b, 'dot');
      } else if (id === BREAK_BUFF.ice) {
        // Freeze: take Ice DMG, lose this turn, then act again sooner (advanced 50%).
        // Additional DMG (lee 2026-12-19): logged like other Additional DMG ('other').
        this.breakTick(unit, b, 'other');
        this.removeBuff(unit, id);
        skip = true;
      } else if (id === BREAK_BUFF.quantum) {
        this.breakTick(unit, b, 'other');
        this.removeBuff(unit, id);
      }
    }
    if (!extra) {
      this.triggerKitDots(unit);
      this.emit('turnStartDots', { unit });
      if (!unit.alive) return;
      this.tickBuffs('holderTurnStart', unit);
    }

    // 2) Recover from Weakness Break: Toughness refills (a turn-start effect, so not in extra turns).
    //    This happens after the DoTs above, so they still get the Broken 1.0 multiplier (confirmed by lee).
    //    Kits can stop it with the breakRecover event (Ruan Mei's Thanatoplum Rebloom, 1.6): the enemy
    //    stays Broken and loses this turn, like a Freeze.
    let rebloomed = false;
    if (unit.broken && !extra) {
      const outcome = { prevent: false };
      this.emit('breakRecover', { unit, frozenTurn: skip, outcome });
      if (!unit.alive) return;
      if (outcome.prevent) {
        rebloomed = !skip;
      } else {
        unit.broken = false;
        // 5.0: "recoverable Max Toughness is reduced by X%" (Firefly • Afterflare). The bar keeps this size until the next recovery.
        unit.toughnessBar = unit.maxToughness * Math.max(0, 1 + this.getStat(unit, 'recoveredToughness'));
        unit.toughness = unit.toughnessBar;
        if (unit.contraToughness) unit.contraToughness.amount = 0;
        // 2.7 (Fugue's Cloudflame Luster). The second Toughness bar comes back full with the Toughness (confirmed by lee 2026-12-20).
        if (unit.extraToughness) unit.extraToughness.amount = unit.extraToughness.max;
        this.note(unit, 'Recovered from Weakness Break');
      }
    }

    if (skip) {
      this.note(unit, 'Frozen: turn skipped');
      this.advanceAction(unit, FREEZE_THAW_ADVANCE);
      return;
    }
    if (rebloomed) {
      this.note(unit, 'Still Weakness Broken: turn skipped');
      return;
    }
    // Kit crowd control (March 7th's Freeze): a buff flagged 'skipTurn' costs the holder this turn.
    // A kit Freeze (flag 'frozen') works like the Break Freeze above: the enemy is advanced 50% after
    // every turn it loses, also when the Freeze lasts several turns (lee 2026-12-22).
    const cc = unit.buffs.find((b) => b.def.flags?.includes('skipTurn'));
    if (cc && !extra) {
      this.note(unit, `${cc.def.name}: turn skipped`);
      if (cc.def.flags?.includes('frozen')) this.advanceAction(unit, FREEZE_THAW_ADVANCE);
      return;
    }

    // 3) Act. Without an enemy script, it attacks once and the team gains energy as if hit.
    //    "When an enemy takes action" effects (Jiaoqiu's Zone) go first, after the DoTs above.
    this.emit('enemyAction', { unit, extra });
    try {
      if (unit.alive) this.enemyAct(unit, extra);
    } finally {
      // 3.2: "after any unit takes action" effects (Castorice's Contained Dark Tide reset).
      this.emit('enemyActionEnd', { unit, extra });
    }
  }

  /** The enemy's action itself (scripted abilities or the default attack), logged as its own record. */
  private enemyAct(unit: UnitState, extra: boolean): void {
    const m = this.meta(unit);
    this.current = this.newRecord(unit, 'enemy', `${unit.name} attack`, [], undefined, undefined, undefined);
    this.logAction(unit, extra ? 'extraTurn' : 'turn', undefined, `${unit.name} attack`);
    if (m.enemy?.policy && m.enemy.abilities) {
      const ctx = this.enemyContext(unit);
      const { slot } = m.enemy.policy.chooseAction(ctx);
      const ab = m.enemy.abilities[slot];
      if (ab?.run) ab.run({ ...ctx, target: this.allies(unit)[0] ?? unit, hit: () => { throw new Error('A custom enemy ability cannot hit allies yet; give the enemy an attackPattern instead'); } });
    } else {
      this.enemyDefaultAttack(unit);
    }
    this.finishRecord();
    this.current = undefined;
  }

  /**
   * The attack of an enemy without scripted abilities (rules from lee, 2026-12-17):
   *  1) Pick the kind of attack at random using EnemyDef.attackPattern weights
   *     (single target, Blast or AoE; default single target only).
   *  2) Pick the main target: an ally who put a Taunt debuff (flag 'taunt') on this enemy if
   *     there is one, otherwise a random ally weighted by aggro (Path base x (1 + tauntPct)).
   *     This roll happens in 'expected' mode too.
   *  3) Everyone hit takes damage (enemyHitAlly), gains the enemy's hitEnergy and fires `attacked`.
   */
  private enemyDefaultAttack(enemy: UnitState): void {
    // Departed allies (2.5, Moze) are off the battlefield: no attack, single or AoE, can reach them,
    // and the allies on either side of one become neighbours for Blast attacks.
    // An Out-of-Bounds memosprite (3.7, Demiurge) cannot be selected or hit either.
    const team = this.enemies(enemy).filter((u) => !isDeparted(u) && !u.outOfBounds);
    if (team.length === 0) return;
    const def = this.meta(enemy).enemy;
    const energy = def?.hitEnergy ?? ENEMY_HIT_ENERGY;
    const kind = this.rollAttackKind(def?.attackPattern);
    const taunter = this.tauntedBy(enemy);
    const main = taunter && team.includes(taunter) ? taunter : this.aggroPick(team);
    const at = team.indexOf(main);
    const hit = kind === 'aoe' ? team : kind === 'blast' ? [main, team[at - 1], team[at + 1]].filter((u): u is UnitState => !!u) : [main];
    this.current!.event.label = `${enemy.name} attack (${kind === 'aoe' ? 'AoE' : kind === 'blast' ? 'Blast' : 'single target'})`;
    this.current!.event.targetIds = hit.map((u) => u.id);
    const mult = def?.attackMultiplier ?? {};
    const taken: Record<string, number> = {};
    // One enemy attack hits all its targets at once: one HP-loss packet (lee 2026-12-22).
    this.asOneHpLoss(() => {
      for (const u of hit) {
        const m =
          kind === 'aoe' ? (mult.aoe ?? 1) : kind === 'blast' ? (u === main ? (mult.blast ?? 1.5) : (mult.blastAdjacent ?? 0.75)) : (mult.single ?? 2.5);
        const r = this.enemyHitAlly(enemy, u, m, def?.attackElement ?? 'physical');
        taken[u.id] = (taken[u.id] ?? 0) + r.hpLost;
        if (r.distributed) taken[r.distributed.to.id] = (taken[r.distributed.to.id] ?? 0) + r.distributed.hpLost;
        // A memosprite has no Energy: its memomaster gets it, so twice when both are hit (lee 2026-12-22).
        this.gainEnergy(this.creditOf(u), energy);
        this.emit('attacked', { attacker: enemy, target: u, damage: r.damage, hpLost: r.hpLost, wouldKill: r.wouldKill, packet: this.hpPacketId });
      }
    });
    this.current!.event.damageTaken = taken;
  }

  /**
   * One enemy hit on an ally. Enemies cannot crit. Formula:
   *   ATK x multiplier x (1 + DMG Boost) x DEF x RES x Vulnerability x DMG reduction
   *   DEF multiplier = 1 - DEF / (DEF + 200 + 10 x enemy level), DEF after DEF reduction
   *   RES multiplier = 1 - (All-Type RES + element RES - RES reduction), between -100% and 90%
   * Shields (buffs flagged 'shield', amount in data.shield) absorb first. Several Shields do not add
   * up: each one loses the full hit, so only the biggest one's worth is blocked (lee 2026-12-22).
   * HP never drops below 1 (rule from lee, 2026-12-17), so allies are never downed.
   *
   * Damage distribution (Fu Xuan's Matrix of Prescience, 1.3): if the target has a buff with
   * `distribute`, that fraction of the hit is split off BEFORE DEF, RES, DMG reduction and shields
   * and goes to the buff's source, who takes it with their own DEF, RES, reduction and shields.
   * The source gets no Energy and no `attacked` event for it (wiki gameplay notes), only `hpReduced`.
   */
  private enemyHitAlly(
    enemy: UnitState,
    target: UnitState,
    multiplier: number,
    element: Element,
  ): { damage: number; hpLost: number; wouldKill: boolean; distributed?: { to: UnitState; damage: number; hpLost: number; wouldKill: boolean } } {
    const dmgBoost = this.getStat(enemy, 'dmgBoost', { attacker: enemy, target, tags: [], element }) + this.getStat(enemy, `${element}DmgBoost`, { attacker: enemy, target, tags: [], element });
    // Weaken is its own multiplier (1 - Weaken%), not a minus in the DMG Boost bucket (lee 2026-12-19).
    const weaken = weakenMultiplier(this.getStat(enemy, 'weaken', { attacker: enemy, target, tags: [], element }));
    const raw = Math.max(0, this.total(enemy, 'atk') * multiplier * (1 + dmgBoost) * weaken);

    const dist = target.buffs.find((b) => (b.def.distribute ?? 0) > 0 && b.sourceId !== target.id && this.unit(b.sourceId)?.alive);
    const receiver = dist ? this.unit(dist.sourceId)! : undefined;
    const share = dist ? Math.min(1, dist.def.distribute!) : 0;

    const own = this.takeEnemyDamage(enemy, target, raw * (1 - share), element, 'hit');
    if (!receiver || share <= 0) return own;
    const moved = this.takeEnemyDamage(enemy, receiver, raw * share, element, 'distributed');
    return { ...own, distributed: { to: receiver, ...moved } };
  }

  /** Mitigation, shields and HP loss for `raw` enemy damage on one ally (see enemyHitAlly). */
  private takeEnemyDamage(enemy: UnitState, target: UnitState, raw: number, element: Element, cause: 'hit' | 'distributed'): { damage: number; hpLost: number; wouldKill: boolean } {
    const hit: HitInfo = { attacker: enemy, target, tags: [], element };
    const baseDef = this.meta(target).base.def;
    const def = Math.max(0, this.total(target, 'def') - baseDef * this.getStat(target, 'defReduction', hit));
    const defMult = 1 - def / (def + 200 + 10 * this.meta(enemy).level);
    const res = Math.min(0.9, Math.max(-1, this.getStat(target, 'allRes', hit) + this.getStat(target, `${element}Res`, hit) - this.getStat(target, 'resReduction', hit)));
    const vuln = 1 + this.getStat(target, 'vulnerability', hit);
    const reduction = 1 - Math.min(1, this.getStat(target, 'dmgReduction', hit));
    const damage = Math.max(0, raw * defMult * (1 - res) * vuln * reduction);

    // Repellency (4.6, Pearl) offsets part of the hit before any Shield sees it.
    let toShields = damage;
    this.emit('damageIncoming', {
      target, attacker: enemy, damage, cause,
      remaining: () => toShields,
      block: (source, amount, label) => {
        const blocked = Math.max(0, Math.min(amount, toShields));
        toShields -= blocked;
        this.recordHp('absorb', source, target, blocked, blocked, label);
        return blocked;
      },
    });

    // Shields do not add up (lee 2026-12-22): every Shield takes the whole hit at the same time, so the
    // hit is reduced by the biggest one only. That one gets the credit in the survival results.
    const shields = target.buffs.filter((b) => b.def.flags?.includes('shield') && (b.data.shield ?? 0) > 0).sort((a, b) => b.data.shield! - a.data.shield!);
    const biggest = shields[0];
    const absorbed = biggest ? Math.min(toShields, biggest.data.shield!) : 0;
    const left = toShields - absorbed;
    if (biggest) this.recordHp('absorb', this.unit(biggest.sourceId) ?? target, target, absorbed, absorbed, biggest.def.name);
    for (const sh of shields) {
      sh.data.shield! -= toShields;
      if (sh.data.shield! <= 1e-9) this.dropBuff(target, sh.def.id, 'removed');
    }
    // A memosprite that dies at 0 HP (3.2, Netherwing) really loses it all; everyone else stops at 1.
    const floor = this.canDeplete(target) ? 0 : 1;
    const hpLost = Math.min(left, Math.max(0, target.hp - floor));
    target.hp -= hpLost;
    this.recordHp('hit', enemy, target, damage, hpLost, enemy.name, cause === 'distributed');
    const what = cause === 'hit' ? `Hit by ${enemy.name}` : `Took distributed DMG from ${enemy.name}`;
    this.log.push({ type: 'note', av: this.av, unitId: target.id, text: `${what}: ${Math.round(damage)} DMG, ${Math.round(hpLost)} HP lost (HP ${Math.round(target.hp)})` });
    // A killing blow: what got past the Shields is at least the HP the target had (3.1: also at 1 HP).
    const wouldKill = left > 0 && left >= target.hp + hpLost;
    // One hit = one HP-loss packet, with whatever the 1 HP floor stopped (3.2: Castorice's Netherwing takes it on).
    this.asOneHpLoss(() => {
      if (hpLost > 0) this.emit('hpReduced', { unit: target, amount: hpLost, cause, by: enemy, wouldKill, packet: this.hpPacketId });
      if (floor === 1 && left - hpLost > 1e-9) this.emit('hpOverflow', { unit: target, amount: left - hpLost, cause, by: enemy });
    });
    this.removeIfDepleted(target);
    return { damage, hpLost, wouldKill };
  }

  private rollAttackKind(p: EnemyDef['attackPattern']): 'single' | 'blast' | 'aoe' {
    const kinds = (['single', 'blast', 'aoe'] as const).filter((k) => (p?.[k] ?? 0) > 0);
    if (!p || kinds.length === 0) return 'single';
    if (kinds.length === 1) return kinds[0]!;
    const total = kinds.reduce((a, k) => a + p[k]!, 0);
    let roll = this.random() * total;
    return kinds.find((k) => (roll -= p[k]!) < 0) ?? kinds[kinds.length - 1]!;
  }

  /** Living ally that applied a Taunt debuff to this enemy (the most recent one wins). */
  private tauntedBy(enemy: UnitState): UnitState | undefined {
    for (let i = enemy.buffs.length - 1; i >= 0; i--) {
      const b = enemy.buffs[i]!;
      if (b.def.kind !== 'debuff' || !b.def.flags?.includes('taunt')) continue;
      const src = this.unit(b.sourceId);
      if (src && src.alive && src.side !== enemy.side) return src;
    }
    return undefined;
  }

  /** Random ally, chance proportional to aggro: Path base aggro x (1 + tauntPct). */
  private aggroPick(team: UnitState[]): UnitState {
    const aggro = team.map((u) => this.meta(u).taunt * (1 + this.getStat(u, 'tauntPct')));
    const total = aggro.reduce((a, b) => a + b, 0);
    let roll = this.random() * total;
    const idx = aggro.findIndex((t) => (roll -= t) < 0);
    return team[idx === -1 ? team.length - 1 : idx]!;
  }

  private enemyContext(unit: UnitState): KitContext {
    return {
      api: this,
      self: unit,
      eidolon: 0,
      traces: { a2: false, a4: false, a6: false },
      techniqueUsed: false,
      exEidolon: false,
      on: (e, h) => this.on(e, h),
      level: () => 1,
      param: (slot, key) => {
        const s = this.meta(unit).enemy?.abilities?.[slot]?.params[key];
        if (!s) throw new Error(`${unit.id}: no param ${key}`);
        return s.at;
      },
    };
  }

  /** Kit DoTs (BuffDef.dot, e.g. Kafka's Shock) trigger at the holder's turn start. */
  private triggerKitDots(holder: UnitState): void {
    // DoTs flagged tickLast (Black Swan's Arcana, 2.0) go after the others.
    const dots = holder.buffs.filter((b) => b.def.dot);
    const ordered = [...dots.filter((b) => !b.def.dot!.tickLast), ...dots.filter((b) => b.def.dot!.tickLast)];
    for (const b of ordered) {
      if (!holder.alive) break;
      if (!holder.buffs.includes(b)) continue;
      this.kitDotOnce(holder, b, 1, b.def.name, false);
    }
  }

  /**
   * One trigger of a kit DoT, `fraction` of its normal damage (1 = a normal turn-start tick).
   * Logged as its own 'dot' action of the DoT's owner, so the owner gets the credit.
   */
  private kitDotOnce(holder: UnitState, b: BuffInstance, fraction: number, label: string, detonated: boolean): number {
    const dot = b.def.dot;
    const src = this.unit(b.sourceId);
    if (!dot || !src || !holder.alive) return 0;
    const capped = dot.maxHpPct !== undefined;
    // Character Bleed: maxHpPct of the holder's Max HP, capped at multiplier x the source's stat.
    const flat = capped ? Math.min(dot.maxHpPct! * this.maxHp(holder), dot.multiplier * this.total(src, dot.scaling)) * b.stacks * fraction : undefined;
    const prev = this.current;
    this.current = this.newRecord(src, 'dot', label, [holder], undefined, undefined, undefined);
    const r = this.dealDamage({
      source: src,
      target: holder,
      label,
      tags: ['dot'],
      element: dot.element,
      scaling: dot.scaling,
      // perStack (Arcana, 2.0): base + per-stack part; otherwise the multiplier counts per stack.
      multiplier: capped ? 0 : (dot.perStack !== undefined ? dot.multiplier + dot.perStack * b.stacks : dot.multiplier * b.stacks) * fraction,
      flat,
      dotId: b.def.id,
    });
    this.finishRecord();
    this.current = prev;
    this.emit('dotDamage', { holder, buff: b, result: r, detonated });
    return r.damage;
  }

  /** BattleApi.triggerDot (3.5): see types.ts. */
  triggerDot(holder: UnitState, buff: BuffInstance, dot: NonNullable<BuffDef['dot']>, opts: { label: string; times?: number; detonated?: boolean }): number {
    const source = this.unit(buff.sourceId);
    if (!source || !holder.alive) return 0;
    const prev = this.current;
    this.current = this.newRecord(source, 'dot', opts.label, [holder], undefined, undefined, undefined);
    const results: DamageResult[] = [];
    for (let i = 0; i < (opts.times ?? 1) && holder.alive; i++) {
      results.push(this.dealDamage({ source, target: holder, label: opts.label, tags: ['dot'], element: dot.element, scaling: dot.scaling, multiplier: dot.multiplier, dotId: buff.def.id }));
    }
    this.finishRecord();
    this.current = prev;
    for (const result of results) this.emit('dotDamage', { holder, buff, result, detonated: opts.detonated ?? false });
    return results.reduce((sum, r) => sum + r.damage, 0);
  }

  /** BattleApi.detonateDots: see types.ts. Break DoTs and kit DoTs, in the order they were applied. */
  detonateDots(target: UnitState, fraction: number, opts: { by: UnitState; label?: string; filter?: (b: BuffInstance) => boolean }): number {
    let total = 0;
    for (const b of [...target.buffs]) {
      if (!target.alive || fraction <= 0) break;
      if (!target.buffs.includes(b)) continue;
      if (opts.filter && !opts.filter(b)) continue;
      const label = `${b.def.name} (${opts.label ?? `detonated by ${opts.by.name}`})`;
      if (BREAK_DOTS.has(b.def.id)) total += this.breakTick(target, b, 'dot', fraction, label, true);
      else if (b.def.dot) total += this.kitDotOnce(target, b, fraction, label, true);
    }
    return total;
  }

  // =====================================================================
  // BattleApi: reading state
  // =====================================================================

  get av(): number {
    return this.timeline.av;
  }
  get sp(): number {
    return this._sp;
  }

  unit(id: string): UnitState | undefined {
    return this.units.find((u) => u.id === id);
  }

  // Summons (Lightning-Lord) are never in these lists: they cannot be targeted by anyone.
  allies(of: UnitState, opts?: { includeDeparted?: boolean }): UnitState[] {
    // Departed teammates are off the field (lee 2026-12-19): they are left out unless asked for, so
    // every "all allies" heal, buff and target choice skips them. `of` itself is always in the list.
    return this.units.filter((u) => u.alive && u.side === of.side && u.kind !== 'summon' && (u.id === of.id || opts?.includeDeparted || !isDeparted(u)));
  }

  enemies(of: UnitState): UnitState[] {
    return this.units.filter((u) => u.alive && u.side !== of.side && u.kind !== 'summon');
  }

  private enemiesOf(side: 'ally' | 'enemy'): UnitState[] {
    return this.units.filter((u) => u.alive && u.side !== side && u.kind !== 'summon');
  }

  adjacent(target: UnitState): UnitState[] {
    // An Out-of-Bounds memosprite (3.7) stands next to nobody.
    const row = this.units.filter((u) => u.alive && u.side === target.side && u.kind !== 'summon' && !u.outOfBounds);
    const i = row.indexOf(target);
    if (i === -1) return [];
    return [row[i - 1], row[i + 1]].filter((u): u is UnitState => u !== undefined);
  }

  private allModifiers(u: UnitState, stat: StatKey): StatModifier[] {
    // Read thousands of times per fight, so anything without this stat is skipped as early as possible (4.2).
    const about = (list: readonly StatModifier[] | undefined): list is StatModifier[] => !!list?.some((x) => x.stat === stat);
    const mods: StatModifier[] = [...this.meta(u).modifiers];
    for (const b of u.buffs) {
      const list = b.modifiers ?? b.def.modifiers;
      if (about(list)) mods.push(...scaleModifiers(list, b.stacks));
    }
    for (const a of this.auras) {
      if (about(a.modifiers) && this.unit(a.sourceId)?.alive && a.appliesTo(u)) mods.push(...a.modifiers);
    }
    return mods;
  }

  /** Guards buffProviders: an aura that asks for the providers itself (Ellen's A2) must not start over. */
  private listingProviders = false;

  /** BattleApi.buffProviders (4.8): see types.ts. */
  buffProviders(unit: UnitState, hit?: HitInfo): UnitState[] {
    if (this.listingProviders) return [];
    this.listingProviders = true;
    try {
      const q: StatQuery = { api: this, holder: unit, hit };
      const ids = new Set(unit.buffs.filter((b) => b.def.kind === 'buff').map((b) => b.sourceId));
      const active = (m: StatModifier) => (typeof m.value === 'function' ? m.value(q) : m.value) !== 0;
      for (const a of this.auras) {
        if (!ids.has(a.sourceId) && this.unit(a.sourceId)?.alive && a.appliesTo(unit) && a.modifiers.some(active)) ids.add(a.sourceId);
      }
      return this.units.filter((u) => ids.has(u.id) && u !== unit && u.side === unit.side && u.kind !== 'summon');
    } finally {
      this.listingProviders = false;
    }
  }

  getStat(unit: UnitState, stat: StatKey, hit?: HitInfo, opts?: StatReadOptions): number {
    const q: StatQuery = { api: this, holder: unit, hit };
    let mods = opts?.sheetOnly ? [...this.meta(unit).modifiers] : this.allModifiers(unit, stat);
    if (opts?.excludeConversion) mods = mods.filter((m) => !m.conversion);
    if (hit && this.currentRequest && hit.attacker === unit && this.currentRequest.extraModifiers) {
      mods = mods.concat(this.currentRequest.extraModifiers);
    }
    return sumStat(mods, stat, q);
  }

  total(unit: UnitState, stat: 'hp' | 'atk' | 'def' | 'spd'): number {
    if (stat === 'hp' && this.hasFixedMaxHp(unit)) return this.meta(unit).base.hp;
    // "Base SPD +X" (3.0, Time Woven Into Gold) is added to the base, so SPD% multiplies it too.
    const base = this.meta(unit).base[stat] + (stat === 'spd' ? this.getStat(unit, 'spdBase') : 0);
    const v = base * (1 + this.getStat(unit, `${stat}Pct`)) + this.getStat(unit, `${stat}Flat`);
    // "DEF remains at 0" (3.1, Mydei's Vendetta): buff flag 'zeroDef'.
    if (stat === 'def' && unit.buffs.some((b) => b.def.flags?.includes(ZERO_DEF_FLAG))) return 0;
    return stat === 'spd' ? Math.max(1, v) : Math.max(0, v);
  }

  /** "A set Max HP" (MemospriteDef.fixedMaxHp, Netherwing): every way of reading its Max HP skips the buffs. */
  private hasFixedMaxHp(unit: UnitState): boolean {
    return this.meta(unit).memo?.def.fixedMaxHp === true;
  }

  sheetTotal(unit: UnitState, stat: 'hp' | 'atk' | 'def' | 'spd'): number {
    if (stat === 'hp' && this.hasFixedMaxHp(unit)) return this.meta(unit).base.hp;
    const o = { sheetOnly: true };
    const base = this.meta(unit).base[stat] + (stat === 'spd' ? this.getStat(unit, 'spdBase', undefined, o) : 0);
    const v = base * (1 + this.getStat(unit, `${stat}Pct`, undefined, o)) + this.getStat(unit, `${stat}Flat`, undefined, o);
    return stat === 'spd' ? Math.max(1, v) : Math.max(0, v);
  }

  /**
   * Like total(), but conditional modifiers (StatModifier.when) for this hit count too, e.g.
   * "ATK +40% when dealing DMG to Weakness Broken enemies" (Ruan Mei E2, 1.6). Used for the
   * scaling stat of a hit.
   */
  private totalForHit(unit: UnitState, stat: 'hp' | 'atk' | 'def', hit: HitInfo): number {
    const base = this.meta(unit).base[stat];
    if (stat === 'hp' && this.hasFixedMaxHp(unit)) return base;
    if (stat === 'def' && unit.buffs.some((b) => b.def.flags?.includes(ZERO_DEF_FLAG))) return 0;
    return Math.max(0, base * (1 + this.getStat(unit, `${stat}Pct`, hit)) + this.getStat(unit, `${stat}Flat`, hit));
  }

  maxHp(unit: UnitState): number {
    return this.total(unit, 'hp');
  }

  maxEnergy(unit: UnitState): number {
    const m = this.internal.get(unit.id);
    const r = m?.kit?.ultResource;
    if (!r || r.key !== 'energy') return 0;
    return m.ctx && r.maxNow ? r.maxNow(m.ctx) : r.max;
  }

  abilityTargets(unit: UnitState): TargetType[] {
    const kit = this.internal.get(unit.id)?.kit;
    return kit ? Object.values(kit.abilities).flatMap((ab) => (ab ? [ab.target] : [])) : [];
  }

  // =====================================================================
  // BattleApi: damage
  // =====================================================================

  private currentRequest: DamageRequest | undefined;

  /**
   * Enemy RES to an element before RES PEN: native weakness 0%, listed RES, else 20%, plus RES
   * buffs/debuffs. An implanted weakness (Silver Wolf) does NOT drop the RES to 0%: it only lets
   * the element reduce Toughness, which is why her Skill also lowers that RES by 20% (confirmed by lee 2026-12-19).
   */
  private resistance(target: UnitState, element: Element, hit: HitInfo): number {
    return (
      this.baseRes(target, element) +
      this.getStat(target, 'allRes', hit) +
      this.getStat(target, `${element}Res`, hit) -
      this.getStat(target, 'resReduction', hit)
    );
  }

  /** BattleApi.baseRes (4.2): the RES a target entered combat with. */
  baseRes(target: UnitState, element: Element): number {
    const listed = this.meta(target).enemy?.res?.[element];
    if (listed !== undefined) return listed;
    const native = target.nativeWeaknesses ?? target.weaknesses;
    return target.side === 'enemy' && !native.includes(element) ? ENEMY_BASE_RES : 0;
  }

  /** `resPenFrom`: whose RES PEN counts (DamageRequest.statsFrom), normally the source's. */
  private defenderZones(source: UnitState, target: UnitState, element: Element, hit: HitInfo, resPenFrom = source): DefenderZones {
    const reduction = this.getStat(target, 'dmgReduction', hit);
    return {
      attackerLevel: this.meta(source).level,
      enemyLevel: this.meta(target).level,
      defReduction: this.getStat(target, 'defReduction', hit),
      defIgnore: this.getStat(source, 'defIgnore', hit),
      defBonus: this.getStat(target, 'defPct', hit),
      res: this.resistance(target, element, hit),
      resPen: this.getStat(resPenFrom, 'resPen', hit) + this.getStat(resPenFrom, `${element}ResPen`, hit),
      vulnerability: this.getStat(target, 'vulnerability', hit),
      mitigation: reduction ? [reduction] : [],
      isBroken: target.broken,
    };
  }

  dealDamage(req: DamageRequest): DamageResult {
    const { source, target } = req;
    const result: DamageResult = {
      request: req,
      damage: 0,
      isCrit: false,
      toughnessDealt: 0,
      causedBreak: false,
      killed: false,
    };
    if (!target.alive) return result;

    if (!this.current) {
      // Damage from an event handler outside any action (e.g. a battle-start effect). A DoT dealt
      // this way (Arcana's splash on adjacent enemies, 2.0) is logged as the source's DoT damage.
      this.current = this.newRecord(source, req.tags.includes('dot') ? 'dot' : 'other', req.label, [], undefined, undefined, undefined, { tags: req.tags });
      try {
        return this.dealDamage(req);
      } finally {
        this.finishRecord();
        this.current = undefined;
      }
    }
    if (req.ownRecord && this.current.event.actorId !== source.id) {
      // Dealt during another unit's action but credited to the source (Robin's Concerto, 2.2).
      const outer = this.current;
      this.current = this.newRecord(source, req.tags.includes('break') ? 'break' : 'other', req.label, [], this.meta(source).kit, req.slot, undefined, { tags: req.tags });
      try {
        // ownRecord off for the inner call: a memosprite's record is filed under its memomaster (3.2 fix).
        return this.dealDamage({ ...req, ownRecord: false });
      } finally {
        this.finishRecord();
        this.current = outer;
      }
    }
    // A fresh copy per hit: kits often pass one shared array to every hit of a multi-hit attack, and
    // beforeHit handlers push into it, so without the copy their bonus would pile up hit after hit.
    req.extraModifiers = [...(req.extraModifiers ?? [])];
    // True DMG (3.0, Mem's Support) "is not affected by any effects": no beforeHit / afterHit for it.
    const isTrue = req.tags.includes('trueDmg');
    // 4.3 (Mortenax Blade E2): Ultimate DMG dealt while using the Ultimate counts as Follow-Up ATK DMG too. A new array: kits share theirs.
    if (this.current.event.action === 'ult' && req.tags.includes('ult') && !req.tags.includes('followUp') && this.creditOf(source).buffs.some((b) => b.def.flags?.includes(ULT_AS_FOLLOW_UP_FLAG))) {
      req.tags = [...req.tags, 'followUp'];
    }
    this.upgradeToContra(req);
    if (!isTrue) this.emit('beforeHit', { req });
    const prevReq = this.currentRequest;
    this.currentRequest = req;

    // Super Break DMG that was converted is Contra-Break DMG and no Super Break DMG any more, so bonuses for Super Break DMG do not see it. The request keeps
    // the tag 'superBreak': kits use it to tell what comes with an attack from the hits of the attack.
    const converted = req.tags.includes('superBreak') && req.tags.includes('contraBreak');
    const hitTags = converted ? req.tags.filter((t) => t !== 'superBreak') : req.tags;
    const hit: HitInfo = { attacker: source, target, tags: hitTags, element: req.element, slot: req.slot, ...(req.bySummon ? { bySummon: true } : {}) };
    const zones = this.defenderZones(source, target, req.element, hit, req.statsFrom);
    // "Not affected by other buffs": drop the attacker's side, keep the target's.
    if (req.noAttackerBuffs) Object.assign(zones, { defIgnore: 0, resPen: 0 });
    const be = this.getStat(source, 'breakEffect', hit);
    const toughness = req.toughness ?? 0;
    const breakEfficiency = Math.min(1 + this.getStat(source, 'breakEfficiency', hit), BREAK_EFFICIENCY_MULT_CAP);

    if (req.fixedDamage !== undefined) {
      result.damage = req.fixedDamage;
    } else if (req.tags.includes('contraBreak')) {
      // 5.0. An ability deals it in full whatever the enemy is weak to, Broken or not (lee 2026-12-25). The Toughness of a converted Super Break already has
      // the Weakness Break Efficiency in it: the kits pass on what the attack's hits took.
      const maxToughness = Math.min(target.maxToughness, req.maxToughnessCap ?? Infinity);
      Object.assign(result, this.contraBreak(req, hit, zones, req.contraBase === 'maxToughness' ? { maxToughness } : { toughnessReduced: toughness * (converted ? 1 : breakEfficiency) }));
    } else if (req.tags.includes('superBreak')) {
      // multiplier = the Super Break multiplier; toughness = the Toughness the triggering hit carried.
      result.damage =
        superBreakDamage({
          ...zones,
          breakEffect: be,
          toughnessReduced: req.toughness ?? 0,
          superBreakMultiplier: req.multiplier,
          // General "Break DMG +X%" bonuses also apply to Super Break (confirmed by lee).
          breakDmgBonus: this.getStat(source, 'superBreakDmgBoost', hit) + this.getStat(source, 'breakDmgBoost', hit),
        }) * this.finalDmgFactor(source, hit, req);
    } else if (req.tags.includes('break')) {
      // "X% of Break DMG" style hits (e.g. some talents). multiplier scales one full Break DMG.
      result.damage =
        req.multiplier *
        breakDamage({
          ...zones,
          element: req.element,
          breakEffect: be,
          // "The max Toughness taken into account cannot exceed ..." (Boothill's Talent, 2.2).
          maxToughness: req.maxToughnessCap !== undefined ? Math.min(target.maxToughness, req.maxToughnessCap) : target.maxToughness,
          breakDmgBonus: this.getStat(source, 'breakDmgBoost', hit),
        }) *
        this.finalDmgFactor(source, hit, req);
    } else if (req.tags.includes('elation')) {
      const stats = req.statsFrom ?? source;
      const critRate = this.getStat(stats, 'critRate', hit);
      let critMode: CritMode = this.critMode;
      if (critMode === 'crit') critMode = this.random() < critRate ? 'crit' : 'noCrit';
      const e = elationDamage({
        ...zones,
        multiplier: req.multiplier,
        critRate,
        critDmg: this.getStat(stats, 'critDmg', hit) + this.getStat(target, 'critDmgTaken', hit),
        critMode,
        elation: this.getStat(req.elationFrom ?? stats, 'elation', hit),
        punchline: req.punchline ?? 0,
        merrymake: this.getStat(source, 'merrymake', hit),
      });
      const finalMult = this.finalDmgFactor(source, hit, req);
      result.damage = e.damage * finalMult;
      result.isCrit = critMode === 'expected' ? 'expected' : critMode === 'crit';
      result.breakdown = {
        base: e.zones.base,
        dmgBoostMult: 1,
        critMult: e.zones.crit,
        defMult: e.zones.def,
        resMult: e.zones.res,
        vulnMult: e.zones.vulnerability,
        dmgReductionMult: e.zones.mitigation,
        brokenMult: e.zones.broken,
        elationMult: e.zones.elation,
        punchlineMult: e.zones.punchline,
        merrymakeMult: e.zones.merrymake,
        ...(finalMult !== 1 ? { finalMult } : {}),
      };
    } else {
      const isDot = req.tags.includes('dot');
      // Fixed CRIT Rate / CRIT DMG (Robin's Concerto, 2.2) replace the attacker's own.
      const critRate = req.fixedCrit ? req.fixedCrit.rate : this.getStat(source, 'critRate', hit);
      const critDmg = req.fixedCrit ? req.fixedCrit.dmg : this.getStat(source, 'critDmg', hit) + this.getStat(target, 'critDmgTaken', hit);
      let critMode: CritMode = this.critMode;
      if (isDot || req.noAttackerBuffs) critMode = 'noCrit';
      else if (critMode === 'crit') critMode = this.random() < critRate ? 'crit' : 'noCrit';
      const h = computeHit({
        ...zones,
        multiplier: req.multiplier,
        // ATK/HP/DEF read with the hit, so "ATK +X% vs Weakness Broken enemies" counts (Ruan Mei E2, 1.6).
        scalingStat: this.totalForHit(req.scalingFrom ?? source, req.scaling, hit),
        flatExtra: req.flat ?? 0,
        critRate,
        critDmg,
        critMode,
        dmgBonus: req.noAttackerBuffs ? 0 : this.getStat(source, 'dmgBoost', hit) + this.getStat(source, `${req.element}DmgBoost`, hit),
        weaken: req.noAttackerBuffs ? 0 : this.getStat(source, 'weaken', hit),
      });
      // The "X% of the original DMG" bucket (Acheron's The Abyss 2.1, Anaxa E6 3.2): multiplies on top of every
      // zone; its bonuses add up (lee 2026-12-22).
      const finalMult = this.finalDmgFactor(source, hit, req);
      // Contra-Time DMG (5.0): two more zones on a normal hit, and Final Amplification.
      const contra = req.tags.includes('contraTime') ? { contraBaseMult: 1 + this.getStat(source, 'contraTimeBase', hit), contraBoostMult: 1 + this.getStat(source, 'contraTimeBoost', hit) } : undefined;
      const finalAmp = 1 + this.getStat(source, 'finalAmplification', hit);
      result.damage = h.damage * finalMult * finalAmp * (contra ? contra.contraBaseMult * contra.contraBoostMult : 1);
      result.isCrit = isDot || req.noAttackerBuffs ? false : critMode === 'expected' ? 'expected' : critMode === 'crit';
      result.breakdown = {
        base: h.zones.base,
        dmgBoostMult: h.zones.dmgBonus,
        critMult: h.zones.crit,
        defMult: h.zones.def,
        resMult: h.zones.res,
        vulnMult: h.zones.vulnerability,
        dmgReductionMult: h.zones.mitigation,
        brokenMult: h.zones.broken,
        ...contra,
        ...(finalAmp !== 1 ? { finalAmpMult: finalAmp } : {}),
        ...(finalMult !== 1 ? { finalMult } : {}),
      };
    }

    // Toughness. Only hits of an element the enemy is weak to (or "ignores Weakness") reduce it.
    // Toughness comes only from the request: AbilityDef.toughness is display data (kits pass it per hit).
    // Break DMG with reduceToughness (2.6, Rappa's Talent / Technique) reduces Toughness like a normal hit.
    const isBreakDamage = !req.reduceToughness && req.tags.some((t) => t === 'dot' || t === 'break' || t === 'superBreak');
    // 2.7 (Fugue's Foxian Prayer): an attacker with weaknessIgnoreToughness also reduces Toughness of
    // enemies without the Weakness, at that fraction. Hits that already ignore Weakness keep their own
    // amount ("cannot stack with other Toughness Reduction effects that also ignore Weakness Type").
    // 2.7 (Fugue's Cloudflame Luster, lee 2026-12-20): while a Broken enemy still has its second Toughness
    // bar, hits of ANY element reduce it at 100% (it ignores Weakness Type), and they count as Toughness
    // reduction for Super Break too.
    const layer = target.side === 'enemy' && target.broken && target.extraToughness && target.extraToughness.amount > 0 ? target.extraToughness : undefined;
    const weak = !!req.ignoreWeakness || !!layer || target.weaknesses.includes(req.element);
    const offWeakness = weak || isBreakDamage || toughness <= 0 ? 0 : Math.min(1, this.getStat(source, 'weaknessIgnoreToughness', hit));
    let layerDepleted: ExtraToughness | undefined;
    let contraFull = false;
    if (!isBreakDamage && toughness > 0) result.toughnessReduction = toughness * breakEfficiency;
    if (!isBreakDamage && toughness > 0 && target.side === 'enemy' && (weak || offWeakness > 0) && !hasFlag(target, WEAKNESS_PROTECTED_FLAG)) {
      const amount = toughness * breakEfficiency * (weak ? 1 : offWeakness);
      if (!target.broken) {
        result.toughnessDealt = Math.min(amount, target.toughness);
        target.toughness = Math.max(0, target.toughness - amount);
        if (target.toughness <= 1e-9) result.causedBreak = true;
      } else {
        // Already broken: report what the hit WOULD have reduced. Super Break scripts use this.
        result.toughnessDealt = amount;
        // The second bar takes the reduction (the hit that Breaks the enemy carries no leftover into it,
        // confirmed by lee 2026-12-20; later hits of the same attack do reduce it).
        if (layer) {
          layer.amount = Math.max(0, layer.amount - amount);
          if (layer.amount <= 1e-9) {
            layer.amount = 0;
            layerDepleted = layer;
          }
        }
        contraFull = this.fillContraToughness(target, amount);
      }
    }

    this.currentRequest = prevReq;
    const hpBefore = target.hp;
    this.applyDamage(source, target, result.damage, req.tags, req.slot);
    result.killed = !target.alive;
    result.hpLost = Math.min(hpBefore, result.damage);

    this.recordHit(result);
    this.log.push({
      type: 'damage',
      av: this.av,
      sourceUnitId: source.id,
      targetId: target.id,
      damage: result.damage,
      tags: req.tags,
      element: req.element,
      isCrit: result.isCrit,
      label: req.label,
      breakdown: result.breakdown,
    });

    if (target.alive) this.bumpEntanglement(req);
    if (!isTrue) this.emit('afterHit', { result });
    this.emit('damageDealt', { result });
    if (result.causedBreak) this.triggerBreak(source, target, req.element);
    if (layerDepleted) this.triggerBreak(source, target, req.element, layerDepleted);
    if (contraFull) this.triggerContraBreak(source, target);
    return result;
  }

  // =====================================================================
  // Contra-Break DMG and Contra-Toughness (5.0, the Path of Finality)
  // =====================================================================

  /**
   * The Finality states: Break DMG "upgraded to Contra-Break DMG", Direct DMG "upgraded to Contra-Time DMG". New arrays: kits share theirs.
   * Super Break DMG becomes Contra-Break DMG for characters whose own kit put them in Finality: Contra-Break (lee 2026-12-26), whoever's effect it comes from. It
   * loses its Super Break multiplier: CONVERTED_SUPER_BREAK_BASE says which formula it uses. A teammate who only has the upgrade from Firefly • Afterflare still deals normal Super Break DMG.
   */
  private upgradeToContra(req: DamageRequest): void {
    if (req.tags.includes('contraTime')) return;
    if (req.tags.includes('superBreak')) {
      if (!hasFlag(req.source, CONTRA_BREAK_STATE_FLAG)) return;
      req.tags = [...req.tags, 'break', 'contraTime', 'contraBreak'];
      req.contraBase = CONVERTED_SUPER_BREAK_BASE;
      req.multiplier = 1;
    } else if (req.tags.includes('break')) {
      if (!this.upgradesBreak(req.source)) return;
      req.tags = [...req.tags, 'contraTime', 'contraBreak'];
      req.contraBase = 'maxToughness';
    } else if (hasFlag(req.source, DIRECT_UPGRADE_FLAG) && req.tags.some((t) => DIRECT_DMG.includes(t)) && !req.tags.some((t) => NOT_DIRECT_DMG.includes(t))) {
      req.tags = [...req.tags, 'contraTime'];
    }
  }

  private upgradesBreak(u: UnitState): boolean {
    return hasFlag(u, BREAK_UPGRADE_FLAG);
  }

  /** The DMG of one Contra-Break hit: the parts of a DamageResult that dealDamage and triggerBreak need. */
  private contraBreak(req: DamageRequest, hit: HitInfo, zones: DefenderZones, per: { toughnessReduced: number } | { maxToughness: number }): { damage: number; isCrit: boolean | 'expected'; breakdown: DamageBreakdown } {
    const { source, target } = req;
    const critRate = this.getStat(source, 'critRate', hit);
    const critMode: CritMode = this.critMode === 'crit' ? (this.random() < critRate ? 'crit' : 'noCrit') : this.critMode;
    const c = contraBreakDamage({
      ...zones,
      multiplier: req.multiplier,
      per,
      breakEffect: this.getStat(source, 'breakEffect', hit),
      breakDmgBonus: this.getStat(source, 'breakDmgBoost', hit),
      critRate,
      critDmg: this.getStat(source, 'critDmg', hit) + this.getStat(target, 'critDmgTaken', hit),
      critMode,
      baseBonus: this.getStat(source, 'contraTimeBase', hit) + this.getStat(source, 'contraBreakBase', hit),
      boost: this.getStat(source, 'contraTimeBoost', hit) + this.getStat(source, 'contraBreakBoost', hit),
      finalAmp: this.getStat(source, 'finalAmplification', hit),
    });
    const finalMult = this.finalDmgFactor(source, hit, req);
    return {
      damage: c.damage * finalMult,
      isCrit: critMode === 'expected' ? 'expected' : critMode === 'crit',
      breakdown: {
        base: c.zones.base,
        dmgBoostMult: 1,
        critMult: c.zones.crit,
        defMult: c.zones.def,
        resMult: c.zones.res,
        vulnMult: c.zones.vulnerability,
        dmgReductionMult: c.zones.mitigation,
        brokenMult: c.zones.broken,
        breakEffectMult: c.zones.breakEffect,
        contraBaseMult: c.zones.contraBase,
        contraBoostMult: c.zones.contraBoost,
        ...(c.zones.finalAmp !== 1 ? { finalAmpMult: c.zones.finalAmp } : {}),
        ...(finalMult !== 1 ? { finalMult } : {}),
      },
    };
  }

  setContraToughness(target: UnitState, layer: Omit<ContraToughness, 'amount'> | undefined): void {
    if (target.side !== 'enemy') return;
    if (!layer) {
      delete target.contraToughness;
      return;
    }
    target.contraToughness = { ...layer, amount: target.contraToughness?.amount ?? 0 };
    const by = this.unit(layer.sourceId);
    if (by) this.emit('contraToughnessApplied', { target, by, layer: target.contraToughness });
  }

  /** Toughness Reduction a Broken enemy took goes into its Contra-Toughness. True = the bar is full now; it starts again at 0, what was too much is lost. */
  private fillContraToughness(target: UnitState, amount: number): boolean {
    const bar = target.contraToughness;
    if (!bar || bar.stacks <= 0) return false;
    bar.amount += amount;
    if (bar.amount + 1e-9 < (target.toughnessBar ?? target.maxToughness)) return false;
    bar.amount = 0;
    bar.stacks -= 1;
    return true;
  }

  /** A full Contra-Toughness bar: Contra-Break DMG of the Finality Leader, logged as its own event. No delay and no Break debuff (lee 2026-12-25). */
  private triggerContraBreak(by: UnitState, target: UnitState): void {
    const leader = this.finalityLeader;
    if (!leader || !target.alive || !target.contraToughness) return;
    const result = this.breakInstance(leader, target, leader.element!, 'Contra-Break', { multiplier: 1 + (target.contraToughness.multiplierBonus ?? 0), contra: true });
    this.emit('contraBreak', { target, by, leader, result });
  }

  private applyDamage(source: UnitState, target: UnitState, amount: number, tags: DamageTag[], slot?: AbilitySlot): void {
    target.hp -= amount;
    if (target.hp <= 0 && target.alive) {
      target.hp = 0;
      target.alive = false;
      this.timeline.remove(target.id);
      const m = this.meta(target);
      if (m.spawn) {
        m.spawn.defeatedAt = this.av;
        m.spawn.killerId = source.id;
        const limit = m.enemyInput?.maxRespawns ?? Infinity;
        if (m.enemyInput?.respawn && m.spawn.generation < limit) this.pendingRespawns.push(target);
      }
      this.emit('unitDefeated', { unit: target, killer: source, tags, slot });
      // A summon's or memosprite's kill gives its owner the Energy (lee 2026-12-22).
      if (source.side === 'ally') this.gainEnergy(this.creditOf(source), ENERGY_KILL);
    }
  }

  // =====================================================================
  // Weakness Break
  // =====================================================================

  /**
   * A Weakness Break. `layer` (2.7): the Break comes from an enemy's second Toughness bar running out
   * (Fugue's Cloudflame Luster). lee 2026-12-20: that is a REAL Weakness Break: Break DMG (full Max
   * Toughness), `weaknessBreak` (every "on Weakness Break" effect), the 25% delay (+ Quantum / Imaginary
   * extra) and the Break debuff, which here is ROLLED at 150% base chance against Effect RES.
   */
  private triggerBreak(breaker: UnitState, target: UnitState, element: Element, layer?: ExtraToughness): void {
    target.broken = true;
    target.toughness = 0;
    const be = this.getStat(breaker, 'breakEffect', { attacker: breaker, target, tags: ['break'], element });

    // 1) Break DMG, logged as its own event. The hit that emptied the Toughness may also have killed the enemy: it
    //    is still a full Weakness Break, and its Break DMG counts as overkill (lee 2026-12-22). The unit object stays
    //    readable after unitDefeated, so "on Weakness Break" effects still see its rank, Toughness and buffs.
    const name = `${element.charAt(0).toUpperCase()}${element.slice(1)} Weakness Break${layer ? ` (${layer.name})` : ''}`;
    this.breakInstance(breaker, target, element, name, { causedBreak: true, contra: this.upgradesBreak(breaker) });

    this.emit('weaknessBreak', { target, breaker });
    if (layer) this.emit('extraToughnessDepleted', { target, breaker, layer });
    if (!target.alive) return;

    // 2) Action delay: 25% for every Break, plus the extra delay of Entanglement (Quantum, 20%)
    //    or Imprisonment (Imaginary, 30%) on top. Confirmed by lee (2026-12-16).
    //    The extra part scales with Break Effect (x (1 + BE)), as the wiki describes it.
    let delay = BREAK_DELAY;
    if (element === 'quantum') delay += ENTANGLEMENT_DELAY * (1 + be);
    if (element === 'imaginary') delay += IMPRISONMENT_DELAY * (1 + be);
    this.delayAction(target, delay, breaker);

    // 3) The element's Break debuff (lee 2026-12-20, every Break incl. a second-bar Break): a base-chance
    //    debuff, 150% x (1 + the breaker's EHR) x (1 - Effect RES) x (1 - Debuff RES), rolled with the seeded
    //    RNG (100% or more never rolls). This replaces the 2026-12-16 "always lands" rule.
    const chance =
      BREAK_DEBUFF_BASE_CHANCE *
      (1 + this.getStat(breaker, 'effectHitRate')) *
      (1 - this.getStat(target, 'effectRes')) *
      (1 - this.getStat(target, 'debuffRes'));
    if (chance < 1 && this.random() >= chance) return;
    this.applyBreakDebuff(breaker, target, element);
  }

  /**
   * One instance of Break DMG that comes from a Toughness bar, not from an ability, in its own event. `contra`: it is Contra-Break DMG (a full Contra-Toughness
   * bar, or a Weakness Break "upgraded to Contra-Break DMG").
   */
  private breakInstance(source: UnitState, target: UnitState, element: Element, name: string, opts: { causedBreak?: boolean; contra?: boolean; multiplier?: number }): DamageResult {
    const wasAlive = target.alive;
    const prev = this.current;
    this.current = this.newRecord(source, 'break', name, [target], undefined, undefined, undefined);
    const tags: DamageTag[] = opts.contra ? ['break', 'contraTime', 'contraBreak'] : ['break'];
    const hit: HitInfo = { attacker: source, target, tags, element };
    const zones = this.defenderZones(source, target, element, hit);
    const request: DamageRequest = { source, target, label: opts.contra ? 'Contra-Break' : 'Break', tags, element, scaling: 'atk', multiplier: opts.contra ? (opts.multiplier ?? 1) : 0 };
    const { damage, ...detail } = opts.contra
      ? this.contraBreak({ ...request, contraBase: 'maxToughness' }, hit, zones, { maxToughness: target.maxToughness })
      : {
          damage: breakDamage({
            ...zones,
            element,
            breakEffect: this.getStat(source, 'breakEffect', hit),
            maxToughness: target.maxToughness,
            breakDmgBonus: this.getStat(source, 'breakDmgBoost', hit),
          }) * this.finalDmgFactor(source, hit),
          isCrit: false as const,
        };
    const hpLost = wasAlive ? Math.min(target.hp, damage) : 0;
    if (wasAlive) this.applyDamage(source, target, damage, tags);
    const result: DamageResult = { request, damage, ...detail, toughnessDealt: 0, causedBreak: !!opts.causedBreak, killed: wasAlive && !target.alive, hpLost };
    this.recordHit(result, name);
    if (opts.causedBreak) this.current.event.brokeIds = [target.id];
    this.emit('damageDealt', { result });
    this.finishRecord();
    this.current = prev;
    return result;
  }

  setExtraToughness(target: UnitState, layer: ExtraToughness | undefined): void {
    if (target.side !== 'enemy') return;
    if (!layer) {
      delete target.extraToughness;
      return;
    }
    target.extraToughness = { ...layer };
  }

  private applyBreakDebuff(breaker: UnitState, target: UnitState, element: Element): void {
    const rank = this.meta(target).enemy?.rank ?? 'normal';
    const id = BREAK_BUFF[element];
    const names: Record<Element, string> = {
      physical: 'Bleed',
      fire: 'Burn',
      lightning: 'Shock',
      wind: 'Wind Shear',
      ice: 'Frozen',
      quantum: 'Entanglement',
      imaginary: 'Imprisonment',
    };
    const def: BuffDef = {
      id,
      name: names[element],
      kind: 'debuff',
      duration: BREAK_EFFECT_DURATION[element],
      tick: element === 'imaginary' ? 'holderTurnEnd' : 'holderTurnStart',
      flags: element === 'physical' || element === 'fire' || element === 'lightning' || element === 'wind' ? ['dot', 'breakDot'] : ['breakEffect'],
      maxStacks: element === 'wind' ? WIND_SHEAR_MAX_STACKS : element === 'quantum' ? ENTANGLEMENT_MAX_STACKS : 1,
      modifiers: element === 'imaginary' ? [{ stat: 'spdPct', value: -IMPRISONMENT_SPD_DOWN }] : undefined,
    };
    let stacks = 1;
    if (element === 'wind') stacks = rank === 'normal' ? WIND_SHEAR_STACKS_NORMAL : WIND_SHEAR_STACKS_ELITE;
    this.addBuff(target, def, { source: breaker, stacks });
  }

  /**
   * One trigger of a Break effect at the enemy's turn start.
   * Uses the breaker's Break Effect at tick time, not a snapshot from when the Break happened
   * (confirmed by lee, 2026-12-16).
   *
   * Damage tags (lee's tag table, 2026-12-19): Break DoTs (Bleed, Burn, Shock, Wind Shear) are DoT DMG,
   * tag ['dot'] only, NOT Break DMG; the delayed Freeze / Entanglement damage is Additional DMG
   * (['additional']), neither Break DMG nor DoT. Both scale with Break Effect, but "Break DMG" effects
   * (Break DMG taken / dealt +X%, Break DEF ignore, "after dealing Break DMG") do not apply, so the
   * Break DMG bonus is 0 here. Universal effects (DEF shred, RES PEN, all-DMG Vulnerability) still do.
   * Only the Weakness Break hit, Super Break and kit Break DMG carry 'break' / 'superBreak'.
   */
  private breakTick(target: UnitState, b: BuffInstance, action: SimAction, fraction = 1, label = b.def.name, detonated = false): number {
    const src = this.unit(b.sourceId);
    if (!src) return 0;
    const element = (Object.entries(BREAK_BUFF).find(([, v]) => v === b.def.id)?.[0] ?? 'physical') as Element;
    const tags: DamageTag[] = b.def.flags?.includes('dot') ? ['dot'] : ['additional'];
    const hit: HitInfo = { attacker: src, target, tags, element };
    const dmg = breakDotDamage({
      ...this.defenderZones(src, target, element, hit),
      element,
      breakEffect: this.getStat(src, 'breakEffect', hit),
      maxToughness: target.maxToughness,
      enemyMaxHp: this.maxHp(target),
      enemyRank: this.meta(target).enemy?.rank ?? 'normal',
      stacks: b.stacks,
      breakDmgBonus: 0,
    }) *
      fraction *
      this.finalDmgFactor(src, hit);
    const prev = this.current;
    this.current = this.newRecord(src, action, label, [target], undefined, undefined, undefined);
    const hpLost = Math.min(target.hp, dmg);
    this.applyDamage(src, target, dmg, tags);
    const result: DamageResult = { request: { source: src, target, label, tags, element, scaling: 'atk', multiplier: 0, dotId: b.def.id }, damage: dmg, isCrit: false, toughnessDealt: 0, causedBreak: false, killed: !target.alive, hpLost };
    this.recordHit(result);
    this.emit('damageDealt', { result });
    this.finishRecord();
    this.current = prev;
    if (b.def.flags?.includes('dot')) this.emit('dotDamage', { holder: target, buff: b, result, detonated });
    return dmg;
  }

  /**
   * Entanglement gains 1 stack per HIT the target takes while Entangled (lee 2026-12-22, replaces "once per
   * action"). The hit that Breaks the enemy adds nothing: it lands before Entanglement is there. Later hits of
   * the same attack do. Only hits of attacks count, not DoTs, Break / Super Break, Additional or True DMG.
   */
  private bumpEntanglement(req: DamageRequest): void {
    if (req.source.side === req.target.side || req.notAnAttack || !isAttackDamage(req)) return;
    const b = req.target.buffs.find((x) => x.def.id === BREAK_BUFF.quantum);
    if (b) b.stacks = Math.min(ENTANGLEMENT_MAX_STACKS, b.stacks + 1);
  }

  // =====================================================================
  // BattleApi: buffs
  // =====================================================================

  addBuff(target: UnitState, def: BuffDef, opts: AddBuffOptions): BuffInstance {
    // Departed (lee 2026-12-19): another ally's ability cannot target the unit, so buffs, shields and
    // debuffs from teammates do not land. Its own effects do, and so do field effects (opts.field:
    // Robin's Skill, Fu Xuan's Matrix). The instance is returned but not attached to anyone.
    if (isDeparted(target) && opts.source.id !== target.id && opts.source.side === target.side && !opts.field) {
      return { def, sourceId: opts.source.id, holderId: target.id, stacks: 0, remaining: 0, data: { ...(opts.data ?? {}) }, modifiers: opts.modifiers };
    }
    const existing = target.buffs.find((b) => b.def.id === def.id);
    const shieldBefore = existing?.data.shield ?? 0;
    const add = opts.stacks ?? 1;
    const duration = opts.duration ?? def.duration;
    let inst: BuffInstance;
    if (existing) {
      existing.stacks = Math.min(def.maxStacks ?? 1, existing.stacks + add);
      existing.remaining = duration;
      existing.sourceId = opts.source.id;
      if (opts.modifiers) existing.modifiers = opts.modifiers;
      if (opts.data) existing.data = { ...existing.data, ...opts.data };
      inst = existing;
    } else {
      inst = {
        def,
        sourceId: opts.source.id,
        holderId: target.id,
        stacks: Math.min(def.maxStacks ?? 1, add),
        remaining: duration,
        data: { ...(opts.data ?? {}) },
        modifiers: opts.modifiers,
      };
      target.buffs.push(inst);
    }
    // Shield given (buffs flagged 'shield' carry their value in data.shield).
    if (def.flags?.includes('shield') && (opts.data?.shield ?? 0) > 0) {
      // A stacking Shield (Aventurine's Fortified Wager, 2.1) carries its new TOTAL: record only what was added.
      const given = def.flags.includes('stackingShield') ? Math.max(0, opts.data!.shield! - shieldBefore) : opts.data!.shield!;
      if (given > 0) this.recordHp('shield', opts.source, target, given, given, def.name);
    }
    // A buff applied during the holder's own turn does not count down at the end of that same
    // turn (confirmed by lee, 2026-12-16).
    if (this.actingUnit === target) this.meta(target).freshBuffs.add(inst);
    this.emit('buffApplied', { buff: inst });
    this.refreshSpeeds();
    return inst;
  }

  removeBuff(target: UnitState, buffId: string): void {
    this.dropBuff(target, buffId, 'removed');
  }

  /** BattleApi.countDownBuffs (3.3, Little Ica): one countdown step outside a real turn. */
  countDownBuffs(holder: UnitState): void {
    for (const b of [...holder.buffs]) {
      const tick = b.def.tick ?? 'holderTurnEnd';
      if (b.remaining === undefined || (tick !== 'holderTurnEnd' && tick !== 'holderTurnStart')) continue;
      b.remaining -= 1;
      if (b.remaining <= 0) this.dropBuff(holder, b.def.id, 'expired');
    }
  }

  private dropBuff(target: UnitState, buffId: string, reason: 'expired' | 'dispelled' | 'removed'): void {
    const i = target.buffs.findIndex((b) => b.def.id === buffId);
    if (i === -1) return;
    const [buff] = target.buffs.splice(i, 1);
    // Current HP cannot stay above Max HP once a Max HP bonus is gone. Not an HP loss (lee 2026-12-22).
    if (target.kind === 'character' || target.kind === 'memosprite') target.hp = Math.min(target.hp, this.maxHp(target));
    this.emit('buffRemoved', { buff: buff!, reason });
    this.refreshSpeeds();
  }

  getBuff(target: UnitState, buffId: string): BuffInstance | undefined {
    return target.buffs.find((b) => b.def.id === buffId);
  }

  dispel(target: UnitState, kind: 'buff' | 'debuff', count: number): void {
    const list = target.buffs.filter((b) => b.def.kind === kind && (b.def.dispellable ?? true)).slice(-count);
    for (const b of list) this.dropBuff(target, b.def.id, 'dispelled');
  }

  addAura(source: UnitState, id: string, appliesTo: (u: UnitState) => boolean, modifiers: StatModifier[]): void {
    const i = this.auras.findIndex((a) => a.id === id && a.sourceId === source.id);
    if (i !== -1) this.auras.splice(i, 1);
    this.auras.push({ sourceId: source.id, id, appliesTo, modifiers });
    this.refreshSpeeds();
  }

  /** Count down buff durations for one timing point. Only real turns call this, never extra turns. */
  private tickBuffs(when: NonNullable<BuffDef['tick']>, actor: UnitState): void {
    const holderTiming = when === 'holderTurnStart' || when === 'holderTurnEnd';
    const fresh = this.meta(actor).freshBuffs;
    for (const holder of this.units) {
      if (holderTiming && holder !== actor) continue;
      for (const b of [...holder.buffs]) {
        const tick = b.def.tick ?? 'holderTurnEnd';
        if (tick !== when || b.remaining === undefined) continue;
        if (!holderTiming && b.sourceId !== actor.id) continue;
        if (when === 'holderTurnEnd' && fresh.has(b) && !b.def.countsApplyTurn) continue;
        b.remaining -= 1;
        if (b.remaining <= 0) this.dropBuff(holder, b.def.id, 'expired');
      }
    }
  }

  /** SPD can change whenever buffs change. The timeline keeps distance and uses the new SPD. */
  private refreshSpeeds(): void {
    for (const u of this.units) {
      if (!u.alive || !this.timeline.has(u.id)) continue;
      if (u === this.aha) {
        this.timeline.setSpeed(u.id, this.ahaSpd());
        continue;
      }
      if (u === this.chorus?.countdown) continue; // its SPD never changes
      const summon = this.internal.get(u.id)?.summon?.def;
      if (summon?.liveSpd) {
        this.timeline.setSpeed(u.id, summon.liveSpd());
        continue;
      }
      if (summon?.fixedSpd) continue;
      this.timeline.setSpeed(u.id, this.total(u, 'spd'));
    }
  }

  // =====================================================================
  // BattleApi: timeline, energy, SP, queue
  // =====================================================================

  /** What Action Advance / Delay on `unit` moves: its own gauge, or its next countdown (SummonDef.takesOwnerAdvance, 3.4). */
  private gaugeOf(unit: UnitState): string | undefined {
    if (!unit.alive) return undefined;
    if (this.timeline.has(unit.id)) return unit.id;
    return this.timeline.order().find((id) => {
      const s = this.internal.get(id)?.summon;
      return s?.owner === unit && s.def.takesOwnerAdvance;
    });
  }

  advanceAction(unit: UnitState, pct: number, source?: UnitState): void {
    const id = this.gaugeOf(unit);
    const locked = source?.id !== unit.id && unit.buffs.some((b) => b.def.flags?.includes(CANNOT_BE_ADVANCED_FLAG));
    if (!id || locked || (source && this.mayNotAdvance(source, unit))) return;
    this.timeline.advance(id, pct);
    this.emit('actionAdvanced', { unit, pct, source });
  }

  /** NO_ALLY_ADVANCE_FLAG (4.5): the character, its memosprites and its summons move nobody but themselves. */
  private mayNotAdvance(source: UnitState, unit: UnitState): boolean {
    const character = (u: UnitState) => u.ownerId ?? u.id;
    if (source.side !== unit.side || character(source) === character(unit)) return false;
    return !!this.unit(character(source))?.buffs.some((b) => b.def.flags?.includes(NO_ALLY_ADVANCE_FLAG));
  }

  delayAction(unit: UnitState, pct: number, source?: UnitState): void {
    const id = this.gaugeOf(unit);
    if (!id) return;
    this.timeline.delay(id, pct);
    this.emit('actionDelayed', { unit, pct, source });
  }

  gainEnergy(unit: UnitState, amount: number, opts?: { fixed?: boolean; by?: UnitState; evenDeparted?: boolean }): void {
    const giver = opts?.by && opts.by.id !== unit.id ? opts.by : undefined;
    // Energy given by a teammate (opts.by) does not reach a Departed unit (lee 2026-12-19).
    if (giver && isDeparted(unit) && !opts?.evenDeparted) return;
    const r = this.meta(unit).kit?.ultResource;
    // "20% of Max Energy" (Huohuo's, Sunday's Ultimate) is 0 for a unit with no Energy bar, but it was still given.
    if (giver && (amount > 0 || (r && r.key !== 'energy'))) this.emit('energyReceived', { unit, amount, by: giver });
    // Units without an Energy bar (enemies, Feixiao-style custom resources) ignore Energy.
    if (!r || r.key !== 'energy') return;
    const max = this.maxEnergy(unit);
    const gain = opts?.fixed ? amount : amount * (1 + this.getStat(unit, 'energyRegen'));
    const before = unit.energy;
    // Energy above a maximum that has dropped since (Robin • Summeretto's E6) is kept, but does not grow.
    unit.energy = Math.min(r.maxNow ? Math.max(max, before) : max, Math.max(0, unit.energy + gain));
    const delta = unit.energy - before;
    if (delta !== 0) this.emit('energyChanged', { unit, delta });
    if (before + gain - unit.energy > 1e-9) this.emit('energyOverflow', { unit, amount: before + gain - unit.energy });
  }

  gainResource(unit: UnitState, key: string, amount: number): void {
    const m = this.meta(unit);
    const r = m.kit?.ultResource;
    const max = r && r.key === key ? (m.ctx && r.maxNow ? r.maxNow(m.ctx) : r.max) : Infinity;
    const before = unit.resources[key] ?? 0;
    // Like Energy: what is above a maximum that has dropped since (Silver Wolf LV.999 with Aeon ★ Aha, 4.7) is kept, but does not grow.
    unit.resources[key] = Math.min(r?.maxNow ? Math.max(max, before) : max, Math.max(0, before + amount));
  }

  /** BattleApi.activateUlt (3.7, Cyrene): see types.ts. */
  activateUlt(unit: UnitState): void {
    const r = this.meta(unit).kit?.ultResource;
    if (!r || !unit.alive) return;
    if (r.key === 'energy') this.gainEnergy(unit, Math.max(0, this.maxEnergy(unit) - unit.energy), { fixed: true });
    else unit.resources[r.key] = Math.max(unit.resources[r.key] ?? 0, r.cost);
    this.note(unit, 'Ultimate activated');
  }

  get maxSp(): number {
    return this._maxSp;
  }

  gainSP(amount: number, by?: UnitState): void {
    // A Coup de Main is paid once, when the Skill is pressed (lee 2026-12-22): before the copy, so Skill Points the copy gives
    // back (Archer E1) do not overflow. The original pays nothing more.
    if (amount < 0 && by && this.coupPaid?.unit === by) {
      if (!this.isCopy(by)) return;
      this.coupPaid.sp -= amount;
    }
    const before = this._sp;
    this._sp = Math.min(this.maxSp, Math.max(0, this._sp + amount));
    const delta = this._sp - before;
    // Skill Points recovered past the maximum (2.0: Earthly Escapade counts them, Sparkle records them).
    const overflow = amount > 0 ? amount - delta : 0;
    if (delta !== 0 || overflow > 0) this.emit('spChanged', { delta, sp: this._sp, by, ...(overflow > 0 ? { overflow } : {}) });
  }

  /** BattleApi.addMaxSp: see types.ts (Sparkle's Talent). */
  addMaxSp(amount: number): void {
    this._maxSp = Math.max(0, this._maxSp + amount);
    // Points that no longer fit are gone, but nobody consumed them: no spChanged.
    this._sp = Math.min(this._sp, this._maxSp);
  }

  /** BattleApi.countAsSpSpent (4.0): see types.ts (Sparxie's Thrill). */
  countAsSpSpent(by: UnitState, amount: number): void {
    if (amount > 0) this.emit('spChanged', { delta: -amount, sp: this._sp, by, offset: true });
  }

  queueFollowUp(unit: UnitState, action: QueuedAction, opts?: QueueFollowUpOptions): boolean {
    // An Ultimate that was already ready before this trigger goes in front of it.
    this.queueReadyUlts();
    // Confirmed by lee 2026-12-22: a follow-up triggered while the unit is off the field (Phainon's Territory) waits until it is back,
    // at most one per ability: more triggers of the same one are lost.
    // oncePerAction: the same limit inside one action, for the second half of a joint attack (lee 2026-12-22).
    const waits = (x: QueuedEntry): boolean => x.type === 'followUp' && x.unit === unit && x.action.label === action.label
      && (cannotAct(unit) || (!!opts?.oncePerAction && !!this.current && x.during === (this.current.partOf ?? this.current)));
    if (this.actionQueue.some(waits)) return false;
    const entry: QueuedEntry = { type: 'followUp', unit, action, during: this.current?.partOf ?? this.current };
    const owner = opts?.beforeExtraTurnsOf;
    const at = owner ? this.actionQueue.findIndex((x) => x.type === 'extraTurn' && x.unit === owner) : -1;
    if (opts?.front) this.actionQueue.unshift(entry);
    else if (at >= 0) this.actionQueue.splice(at, 0, entry);
    else this.actionQueue.push(entry);
    return true;
  }

  queueExtraTurn(unit: UnitState, opts?: { label?: string; allowUlt?: boolean; front?: boolean; sameTurn?: boolean; ultFirst?: boolean; onStart?: () => void; onEnd?: () => void }): void {
    this.queueReadyUlts();
    const entry: QueuedEntry = { type: 'extraTurn', unit, label: opts?.label, allowUlt: opts?.allowUlt ?? true, sameTurn: opts?.sameTurn, ultFirst: opts?.ultFirst, onStart: opts?.onStart, onEnd: opts?.onEnd };
    // front (2.6, Rappa): plays right after the current action, ahead of everything already waiting.
    if (opts?.front) this.actionQueue.unshift(entry);
    else this.actionQueue.push(entry);
  }

  /** BattleApi.queueAbilities (4.8). */
  queueAbilities(steps: QueuedAbility[], opts?: { front?: boolean }): void {
    this.queueReadyUlts();
    const entries = steps.map((step): QueuedEntry => ({ type: 'ability', unit: step.unit, step }));
    if (opts?.front) this.actionQueue.unshift(...entries);
    else this.actionQueue.push(...entries);
  }

  addSummon(owner: UnitState, def: SummonDef): UnitState {
    const id = this.uniqueId(`${owner.id}.${def.id.split('.').pop() ?? def.id}`);
    const unit: UnitState = {
      id,
      defId: def.id,
      name: def.name,
      side: owner.side,
      kind: 'summon',
      element: owner.element,
      ownerId: owner.id,
      ...(def.countdown ? { countdown: true } : {}),
      level: owner.level,
      hp: 1,
      energy: 0,
      resources: {},
      toughness: 0,
      maxToughness: 0,
      broken: false,
      weaknesses: [],
      alive: true,
      buffs: [],
      data: {},
    };
    const ownerMeta = this.meta(owner);
    this.internal.set(id, {
      slot: ownerMeta.slot,
      level: owner.level ?? 80,
      base: { hp: 1, atk: 0, def: 0, spd: def.spd },
      modifiers: [],
      taunt: 0,
      summon: { def, owner },
      freshBuffs: new Set(),
    });
    this.units.push(unit);
    // Ties with its owner: the summon goes right after the owner (confirmed by lee 2026-12-19).
    this.timeline.add(id, def.liveSpd ? def.liveSpd() : def.fixedSpd ? def.spd : this.total(unit, 'spd'), ownerMeta.slot + 0.5);
    this.note(owner, `${def.name} is summoned (SPD ${def.spd})`);
    return unit;
  }

  removeSummon(summon: UnitState): void {
    if (summon.kind !== 'summon' || !summon.alive) return;
    summon.alive = false;
    this.timeline.remove(summon.id);
  }

  leaveTimeline(unit: UnitState): void {
    this.frozenGauges.delete(unit.id);
    if (!unit.alive || !this.timeline.has(unit.id)) return;
    this.timeline.remove(unit.id);
    this.note(unit, `${unit.name} leaves the Action Order`);
  }

  rejoinTimeline(unit: UnitState, gauge = 0): void {
    if (!unit.alive || this.timeline.has(unit.id)) return;
    if (cannotAct(unit)) {
      // Sent off the field by a Territory (3.4): it gets this gauge when the teammates come back.
      this.frozenGauges.set(unit.id, Math.max(0, gauge) * ACTION_GAUGE);
      return;
    }
    // Same tie-break order as when the unit was first put on the timeline (lineup slot).
    this.timeline.add(unit.id, this.total(unit, 'spd'), this.meta(unit).slot + (unit.kind === 'memosprite' ? 0.5 : 0), Math.max(0, gauge) * ACTION_GAUGE);
    this.note(unit, `${unit.name} returns to the Action Order`);
  }

  /** Take a unit off the timeline but remember the distance it had left (departTeammates). */
  private freezeGauge(u: UnitState): void {
    if (!this.timeline.has(u.id)) return; // already off it on its own (Robin's Concerto, Moze): stays that way
    this.frozenGauges.set(u.id, this.timeline.distanceOf(u.id));
    this.timeline.remove(u.id);
  }

  private thawGauge(u: UnitState): void {
    const distance = this.frozenGauges.get(u.id);
    this.frozenGauges.delete(u.id);
    if (distance === undefined || !u.alive || this.timeline.has(u.id)) return;
    const m = this.meta(u);
    const def = m.summon?.def;
    const speed = u === this.aha ? this.ahaSpd() :  def?.liveSpd ? def.liveSpd() : def?.fixedSpd ? def.spd : this.total(u, 'spd');
    this.timeline.add(u.id, speed, m.slot + (u.kind === 'character' ? 0 : 0.5), distance);
  }

  /** BattleApi.departTeammates (3.4, Phainon's Territory): see types.ts. */
  departTeammates(by: UnitState): void {
    const team = this.units.filter((u) => u.alive && u.side === by.side && u !== by && u.ownerId !== by.id);
    // "If this happens during an ally target's turn, then the duration of all buffs on that target is extended by
    // 1 turn and the current turn ends": characterTurn stops as soon as the unit cannot act. `by`'s own turn counts
    // too (lee 2026-12-22), and the rest of a turn that "does not end" (Boothill) is lost.
    const acting = this.actingUnit;
    if (acting && (acting === by || team.includes(acting))) {
      const rest = this.actionQueue.findIndex((x) => x.type === 'extraTurn' && x.sameTurn && x.unit === acting);
      if (rest >= 0) this.actionQueue.splice(rest, 1);
      // Only buffs that count the ally's own turns: one that counts its caster's turns (Robin's Aria) belongs to the
      // caster and is not extended (lee 2026-12-22).
      const ownTurns = (b: UnitState['buffs'][number]) => !b.def.tick || b.def.tick === 'holderTurnEnd' || b.def.tick === 'holderTurnStart';
      for (const b of acting.buffs) if (b.def.kind === 'buff' && b.remaining !== undefined && ownTurns(b)) b.remaining += 1;
      this.markTurn('end');
    }
    for (const u of team) {
      // The Finality Countdown (5.0) goes on, so Finality Chorus can end meanwhile (lee 2026-12-25, "for now").
      if (u === this.chorus?.countdown) continue;
      this.freezeGauge(u);
      if (u.kind === 'summon') continue;
      this.addBuff(u, { id: OFF_FIELD_BUFF, name: `Departed (${by.name})`, kind: 'neutral', dispellable: false, flags: [DEPARTED_FLAG, CANNOT_ACT_FLAG] }, { source: by, field: true });
    }
    this.freezeGauge(by);
    this.note(by, 'All teammates depart');
  }

  returnTeammates(by: UnitState): void {
    const back = this.units.filter((u) => u.alive && u.side === by.side && u !== by && u.ownerId !== by.id);
    for (const u of back) if (u.kind !== 'summon') this.removeBuff(u, OFF_FIELD_BUFF);
    for (const u of [by, ...back]) this.thawGauge(u);
    this.note(by, 'All teammates are back');
  }

  turnOrder(): UnitState[] {
    return this.timeline
      .order()
      .map((id) => this.unit(id))
      .filter((u): u is UnitState => !!u && u.alive);
  }

  usedTechnique(unit: UnitState): boolean {
    return this.internal.get(unit.id)?.ctx?.techniqueUsed ?? false;
  }

  /** BattleApi.startsFight: only one attack Technique can open a fight (lee 2026-12-22): the first in lineup order. */
  startsFight(unit: UnitState): boolean {
    const first = this.units.find((u) => u.kind === 'character' && this.meta(u).kit?.attackTechnique && this.usedTechnique(u));
    return first === unit;
  }

  reduceToughness(source: UnitState, target: UnitState, amount: number, opts: { fixed?: boolean; element?: Element } = {}): void {
    const element = opts.element ?? source.element;
    if (!target.alive || target.side === source.side || !element || amount <= 0 || hasFlag(target, WEAKNESS_PROTECTED_FLAG)) return;
    const hit: HitInfo = { attacker: source, target, tags: ['technique'], element };
    const rate = opts.fixed || target.weaknesses.includes(element) ? 1 : Math.min(1, this.getStat(source, 'weaknessIgnoreToughness', hit));
    const eff = opts.fixed ? 1 : Math.min(1 + this.getStat(source, 'breakEfficiency', hit), BREAK_EFFICIENCY_MULT_CAP);
    if (target.broken) {
      if (this.fillContraToughness(target, amount * eff * rate)) this.triggerContraBreak(source, target);
      return;
    }
    target.toughness = Math.max(0, target.toughness - amount * eff * rate);
    if (target.toughness <= 1e-9) this.triggerBreak(source, target, element);
  }

  onTimeline(unit: UnitState): boolean {
    return unit.alive && this.timeline.has(unit.id);
  }

  /**
   * A summon's turn (Lightning-Lord). Its gauge resets, summonTurnStart fires, it acts as a
   * follow-up-style action LOGGED UNDER ITS OWNER, or under SummonDef.actor (so the damage counts for the owner, and
   * "after the wearer attacks" / Follow-Up ATK effects of the owner see it), then summonTurnEnd
   * fires and buffs on the summon count down. It never fires turnStart / turnEnd.
   */
  private summonTurn(unit: UnitState): void {
    const m = this.meta(unit);
    const s = m.summon;
    this.timeline.resetGauge(unit.id);
    if (!s || !s.owner.alive) return;
    if (!s.def.noTurnMark) this.addTurnMark(unit.countdown ? 'countdown' : 'summon', 'once', unit, s.def.actor ?? s.owner);
    const prevActing = this.actingUnit;
    this.actingUnit = unit;
    m.freshBuffs.clear();
    this.emit('summonTurnStart', { unit, owner: s.owner });
    if (s.def.canAct?.(unit) !== false && this.enemiesOf(unit.side).length > 0) {
      // The Souldragon (3.6) belongs to the Bondmate but acts for Dan Heng.
      const actor = s.def.actor ?? s.owner;
      const slot = s.def.slot ?? 'talent';
      const tags = s.def.tags ?? ['followUp'];
      const foes = this.enemies(actor);
      const info: ActionInfo = { unit: actor, kind: 'followUp', slot, label: s.def.label, targets: foes };
      const prev = this.current;
      this.current = this.newRecord(actor, 'followup', s.def.label, [], this.meta(actor).kit, slot, undefined, { tags });
      this.current.bySummon = !unit.countdown;
      this.logAction(actor, 'followUp', slot, s.def.label);
      this.emit('beforeAction', info);
      if (s.def.isAttack?.(unit) !== false) this.emit('beforeAttack', info);
      s.def.onTurn(unit);
      const hits = this.current.hits;
      const hitFoes = [...this.current.hitTargets];
      if (hitFoes.length > 0) {
        const allTags = [...new Set([...tags, ...hits.flatMap((h) => h.request.tags)])];
        this.emit('afterAttack', { ...info, targets: hitFoes, tags: allTags, hits });
      }
      this.emit('afterAction', info);
      this.finishRecord();
      this.current = prev;
    }
    this.emit('summonTurnEnd', { unit, owner: s.owner });
    this.tickBuffs('holderTurnEnd', unit);
    this.actingUnit = prevActing;
  }

  // =====================================================================
  // Punchline, Aha and Certified Banger (4.0, the Path of Elation). Rules from the wiki pages of the same names.
  // =====================================================================

  get punchline(): number {
    return this._punchline;
  }

  get ahaInstant(): AhaInstant | undefined {
    return this._ahaInstant;
  }

  gainPunchline(amount: number, by?: UnitState): void {
    this.setPunchline(this._punchline + amount, by);
  }

  private setPunchline(value: number, by?: UnitState): void {
    const before = this._punchline;
    this._punchline = Math.max(0, value);
    const delta = this._punchline - before;
    if (delta !== 0) this.emit('punchlineChanged', { delta, punchline: this._punchline, by });
  }

  queueAhaExtraTurn(by: UnitState, fixedPunchline: number): void {
    if (!this.aha) return;
    this.queueReadyUlts();
    this.actionQueue.push({ type: 'aha', unit: this.aha, instant: { fixedPunchline, by } });
  }

  /** Every Elation character on the team. */
  private elationCharacters(): UnitState[] {
    return this.units.filter((u) => u.alive && u.side === 'ally' && u.kind === 'character' && u.path === 'elation');
  }

  /** Who uses an Elation Skill in an Aha Instant right now, in Participant ID order. Aeon ★ Aha (4.7) is always the last one. */
  private elationCast(): UnitState[] {
    const id = (u: UnitState) => (this.meta(u).kit?.elationSkillLast ? Infinity : (this.meta(u).kit?.participantId ?? Number.MAX_SAFE_INTEGER));
    return this.units
      .filter((u) => u.alive && u.side === 'ally' && this.meta(u).kit?.abilities.elationSkill && !cannotAct(u))
      .sort((a, b) => (id(a) === id(b) ? 0 : id(a) - id(b)));
  }

  /** 80, or the base SPD of Aeon ★ Aha when that character is in the team (4.7, CharacterKit.setsAhaBaseSpd). */
  private ahaBaseSpd(): number {
    const aeon = this.elationCharacters().find((u) => this.meta(u).kit?.setsAhaBaseSpd);
    return aeon ? this.meta(aeon).base.spd + this.getStat(aeon, 'spdBase') : AHA_BASE_SPD;
  }

  private ahaSpd(): number {
    const spd = this.elationCharacters().map((u) => this.total(u, 'spd')).sort((a, b) => b - a);
    return AHA_SPD_SHARES.reduce((sum, share, i) => sum + share * (spd[i] ?? 0), this.ahaBaseSpd() + this.ahaSpdBoost);
  }

  advanceAha(pct: number, source: UnitState): void {
    if (this.aha) this.advanceAction(this.aha, pct, source);
  }

  addAhaSpd(amount: number): void {
    if (!this.aha) return;
    this.ahaSpdBoost += amount;
    this.refreshSpeeds();
  }

  /** Battle start with an Elation character: 1 Punchline and 20 Certified Banger for each, and Aha joins the Action Order. */
  private enterElation(): void {
    if (this.elationCast().length === 0) return;
    const aha: UnitState = {
      id: this.uniqueId('aha'), defId: 'aha', name: 'Aha', side: 'ally', kind: 'summon', countdown: true, level: 80,
      hp: 1, energy: 0, resources: {}, toughness: 0, maxToughness: 0, broken: false, weaknesses: [], alive: true, buffs: [], data: {},
    };
    this.internal.set(aha.id, { slot: 50, level: 80, base: { hp: 1, atk: 0, def: 0, spd: AHA_BASE_SPD }, modifiers: [], taunt: 0, freshBuffs: new Set() });
    this.units.push(aha);
    this.aha = aha;
    // Slot 50: on an exact tie Aha goes after the allies and before the enemies.
    this.timeline.add(aha.id, this.ahaSpd(), 50);
    this.gainPunchline(this.elationCharacters().length);
    for (const u of this.elationCharacters()) this.giveCertifiedBanger(u, CERTIFIED_BANGER_START);
  }

  get fixedPunchline(): number | undefined {
    return this._ahaInstant ? this._ahaInstant.fixedPunchline : this.soloPunchline;
  }

  queueElationSkill(unit: UnitState, opts?: { fixedPunchline?: number | (() => number); before?: () => void; after?: () => void }): void {
    if (!this.meta(unit).kit?.abilities.elationSkill) return;
    this.queueReadyUlts();
    this.actionQueue.push({ type: 'elationSkill', unit, fixedPunchline: opts?.fixedPunchline, before: opts?.before, after: opts?.after });
  }

  private playElationSkill(unit: UnitState, fixedPunchline: number | undefined): void {
    if (!unit.alive) return;
    this.addTurnMark('soloElation', 'once', unit);
    this.soloPunchline = fixedPunchline;
    this.performAbility(unit, 'elationSkill', undefined, 'ahaInstant');
    this.soloPunchline = undefined;
  }

  gainCertifiedBanger(unit: UnitState, amount: number): BuffInstance | undefined {
    return this.giveCertifiedBanger(unit, amount);
  }

  private giveCertifiedBanger(u: UnitState, amount: number): BuffInstance | undefined {
    // Pearl (4.6): no duration and a maximum. What does not fit is not gained, so nobody can convert it either.
    const m = this.meta(u);
    const own = m.kit?.certifiedBanger;
    const max = own ? (m.ctx && own.maxNow ? own.maxNow(m.ctx) : own.max) : Infinity;
    const held = own ? u.buffs.reduce((sum, b) => sum + (b.def.flags?.includes(CERTIFIED_BANGER_FLAG) ? (b.data.punchline ?? 0) : 0), 0) : 0;
    const punchline = own ? Math.min(amount, max - held) : amount;
    if (punchline <= 1e-9) return undefined;
    const def: BuffDef = { id: `elation.certifiedBanger.${++this.bangers}`, name: 'Certified Banger', kind: 'buff', dispellable: false, duration: own ? undefined : CERTIFIED_BANGER_TURNS, flags: [CERTIFIED_BANGER_FLAG] };
    return this.addBuff(u, def, { source: u, data: { punchline } });
  }

  /**
   * One Aha Instant. The Elation Skills play back to back: Ultimates, follow-ups and extra turns that become ready wait in the
   * queue until it is over; only reinforcements may enter in between. Then every Elation character gets Certified Banger for the
   * Punchline taken into account, and Aha's own turn resets the team's Punchline to 1 per Elation character.
   * Aha fires no turnStart / turnEnd: nobody's "turn" effects count THEIR turn.
   */
  private playAhaInstant(instant: AhaInstant): void {
    const cast = this.elationCast();
    if (!this.aha || cast.length === 0) return;
    this.addTurnMark('ahaInstant', 'start', this.aha);
    for (const u of cast) for (const b of [...u.buffs]) if (b.def.kind === 'debuff' && b.def.flags?.some((f) => f === 'cc' || f === 'skipTurn')) this.dropBuff(u, b.def.id, 'dispelled');
    this._ahaInstant = instant;
    this.emit('ahaInstantStart', instant);
    for (const u of cast) {
      this.flushRespawns();
      if (this.enemiesOf('ally').length === 0) break;
      if (u.alive && !cannotAct(u)) this.performAbility(u, 'elationSkill', undefined, 'ahaInstant');
    }
    const fixed = instant.fixedPunchline;
    const taken = fixed ?? this._punchline;
    instant.taken = taken;
    // "Characters participating in the Aha Instant": not the ones a Territory sent away (lee 2026-12-23).
    for (const u of this.elationCharacters()) if (!cannotAct(u)) this.giveCertifiedBanger(u, taken);
    this._ahaInstant = undefined;
    if (fixed === undefined) {
      // Everything is consumed, then the team gains 1 per Elation character again, as at the start of the battle (wiki "Punchline" and
      // "Aha Instant"). "In the team": also for one who is off the field.
      this.setPunchline(0);
      this.gainPunchline(this.elationCharacters().length);
    }
    // "The SPD Boost effect lasts until the end of Aha Instant" (4.5, Aventurine • Waveflair).
    this.ahaSpdBoost = 0;
    this.refreshSpeeds();
    this.note(this.aha, `Aha Instant ends (${taken} Punchline taken into account${fixed === undefined ? '' : ', fixed'})`);
    this.emit('ahaInstantEnd', instant);
    this.addTurnMark('ahaInstant', 'end', this.aha);
  }

  // =====================================================================
  // Finality Energy and Finality Chorus (5.0 beta, the Path of Finality)
  // =====================================================================

  /** BattleApi.finalityLeader. The Finality character in slot 1, without one there the first in the lineup (lee 2026-12-25). */
  get finalityLeader(): UnitState | undefined {
    return this.units.find((u) => u.alive && u.side === 'ally' && u.kind === 'character' && this.meta(u).kit?.finality);
  }

  get finalityEnergy(): number {
    return this._finalityEnergy;
  }

  get finalityChorus(): boolean {
    return !!this.chorus;
  }

  gainFinalityEnergy(by: UnitState, amount: number, opts?: { fixed?: boolean }): void {
    if (!this.finalityLeader) return;
    this.setFinalityEnergy(this._finalityEnergy + (opts?.fixed ? amount : amount * (1 + this.getStat(by, 'finalityEnergyRate'))), by);
  }

  private setFinalityEnergy(value: number, by: UnitState): void {
    const before = this._finalityEnergy;
    this._finalityEnergy = Math.min(FINALITY_ENERGY_MAX, Math.max(0, value));
    const delta = this._finalityEnergy - before;
    if (delta !== 0) this.emit('finalityEnergyChanged', { delta, energy: this._finalityEnergy, by });
  }

  /** Would the Leader use the Finality Skill right now? Never while Finality Chorus is going on: a full bar waits for its end (lee 2026-12-25). */
  private finalityIsWanted(leader: UnitState): boolean {
    const m = this.meta(leader);
    if (this.chorus || cannotAct(leader) || !m.kit?.abilities.finalitySkill || this._finalityEnergy + 1e-9 < FINALITY_ENERGY_MAX) return false;
    return m.policy?.wantsFinalitySkill?.(m.ctx!) ?? true;
  }

  /** The Finality Skill is used like an Ultimate: outside every turn, for the whole bar (lee 2026-12-25). */
  private useFinalitySkill(leader: UnitState): void {
    if (leader !== this.finalityLeader || !this.finalityIsWanted(leader)) return;
    this.setFinalityEnergy(0, leader);
    this.performAbility(leader, 'finalitySkill', undefined, 'finality');
  }

  /** Finality Chorus: the Finality Countdown joins the Action Order with a full gauge and the Leader's base SPD for it, which nothing changes. */
  private beginChorus(leader: UnitState): void {
    const spd = this.meta(leader).kit!.finality!.countdownSpd;
    const countdown: UnitState = {
      id: this.uniqueId('finalityCountdown'), defId: 'finalityCountdown', name: 'Finality Countdown', side: 'ally', kind: 'summon', countdown: true, level: 80,
      hp: 1, energy: 0, resources: {}, toughness: 0, maxToughness: 0, broken: false, weaknesses: [], alive: true, buffs: [], data: {},
    };
    this.internal.set(countdown.id, { slot: 51, level: 80, base: { hp: 1, atk: 0, def: 0, spd }, modifiers: [], taunt: 0, freshBuffs: new Set() });
    this.units.push(countdown);
    // Slot 51: on an exact tie the allies (and Aha, 50) still act during Finality Chorus, the enemies no more.
    this.timeline.add(countdown.id, spd, 51);
    this.chorus = { leader, countdown };
    this.addTurnMark('chorus', 'start', countdown, leader);
    this.emit('finalityChorusStart', { leader });
    this.refreshSpeeds();
  }

  /** The Finality Countdown takes action: Finality Chorus is over. */
  private endChorus(): void {
    if (!this.chorus) return;
    const { leader, countdown } = this.chorus;
    this.chorus = undefined;
    countdown.alive = false;
    this.timeline.remove(countdown.id);
    this.emit('finalityChorusEnd', { leader });
    this.refreshSpeeds();
    this.addTurnMark('chorus', 'end', countdown, leader);
  }

  // =====================================================================
  // Memosprites (3.0, the Path of Remembrance). Rules in MemospriteDef (types.ts).
  // =====================================================================

  /** Stats a memosprite takes from its memomaster (see MemospriteDef). */
  private inheritedModifiers(owner: Internal): StatModifier[] {
    const own = new Set<StatKey>(['hpPct', 'hpFlat', 'spdPct', 'spdFlat', 'spdBase']);
    const mods: StatModifier[] = [];
    for (const src of owner.sheet ?? []) {
      // Relic set bonuses ("<set> 2pc" / "<set> 4pc"): only the unconditional parts are inherited
      // (wiki: memosprites do not receive most conditional set bonuses). Confirmed by lee 2026-12-20.
      const isSet = / [24]pc$/.test(src.label);
      for (const m of src.modifiers) {
        if (own.has(m.stat)) continue;
        if (isSet && (m.when || typeof m.value === 'function')) continue;
        mods.push(m);
      }
    }
    return mods;
  }

  summonMemosprite(owner: UnitState, def: MemospriteDef): UnitState {
    const existing = this.memospriteOf(owner);
    if (existing && existing.defId === def.id) return existing;
    const om = this.meta(owner);
    const id = this.uniqueId(`${owner.id}.${def.id.split('.').pop() ?? def.id}`);
    const unit: UnitState = {
      id,
      defId: def.id,
      name: def.name,
      side: owner.side,
      kind: 'memosprite',
      ...(def.outOfBounds ? { outOfBounds: true } : {}),
      element: owner.element,
      ownerId: owner.id,
      level: owner.level,
      hp: def.maxHp,
      energy: 0,
      resources: {},
      toughness: 0,
      maxToughness: 0,
      broken: false,
      weaknesses: [],
      alive: true,
      buffs: [],
      data: {},
    };
    this.internal.set(id, {
      slot: om.slot,
      level: owner.level ?? 80,
      base: { hp: def.maxHp, atk: om.base.atk, def: om.base.def, spd: def.spd },
      modifiers: [...this.inheritedModifiers(om), ...(def.spdFlat ? [{ stat: 'spdFlat' as const, value: def.spdFlat }] : [])],
      taunt: def.taunt,
      memo: { def, owner },
      freshBuffs: new Set(),
    });
    // Memosprites stand on the RIGHT of their memomaster (wiki), which decides Blast neighbours.
    this.units.splice(this.units.indexOf(owner) + 1, 0, unit);
    unit.hp = this.maxHp(unit);
    // Full gauge. Ties with the memomaster: the memosprite goes right after it (lee 2026-12-20, same as summons).
    // Little Ica (3.3) never enters the Action Order.
    if (!def.offTimeline) this.timeline.add(id, this.total(unit, 'spd'), om.slot + 0.5);
    this.note(owner, `${def.name} is summoned (SPD ${def.offTimeline ? 0 : Math.round(this.total(unit, 'spd') * 10) / 10}, HP ${Math.round(unit.hp)})`);
    this.emit('memospriteSummoned', { unit, owner });
    // "While the memosprite is on the field, SPD +X%" (3.7, Amphoreus, The Eternal Land).
    this.refreshSpeeds();
    return unit;
  }

  memospriteOf(owner: UnitState): UnitState | undefined {
    return this.units.find((u) => u.kind === 'memosprite' && u.ownerId === owner.id && u.alive);
  }

  memomasterOf(memo: UnitState): UnitState | undefined {
    return this.internal.get(memo.id)?.memo?.owner;
  }

  removeMemosprite(memo: UnitState, reason: string): void {
    const m = this.internal.get(memo.id);
    if (!m?.memo || !memo.alive) return;
    memo.alive = false;
    this.timeline.remove(memo.id);
    for (const b of [...memo.buffs]) this.dropBuff(memo, b.def.id, 'removed');
    this.note(m.memo.owner, `${memo.name} leaves the field (${reason})`);
    this.emit('memospriteRemoved', { unit: memo, owner: m.memo.owner, reason });
    this.refreshSpeeds();
  }

  /**
   * A memosprite's turn: a REAL turn (turnStart / turnEnd, buff countdowns, turn-start DoTs), unlike a
   * summon's. Extra turns follow the usual rule (no turn events, no countdowns).
   */
  private memospriteTurn(unit: UnitState, extra: boolean): void {
    const m = this.meta(unit);
    if (!m.memo) return;
    const prevActing = this.actingUnit;
    this.actingUnit = unit;
    if (extra) {
      this.emit('extraTurnStart', { unit });
    } else {
      this.timeline.resetGauge(unit.id);
      m.freshBuffs.clear();
      this.emit('turnStart', { unit });
      this.tickBuffs('sourceTurnStart', unit);
      this.triggerKitDots(unit);
      this.tickBuffs('holderTurnStart', unit);
    }
    if (unit.alive && m.memo.owner.alive && this.enemiesOf(unit.side).length > 0) {
      const action = m.memo.def.action(unit);
      if (action) this.memospriteAct(unit, action, extra ? 'extraTurn' : 'turn');
      if (!extra) this.playUltsPressedInTurn();
    }
    if (unit.alive) {
      if (extra) {
        this.emit('extraTurnEnd', { unit });
      } else {
        this.emit('turnEnd', { unit });
        this.tickBuffs('holderTurnEnd', unit);
        this.tickBuffs('sourceTurnEnd', unit);
      }
    }
    this.actingUnit = prevActing;
  }

  anotherMemospriteSkill(memo: UnitState): void {
    if (memo.alive) this.emit('memospriteSkill', { unit: memo });
  }

  memospriteAct(memo: UnitState, action: MemospriteAction, kind: ActionKind = 'turn'): void {
    const owner = this.memomasterOf(memo);
    if (!owner || !memo.alive) return;
    const foes = this.enemies(memo);
    let target: UnitState;
    if (action.wanted && action.wanted.alive) target = action.wanted;
    else if (action.target === 'singleAlly' || action.target === 'allAllies') target = owner;
    else if (action.target === 'self' || action.target === 'none') target = memo;
    else if (foes.length === 0) return;
    else if (action.target === 'blast') target = this.blastTarget(foes);
    else if (action.target === 'allEnemies') target = foes[0]!;
    else target = this.autoTarget(memo) ?? foes[0]!;
    const targets = this.targetsFor(memo, { target: action.target } as AbilityDef, target);
    const slot = action.slot ?? 'memoSkill';
    const info: ActionInfo = { unit: memo, kind, slot, label: action.label, targets, targetType: action.target };
    const prev = this.current;
    this.current = this.newRecord(owner, 'memosprite', action.label, targets, this.meta(owner).kit, slot, target, {
      tags: action.tags,
      targetType: action.target,
      extraTurn: kind === 'extraTurn',
    });
    this.logAction(owner, kind, slot, action.label);
    const isAttack = action.tags.length > 0 && targets.some((t) => t.side !== memo.side);
    this.emit('beforeAction', info);
    if (slot === 'memoSkill') this.emit('memospriteSkill', { unit: memo });
    if (isAttack) this.emit('beforeAttack', info);
    action.run(memo, target);
    if (action.energy) this.gainEnergy(owner, action.energy);
    const hits = this.current.hits;
    if (isAttack || this.current.hitTargets.size > 0) {
      const tags = [...new Set([...action.tags, ...hits.flatMap((h) => h.request.tags)])];
      this.emit('afterAttack', { ...info, targets: [...this.current.hitTargets], tags, hits });
    }
    this.emit('afterAction', info);
    this.finishRecord();
    this.current = prev;
  }

  /**
   * BattleApi.asOneHpLoss (3.2): every HP loss inside `fn` is one HP-loss packet (same hpReduced.packet), e.g. a
   * drain of the whole team at once. Packets nest: an inner one joins the outer one.
   */
  asOneHpLoss<T>(fn: () => T): T {
    if (this.hpPacketDepth === 0) this.hpPacketId++;
    this.hpPacketDepth++;
    try {
      return fn();
    } finally {
      this.hpPacketDepth--;
    }
  }

  rng(): number {
    return this.random();
  }

  note(unit: UnitState, text: string): void {
    this.log.push({ type: 'note', av: this.av, unitId: unit.id, text });
  }

  consumeHp(unit: UnitState, amount: number, label: string, by: UnitState = unit, opts: { canDeplete?: boolean; ofCurrentHp?: boolean } = {}): number {
    // Out-of-Bounds (3.7): its HP only follows its memomaster's, so a team-wide HP cost does not take any from it.
    if (!unit.alive || unit.outOfBounds) return 0;
    const before = unit.hp;
    const floor = opts.canDeplete && this.canDeplete(unit) ? 0 : Math.min(1, before);
    unit.hp = Math.max(floor, before - amount);
    const lost = before - unit.hp;
    if (lost > 0) this.note(unit, `${label}: consumed ${Math.round(lost)} HP`);
    if (lost > 0) this.recordHp('cost', by, unit, lost, lost, label);
    this.emit('hpConsumed', { unit, amount: lost, by, label });
    // One cost = one HP-loss packet, with whatever the 1 HP floor stopped (3.2: Castorice's Netherwing takes it
    // on). A cost of X% of CURRENT HP never has an unpayable part (lee 2026-12-21: at 1 HP it costs nothing).
    this.asOneHpLoss(() => {
      if (lost > 0) this.emit('hpReduced', { unit, amount: lost, cause: 'cost', by, wouldKill: false, packet: this.hpPacketId });
      if (floor > 0 && !opts.ofCurrentHp && amount - lost > 1e-9) this.emit('hpOverflow', { unit, amount: amount - lost, cause: 'cost', by });
    });
    this.removeIfDepleted(unit);
    return lost;
  }

  /**
   * "Deals X% of the original DMG" as a stat (3.2, Anaxa E6): 1 + the attacker's finalDmgBoost, for every kind of
   * damage it deals (normal hits, Break DMG, Super Break, Break DoTs, Freeze / Entanglement). Not for fixed / True
   * DMG (they skip the formula) or "not affected by other buffs" hits.
   */
  private finalDmgFactor(source: UnitState, hit: HitInfo, req?: DamageRequest): number {
    // Every "X% of the original DMG" multiplies, the request's and the stat's (lee 2026-12-25, was one additive bucket before).
    const own = req?.finalMultiplier ?? 1;
    if (req?.noAttackerBuffs) return own;
    return own * (1 + this.getStat(source, 'finalDmgBoost', hit));
  }

  /** A memosprite whose HP can reach 0 (MemospriteDef.diesAtZeroHp, 3.2). */
  private canDeplete(u: UnitState): boolean {
    return u.kind === 'memosprite' && !!this.internal.get(u.id)?.memo?.def.diesAtZeroHp;
  }

  /** Removes a diesAtZeroHp memosprite at 0 HP, after the hpReduced handlers had their chance to do it. */
  private removeIfDepleted(u: UnitState): void {
    if (u.alive && u.hp <= 0 && this.canDeplete(u)) this.removeMemosprite(u, 'HP 0');
  }

  setHp(unit: UnitState, hp: number, label: string): void {
    if (!unit.alive) return;
    const before = unit.hp;
    unit.hp = Math.max(1, Math.min(this.maxHp(unit), hp));
    if (unit.hp !== before) this.recordHp('set', unit, unit, unit.hp - before, unit.hp - before, label);
    this.note(unit, `${label}: HP set to ${Math.round(unit.hp)}`);
  }

  heal(source: UnitState, target: UnitState, amount: number, label: string): void {
    // Departed units cannot be targeted by teammates' heals (lee 2026-12-19); their own heals still work.
    if (isDeparted(target) && source.id !== target.id) return;
    // Out-of-Bounds (3.7): Demiurge's HP follows Cyrene's, a heal has nothing to do there.
    if (target.outOfBounds) return;
    // Outgoing Healing of the healer x incoming healing of the target (Blade A4).
    const full = amount * (1 + this.getStat(source, 'healBoost')) * (1 + this.getStat(target, 'incomingHealBoost'));
    const before = target.hp;
    target.hp = Math.min(this.maxHp(target), target.hp + full);
    this.recordHp('heal', source, target, full, Math.max(0, target.hp - before), label);
    this.note(target, `${label}: healed ${Math.round(full)}`);
    this.emit('healed', { source, target, amount: full, label });
  }

  // =====================================================================
  // Logging helpers
  // =====================================================================

  /** Adds an HpEvent for an ally (see sim-types.ts). Summons are credited to their owner. */
  private recordHp(kind: HpEvent['kind'], source: UnitState, target: UnitState, amount: number, effective: number, label: string, distributed = false): void {
    // Memosprites (3.0) are left out of the survival results like summons; what they do counts for their memomaster.
    if (target.side !== 'ally' || target.kind === 'summon' || target.kind === 'memosprite' || amount === 0) return;
    const owner = this.creditOf(source);
    const e: HpEvent = { av: this.av, kind, sourceId: owner.id, targetId: target.id, amount, effective, hpAfter: target.hp, maxHp: this.maxHp(target), label };
    if (distributed) e.distributed = true;
    this.hpEvents.push(e);
  }

  /** Who gets the credit in the results: the owner of a summon or memosprite, else the unit itself. */
  private creditOf(u: UnitState): UnitState {
    const m = this.internal.get(u.id);
    return m?.summon?.owner ?? m?.memo?.owner ?? u;
  }

  private newRecord(
    actor: UnitState,
    action: SimAction,
    label: string,
    targets: UnitState[],
    kit: CharacterKit | undefined,
    slot: AbilitySlot | undefined,
    mainTarget: UnitState | undefined,
    extras: { tags?: readonly DamageTag[]; extraTurn?: boolean; targetType?: TargetType } = {},
  ): ActionRecord {
    const event: SimEvent = {
        av: this.av,
        // A memosprite's damage counts for its memomaster (3.0), like a summon's.
        actorId: this.creditOf(actor).id,
        action,
        targetIds: targets.map((t) => t.id),
        damage: 0,
        label,
        cycle: cycleAt(this.av),
    };
    // Extra detail so the UI can say which kind of ability this was, e.g. "(Skill)".
    if (slot) event.slot = slot;
    if (extras.tags && extras.tags.length > 0) event.tags = [...extras.tags];
    if (extras.extraTurn) event.extraTurn = true;
    if (extras.targetType === 'singleAlly' && mainTarget) event.allyTarget = mainTarget.name;
    // Pushed now (not when finished) so the log stays in the order actions started.
    this.events.push(event);
    return {
      event,
      kit,
      slot,
      mainTarget,
      hits: [],
      hitTargets: new Set(),
    };
  }

  /** `label`: what the damage is called in the results, normally the name of the ability in the request. */
  private recordHit(r: DamageResult, label = r.request.label): void {
    const rec = this.current;
    if (!rec) return;
    rec.hits.push(r);
    rec.attack?.hits.push(r);
    rec.event.damage += r.damage;
    if (r.damage > 0) {
      const { tags, slot, bySummon, dotId } = r.request;
      const type = damageTypeOf({ tags, slot, bySummon: bySummon || rec.bySummon }, rec.event.action === 'followup');
      const parts = (rec.event.parts ??= []);
      const breakDot = type === 'dot' && dotId !== undefined && BREAK_DOTS.has(dotId);
      const part = parts.find((p) => p.type === type && p.label === label && p.slot === slot && !!p.breakDot === breakDot);
      if (part) part.damage += r.damage;
      else parts.push({ type, label, damage: r.damage, ...(slot ? { slot } : {}), ...(breakDot ? { breakDot } : {}) });
    }
    if (r.request.target.side !== r.request.source.side) rec.hitTargets.add(r.request.target);
    if (!rec.event.targetIds.includes(r.request.target.id)) rec.event.targetIds.push(r.request.target.id);
  }

  private finishRecord(): void {
    const rec = this.current;
    if (!rec) return;
    const actor = this.unit(rec.event.actorId);
    rec.event.sp = this._sp;
    if (actor?.side === 'ally') rec.event.energyAfter = actor.energy;
    const tough: Record<string, number> = {};
    for (const id of rec.event.targetIds) {
      const t = this.unit(id);
      if (t?.side === 'enemy') tough[id] = t.toughness;
    }
    rec.event.toughnessAfter = tough;
  }

  private logAction(unit: UnitState, kind: ActionKind, slot: AbilitySlot | undefined, label: string): void {
    this.log.push({ type: 'action', av: this.av, unitId: unit.id, kind, slot, label });
  }
}
