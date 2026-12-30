/**
 * Shared contract between kit data (src/kits), the battle engine (src/engine)
 * and the UI (src/ui).
 *
 * The big idea:
 *   - A kit is mostly DATA (stats, multipliers, energy, toughness, text).
 *   - Anything a kit does that is not "hit target for X% ATK" is a small SCRIPT
 *     that subscribes to battle EVENTS through `ctx.on(...)` and calls the
 *     `BattleApi` (deal damage, add a buff, advance an action, ...).
 *   - The engine owns the timeline and the rules; kits never touch engine
 *     internals, they only call BattleApi. That keeps every kit swappable,
 *     including unreleased/beta kits you type in yourself.
 *
 * Owner: kit-format thread. Engine implements BattleApi + emits BattleEvents.
 */

// ───────────────────────────── Basic enums ─────────────────────────────

export type Element =
  | 'physical'
  | 'fire'
  | 'ice'
  | 'lightning'
  | 'wind'
  | 'quantum'
  | 'imaginary';

export const ELEMENTS: readonly Element[] = [
  'physical', 'fire', 'ice', 'lightning', 'wind', 'quantum', 'imaginary',
];

export type Path =
  | 'destruction'
  | 'hunt'
  | 'erudition'
  | 'harmony'
  | 'nihility'
  | 'preservation'
  | 'abundance'
  | 'remembrance'
  | 'elation'
  | 'finality';

/** Base taunt (aggro) per Path. Used when a kit does not override it. */
export const PATH_TAUNT: Record<Path, number> = {
  destruction: 125,
  hunt: 75,
  erudition: 75,
  harmony: 100,
  nihility: 100,
  preservation: 150,
  abundance: 100,
  remembrance: 100,
  finality: 100, // Finality Path (5.0 beta). nanoka's base aggro of the Trailblazer and of Firefly • Afterflare.
  elation: 100, // Elation Path (Yao Guang, Sparxie, Aha, ...). Base aggro 100 checked on nanoka.cc.
};

/** Where a piece of data came from, so beta/leak numbers are never mistaken for live ones. */
export type DataStatus = 'live' | 'beta' | 'leak' | 'custom';

export interface KitMeta {
  /** Game version this data matches, e.g. "4.2". */
  gameVersion: string;
  /** Version the item first came out in, e.g. "1.0". Lets the UI group content by release. */
  releasedIn?: string;
  status: DataStatus;
  /** URLs the numbers were taken from. */
  sources: string[];
  /** Open guesses only: readings of ambiguous text nobody confirmed yet. Shown in the UI. Confirmed ones go in `notes`. */
  guesses?: string[];
  notes?: string[];
}

// ───────────────────────────── Stats ─────────────────────────────

/**
 * Every number that can be buffed. Conventions:
 *   - percentages are fractions: 0.28 means 28%.
 *   - *Pct stats multiply the BASE value (char + light cone base), *Flat add on top.
 *   - Stats on an ENEMY like `vulnerability`, `defReduction`, `resReduction` are
 *     debuffs read when that enemy is hit.
 */
export type ElementDmgKey = `${Element}DmgBoost`;
export type ElementResPenKey = `${Element}ResPen`;
export type ElementResKey = `${Element}Res`;

export type StatKey =
  // primary
  | 'hpPct' | 'hpFlat'
  | 'atkPct' | 'atkFlat'
  | 'defPct' | 'defFlat'
  | 'spdPct' | 'spdFlat'
  /**
   * 3.0 (Time Woven Into Gold: "increases the wearer's base SPD by 12"): added to BASE SPD, so SPD% bonuses
   * multiply it too. SPD = (base + spdBase) x (1 + spdPct) + spdFlat.
   */
  | 'spdBase'
  // offence
  | 'critRate' | 'critDmg'
  | 'dmgBoost' | ElementDmgKey      // the "DMG Boost" multiplier bucket (all additive)
  | 'resPen' | ElementResPenKey     // attacker RES PEN
  | 'defIgnore'                      // attacker "ignores X% DEF"
  | 'breakEffect' | 'breakEfficiency' // breakEfficiency = Weakness Break Efficiency
  | 'breakDmgBoost' | 'superBreakDmgBoost'
  /**
   * 3.2 (Anaxa E6: "the DMG dealt by Anaxa is 130% of the original DMG"): every kind of damage this attacker
   * deals (normal hits, Break DMG, Super Break, Break DoTs) x (1 + value), on top of everything else. Several
   * sources multiply (lee 2026-12-25): 140% and 150% = 210%. For an effect on some hits only, set DamageRequest.finalMultiplier in beforeHit instead.
   */
  | 'finalDmgBoost'
  /**
   * 2.7 (Fugue's Foxian Prayer): this attacker also reduces Toughness of enemies WITHOUT the matching
   * Weakness, at this fraction of the normal amount (0.5 = 50%). Capped at 1. Not used on hits that
   * already ignore Weakness (DamageRequest.ignoreWeakness): such effects do not stack.
   */
  | 'weaknessIgnoreToughness'
  | 'effectHitRate'
  // support
  | 'energyRegen' | 'healBoost' | 'shieldBoost'
  // defence / received
  | 'effectRes' | 'debuffRes'
  | 'allRes' | ElementResKey         // the holder's own RES (mainly enemies)
  | 'vulnerability'                  // holder takes X% more DMG
  | 'defReduction'                   // holder's DEF reduced by X%
  | 'resReduction'                   // holder's RES reduced by X% (all types)
  | 'dmgReduction'                   // holder takes X% less DMG (multiplicative per source, see engine)
  | 'weaken'                         // holder is Weakened: deals X% less DMG, its own multiplier (1 - X), lee 2026-12-19
  | 'tauntPct'
  | 'incomingHealBoost' // holder receives X% more healing (Blade A4)
  /**
   * 4.0, the Path of Elation. `elation` is the Elation stat (0.4 = 40%): Elation DMG x (1 + elation). `merrymake`: "Elation DMG
   * merrymakes by X%", a multiplier of its own. Neither does anything for other damage. "Takes X% more Elation DMG" is
   * `vulnerability` and "ignores X% DEF when dealing Elation DMG" is `defIgnore`, both with `when: { tags: ['elation'] }`.
   */
  | 'elation' | 'merrymake'
  /**
   * 5.0, the Path of Finality. `contraTimeBase`: "base Contra-Time DMG increases by X%", `contraBreakBase`: the same for Contra-Break DMG. For
   * Contra-Break DMG both add up in one zone. `contraTimeBoost` / `contraBreakBoost`: "Contra-Time / Contra-Break DMG Boost", a second zone that
   * works the same way. "Takes X% more Contra-Time DMG" is `vulnerability` with `when: { tags: ['contraTime'] }`; Contra-Break DMG has that tag too.
   */
  | 'contraTimeBase' | 'contraBreakBase' | 'contraTimeBoost' | 'contraBreakBoost'
  /**
   * 5.0, "gains X% Final Amplification": a multiplier of its own, (1 + the sum of all Final Amplification), apart from DMG Boost and from "X% of the original DMG"
   * (lee 2026-12-25). Contra-Break DMG has it too. The texts limit it to Contra-Time DMG: `when: { tags: ['contraTime'] }`.
   */
  | 'finalAmplification'
  /** 5.0: how much faster this character gains Finality Energy that is not "fixed". 1 = +100%. */
  | 'finalityEnergyRate'
  /** 5.0 (Trailblazer (Finality) E6): hits on the HOLDER have X more CRIT DMG ("CRIT DMG received increases by 100%"). */
  | 'critDmgTaken'
  /**
   * 5.0 ("recoverable Max Toughness is reduced by 50%"): changes the Toughness an ENEMY gets back when it recovers from Weakness Break, as a part of the
   * Max Toughness it entered with. Several add up. Damage formulas keep using the full Max Toughness (lee 2026-12-25).
   */
  | 'recoveredToughness';

/** Flat stats a unit starts with before any % bonuses (Lv80 for characters). */
export interface BaseStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
}

/** A plain bag of stat bonuses, e.g. minor traces or a relic set 2-piece. */
export type StatBlock = Partial<Record<StatKey, number>>;

// ───────────────────────────── Damage tags & filters ─────────────────────────────

/** What KIND of damage a hit is. A hit can have several tags (e.g. Feixiao A4: ult counts as followUp). */
export type DamageTag =
  | 'basic'
  | 'skill'
  | 'ult'
  | 'talent'
  | 'followUp'
  | 'counter'
  | 'additional'
  | 'dot'
  | 'break'
  | 'superBreak'
  | 'trueDmg'
  | 'memosprite'
  | 'technique'
  /** Elation DMG (4.0): its own formula, see DamageRequest.punchline. Not affected by DMG Boost or Weaken. */
  | 'elation'
  /**
   * Contra-Time DMG (5.0, the Path of Finality): a normal hit with two more zones, `contraTimeBase` and `contraTimeBoost`. It keeps its other tags
   * ('basic', 'ult', ...). Contra-Break DMG is Contra-Time DMG too, so it carries both tags.
   */
  | 'contraTime'
  /** Contra-Break DMG (5.0): its own formula, see DamageRequest.contraBase. Always together with 'break' and 'contraTime'. */
  | 'contraBreak'
  /** The hits of a Joint Follow-Up ATK, next to their other tags (5.0). Only the one of Firefly • Afterflare has it so far, because a light cone asks for it. */
  | 'jointFollowUp';

/** Optional condition limiting when a modifier counts, e.g. "Follow-up CRIT DMG +36%". */
export interface HitFilter {
  /** Hit must have at least one of these tags. */
  tags?: DamageTag[];
  elements?: Element[];
  /** true = only vs broken targets, false = only vs unbroken. */
  targetBroken?: boolean;
  /** Anything else (HP thresholds etc.). */
  custom?: (q: StatQuery) => boolean;
}

/** Context passed when a stat is resolved. `hit` is present only during damage calculation. */
export interface StatQuery {
  api: BattleApi;
  holder: UnitState;
  hit?: HitInfo;
}

export interface HitInfo {
  attacker: UnitState;
  target: UnitState;
  tags: DamageTag[];
  element: Element;
  /** Ability slot that produced the hit, if any. */
  slot?: AbilitySlot;
  /** DamageRequest.bySummon (2.7): the hit is the attacker's summon's damage. */
  bySummon?: boolean;
}

export interface StatModifier {
  stat: StatKey;
  /** Static number, or computed when read (for "for every 10 SPD over 100" style effects). */
  value: number | ((q: StatQuery) => number);
  when?: HitFilter;
  /**
   * True when the value is converted from another stat or another unit's stat, e.g. Bronya's
   * Ult (a % of her CRIT DMG) or Sunday's Ult (a % of his CRIT DMG). Snapshot effects that are
   * not boosted by such buffs read stats with { excludeConversion: true }.
   */
  conversion?: boolean;
}

/** Options for BattleApi.getStat. */
export interface StatReadOptions {
  /** Leave out modifiers marked `conversion` (see StatModifier). */
  excludeConversion?: boolean;
  /**
   * Read only the unit's pre-combat stat sheet (base stats, traces, light cone, relic stats and set bonuses):
   * no buffs, no auras (3.0, Garmentmaker's SPD and HP "from Aglaea's pre-combat stats", Poet of Mourning
   * Collapse "before entering battle").
   */
  sheetOnly?: boolean;
}

// ───────────────────────────── Ability levels / scaling ─────────────────────────────

/**
 * How a number grows with ability level.
 *   - 'basic' : Basic ATK curve, anchored at Lv6.
 *   - 'skill' : common Skill/Talent curve, anchored at Lv10.
 *   - 'ult'   : common Ultimate curve, anchored at Lv10.
 *   - 'flat'  : same at every level.
 *   - number[]: explicit table, index 0 = Lv1. Use this when the wiki gives the table.
 * See src/core/scaling.ts.
 */
export type CurveName = 'basic' | 'skill' | 'ult' | 'flat';
export interface Scaling {
  /** Value at the anchor level (Lv6 basic, Lv10 others). Ignored if `table` is set. */
  at: number;
  curve: CurveName;
  table?: number[];
}

// ───────────────────────────── Units at runtime ─────────────────────────────

export type Side = 'ally' | 'enemy';
export type UnitKind = 'character' | 'enemy' | 'summon' | 'memosprite';

export interface UnitState {
  readonly id: string;
  readonly defId: string;           // CharacterKit.id / EnemyDef.id
  readonly name: string;
  readonly side: Side;
  readonly kind: UnitKind;
  readonly element?: Element;
  readonly path?: Path;
  readonly ownerId?: string;        // for summons / memosprites
  /**
   * Summons only (2.5): true for a countdown that is not a real summoned target (Robin's Concerto,
   * Firefly's Complete Combustion). "While a target summoned by the wearer is on the field" (The
   * Wondrous BananAmusement Park) skips these.
   */
  readonly countdown?: boolean;
  /**
   * Memosprites only (3.7, Demiurge): Out-of-Bounds, "cannot be actively selected by allies or enemies". Copied from
   * MemospriteDef.outOfBounds, which lists what the engine does with it.
   */
  readonly outOfBounds?: boolean;
  /** Character level (80) or enemy level. Used by the DEF and Break formulas. */
  readonly level?: number;
  /** Characters with an Elation Skill (4.2): CharacterKit.participantId, for "a teammate with a lower Participant ID" (Evanescia). */
  readonly participantId?: number;

  hp: number;
  energy: number;
  /** Custom ult resources like Feixiao's Flying Aureus. Keyed by CharacterKit.ultResource.key. */
  resources: Record<string, number>;
  toughness: number;
  /** The Max Toughness the unit entered with. Break formulas use it, whatever the bar below is. */
  maxToughness: number;
  /** Enemies only (5.0): the size of the Toughness bar in use, when it recovered a smaller one than `maxToughness` (stat `recoveredToughness`). */
  toughnessBar?: number;
  broken: boolean;
  /**
   * Weaknesses right now. Kits may add to it (Silver Wolf's Weakness implant, 1.1); use the helpers
   * in src/kits/weakness.ts so the implant can be undone when it ends.
   */
  weaknesses: Element[];
  /**
   * Enemies only: the weaknesses the enemy was made with. An implanted weakness lets that element
   * reduce Toughness, but the enemy keeps its normal RES to it (0% applies only to these).
   */
  readonly nativeWeaknesses?: readonly Element[];
  /** Enemies only: fodder ('normal'), 'elite' or 'boss'. For "prioritize Elite-level and above". */
  readonly rank?: 'normal' | 'elite' | 'boss';
  alive: boolean;
  /**
   * Enemies only (2.7, Fugue's Cloudflame Luster): a second Toughness bar that can only be reduced
   * while the enemy is Weakness Broken. Set it with BattleApi.setExtraToughness. See ExtraToughness.
   */
  extraToughness?: ExtraToughness;
  /** Enemies only (5.0): the bar that fills up while the enemy is Weakness Broken. Set it with BattleApi.setContraToughness. See ContraToughness. */
  contraToughness?: ContraToughness;

  buffs: BuffInstance[];
  /** Scratch space for kit scripts (counters, once-per-turn flags). Engine never reads it. */
  data: Record<string, unknown>;
}

/**
 * A second Toughness bar on an enemy (2.7, Fugue's Talent "Cloudflame Luster": "When the initial
 * Toughness is reduced to 0, Cloudflame Luster can continue to be reduced. When Cloudflame Luster is
 * reduced to 0, the enemy will receive Weakness Break DMG again"). The engine:
 *  - takes Toughness Reduction from it only while the enemy is Broken, from hits of ANY element at 100%
 *    (it ignores Weakness Type; Break Efficiency applies), and those hits count for Super Break;
 *  - at 0 runs a REAL Weakness Break with the hit's element and attacker (lee 2026-12-20): Break DMG with
 *    the full Max Toughness, `weaknessBreak`, the action delay and the Break debuff (150% base chance,
 *    rolled like every Break debuff), and fires `extraToughnessDepleted` right after `weaknessBreak`;
 *  - refills it to `max` when the enemy recovers from Weakness Break (confirmed by lee 2026-12-20).
 */
export interface ExtraToughness {
  /** e.g. "fugue.cloudflame". */
  id: string;
  name: string;
  amount: number;
  max: number;
  /** The unit that applied it (Fugue). */
  sourceId: string;
}

/**
 * Contra-Toughness (5.0, Firefly • Afterflare): "When an enemy target is Weakness Broken, Contra-Toughness increases based on the Toughness Reduction
 * received. When Contra-Toughness increases to the current Max Toughness, Contra-Break is triggered, and this unit takes Contra-Break DMG dealt by the
 * Finality Leader based on their Max Toughness." The engine:
 *  - fills it with every Toughness Reduction the Broken enemy takes, but not with the hit that Breaks it. "The current Max Toughness" is the bar in use
 *    (UnitState.toughnessBar), the DMG uses the full Max Toughness (lee 2026-12-25);
 *  - when it is full, deals the Leader's Contra-Break DMG and fires `contraBreak`. No delay, no Break debuff, no `weaknessBreak` (lee 2026-12-25). The bar
 *    starts again at 0 and one of its `stacks` is used up;
 *  - empties it when the enemy recovers.
 */
export interface ContraToughness {
  /** Triggers left. Infinity = "infinite stacks". */
  stacks: number;
  amount: number;
  /** The unit that applied it. */
  sourceId: string;
  /** "Increases the multiplier of this Contra-Break DMG by X%" (Firefly • Afterflare E1): 0.5 = 150%. */
  multiplierBonus?: number;
  /** Applying it counts as adding a Weakness for The Dahlia's A6 (Firefly • Afterflare at the start of Finality Chorus, a leak of 2026-12-30). The enemy gets no Weakness. */
  countsAsWeakness?: boolean;
}

// ───────────────────────────── Buffs / debuffs ─────────────────────────────

export type BuffKind = 'buff' | 'debuff' | 'neutral';

export interface BuffDef {
  /** Unique per effect, e.g. "seele.amplification". Re-applying the same id refreshes/stacks. */
  id: string;
  name: string;
  kind: BuffKind;
  /** Can be dispelled / cleansed. Default: true for buff/debuff, false for neutral. */
  dispellable?: boolean;
  /** Turns. undefined = permanent until removed. */
  duration?: number;
  /**
   * When the duration counts down. Default 'holderTurnEnd' (most HSR buffs).
   * 'sourceTurnStart' / 'sourceTurnEnd' exist for effects that count on the caster's turns.
   */
  tick?: 'holderTurnStart' | 'holderTurnEnd' | 'sourceTurnStart' | 'sourceTurnEnd';
  /**
   * No effect any more: extra turns never count down any buff (rule from lee, 2026-12-17).
   * Kept so older kit files still type-check and to document intent.
   */
  skipExtraTurns?: boolean;
  maxStacks?: number;
  /** Modifiers applied per stack. */
  modifiers?: StatModifier[];
  /**
   * Free-form labels other kits can look for: 'amplification', 'dot', 'cc', 'shield', 'slow',
   * 'frozen', ... Flags the engine reads: 'skipTurn' = the holder loses its next real turn
   * while it has this buff (March 7th's Freeze). Turn-start effects still happen first. With 'frozen' too,
   * the holder is advanced 50% after EVERY lost turn (lee 2026-12-22).
   * 'shield' = a Shield (amount in data.shield). 'stackingShield' (2.1, Aventurine's Fortified Wager):
   * a Shield whose kit adds to the old amount when it is given again, so the "shield given" record
   * only counts the part that was added, not the whole new total.
   * 'zeroDef' (3.1, Mydei's Vendetta: "DEF remains at 0"): while the holder has this buff its DEF is 0,
   * whatever DEF bonuses it has (BattleApi.total / maxHp-style reads; the pre-combat sheet is not changed).
   */
  flags?: string[];
  /**
   * DoT payload; the engine triggers it at the holder's turn start (and on demand through
   * BattleApi.detonateDots). Damage base = multiplier x the source's `scaling` stat, x stacks.
   * maxHpPct (character Bleeds, e.g. Luka): the base is maxHpPct x the HOLDER's Max HP instead,
   * but never more than multiplier x the source's stat (the "will not exceed X% of ATK" cap).
   */
  dot?: {
    element: Element;
    multiplier: number;
    scaling: ScalingStat;
    maxHpPct?: number;
    /**
     * Stacking DoT with a base and a per-stack part (Black Swan's Arcana, 2.0): the multiplier is
     * `multiplier + perStack x stacks` instead of `multiplier x stacks`.
     */
    perStack?: number;
    /** Ticks after the holder's other kit DoTs at turn start (Arcana: "always at the end of the queue"). */
    tickLast?: boolean;
  };
  /**
   * true = the turn the buff is applied in counts toward its duration, even when it is applied
   * during the holder's own turn (normally that turn is skipped). For states entered with an
   * ability that does not end the turn, like Blade's Hellscape: "3 turns" includes the turn of the Skill.
   */
  countsApplyTurn?: boolean;
  /**
   * Damage distribution (Fu Xuan's Matrix of Prescience, 1.3): this fraction of every enemy hit on
   * the HOLDER is taken by the buff's SOURCE instead, split off before DEF, DMG reduction and
   * shields. Ignored when the holder is the source.
   */
  distribute?: number;
}

export interface BuffInstance {
  def: BuffDef;
  sourceId: string;
  holderId: string;
  stacks: number;
  remaining: number | undefined;
  /** Snapshot values (e.g. Bronya's CRIT DMG at the time she cast her Ultimate). */
  data: Record<string, number>;
  /** Modifiers built at apply time. If set, used instead of def.modifiers. */
  modifiers?: StatModifier[];
}

export interface AddBuffOptions {
  source: UnitState;
  stacks?: number;
  /** Override def.duration. */
  duration?: number;
  /** Per-instance modifiers (for snapshot buffs). */
  modifiers?: StatModifier[];
  data?: Record<string, number>;
  /**
   * A field effect rather than an ability aimed at the holder (2.5, lee 2026-12-19): it still reaches a
   * Departed unit (Robin's Skill, Fu Xuan's Matrix of Prescience). Without it, a buff from a teammate on a
   * Departed unit does not land.
   */
  field?: boolean;
}

// ───────────────────────────── Damage ─────────────────────────────

export type ScalingStat = 'atk' | 'hp' | 'def';

export interface DamageRequest {
  source: UnitState;
  target: UnitState;
  /** Shown in the log / UI, e.g. "Seele Ultimate". */
  label: string;
  slot?: AbilitySlot;
  tags: DamageTag[];
  element: Element;
  scaling: ScalingStat;
  multiplier: number;
  /**
   * Read the scaling stat (ATK / HP / DEF) from this unit instead of `source` (3.2): a memosprite hit "equal to
   * X% of Castorice's Max HP" keeps the memosprite as `source` (its own buffs, DMG Boost, CRIT, RES PEN) but
   * scales on its memomaster's Max HP. Read with the hit, like the source's own stat.
   */
  scalingFrom?: UnitState;
  /** Flat add to base damage. */
  flat?: number;
  /** Toughness reduced by this hit (before Weakness Break Efficiency). */
  toughness?: number;
  /**
   * The hit is dealt by the source's SUMMON (2.7): summon hits use the owner as `source`, so this marks them
   * for "DMG dealt by their summon" effects (Sunday's E1: summons ignore 40% DEF instead of 16%). Set on
   * Lightning-Lord's, Numby's (Topaz's Skill and Talent: the game codes her Skill as Numby's attack, lee
   * 2026-12-20) and Fuyuan's hits (its own turns and the A6 emergency attack).
   */
  bySummon?: boolean;
  /** Feixiao-style "reduces Toughness regardless of Weakness". */
  ignoreWeakness?: boolean;
  /**
   * Break DMG hits (tags 'break') normally reduce no Toughness. Set this for one that does (2.6, Rappa's
   * Talent and Technique: "deals Break DMG ... This DMG can ignore Weakness Type to reduce X Toughness").
   * `toughness` (and `ignoreWeakness`) then work as on a normal hit, and the hit can Weakness Break.
   */
  reduceToughness?: boolean;
  /** One-off modifiers for this hit only, e.g. Bronya A2 "Basic ATK CRIT Rate 100%". */
  extraModifiers?: StatModifier[];
  /** For true DMG / fixed damage: skip the formula and deal exactly this. */
  fixedDamage?: number;
  /**
   * "Not affected by other buffs" (Time Waits for No One's Additional DMG): the attacker's DMG
   * Boost, CRIT, DEF ignore and RES PEN are left out. The target's DEF, RES, Vulnerability and
   * Broken state still count.
   */
  noAttackerBuffs?: boolean;
  /** Set on DoT damage: the id of the DoT debuff that dealt it (Kafka E4 "DMG from her Shock"). */
  dotId?: string;
  /**
   * The "X% of the original DMG" bucket of this hit (2.1): "the DMG dealt increases to 160% of the original DMG"
   * (Acheron's The Abyss). It multiplies on top of every other zone instead of adding to DMG Boost. lee 2026-12-25:
   * every source MULTIPLIES, the attacker's `finalDmgBoost` stat too, so a `beforeHit` handler multiplies its part in:
   * `req.finalMultiplier = (req.finalMultiplier ?? 1) * 1.6`. Not used for fixed / True DMG.
   */
  finalMultiplier?: number;
  /**
   * "Fixed CRIT Rate X% and fixed CRIT DMG Y%" (2.2, Robin's Concerto Additional DMG): the attacker's
   * own CRIT Rate and CRIT DMG are not read for this hit; these numbers are used instead. Effects
   * that add to the fixed CRIT DMG (Robin E6 +450%) are added to `dmg` by the kit.
   */
  fixedCrit?: { rate: number; dmg: number };
  /**
   * For hits tagged 'break' ("X% of Break DMG", 2.2, Boothill's Talent): the target's Max Toughness used
   * in the Break DMG formula is capped at this many display Toughness points.
   */
  maxToughnessCap?: number;
  /**
   * Log this damage as the source's own entry in the results, even when it is dealt during another
   * unit's action (2.2, Robin's Concerto Additional DMG after an ally's attack). Without it, damage dealt
   * inside someone else's action counts toward that action (right for Super Break, which the game
   * credits to the attacker).
   */
  ownRecord?: boolean;
  /**
   * For hits tagged 'elation' (4.0): the Punchline taken into account. The team's Punchline (or Aha's fixed amount) for an Elation
   * Skill, the Certified Banger total for damage that comes from that state. `multiplier` is the ability's Elation DMG multiplier;
   * `scaling` is not used (the base is the attacker's level). Kits use `dealElation` (src/kits/elation.ts), which fills this in.
   */
  punchline?: number;
  /** For hits tagged 'elation' (4.0, Yao Guang's Great Boon): use this unit's Elation instead of the source's. */
  elationFrom?: UnitState;
  /**
   * For hits tagged 'elation' (4.6, Pearl: "calculated based on the Aesthetic Archetype's stats"): CRIT Rate, CRIT DMG, Elation and RES PEN
   * are this unit's. Everything else (Punchline, merrymake, DEF ignore, the credit in the results) stays the source's.
   */
  statsFrom?: UnitState;
  /**
   * For hits tagged 'contraBreak' (5.0): what the DMG grows with. 'toughness' (default): an ability's "X% Contra-Break DMG", by the hit's own Toughness
   * Reduction, so `toughness` must be set. 'maxToughness': Break DMG that was upgraded to Contra-Break DMG (the engine sets it, see
   * BREAK_UPGRADE_FLAG). Kits use `dealContraBreak` (src/kits/finality.ts), which fills everything in.
   */
  contraBase?: 'toughness' | 'maxToughness';
  /** The damage is not part of an attack although it comes with one (4.0, Great Boon): it adds no Entanglement stack. */
  notAnAttack?: boolean;
}

export interface DamageBreakdown {
  base: number;
  dmgBoostMult: number;
  critMult: number;
  defMult: number;
  resMult: number;
  vulnMult: number;
  dmgReductionMult: number;
  brokenMult: number;
  /** DamageRequest.finalMultiplier, when a hit had one (2.1). */
  finalMult?: number;
  /** Elation DMG only (4.0): 1 + Elation, the Punchline multiplier and 1 + merrymake. */
  elationMult?: number;
  punchlineMult?: number;
  merrymakeMult?: number;
  /** Contra-Time and Contra-Break DMG only (5.0): 1 + base bonus and 1 + boost. Contra-Break DMG also has the Break Effect zone. */
  contraBaseMult?: number;
  contraBoostMult?: number;
  breakEffectMult?: number;
  /** 1 + Final Amplification (5.0), when there is any. */
  finalAmpMult?: number;
}

export interface DamageResult {
  request: DamageRequest;
  /** Expected (averaged) or rolled damage depending on engine crit mode. */
  damage: number;
  isCrit: boolean | 'expected';
  toughnessDealt: number;
  /**
   * 5.0 ("based on the attack's Toughness Reduction"): the Toughness Reduction the hit itself has, after Weakness Break Efficiency. The enemy's Weaknesses and
   * what was left of its bar do not matter, `toughnessDealt` has the part that really counted. Only set when there is any.
   */
  toughnessReduction?: number;
  causedBreak: boolean;
  killed: boolean;
  /**
   * 3.3 (Cipher's tally: "Overflow DMG will not be tallied"): the HP the target really lost, i.e. `damage` without
   * the part past its last HP. Set for every kind of damage.
   */
  hpLost?: number;
  breakdown?: DamageBreakdown;
}

// ───────────────────────────── Events ─────────────────────────────

/**
 * 'ahaInstant' (4.0): an Elation Skill, used because Aha took action, or by itself (4.2, BattleApi.queueElationSkill).
 * 'finality' (5.0): the Leader's Finality Skill, outside every turn like an Ultimate.
 * 'linked' (4.8): an ability another effect made the unit use outside its turn (BattleApi.queueAbilities). Gives Energy, moves no Skill Points.
 */
export type ActionKind = 'turn' | 'extraTurn' | 'followUp' | 'ult' | 'counter' | 'technique' | 'ahaInstant' | 'linked' | 'finality';

export interface ActionInfo {
  unit: UnitState;
  kind: ActionKind;
  /** The ability used. Unset for follow-ups without one and for the memosprite's half of a joint attack (memospriteHalf). */
  slot?: AbilitySlot;
  label: string;
  targets: UnitState[];
  /**
   * Target type of the ability used (2.6), e.g. 'singleAlly' for "uses Skill or Ultimate on one ally"
   * (Sacerdos' Relived Ordeal). Unset for follow-ups and counters.
   */
  targetType?: TargetType;
  /** 3.5: this is the free copy a Coup de Main plays before the real Skill (see COUP_DE_MAIN_FLAG). */
  copy?: boolean;
  /** 4.0: AbilityDef.spentSpBefore. The ability itself is free, but it counts as one that consumes Skill Points. */
  spentSpBefore?: boolean;
  /** 4.4: this is an Assist Skill. `slot` says what it counts as ('skill'), `unit` is its owner, whoever pressed it. */
  assist?: AssistUse;
  /**
   * 5.0: the Finality Skill. It starts Finality Chorus for the whole team and is no action of the character (lee 2026-12-25), so effects for
   * "takes action" / "after each action" leave it out. beforeAction / afterAction still fire for it: kits reset their own bookkeeping there.
   */
  notAnAction?: boolean;
}

/**
 * One Assist Skill (4.4, Himeko • Nova): `user` is the ally character whose turn paid for it, unset when an effect launched it for free.
 */
export interface AssistUse {
  user?: UnitState;
  /** A free one: the kit's own word for the effect that launched it. */
  cause?: string;
}

/**
 * An Assist Skill on offer (4.4): "an extra ability that can be granted to an ally target. Using an Assist Skill will also consume the
 * current action turn." At the start of every character's action choice the engine asks `wants`; true = that character uses the Assist
 * Skill instead of an ability of its own, and `use` pays for it and queues the attack (BattleApi.queueAssistSkill).
 * Characters who cannot choose (CharacterKit.actsAutomatically) are not asked.
 */
export interface AssistOffer {
  /** The auto-play rule and the "is there a use left" check. `extraTurn`: the character is in an extra turn. */
  wants: (user: UnitState, extraTurn: boolean) => boolean;
  use: (user: UnitState, extraTurn: boolean) => void;
}

export interface AttackInfo extends ActionInfo {
  tags: DamageTag[];
  hits: DamageResult[];
}

/** Event name -> payload. Kits subscribe with ctx.on(name, handler). */
export interface BattleEvents {
  /**
   * The very first thing of every wave (lee 2026-12-25, Himeko • Nova's Technique): in the first wave before `battleStart` and before Aha
   * enters, in later waves before `waveStart`. Only for effects that must come before every other opening effect: what those set up
   * at `battleStart` is not there yet.
   */
  waveOpening: { wave: number };
  battleStart: Record<string, never>;
  waveStart: { wave: number };
  /**
   * 3.8: once, after every battleStart and waveStart effect of the first wave, when `unit` started the fight with an attack Technique.
   * `hits` = what that attack really took off each Toughness bar. It is no attack of its own (no `afterAttack`), so "the attack that
   * triggers combat" effects listen here.
   */
  openingAttack: { unit: UnitState; hits: { target: UnitState; toughness: number }[] };
  /**
   * Start / end of a REAL turn only. Extra turns do not count as turns (rule from lee,
   * 2026-12-17): they fire extraTurnStart / extraTurnEnd instead, so "once per turn" resets,
   * turn-start/turn-end conditions and buff countdowns skip them.
   */
  turnStart: { unit: UnitState };
  turnEnd: { unit: UnitState };
  /** An extra turn (Seele's Resurgence) begins / ends. Not a real turn: see turnStart. */
  extraTurnStart: { unit: UnitState };
  extraTurnEnd: { unit: UnitState };
  beforeAction: ActionInfo;
  afterAction: ActionInfo;
  beforeAttack: ActionInfo;
  afterAttack: AttackInfo;
  /** Handlers may push to req.extraModifiers to add per-hit bonuses. */
  beforeHit: { req: DamageRequest };
  afterHit: { result: DamageResult };
  unitDefeated: { unit: UnitState; killer?: UnitState; tags: DamageTag[]; slot?: AbilitySlot };
  /**
   * An enemy attack landed on `target` ("when the wearer is attacked / is hit / takes DMG").
   * `damage` is after DEF/RES/DMG reduction; `hpLost` is what got past shields (HP never drops
   * below 1, rule from lee 2026-12-17).
   */
  /**
   * `wouldKill` (3.1): the hit would have downed the target if HP did not stop at 1 (a "killing blow"),
   * also when the target was already at 1 HP and lost nothing (Mydei's Vendetta).
   * `packet`: the HP-loss packet of this enemy attack, the same number as its hpReduced events (see there).
   */
  /**
   * 4.6 (Pearl's Repellency): `target` is about to take `damage` (after DEF, RES and DMG reduction) from an enemy attack or as the part
   * Fu Xuan's Matrix moves to her. A handler that offsets some of it calls `block(source, amount, label)`; Shields and HP only see the rest.
   * It returns what was really blocked, never more than is left. `remaining()` = what is left right now. The damage in `attacked` and in the
   * results stays the full hit. HP costs do not come here.
   */
  damageIncoming: {
    target: UnitState;
    attacker: UnitState;
    damage: number;
    cause: 'hit' | 'distributed';
    remaining: () => number;
    block: (source: UnitState, amount: number, label: string) => number;
  };
  attacked: { attacker: UnitState; target: UnitState; damage: number; hpLost: number; wouldKill?: boolean; packet?: number };
  /** `source` healed `target`. `amount` is the full heal after Outgoing Healing, overheal included. */
  healed: { source: UnitState; target: UnitState; amount: number; label: string };
  /** A new enemy joined mid-fight, e.g. a respawned fodder mob taking the place of `replaces`. */
  unitSpawned: { unit: UnitState; replaces?: UnitState };
  /** After every unitSpawned of enemies that joined together (respawns of one action): all of them at once. */
  enemiesEntered: { units: UnitState[] };
  /**
   * A summon's own turn on the timeline (Jing Yuan's Lightning-Lord) starts / ends. Summon turns
   * do NOT fire turnStart / turnEnd, so effects that count "turns" of characters never see them.
   */
  summonTurnStart: { unit: UnitState; owner: UnitState };
  summonTurnEnd: { unit: UnitState; owner: UnitState };
  weaknessBreak: { target: UnitState; breaker: UnitState };
  buffApplied: { buff: BuffInstance };
  buffRemoved: { buff: BuffInstance; reason: 'expired' | 'dispelled' | 'removed' };
  actionAdvanced: { unit: UnitState; pct: number; source?: UnitState };
  actionDelayed: { unit: UnitState; pct: number; source?: UnitState };
  energyChanged: { unit: UnitState; delta: number };
  /**
   * 3.4: Energy that did not fit under the maximum and was lost, after ERR (Saber's "Blessing of the Lake" stores it).
   * Fires after energyChanged, also when the bar was already full.
   */
  energyOverflow: { unit: UnitState; amount: number };
  /**
   * 3.4: a teammate's effect (`by`) gave `unit` Energy. Fires even for a unit with no Energy bar, which gets nothing
   * from it (Phainon's "Bide in Flames": "when receiving an Energy Regeneration effect from a teammate's ability").
   */
  energyReceived: { unit: UnitState; amount: number; by: UnitState };
  /**
   * Skill Points went up or down. `overflow` (2.0): Skill Points that were recovered past the
   * maximum and lost, for "including Skill Points that exceed the limit" (Earthly Escapade) and
   * Sparkle's overflow record. The event also fires when ALL of a recovery overflowed (delta 0).
   * `offset` (4.0, Sparxie's Thrill): nothing left the team's Skill Points; `by` paid with something that "is considered as
   * consuming Skill Points" (BattleApi.countAsSpSpent). `delta` is negative as for a normal payment.
   */
  spChanged: { delta: number; sp: number; by?: UnitState; overflow?: number; offset?: boolean };
  /** 4.0: the team's Punchline went up or down. `punchline` is the new amount. */
  punchlineChanged: { delta: number; punchline: number; by?: UnitState };
  /** 4.0: Aha took action, the Elation Skills come next. */
  ahaInstantStart: AhaInstant;
  /**
   * 4.0: the last Elation Skill is over, Certified Banger was handed out and (not with a fixed amount) the team's Punchline was
   * reset. For "when Aha Instant ends" effects.
   */
  ahaInstantEnd: AhaInstant;
  /** 5.0: the team's Finality Energy went up or down. `energy` is the new amount. */
  finalityEnergyChanged: { delta: number; energy: number; by?: UnitState };
  /** 5.0: Finality Chorus begins ("Contra-Time Overture"), right before what the Leader's Finality Skill does by itself. */
  finalityChorusStart: { leader: UnitState };
  /** 5.0: the Finality Countdown took action, Finality Chorus is over. */
  finalityChorusEnd: { leader: UnitState };
  /** 5.0: a full Contra-Toughness bar triggered Contra-Break (see ContraToughness). `by` landed the hit, `leader` dealt `result`. */
  contraBreak: { target: UnitState; by: UnitState; leader: UnitState; result: DamageResult };
  /** 5.0: `by` applied Contra-Toughness to `target` (BattleApi.setContraToughness), also when the enemy already had some. */
  contraToughnessApplied: { target: UnitState; by: UnitState; layer: ContraToughness };
  ultUsed: { unit: UnitState };
  /**
   * `unit` paid HP as a cost (BattleApi.consumeHp), caused by `by` (itself, or an ally).
   * `amount` is the HP actually lost and can be 0 when the unit is already at 1 HP.
   */
  hpConsumed: { unit: UnitState; amount: number; by: UnitState; label: string };
  /**
   * `unit` lost HP for any reason (1.3): an enemy hit ('hit'), damage distributed to it by Fu Xuan's
   * Matrix of Prescience ('distributed'), or paying HP ('cost', also fires hpConsumed). Fires only
   * when HP actually went down. `wouldKill`: the hit would have downed the unit if HP did not stop
   * at 1 (a "killing blow"). For "when the wearer's HP is reduced" and "tally of HP lost".
   * `packet` (3.2): the HP-loss packet. Every loss of one enemy attack (all its targets, distributed damage), one
   * HP cost, or one `asOneHpLoss` group (a drain of the whole team at once) shares the same number, also what the
   * 1 HP floor passed on (Mooncocoon). For "when allies lose HP" effects that count once per packet (lee 2026-12-22).
   */
  hpReduced: { unit: UnitState; amount: number; cause: 'hit' | 'distributed' | 'cost'; by?: UnitState; wouldKill: boolean; packet: number };
  /**
   * HP loss that the 1 HP floor stopped (3.2): the part of an enemy hit (after Shields) or an HP cost that
   * would have taken `unit` below 1 HP. Fires after hpReduced, also when the unit was already at 1 HP and
   * lost nothing. For "allies' HP can be reduced to 1, then X takes the rest" (Castorice's Netherwing).
   * Never fires for a memosprite with `diesAtZeroHp` (it really loses that HP), nor for costs of X% of CURRENT HP
   * (`consumeHp(..., { ofCurrentHp: true })`: at 1 HP such a cost is 0, lee 2026-12-21).
   */
  hpOverflow: { unit: UnitState; amount: number; cause: 'hit' | 'distributed' | 'cost'; by?: UnitState };
  /**
   * A DoT on `holder` just dealt damage (1.4): a normal turn-start tick or a detonation, for
   * Break DoTs (Break Burn, Bleed, Shock, Wind Shear) and kit DoTs (BuffDef.dot) alike. `buff` is the
   * DoT debuff, so "after their Burn causes DMG" (Guinaifen's Firekiss) reads its id / flags.
   * Break DoTs fire no afterHit, so listen here rather than to afterHit for DoT effects.
   * `detonated` (2.0): true for a detonation (Kafka, Luka), false for the normal turn-start tick.
   */
  dotDamage: { holder: UnitState; buff: BuffInstance; result: DamageResult; detonated: boolean };
  /**
   * 3.5: every DoT an enemy takes at the start of its turn (Break DoTs, then kit DoTs) has triggered; it has not
   * recovered from Weakness Break or acted yet. Also fires when a DoT just killed it. Not in extra turns. For effects
   * that come "after all other DoTs" (Hysilens' Zone).
   */
  turnStartDots: { unit: UnitState };
  /** 3.5: `unit` starts / has finished a Coup de Main (the copy AND the real Skill), see COUP_DE_MAIN_FLAG. */
  coupDeMain: { unit: UnitState; phase: 'start' | 'end' };
  /**
   * A Weakness Broken enemy is about to recover at its turn start (Toughness refills), after its
   * Break DoTs ticked (1.6). A handler may set `outcome.prevent = true` to keep it Broken: it then
   * also loses this turn (like a Freeze, no 50% advance). For Ruan Mei's Thanatoplum Rebloom.
   * `frozenTurn`: the turn is already lost to a Break Freeze; the wiki says Rebloom waits for the
   * next turn then, so Ruan Mei only keeps the enemy Broken and triggers nothing.
   */
  breakRecover: { unit: UnitState; frozenTurn: boolean; outcome: { prevent: boolean } };
  /**
   * An enemy is about to take its action (2.4): its turn-start DoTs have ticked, it recovered from
   * Break, and its turn was not lost (Freeze, Rebloom, skipTurn crowd control). Fires in enemy extra
   * turns too (`extra: true`). For "when an enemy takes action" effects such as Jiaoqiu's Zone.
   */
  enemyAction: { unit: UnitState; extra: boolean };
  /**
   * 3.2: an enemy's action is over (after its attack; also fires when it died before acting). With
   * `afterAction` (allies) this covers "after any unit takes action" (Castorice's Contained Dark Tide reset).
   */
  enemyActionEnd: { unit: UnitState; extra: boolean };
  /**
   * An enemy's second Toughness bar (UnitState.extraToughness, 2.7 Fugue's Cloudflame Luster) reached 0
   * from `breaker`'s hit. It is a real Weakness Break: `weaknessBreak` fires first, then this event.
   */
  extraToughnessDepleted: { target: UnitState; breaker: UnitState; layer: ExtraToughness };
  /**
   * Any damage at all was dealt (3.0): normal hits, Weakness Break DMG, Super Break, Break DoTs and kit DoTs,
   * Additional DMG and True DMG. Fires once per damage instance, after `afterHit` for normal hits, while the
   * action that caused it is still being recorded. For "for every 1 instance of DMG dealt" effects
   * (Trailblazer (Remembrance)'s Mem's Support). `afterHit` stays the event for attack hits only.
   */
  damageDealt: { result: DamageResult };
  /**
   * 3.6: a memosprite uses a Memosprite Skill, right before what it does. Once per action, right after `beforeAction`, plus once for
   * every further one in the same action (api.anotherMemospriteSkill). For "when an ally memosprite uses an ability" with no
   * limit per turn (Evernight's A4, lee 2026-12-22).
   */
  memospriteSkill: { unit: UnitState };
  /** A memosprite came onto the field (3.0, see MemospriteDef). Not fired when it was already there. */
  memospriteSummoned: { unit: UnitState; owner: UnitState };
  /**
   * A memosprite left the field ("When Garmentmaker disappears", 3.0): its HP ran out, it self-destructed
   * or its kit dismissed it. Its buffs are gone by the time this fires.
   */
  memospriteRemoved: { unit: UnitState; owner: UnitState; reason: string };
}
/**
 * An Aha Instant (4.0): Aha takes action and every character with an Elation Skill uses it once, lowest Participant ID first.
 * `fixedPunchline`: an extra turn of Aha that takes this fixed amount into account and leaves the team's Punchline alone, granted by
 * `by` (Yao Guang's Ultimate). Without it, it is Aha's own turn, which uses up the team's Punchline.
 */
export interface AhaInstant {
  fixedPunchline?: number;
  by?: UnitState;
  /** 4.7: the Punchline this Instant took into account. Set once the last Elation Skill is over, so `ahaInstantEnd` can read it. */
  taken?: number;
}

/**
 * Certified Banger (4.0) is a normal buff per Aha Instant with this flag; `data.punchline` is its amount. The amounts of all of them add
 * up and each one counts down on its own. Read it with `certifiedBanger(unit)` (src/kits/elation.ts).
 */
export const CERTIFIED_BANGER_FLAG = 'certifiedBanger';

/**
 * Finality states (5.0): a character is in one of them during Finality Chorus, when its Innate Trace says so. Each is a buff with one of these flags. "Any
 * Finality state" = any of them. Read them with `finalityState(unit)`, enter them with `setFinalityState` (src/kits/finality.ts).
 * Finality: Contra-Break also converts the Super Break DMG of the character in it to Contra-Break DMG (lee 2026-12-26): the engine adds the tags 'break',
 * 'contraTime' and 'contraBreak' next to 'superBreak'.
 */
export const CONTRA_BREAK_STATE_FLAG = 'finality.contraBreak';
export const CONTRA_TIME_STATE_FLAG = 'finality.contraTime';
/**
 * "Break DMG dealt is upgraded to Contra-Break DMG" (5.0): while a unit has a buff with this flag, its Weakness Breaks and its hits tagged 'break' use the Max
 * Toughness formula of Contra-Break DMG instead: no Type multiplier, but they can CRIT. It does
 * nothing for Super Break DMG: CONTRA_BREAK_STATE_FLAG does that (lee 2026-12-26).
 */
export const BREAK_UPGRADE_FLAG = 'finality.breakUpgrade';
/** "Direct DMG dealt is upgraded to Contra-Time DMG" (5.0): Basic ATK, Skill, Ultimate, Follow-Up ATK and Assist Skill DMG also get the tag 'contraTime'. */
export const DIRECT_UPGRADE_FLAG = 'finality.directUpgrade';
/** "Weakness Protected" (5.0): while an enemy has a buff with this flag its Toughness is locked, nothing reduces it (lee 2026-12-25). No enemy in the sim uses it yet. */
export const WEAKNESS_PROTECTED_FLAG = 'weaknessProtected';

export type BattleEventName = keyof BattleEvents;
export type EventHandler<E extends BattleEventName> = (ev: BattleEvents[E]) => void;

// ───────────────────────────── Battle API (engine implements) ─────────────────────────────

/**
 * How auto-battle picks single-target attacks (a fight setting):
 *  - 'lowestHpPct': the enemy with the lowest HP %, first in line on a tie (default).
 *  - 'lowestHp': the enemy with the least HP left. Goes for fodder and near-dead enemies first,
 *    which is what you want when testing on-kill effects.
 *  - 'highestRank': Boss, then Elite, then fodder; lowest HP % among equals.
 */
export type TargetPriority = 'lowestHpPct' | 'lowestHp' | 'highestRank';

export interface QueuedAction {
  label: string;
  /** Tags used for the attack (e.g. ['followUp']). */
  tags?: DamageTag[];
  /**
   * 3.4: the queued action is not a follow-up but part of one of the unit's own abilities (Khaslana's final hit is
   * Ultimate DMG at the start of his last extra turn): `slot` is what the timeline shows it as, `kind` is the
   * ActionInfo.kind that events carry (default 'followUp'). `ActionInfo.slot` stays empty, so "after using an
   * Ultimate" effects do not count it as a new Ultimate.
   */
  slot?: AbilitySlot;
  kind?: ActionKind;
  /**
   * 3.5 (lee 2026-12-22): the queued action IS a use of this ability (Seele "automatically uses her Skill"). Events carry
   * it as `ActionInfo.slot`, so "after using a Skill" effects see it, and it can start a Coup de Main. It still costs no
   * Skill Points and gives no Energy.
   */
  uses?: AbilitySlot;
  /** Asked when its turn in the queue comes: true = it is dropped without an action (Dr. Ratio after a Territory). */
  cancelled?: () => boolean;
  run: () => void;
  /**
   * 4.4, a Joint Follow-Up ATK of two characters (Saber + Gilgamesh, Archer + Rin): played instead of `run`, in this order. Like every
   * joint attack it is several attacks in ONE action (lee 2026-12-22): every part has its own `afterAttack`, its own line on the timeline
   * and its damage goes to its own unit, while beforeAction / afterAction fire once, for the unit that queued it. `after` comes last.
   */
  joint?: { parts: JointPart[]; after?: () => void };
}

export interface JointPart {
  unit: UnitState;
  label: string;
  run: () => void;
}

/** One step of BattleApi.queueAbilities (4.8): `unit` uses its own ability `slot` once. */
export interface QueuedAbility {
  unit: UnitState;
  slot: AbilitySlot;
  /** Asked when the step begins. Nothing = the auto-battle target of that ability. */
  target?: () => UnitState | undefined;
  /** The effect behind it, shown on the timeline in brackets ("Zoned In on Zero"). */
  cause?: string;
  /** Right before / right after exactly this use. */
  before?: () => void;
  after?: () => void;
}

/** Extra placement rules for BattleApi.queueFollowUp. */
export interface QueueFollowUpOptions {
  /**
   * Cut in front of the first extra turn of this unit that is still waiting in the queue
   * (Seele's auto-Skill goes before any waiting Resurgence, confirmed by lee 2026-12-17).
   * Everything else already in the queue stays ahead. No waiting extra turn = back of the line.
   */
  beforeExtraTurnsOf?: UnitState;
  /**
   * At most one copy per action. For follow-ups that react to "an ally attacks" (Kafka, Dr. Ratio, Archer): both halves
   * of a joint attack end before the first copy can play, so the second half queues nothing (lee 2026-12-22). Leave it
   * out when one action really gives several (Herta: one for each enemy that drops to 50% HP).
   */
  oncePerAction?: boolean;
  /**
   * 4.1 (Ashveil's Ultimate: "then, immediately launches ..."): to the FRONT of the queue, so it plays right after the current action,
   * ahead of anything already waiting. The same as `front` of queueExtraTurn.
   */
  front?: boolean;
}

/**
 * A summon: a unit with its own place on the Action Value timeline that belongs to a character
 * (Jing Yuan's Lightning-Lord). It is not an ally for targeting: enemies cannot hit it, allies'
 * buffs and Action Advance never pick it, and it never shows as a team member in the results.
 * Its action is logged under its OWNER, so its damage counts toward the owner's damage per AV.
 */
export interface SummonDef {
  /** Unique per owner, e.g. "jingyuan.lightningLord". */
  id: string;
  name: string;
  /** Base SPD. A buff on the summon (spdFlat / spdPct) changes it like any unit. */
  spd: number;
  /** Timeline label of its action, e.g. "Jing Yuan Lightning-Lord". */
  label: string;
  /** Damage tags of its action (['followUp', 'talent'] for Lightning-Lord). */
  tags?: DamageTag[];
  /** Ability slot of the owner its action is logged as (default 'talent'). */
  slot?: AbilitySlot;
  /** What it does on its turn. Hits are usually dealt with the owner as `source`. */
  onTurn: (summon: UnitState) => void;
  /** Optional check before acting (false = the turn passes with no action). */
  canAct?: (summon: UnitState) => boolean;
  /**
   * SPD that no buff can change (2.2, the countdown of Robin's Concerto: "The countdown has its own
   * fixed SPD of 90"). Default false: SPD buffs on the summon count.
   */
  fixedSpd?: boolean;
  /**
   * 3.4: like fixedSpd (no buff changes it), but the kit computes the SPD itself and the engine reads it again whenever
   * speeds are refreshed (any buff change): Khaslana's countdown runs at 60% of his base SPD, more with E1 kills.
   */
  liveSpd?: () => number;
  /**
   * 3.4 ("When Khaslana is under the effect of action advance, the first countdown's action is advanced instead"):
   * while the owner is off the timeline, Action Advance / Delay on the owner moves the owner's next summon with this flag.
   */
  takesOwnerAdvance?: boolean;
  /** Its turn gets no row in the timeline, because what follows has its own (Khaslana's extra turns, lee 2026-12-24). */
  noTurnMark?: boolean;
  /**
   * A countdown rather than a summoned target (2.5): copied to UnitState.countdown so effects that
   * look for "a target summoned by the wearer" (The Wondrous BananAmusement Park) leave it out.
   */
  countdown?: boolean;
  /**
   * 3.6 (Dan Heng - Permansor Terrae's Souldragon: "summons Souldragon FOR the Bondmate"): who acts on the summon's turn, when
   * that is not its owner. The summon belongs to `owner` ("has a summon", Sunday's advance, a Territory that keeps the
   * owner on the field), but its action is logged and evented as this character's.
   */
  actor?: UnitState;
  /** 3.6: is this turn an attack (`beforeAttack`)? Default yes. Souldragon only attacks while it is enhanced. */
  isAttack?: (summon: UnitState) => boolean;
}

/**
 * Buff flag for the Departed state (2.5, Moze): "Targets in the Departed state cannot be designated as
 * ability targets and will not appear in the Action Order. Departed units disappear from the battlefield
 * and thus are not vulnerable to multi-target attacks." The kit takes the unit off the timeline itself
 * (api.leaveTimeline); the engine reads this flag so enemy attacks (single, Blast and AoE) skip the unit.
 */
export const DEPARTED_FLAG = 'departed';
// Since lee 2026-12-19: teammates' abilities cannot target a Departed unit either. The engine skips their
// heals (api.heal), buffs/shields (api.addBuff unless opts.field) and Energy (api.gainEnergy with opts.by),
// and re-aims single-ally abilities. Buffs it already had, auras and its own effects keep working.
export const isDeparted = (u: UnitState): boolean => u.buffs.some((b) => b.def.flags?.includes(DEPARTED_FLAG));

/**
 * Buff flag (3.4, Phainon's Territory "Ruinous Irontomb": "other teammates depart and cannot take action"): the unit
 * cannot do anything at all, unlike Moze, who can still use his Ultimate while Departed. The engine plays none of its
 * Ultimates, follow-ups or extra turns until the flag is gone; what was already waiting stays in the queue. Set by
 * BattleApi.departTeammates, together with DEPARTED_FLAG.
 */
export const CANNOT_ACT_FLAG = 'cannotAct';
export const cannotAct = (u: UnitState): boolean => u.buffs.some((b) => b.def.flags?.includes(CANNOT_ACT_FLAG));

/**
 * Buff flag (3.5, Cerydra's Peerage, "Coup de Main: copy and immediately use the ability about to be used, then use the
 * original ability"). When the holder uses a Skill on enemies in its turn or extra turn, the engine plays it twice:
 * first a copy (ActionInfo.copy, BattleApi.isCopy; the Skill Points are paid once, before it), then the real one. Nothing can cut in
 * between, and the copy never starts another Coup de Main. Self-target Skills and uses that are not an attack
 * (AbilityDef.isAttack answering false, Khaslana's Calamity) do not trigger it.
 */
export const COUP_DE_MAIN_FLAG = 'coupDeMain';

/**
 * Buff flag (3.8, The Dahlia's Zone: "Toughness Reduction taken by enemy targets while not Weakness Broken can also be converted into
 * Super Break DMG"). While any ally holds a buff with it, every Super Break source of the team also counts Toughness taken from
 * enemies that are not Broken yet. Kits do not read it themselves: they call `superBreakToughness` (helpers.ts).
 */
export const UNBROKEN_SUPER_BREAK_FLAG = 'unbrokenSuperBreak';

/**
 * Buff flag (4.3, Mortenax Blade's E2: "When an ally character uses Ultimate to deal DMG, it is considered as having launched Follow-Up
 * ATK"). While a character has a buff with it, the Ultimate DMG of its Ultimates also gets the tag 'followUp', before any `beforeHit`
 * handler runs, so every kit sees both tags whatever the order of the team is.
 */
export const ULT_AS_FOLLOW_UP_FLAG = 'ultAsFollowUp';

/**
 * Buff flag (4.5, Robin • Summeretto's "Special Guest": "cannot make other friendly targets gain the action advance effect"). While a character has
 * a buff with it, `advanceAction` does nothing when that character (or its memosprite / summon) is the `source` and an ally of another
 * character is the target. Its own advances, those of its own memosprite and delays on enemies still work.
 */
export const NO_ALLY_ADVANCE_FLAG = 'noAllyAdvance';

/**
 * Buff flag (5.0, Hearthlorn's Voyage): while a unit has a buff with it, `advanceAction` only works for it when the unit itself is the `source`: its
 * Traces, light cone and relics, but no teammate's (lee 2026-12-30). Delays still work.
 */
export const CANNOT_BE_ADVANCED_FLAG = 'cannotBeAdvanced';

/** Buff flag (3.1, Mydei's Vendetta "DEF remains at 0"): the holder's DEF is 0 while it has the buff. */
export const ZERO_DEF_FLAG = 'zeroDef';

/**
 * What a memosprite does when it acts (3.0). The engine logs it as a "Memosprite" action of its memomaster
 * (slot 'memoSkill'), fires beforeAction / afterAction (and beforeAttack / afterAttack when it hits an enemy)
 * with the MEMOSPRITE as the acting unit, and gives `energy` to the memomaster.
 */
export interface MemospriteAction {
  /** Timeline label, e.g. "Garmentmaker Thorned Snare". */
  label: string;
  /** Damage tags of the action (['memosprite'] for a Memosprite Skill attack, [] for a support skill). */
  tags: DamageTag[];
  target: TargetType;
  /** Preferred target (an enemy, or an ally for a support skill). Auto-picked when left out. */
  wanted?: UnitState;
  /** Energy the memomaster regenerates (before ERR). Memosprite Skills give 10 (nanoka sp_base). */
  energy?: number;
  /**
   * 3.3: the ability slot of the action. Default 'memoSkill' (a Memosprite Skill). 'memoTalent' for an attack that
   * comes from the Memosprite Talent (Netherwing's Wings Sweep the Ruins), which is not "using Memosprite Skill".
   */
  slot?: 'memoSkill' | 'memoTalent';
  run: (memo: UnitState, target: UnitState) => void;
}

/**
 * A memosprite (3.0, the Path of Remembrance): a unit of its own that belongs to a memomaster (Aglaea's
 * Garmentmaker, Trailblazer's Mem). Wiki rules the engine follows:
 *  - it is a real ally unit: enemies can target it (it has aggro), allies' "all allies" effects reach it and
 *    single-target abilities may pick it; it stands on the RIGHT of its memomaster in the lineup;
 *  - it has its own place on the Action Order with its own SPD and takes real turns (turnStart / turnEnd);
 *  - it inherits the memomaster's stats "unless otherwise specified": character + light cone base stats,
 *    minor traces, relic stats, the light cone's always-on stats and the unconditional parts of relic set
 *    bonuses. HP and SPD come from the kit instead (`maxHp`, `spd`). Buffs and debuffs are separate: a buff on
 *    the memomaster does not reach the memosprite unless the effect says so or targets all allies;
 *  - it has no Energy and no Ultimate; its damage is credited to the memomaster in the results.
 */
export interface MemospriteDef {
  /** Unique per memomaster, e.g. "aglaea.garmentmaker". */
  id: string;
  name: string;
  /** SPD when summoned. SPD buffs on the memosprite change it like any unit. */
  spd: number;
  /**
   * 4.5 (Robin • Summeretto's Songbirds: base SPD 171, "and they will permanently have bonus SPD equal to 180% of Robin's out-of-combat
   * bonus SPD", wiki): SPD on top of `spd` that SPD% buffs do not multiply.
   */
  spdFlat?: number;
  /** Max HP when summoned (e.g. 66% of Aglaea's Max HP + 720). */
  /**
   * Base Max HP. "X% of the memomaster's Max HP" = X% of `api.sheetTotal(owner, 'hp')`, the Max HP before the battle, never
   * `api.maxHp`: buffs reach the memosprite itself and must not count twice (lee 2026-12-22).
   */
  maxHp: number;
  /** "A set Max HP" (Netherwing's 34,000): no Max HP buff changes it (lee 2026-12-22). Their other stats still count. */
  fixedMaxHp?: boolean;
  /** Aggro (nanoka memosprite.aggro, e.g. Garmentmaker 125; Mem 200 per lee 2026-12-20, nanoka says 100). */
  taunt: number;
  /** What it does on its turn. undefined = the turn passes with no action. */
  action: (memo: UnitState) => MemospriteAction | undefined;
  /**
   * 3.2 (Castorice's Netherwing: "when its HP is 0, it disappears"): its HP can reach 0. Enemy hits and
   * `consumeHp(..., { canDeplete: true })` then take it to 0, `hpReduced` fires with `unit.hp === 0`, and the
   * engine removes it (reason "HP 0") once the handlers ran, unless a handler already removed it. Without the
   * flag a memosprite's HP stops at 1 like everyone's (knock-downs are not simulated).
   */
  diesAtZeroHp?: boolean;
  /**
   * 3.3 (Hyacine's Little Ica: "maintains 0 SPD and will not appear in the Action Order"): it is on the field (buffs,
   * heals and enemy attacks reach it) but never on the timeline: no turns of its own, Action Advance / Delay do
   * nothing. It acts through BattleApi.queueExtraTurn(memo), which runs `action`. With no real turns, its buffs only
   * count down when the kit calls BattleApi.countDownBuffs(memo).
   */
  offTimeline?: boolean;
  /**
   * 3.7 (Cyrene's Demiurge: "considered as Out-of-Bounds"): on the field, but nobody can select it. Enemy attacks (AoE too) never
   * hit it, it is nobody's neighbour for Blast, heals and HP costs skip it (its HP follows its memomaster's), and auto-play never
   * picks it (helper `canBeSelected`). "All allies" buffs and auras do reach it.
   */
  outOfBounds?: boolean;
}
export const isMemosprite = (u: UnitState): boolean => u.kind === 'memosprite';

export interface BattleApi {
  /** Current position on the Action Value timeline. */
  readonly av: number;
  readonly sp: number;
  readonly maxSp: number;

  unit(id: string): UnitState | undefined;
  /**
   * Living units on the same side as `of` (includes `of`). Departed teammates (2.5, Moze) are left out
   * unless `includeDeparted` is set: use that only for field effects that still reach them (Robin's
   * Skill, Fu Xuan's Matrix) or to clean up buffs.
   */
  allies(of: UnitState, opts?: { includeDeparted?: boolean }): UnitState[];
  /** Living units on the opposing side. */
  enemies(of: UnitState): UnitState[];
  /** Units next to `target` on its side (for Blast). */
  adjacent(target: UnitState): UnitState[];
  /**
   * The enemy that auto-battle would hit with a single-target attack, following the fight's
   * target priority (see TargetPriority). Kits use it when they need to pick a target themselves.
   */
  autoTarget(of: UnitState): UnitState | undefined;

  /**
   * Living units on the Action Value timeline in the order their next turns come, the next one first
   * (2.4). Summons are included (check `kind`); units taken off with leaveTimeline are not. For kits
   * that care who acts next, such as Yunli holding her Ultimate until an enemy's turn is next.
   */
  turnOrder(): UnitState[];
  /**
   * Did this character use their Technique before the fight (CharacterBuild.technique)? 2.4, for
   * March 7th (The Hunt): "gains 1 Charge whenever a teammate uses Technique". False for enemies.
   */
  usedTechnique(unit: UnitState): boolean;
  /**
   * Did this character start the fight with an attack Technique? Only one can (lee 2026-12-22): the first
   * character in lineup order with `CharacterKit.attackTechnique` whose Technique is switched on.
   * Use openingToughness() / openingHit() from runtime.ts instead of calling this directly.
   */
  startsFight(unit: UnitState): boolean;
  /**
   * Reduce Toughness without dealing damage (the opening hit of an attack Technique). Follows Weakness Types,
   * Weakness Break Efficiency and can Break the enemy. An enemy that is already Broken only takes it into its Contra-Toughness (5.0).
   * `fixed` (3.8, The Dahlia: "a fixed amount of Toughness Reduction"): neither Break Efficiency nor the enemy's Weaknesses matter
   * (lee 2026-12-23). `element`: its Type when that is not the source's own.
   */
  reduceToughness(source: UnitState, target: UnitState, amount: number, opts?: { fixed?: boolean; element?: Element }): void;

  /** Final resolved stat value (base + all modifiers). `hit` enables conditional modifiers. */
  getStat(unit: UnitState, stat: StatKey, hit?: HitInfo, opts?: StatReadOptions): number;
  /** Final ATK/HP/DEF/SPD (base * (1 + pct) + flat). */
  total(unit: UnitState, stat: 'hp' | 'atk' | 'def' | 'spd'): number;
  /** Like total(), from the pre-combat stat sheet only (see StatReadOptions.sheetOnly). */
  sheetTotal(unit: UnitState, stat: 'hp' | 'atk' | 'def' | 'spd'): number;
  maxHp(unit: UnitState): number;
  /** Max Energy of a character (its Ultimate's Energy cost cap). 0 for units with no Energy. */
  maxEnergy(unit: UnitState): number;
  /**
   * Target types of a character's own abilities (Basic ATK, Skill, Ultimate, enhanced ones), read
   * from its kit (2.3, Jade's policy picks a teammate with AoE or Blast attacks). Empty for units
   * with no kit.
   */
  abilityTargets(unit: UnitState): TargetType[];
  /**
   * 4.8 ("every ally target that provides Ellen with at least 1 active buff"): the other allies, memosprites too, whose buff is on `unit` right
   * now. Buffs (kind 'buff') and auras both count, light cone and relic ones too. An aura counts while one of its values is not 0. Pass the hit
   * when a modifier asks.
   */
  buffProviders(unit: UnitState, hit?: HitInfo): UnitState[];

  dealDamage(req: DamageRequest): DamageResult;
  /** Heal `amount` (before the source's Outgoing Healing, which the engine adds). Emits `healed`. */
  heal(source: UnitState, target: UnitState, amount: number, label: string): void;
  /**
   * Pay HP as a cost (Arlan's Skill). Not damage: nothing can block it and it cannot kill; HP stops
   * at 1. Returns the HP actually lost. What the floor stopped fires `hpOverflow` (3.2).
   * `canDeplete` (3.2): a memosprite with `diesAtZeroHp` may go to 0 HP and is then removed (Netherwing).
   * `ofCurrentHp` (3.2): the cost is X% of the unit's CURRENT HP (Castorice's Skills, Mydei's Skills), so the
   * part the floor stops is not an unpayable overflow: no `hpOverflow`.
   */
  consumeHp(unit: UnitState, amount: number, label: string, by?: UnitState, opts?: { canDeplete?: boolean; ofCurrentHp?: boolean }): number;
  /**
   * 3.2: every HP loss inside `fn` is ONE HP-loss packet (same `hpReduced.packet`): use it when one effect drains
   * several allies at once (Castorice's Skills, Jingliu's Crescent Transmigration). Returns what `fn` returns.
   */
  asOneHpLoss<T>(fn: () => T): T;
  /**
   * Set current HP directly (Blade's Ultimate "sets HP to 50%" when he is lower). Not a heal and not
   * damage: no events. To LOWER HP as a cost, use consumeHp instead so `hpConsumed` fires.
   */
  setHp(unit: UnitState, hp: number, label: string): void;
  /**
   * DoT detonation ("all DoTs on the target immediately produce DMG equal to X% of the original
   * DMG", Kafka, Luka): every DoT on `target` (Break Bleed/Burn/Shock/Wind Shear and kit DoTs)
   * deals `fraction` x one normal trigger right now. Each DoT's damage uses its OWNER's stats and
   * counts as the owner's DoT damage. `filter` limits which DoTs go off (Luka: Bleeds only).
   * Does not count down or remove the DoTs. Returns the total damage.
   */
  detonateDots(target: UnitState, fraction: number, opts: { by: UnitState; label?: string; filter?: (b: BuffInstance) => boolean }): number;

  /**
   * 3.5: a DoT that is not a debuff's own turn-start tick (Hysilens' Zone: "DoT equal to 80% of her ATK" for each DoT the
   * enemy took). Deals `dot` to `holder` `times` times as DoT DMG of `buff`'s source, in one timeline entry of that
   * source, and fires `dotDamage` for each one, so Black Swan's Arcana and the like react.
   * `detonated`: false at a turn start, true when an attack caused it. Returns the total damage.
   */
  triggerDot(holder: UnitState, buff: BuffInstance, dot: NonNullable<BuffDef['dot']>, opts: { label: string; times?: number; detonated?: boolean }): number;

  addBuff(target: UnitState, def: BuffDef, opts: AddBuffOptions): BuffInstance;
  removeBuff(target: UnitState, buffId: string): void;
  /**
   * 3.3 (Little Ica: "after using an ability, the duration of all their Continuous Effects decreases by 1 turn"):
   * every buff and debuff on `holder` whose duration counts on the holder's turns loses 1 turn right now and expires
   * at 0. Effects that count on their caster's turns are left alone.
   */
  countDownBuffs(holder: UnitState): void;
  getBuff(target: UnitState, buffId: string): BuffInstance | undefined;
  /** Remove up to `count` dispellable buffs/debuffs. */
  dispel(target: UnitState, kind: 'buff' | 'debuff', count: number): void;
  /** A modifier that applies while `source` is alive, e.g. Bronya A6 "+10% DMG for all allies". */
  addAura(source: UnitState, id: string, appliesTo: (u: UnitState) => boolean, modifiers: StatModifier[]): void;

  /** pct is a fraction: 1 = act immediately, 0.3 = 30% Action Advance. */
  advanceAction(unit: UnitState, pct: number, source?: UnitState): void;
  delayAction(unit: UnitState, pct: number, source?: UnitState): void;

  /** Energy gain. Non-fixed amounts are multiplied by Energy Regeneration Rate. */
  /**
   * `by`: the teammate whose effect gives the Energy (2.5). Energy from a teammate does not reach a
   * Departed unit (lee 2026-12-19); pass it whenever one character gives Energy to another. It also fires
   * `energyReceived` (3.4). `evenDeparted`: the Energy comes from a buff the unit already holds (Tingyun's E2,
   * Bailu's E1), so it still reaches a Departed unit (lee 2026-12-19).
   */
  gainEnergy(unit: UnitState, amount: number, opts?: { fixed?: boolean; by?: UnitState; evenDeparted?: boolean }): void;
  /** Custom resource (CharacterKit.ultResource). Clamped to its max. */
  gainResource(unit: UnitState, key: string, amount: number): void;
  /**
   * 3.7 ("activates all teammates' Ultimate", Cyrene): fills the unit's Ultimate right away. Energy goes to its maximum, a resource
   * of its own to what the Ultimate costs (100% Newbud, 12 Coreflame); more than that is kept. ERR does not count, and it is not
   * "Energy from a teammate" (no `energyReceived`).
   */
  activateUlt(unit: UnitState): void;
  gainSP(amount: number, by?: UnitState): void;
  /**
   * Raise (or lower) the team's Skill Point maximum, e.g. Sparkle's Talent "+2 Max Skill Points
   * while she is on the battlefield" (2.0). Current Skill Points above a lowered maximum are cut.
   */
  addMaxSp(amount: number): void;
  /**
   * 4.0 (Sparxie: "Consuming Thrill is considered as consuming Skill Points"): `by` paid `amount` with something else. Takes no
   * Skill Points and fires `spChanged` with `offset: true`, so "consumes Skill Points" effects see it.
   */
  countAsSpSpent(by: UnitState, amount: number): void;

  /** 4.0: the team's Punchline. */
  readonly punchline: number;
  /** Give the team Punchline (fires `punchlineChanged`). */
  gainPunchline(amount: number, by?: UnitState): void;
  /**
   * 4.5 (Aventurine • Waveflair's A4): Aha's SPD goes up by `amount` until the next Aha Instant ends, extra ones included. Adds up. Does nothing
   * without Aha.
   */
  addAhaSpd(amount: number): void;
  /** 4.7 (Aeon ★ Aha's Ultimate): Action Advance for Aha, the one who starts the Aha Instants. 0.2 = 20%. Does nothing without Aha. */
  advanceAha(pct: number, source: UnitState): void;
  /** The Aha Instant going on right now, if any (see AhaInstant). */
  readonly ahaInstant: AhaInstant | undefined;
  /**
   * "Aha immediately gains 1 extra turn where a fixed amount of X Punchline is taken into account" (Yao Guang's Ultimate). Joins
   * the back of the action queue like every extra turn.
   */
  queueAhaExtraTurn(by: UnitState, fixedPunchline: number): void;
  /**
   * 4.2: one unit uses its own Elation Skill once, without Aha (Trailblazer (Elation)'s Ultimate, Evanescia's E1). Joins the back of the
   * action queue like an extra turn and waits there while no enemy is on the field. It is no Aha Instant: no ahaInstantStart / End, no
   * Certified Banger is handed out and the team's Punchline stays. `fixedPunchline` = the amount taken into account, else the team's.
   * `after` (4.5): runs right after that Elation Skill, so a kit can tell its own ones from those a teammate gives it.
   * 4.7: `before` runs right before it, and `fixedPunchline` can be a function, read at that moment.
   */
  queueElationSkill(unit: UnitState, opts?: { fixedPunchline?: number | (() => number); before?: () => void; after?: () => void }): void;
  /**
   * The fixed Punchline the Elation Skill going on right now takes into account (an extra turn of Aha or queueElationSkill), undefined =
   * the team's. Kits read it through `elationSkillPunchline` (src/kits/elation.ts).
   */
  readonly fixedPunchline: number | undefined;
  /** 4.2: "Base RES", the RES of that Type the unit entered combat with, before every buff and debuff (Silver Wolf LV.999's E6). */
  baseRes(target: UnitState, element: Element): number;
  /**
   * 4.2: "gains X points of Certified Banger" outside an Aha Instant. A new state of its own that lasts 2 turns. Returns that state (4.6, for
   * "removed at the end of the extra turn"), undefined when nothing was gained.
   */
  gainCertifiedBanger(unit: UnitState, amount: number): BuffInstance | undefined;

  /** 4.4: `owner` lends its Assist Skill to the team for the whole battle (see AssistOffer). */
  offerAssistSkill(owner: UnitState, offer: AssistOffer): void;
  /**
   * 4.4: `owner` uses its ability 'assistSkill' in an Extra Turn. It joins the back of the action queue, or the front with `front`
   * (right after the turn that paid for it). Without `user` it is a free one. It can start a Coup de Main like any Skill.
   * `first` (lee 2026-12-24): it plays before everything else that waits, even before what another effect puts at the front later on.
   */
  queueAssistSkill(owner: UnitState, opts?: AssistUse & { front?: boolean; first?: boolean }): void;
  /** 4.4: the Assist Skill being played right now, for the ability's own script. */
  readonly assistSkill: AssistUse | undefined;

  /**
   * 3.5: use one of the unit's own abilities right now, outside its turn and without Skill Points, for "automatically uses
   * Skill once" (Cerydra's Technique). It counts as using that ability and gives its Energy. Only call it outside
   * another action (waveOpening / battleStart / waveStart).
   */
  useAbility(unit: UnitState, slot: AbilitySlot, target?: UnitState): void;
  /**
   * 3.5: is `unit` playing the free copy of a Coup de Main right now? The engine already takes Skill Points only once for both. A
   * Skill that pays with something else (Khaslana's Scourge, Jingliu's Syzygy) asks this and keeps its resource.
   */
  isCopy(unit: UnitState): boolean;

  /**
   * Insert a follow-up / extra attack. It joins the back of the action queue, which follow-ups,
   * extra turns and Ultimates share (first in, first out), and plays after the current action.
   * Returns false when it was NOT queued because the same one (unit + label) is already waiting: for a unit that is off
   * the field, or with `oncePerAction`. Spend a charge only when it returns true.
   */
  queueFollowUp(unit: UnitState, action: QueuedAction, opts?: QueueFollowUpOptions): boolean;
  /**
   * Grant an extra turn (Seele Resurgence). Like queueFollowUp, it joins the back of the shared
   * action queue, so anything queued earlier (an Ult pressed before this trigger) goes first.
   * allowUlt: false = the unit cannot cast its Ultimate from the moment the extra turn is granted
   * until that extra turn is over (default true).
   * front: true = the extra turn goes to the FRONT of the queue and plays right after the current
   * action, ahead of anything already waiting (2.6, Rappa's Ultimate: "the Extra Turn takes place right
   * after this Ultimate, even if there are other actions in the queue"). Ultimates pressed during it
   * still join the back of the queue.
   */
  /**
   * sameTurn: true (3.4) = this extra turn stands for "the current turn does not end" (Boothill's Skill). If a teammate's
   * Territory ends the unit's turn first (departTeammates), it is lost instead of waiting for the unit's return.
   * onStart / onEnd (4.6, Pearl): run right before and right after exactly this extra turn, for "at the start of this extra turn ... removed
   * at the end of the extra turn". extraTurnStart / extraTurnEnd fire for every extra turn and cannot tell them apart.
   */
  /**
   * ultFirst: true (4.8, Astra Yao: "1 extra turn in which she can insert the use of Ultimate") = when this extra turn comes up and the unit's
   * Ultimate is ready and wanted, the Ultimate goes first, then the extra turn. Normally it would wait behind the extra turn.
   */
  queueExtraTurn(unit: UnitState, opts?: { label?: string; allowUlt?: boolean; front?: boolean; sameTurn?: boolean; ultFirst?: boolean; onStart?: () => void; onEnd?: () => void }): void;
  /**
   * 4.8 (Ellen and Astra Yao's Zoned In on Zero): units use abilities of their own one after the other, outside their turns. Every step is a
   * normal use of that ability (all events, its Energy) with kind 'linked', and it moves no Skill Points. Each one is an entry of its own in the
   * action queue, so what a step puts at the front plays before the next step. `front`: the whole chain comes right after the current action.
   */
  queueAbilities(steps: QueuedAbility[], opts?: { front?: boolean }): void;

  /**
   * Put a summon on the timeline with a full Action Gauge (see SummonDef). Returns its unit;
   * keep `unit.id` in the owner's data to find it again with api.unit(id).
   */
  addSummon(owner: UnitState, def: SummonDef): UnitState;
  /** Take a summon off the field and the timeline for good (Robin's Concerto countdown, 2.2). */
  removeSummon(summon: UnitState): void;

  /**
   * Take a living unit off the Action Value timeline (2.2, Robin's Concerto: "cannot enter her turn or
   * take action"). It stays on the field (it can be hit, buffed and gain Energy) but gets no turns, and
   * Action Advance / Delay on it does nothing, until rejoinTimeline. Its old gauge is forgotten.
   */
  leaveTimeline(unit: UnitState): void;
  /**
   * Put a unit taken off with leaveTimeline back. `gauge` is the part of a full Action Gauge it must
   * still cover: 0 (default) = it acts next ("exits Concerto and immediately takes action"), 1 = a full turn.
   */
  rejoinTimeline(unit: UnitState, gauge?: number): void;
  /**
   * 3.4 (Phainon's Territory): every teammate of `by` (characters and memosprites) departs and cannot act until
   * returnTeammates, and `by` leaves the Action Order too. Gauges are FROZEN, not forgotten: everyone comes back with
   * the distance they had left. Summons and countdowns of those teammates freeze with them (Lightning-Lord, Robin's
   * Concerto). Departed rules apply (see DEPARTED_FLAG): enemies and abilities cannot reach them, auras still work.
   * If it happens during an ally's turn (`by`'s own turn included), that ally's buffs last 1 turn longer and the turn ends.
   */
  departTeammates(by: UnitState): void;
  /** Undo departTeammates: everyone (and `by`) is back on the Action Order where they were. */
  returnTeammates(by: UnitState): void;
  /** Is the unit on the timeline right now? False while taken off with leaveTimeline, or when dead. */
  onTimeline(unit: UnitState): boolean;

  /**
   * Give an enemy a second Toughness bar, or take it away with `undefined` (2.7, Fugue's Cloudflame
   * Luster; see ExtraToughness). Setting it again replaces the old one.
   */
  setExtraToughness(target: UnitState, layer: ExtraToughness | undefined): void;

  /** 5.0, the Path of Finality: the Finality Leader, the first Finality character in the lineup. Undefined without one. */
  readonly finalityLeader: UnitState | undefined;
  /** 5.0: the team's Finality Energy (0 to 1000), shared by everyone. */
  readonly finalityEnergy: number;
  /** 5.0: is Finality Chorus going on? */
  readonly finalityChorus: boolean;
  /**
   * 5.0: `by` gives the team Finality Energy. "A fixed X" = `fixed: true`, anything else x (1 + `finalityEnergyRate` of `by`). Does nothing without a Leader.
   * The Leader's Finality Skill goes off by itself once the bar is full (RotationPolicy.wantsFinalitySkill), never during Finality Chorus.
   */
  gainFinalityEnergy(by: UnitState, amount: number, opts?: { fixed?: boolean }): void;
  /** 5.0: give an enemy Contra-Toughness, or take it away with `undefined` (see ContraToughness). What is in the bar stays when it is set again. */
  setContraToughness(target: UnitState, layer: Omit<ContraToughness, 'amount'> | undefined): void;

  /**
   * Summon a memosprite (3.0, see MemospriteDef) on the right of `owner` with a full Action Gauge. If the
   * owner's memosprite with this id is already on the field it is returned unchanged (the kit heals it or
   * refills it itself). Fires `memospriteSummoned` for a new one.
   */
  summonMemosprite(owner: UnitState, def: MemospriteDef): UnitState;
  /** The owner's memosprite on the field, if any. */
  memospriteOf(owner: UnitState): UnitState | undefined;
  /** The memomaster of a memosprite (undefined for other units). */
  memomasterOf(memo: UnitState): UnitState | undefined;
  /** Take a memosprite off the field (self-destruct, countdown over). Fires `memospriteRemoved`. */
  removeMemosprite(memo: UnitState, reason: string): void;
  /**
   * Make a memosprite act right now, outside its own turn (3.0): logged and evented like its normal action.
   * For joint attacks use memospriteHalf.
   */
  memospriteAct(memo: UnitState, action: MemospriteAction): void;
  /**
   * 3.6: `memo` uses one more Memosprite Skill inside the action it is taking (each of Netherwing's Breaths after the first one,
   * and its Claw). Only fires `memospriteSkill`; the action itself already fired it for the first one.
   */
  anotherMemospriteSkill(memo: UnitState): void;
  /**
   * The memosprite's half of a joint attack, called from the memomaster's ability after the memomaster's own hits. A
   * joint attack is two attacks inside ONE action (lee 2026-12-22): this ends the memomaster's attack (afterAttack),
   * then starts the memosprite's (beforeAttack with `unit` = the memosprite and no `slot`) and runs `hit`, which deals
   * the damage with `source` = the memosprite. So "after an ally attacks" fires twice, while beforeAction / afterAction
   * ("uses a Skill", "takes action") fire once. `pickTargets` is read after the first half is over; with nobody left
   * to hit there is no second attack.
   */
  memospriteHalf(memo: UnitState, pickTargets: () => UnitState[], hit: (targets: UnitState[]) => void): void;

  /** Deterministic RNG (0..1). Use for "50% chance" effects. */
  rng(): number;
  /** Free-form note in the battle log. */
  note(unit: UnitState, text: string): void;
}

// ───────────────────────────── Kit definitions ─────────────────────────────

export type AbilitySlot =
  | 'basic'
  | 'enhancedBasic'
  | 'skill'
  | 'enhancedSkill'
  | 'ult'
  | 'talent'
  | 'technique'
  | 'memoSkill'
  /** Memosprite Talent (3.0). Its level is separate from the Talent (max Lv6 like Memosprite Skill). */
  | 'memoTalent'
  /** Elation Skill (4.0): used in Aha Instants only. The kit also needs a `participantId`. */
  | 'elationSkill'
  /** Assist Skill (4.4): an extra ability its owner lends to teammates, see AssistOffer. Its level is the Talent's. */
  | 'assistSkill'
  /** Finality Skill (5.0): only the Finality Leader uses it, for the team's Finality Energy. The kit also needs `finality`. */
  | 'finalitySkill'
  /** 4.8: a Basic ATK that only another effect uses (BattleApi.queueAbilities), never the unit on its own turn. Its level is the Basic ATK's. */
  | 'linkBasic'
  | 'eidolon';

export type TargetType =
  | 'singleEnemy'
  | 'blast'
  | 'allEnemies'
  | 'bounce'
  | 'singleAlly'
  | 'allAllies'
  | 'self'
  | 'none';

/** Context available to every kit/light cone/relic script for one unit in one battle. */
export interface KitContext {
  api: BattleApi;
  self: UnitState;
  eidolon: number;
  traces: { a2: boolean; a4: boolean; a6: boolean };
  /**
   * The unit's Technique was used before the fight (CharacterBuild.technique, default true).
   * Kits wrap their technique effects in `if (ctx.techniqueUsed)`.
   */
  techniqueUsed: boolean;
  /**
   * The character's EX Eidolon (game name: Affinitive Eidolon) is switched on
   * (CharacterBuild.exEidolon). It works at any Eidolon level, so it is separate from `eidolon`.
   * Always false for a kit without one.
   */
  exEidolon: boolean;
  /** Subscribe to an engine event. Handlers are removed automatically when the battle ends. */
  on<E extends BattleEventName>(event: E, handler: EventHandler<E>): void;
  /** Look up an ability's number at the unit's current level (E3/E5 already applied). */
  param(slot: AbilitySlot, key: string): number;
  /** Current level of an ability slot. */
  level(slot: AbilitySlot): number;
}

export interface AbilityContext extends KitContext {
  /** The chosen target (for single/blast). For AoE, the first enemy. */
  target: UnitState;
  /** Convenience: deal damage from self with this ability's tags/element filled in. */
  hit(target: UnitState, multiplier: number, opts?: Partial<DamageRequest>): DamageResult;
}

export interface AbilityDef {
  name: string;
  /** Human-readable text with the max-level numbers. Shown in the UI. */
  text: string;
  tags: DamageTag[];
  target: TargetType;
  /**
   * A single-ally ability that cannot be used on the caster (2.5; March 7th (The Hunt)'s Skill). Used when
   * its target is Departed and nobody else can take it: the unit uses its Basic ATK instead.
   */
  excludesSelf?: boolean;
  /** Skill Point change when used by the player: basic +1, skill -1. Default by slot. */
  sp?: number;
  /** Energy gained on use (before ERR). */
  energy?: number;
  /** Toughness damage per target: main and (for Blast) adjacent. */
  toughness?: { main: number; adjacent?: number; all?: number };
  /** Level-scaled numbers: ctx.param('skill', 'dmg'). */
  params: Record<string, Scaling>;
  /** What happens when the ability is used. Omit for passive talents (use CharacterKit.setup). */
  run?: (ctx: AbilityContext) => void;
  /**
   * false = using this does not end the turn: the unit picks another action right away, in the
   * same turn (Qingque's Skill). Default true. A function (3.4, Archer's Circuit Connection) is asked after every use.
   */
  endsTurn?: boolean | ((ctx: KitContext) => boolean);
  /**
   * 3.4: between two uses in the same turn the action queue plays first, so Ultimates and follow-ups that became ready
   * can cut in (Archer's Circuit Connection). Without it (Qingque, Blade) they wait for the end of the turn.
   */
  queueBetween?: boolean;
  /**
   * 3.4: is this use of the ability an attack (beforeAttack / afterAttack events)? Default: it has damage tags and is
   * aimed at enemies. For one slot that plays an attack and a non-attack (Khaslana's Foundation and Calamity).
   */
  isAttack?: (ctx: KitContext) => boolean;
  /**
   * 3.4 (Phainon's Ultimate): when it becomes ready during an ally's real turn, it is pressed BEFORE that turn ends, so
   * before the turn-end countdowns. Every other Ultimate is pressed right after the turn. Only matters for an Ultimate
   * that does something to the turn it interrupts ("the duration of all buffs is extended by 1 turn and the turn ends").
   */
  pressedInTurn?: boolean;
  /**
   * An Ultimate that gives teammates Energy. When theirs is ready too, auto-play lets them go first, so no Energy is lost
   * on a full bar (lee 2026-12-22). With target 'singleAlly' (Tingyun, Sunday) it waits only for the ally it is aimed at,
   * which `policy.wantsUlt` has to return. Otherwise (Huohuo) it waits for everyone. A custom Ultimate order overrides this.
   */
  givesTeamEnergy?: boolean;
  /**
   * 3.4: a singleAlly ability that also reaches the allies next to its target (Huohuo's Skill). They are listed in
   * ActionInfo.targets after the main one, so "when targeted by an ally's ability" effects see them.
   */
  adjacentAllies?: boolean;
  /**
   * 4.0 (Sparxie: "Using this ability is not considered as using a Skill"): events carry no `slot`, so "after using a Skill"
   * effects do not see it. The timeline still shows the slot. A function (4.2, Silver Wolf LV.999's Bonus Stage that goes on after a
   * break) is asked for every use.
   */
  notCounted?: boolean | ((ctx: KitContext) => boolean);
  /**
   * 4.4 ("Using Assist Skill is considered as Himeko • Nova using her Skill"): the slot that events carry, so "after using a Skill"
   * effects see it. HitInfo.slot and the timeline keep the real slot.
   */
  countsAs?: AbilitySlot;
  /**
   * 4.0 (Sparxie's Enhanced Basic ATK, lee 2026-12-23): the Skill Points for this ability were paid by an earlier ability of the same
   * turn. "If this attack consumes Skill Points" effects count it (ActionInfo.spentSpBefore).
   */
  spentSpBefore?: (ctx: KitContext) => boolean;
  /** Extra usability check (e.g. Feixiao's ult needs 6 Flying Aureus). */
  canUse?: (ctx: KitContext) => boolean;
  /**
   * A name for this use of the ability, when one slot plays two different abilities (3.1, Mydei's Enhanced
   * Skill is "Kingslayer Be King" on his turns and "Godslayer Be God" in his extra turn). Shown on the
   * timeline instead of `name`; return undefined to keep `name`.
   */
  displayName?: (ctx: KitContext) => string | undefined;
}

export interface TraceDef {
  name: string;
  text: string;
}

export interface EidolonDef {
  name: string;
  text: string;
  /** E3/E5 style level boosts. */
  levelBoosts?: Partial<Record<AbilitySlot, number>>;
}

/**
 * EX Eidolon (in-game name: "Affinitive Eidolon"): an extra Eidolon that changes part of a kit and
 * can be switched on at ANY Eidolon level (Jing Yuan's "One Quiet Cup of Thunder", 4.7). The kit
 * reads `ctx.exEidolon` in its scripts; the UI shows a checkbox for kits that have one.
 */
export interface ExEidolonDef extends EidolonDef {
  /** Game version it came out in, e.g. "4.7". */
  releasedIn?: string;
}

export interface UltResource {
  /** 'energy' is the normal case. A custom key is used for Feixiao-type kits. */
  key: 'energy' | string;
  label: string;
  cost: number;
  max: number;
  /** Amount at battle start before kit effects. Energy defaults to 50% of max. */
  start?: number;
  /** 3.7 (Castorice with Cyrene's Ode: "Newbud can overflow up to 200%"): the maximum right now, when it can change during the fight. 4.5: for Energy too (Robin • Summeretto's E6). */
  maxNow?: (ctx: KitContext) => number;
}

/** What the unit chooses to do on its turn. Engine calls this; UI can let the user override. */
export interface RotationPolicy {
  chooseAction(ctx: KitContext): { slot: AbilitySlot; target?: UnitState };
  /** Called after every action when the ult is ready. Return a target (or true) to cast. */
  wantsUlt?(ctx: KitContext): boolean | UnitState;
  /** 5.0: asked while the team's Finality Energy is full and this character is the Leader. false = wait. Default: use it at once. */
  wantsFinalitySkill?(ctx: KitContext): boolean;
}

/** CharacterKit.buffTarget: the dropdown in the team planner. The catalog of the UI passes it on as it is. */
export interface BuffTargetDef {
  /** What the pick is for, shown in brackets: "Skill". */
  uses: string;
  /** Who the kit picks on its own, shown behind "Automatic": "highest ATK". */
  auto: string;
  /** The name of the dropdown when "Buff target" does not fit (Himeko • Nova: "Assist Skill user"). */
  label?: string;
  /** From this Eidolon on the player may pick a second teammate, who arrives in `self.data.secondTargetId`. Left out = only one pick. */
  secondFrom?: number;
  /** The teammate spends a turn on it, so characters who always act by themselves (`actsAutomatically: true`) cannot be picked. */
  spendsTurn?: boolean;
}

export interface CharacterKit {
  id: string;
  name: string;
  rarity: 4 | 5;
  /**
   * Id of the character's signature light cone (5★ only), e.g. 'in-the-night'.
   * The UI equips it at S1 when you pick the character with no saved preset.
   * It may name a cone that is not in the sim yet: the UI then leaves the slot's cone alone.
   */
  signatureLightCone?: string;
  /**
   * Eidolon the UI starts at when you pick this character with no saved preset, when it is not
   * the rarity default (4★ = E6, 5★ = E0). The Trailblazer is 5★ but gets every Eidolon from the
   * story, so its kits set 6.
   */
  defaultEidolon?: number;
  /**
   * Set this when the kit's policy lets the player pick who gets buffed: it reads `self.data.skillTargetId` first and
   * falls back to its own pick. The team planner then shows a "Buff target" dropdown. `uses` = what goes to that ally,
   * `auto` = how the kit picks when nothing is chosen (both are shown in the UI).
   */
  buffTarget?: BuffTargetDef;
  /**
   * 4.4: while the player cannot choose this character's action, it cannot use an Assist Skill. `true` = never in the whole battle
   * (Gilgamesh), a function = only at times (Mydei in Vendetta).
   */
  actsAutomatically?: true | ((ctx: KitContext) => boolean);
  path: Path;
  element: Element;
  meta: KitMeta;
  /** Lv80 base stats (character only, no light cone). */
  baseStats: BaseStats;
  /** Override PATH_TAUNT[path]. */
  taunt?: number;
  ultResource: UltResource;
  /** Max ability levels before eidolons (basic 6, others 10 in the live game). */
  maxLevels?: Partial<Record<AbilitySlot, number>>;
  abilities: Partial<Record<AbilitySlot, AbilityDef>> & { basic: AbilityDef; skill: AbilityDef; ult: AbilityDef };
  /**
   * The Technique attacks the enemy and so starts the fight ("Immediately attacks the enemy"). The one character
   * who starts the fight takes 20 Toughness (Rappa 30) from every enemy, see BattleApi.startsFight.
   * nanoka: a Technique whose show_stance_list is not 0.
   */
  attackTechnique?: boolean;
  /**
   * 4.0, Elation characters: the order of the Elation Skills in an Aha Instant, lowest first (nanoka: the Elation Skill's
   * priority; wiki: "Participant ID").
   */
  participantId?: number;
  /** 4.7 (Aeon ★ Aha): "Always gets used at the end of Aha Instant regardless of Participant ID". */
  elationSkillLast?: boolean;
  /** 4.7 (Aeon ★ Aha): with this character in the team, Aha's base SPD is this character's base SPD (its light cone's "base SPD +X" included). */
  setsAhaBaseSpd?: boolean;
  /** 5.0, Finality characters: base SPD of the Finality Countdown while this character is the Leader. It takes action once, which ends Finality Chorus. */
  finality?: { countdownSpd: number };
  /**
   * 4.6 (Pearl: "Pearl's Certified Banger lasts indefinitely and has a max limit of 50"): this character's Certified Banger has no duration, and
   * what would go over `max` is never gained.
   */
  certifiedBanger?: {
    max: number;
    /** 4.7: the maximum right now, when it can change during the fight. What is held above a maximum that has dropped stays, but nothing is added. */
    maxNow?: (ctx: KitContext) => number;
  };
  traces: {
    /** Sum of all minor trace stat nodes. */
    minor: StatBlock;
    a2: TraceDef;
    a4: TraceDef;
    a6: TraceDef;
  };
  eidolons: Record<1 | 2 | 3 | 4 | 5 | 6, EidolonDef>;
  /** EX Eidolon / Affinitive Eidolon, if the character has one (see ExEidolonDef). */
  exEidolon?: ExEidolonDef;
  /** Wire talents, traces, eidolons and technique to events. Runs once at battle start. */
  setup?: (ctx: KitContext) => void;
  /** Default AI. Engine falls back to "skill if SP else basic, ult when ready". */
  policy?: RotationPolicy;
}

// ───────────────────────────── Light cones ─────────────────────────────

/** Values for superimposition S1..S5 (index 0 = S1). */
export type SuperimpositionValues = [number, number, number, number, number];

export interface LightConeContext extends KitContext {
  superimposition: 1 | 2 | 3 | 4 | 5;
  /** Value of a passive param at the equipped superimposition. */
  lc(key: string): number;
}

export interface LightConeDef {
  id: string;
  name: string;
  rarity: 3 | 4 | 5;
  path: Path;
  meta: KitMeta;
  /** Lv80 base stats. Added to the character's base before % bonuses. */
  baseStats: { hp: number; atk: number; def: number };
  passive: {
    name: string;
    text: string;
    params: Record<string, SuperimpositionValues>;
    /** Always-on stats. Only applied if the wearer's Path matches (engine checks). */
    stats?: (lc: (key: string) => number) => StatModifier[];
    setup?: (ctx: LightConeContext) => void;
  };
}

// ───────────────────────────── Relics ─────────────────────────────

export interface SetBonus {
  text: string;
  modifiers?: StatModifier[];
  setup?: (ctx: KitContext) => void;
}

export interface RelicSetDef {
  id: string;
  name: string;
  kind: 'relic' | 'planar';
  meta: KitMeta;
  /** relic sets use 2 and 4; planar ornaments use only 2. */
  bonuses: { 2: SetBonus; 4?: SetBonus };
}

// ───────────────────────────── Enemies ─────────────────────────────

export interface EnemyDef {
  id: string;
  name: string;
  rank: 'normal' | 'elite' | 'boss';
  meta: KitMeta;
  level: number;
  /** HP and ATK at this level, as shown in the target game mode. DEF defaults to 200 + 10 * level. */
  baseStats: { hp: number; atk: number; spd: number; def?: number };
  toughness: number;
  weaknesses: Element[];
  /** RES per element. Missing = 20%; weaknesses default to 0%. */
  res?: Partial<Record<Element, number>>;
  effectRes?: number;
  /**
   * Energy an ally gains when this enemy's attack hits them: 5, 10, 15, 20 or 25 depending on
   * the attack. Default 10 (the engine's ENEMY_HIT_ENERGY).
   */
  hitEnergy?: 5 | 10 | 15 | 20 | 25;
  /**
   * How an enemy without its own attack scripts attacks: relative chances of a single-target,
   * Blast (main target + the allies next to it) or AoE (whole team) attack. Default: single only.
   * Every ally hit gains `hitEnergy` and fires the `attacked` event.
   */
  attackPattern?: { single?: number; blast?: number; aoe?: number };
  /**
   * DMG multipliers (of the enemy's ATK) for those attacks. Defaults (placeholders lee
   * keeps as the baseline, 2026-12-22): single 250%, Blast 150% main / 75% adjacent, AoE 100%.
   */
  attackMultiplier?: { single?: number; blast?: number; blastAdjacent?: number; aoe?: number };
  /** Damage type of those attacks. Default Physical. */
  attackElement?: Element;
  abilities?: Record<string, AbilityDef>;
  setup?: (ctx: KitContext) => void;
  policy?: RotationPolicy;
}

// ───────────────────────────── Build (what the user equips) ─────────────────────────────

export interface CharacterBuild {
  characterId: string;
  eidolon: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** Defaults: basic 6, skill/ult/talent 10, all major traces on. */
  abilityLevels?: Partial<Record<AbilitySlot, number>>;
  traces?: { a2: boolean; a4: boolean; a6: boolean };
  /** Was the Technique used before the fight? Default true. The UI shows this as a checkbox. */
  technique?: boolean;
  /** Switch on the character's EX Eidolon (Affinitive Eidolon). Default false. Ignored if the kit has none. */
  exEidolon?: boolean;
  lightCone?: { id: string; superimposition: 1 | 2 | 3 | 4 | 5 };
  /** e.g. [{id:'genius-of-brilliant-stars', pieces:4}, {id:'rutilant-arena', pieces:2}] */
  relicSets: { id: string; pieces: 2 | 4 }[];
  /** Sum of relic main + sub stats (flat and %). */
  relicStats: StatBlock;
}

// ───────────────────────────── Battle log (UI reads this) ─────────────────────────────

export interface ActionLogEntry {
  type: 'action';
  av: number;
  unitId: string;
  kind: ActionKind;
  slot?: AbilitySlot;
  label: string;
}

export interface DamageLogEntry {
  type: 'damage';
  av: number;
  sourceUnitId: string;
  targetId: string;
  damage: number;
  tags: DamageTag[];
  element: Element;
  isCrit: boolean | 'expected';
  label: string;
  breakdown?: DamageBreakdown;
}

export interface NoteLogEntry {
  type: 'note';
  av: number;
  unitId: string;
  text: string;
}

export type BattleLogEntry = ActionLogEntry | DamageLogEntry | NoteLogEntry;
