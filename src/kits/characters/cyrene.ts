/**
 * Cyrene — 5★ Remembrance, Ice. Archetype: Max HP scaling team amplifier. She collects "Recollection" whenever teammates act; the
 * first Ultimate (24 points) brings the memosprite Demiurge for the rest of the battle, every later one (12 points) lets it act
 * again. Demiurge either attacks ("Minuet of Blooms and Plumes") or gives one teammate its own "Ode". 3.7. No rework and no EX
 * Eidolon (nanoka 4.7 live).
 *
 * Shows:
 *  - A custom Ultimate resource whose first use needs more than it costs (`cost` 12, `canUse` asks for 24).
 *  - An Out-of-Bounds memosprite (MemospriteDef.outOfBounds) that only acts in extra turns, with a small list of what each of
 *    those turns is for (`queueDemiurge` in kits/odes.ts): a free choice, or an automatic Minuet.
 *  - Effects that live in the TEAMMATES' files (kits/odes.ts): this file only decides who gets an Ode and when.
 *  - Filling every teammate's Ultimate, whatever resource it uses (`api.activateUlt`).
 */
import { flat, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, MemospriteAction, MemospriteDef, RotationPolicy, UnitState } from '../../core/types';
import { isDeparted } from '../../core/types';
import { isMemospriteOf } from '../helpers';
import { DEMIURGE, ODE, ODES, ODE_SCALE, currentDemiurgeTurn, grantOde, isChrysosHeir, odeOf, queueDemiurge, startDemiurgeTurn } from '../odes';
import { autoTargetEnemy, multiHit } from '../runtime';
import { ROMANCE_DMG } from './aglaea';

const NAME = 'Cyrene';
/** self.resources key (also the Ultimate resource) */
export const RECOLLECTION = 'recollection';
export const FIRST_ULT_NEEDS = 24;
export const LATER_ULT_NEEDS = 12;
/** Buff ids */
export const ZONE = 'cyrene.zone';
export const RIPPLES = 'cyrene.ripples';
export const FUTURE = 'cyrene.future';
export const ALL_LIVES = 'cyrene.odeToAllLives';
/** self.resources keys shown on the log */
export const STORY = 'story';
/** self.data keys */
const GIVERS = 'cyreneGivers';
const BUFFED = 'cyreneBuffed';
const MINUETS = 'cyreneMinuets';
const EGO_TRIGGERS = 'cyreneEgoTriggers';

export const recollection = (self: UnitState): number => self.resources[RECOLLECTION] ?? 0;
const inRipples = (ctx: Pick<KitContext, 'api' | 'self'>) => !!ctx.api.getBuff(ctx.self, RIPPLES);
export const demiurgeOf = (ctx: Pick<KitContext, 'api' | 'self'>): UnitState | undefined => {
  const m = ctx.api.memospriteOf(ctx.self);
  return m?.defId === DEMIURGE ? m : undefined;
};
const idSet = (self: UnitState, key: string): Set<string> => {
  if (!(self.data[key] instanceof Set)) self.data[key] = new Set<string>();
  return self.data[key] as Set<string>;
};
/** Different teammates she got Recollection from = extra hits of every Minuet (Ode to Ego). */
export const egoBounces = (self: UnitState): number => idSet(self, GIVERS).size;

// ───────────── Recollection ─────────────

export function gainRecollection(ctx: KitContext, n: number): void {
  const { api, self } = ctx;
  if (n <= 0 || !self.alive) return;
  const before = recollection(self);
  api.gainResource(self, RECOLLECTION, n);
  if (before < FIRST_ULT_NEEDS && recollection(self) >= FIRST_ULT_NEEDS) api.dispel(self, 'debuff', Infinity);
}

const FUTURE_DEF: BuffDef = { id: FUTURE, name: 'Future', kind: 'buff', dispellable: false };

/** "Other ally characters under any state and their memosprites": also teammates who are off the field. */
function giveFuture(ctx: KitContext): void {
  const { api, self } = ctx;
  for (const u of api.allies(self, { includeDeparted: true })) {
    if (u.id !== self.id && !isMemospriteOf(u, self)) api.addBuff(u, FUTURE_DEF, { source: self, field: true });
  }
}

// ───────────── Zone (Skill) ─────────────

const ZONE_DEF: BuffDef = { id: ZONE, name: 'Bloom, Elysium of Beyond', kind: 'buff', dispellable: false, tick: 'holderTurnStart' };

/** `turns` undefined = no duration limit (first Ultimate). */
function deployZone(ctx: KitContext, turns?: number): void {
  const { api, self } = ctx;
  if (inRipples(ctx) && turns !== undefined) return;
  api.addBuff(self, ZONE_DEF, { source: self, duration: turns });
}

/** True DMG of the Zone, as a share of the original DMG (E2: more for every teammate with a buff from Demiurge). */
export function zoneMultiplier(ctx: KitContext): number {
  return ctx.param('skill', 'trueDmg') + (ctx.eidolon >= 2 ? Math.min(0.24, 0.06 * idSet(ctx.self, BUFFED).size) : 0);
}

// ───────────── Demiurge ─────────────

function gainStory(ctx: KitContext, demiurge: UnitState): void {
  const { self } = ctx;
  self.resources[STORY] = (self.resources[STORY] ?? 0) + 1;
  if (self.resources[STORY]! < ctx.param('memoSkill', 'story')) return;
  self.resources[STORY] = 0;
  queueDemiurge(ctx.api, demiurge, 'ego');
}

function minuet(ctx: KitContext, demiurge: UnitState, byEgo: boolean): void {
  const { api, self } = ctx;
  const hit = (target: UnitState, multiplier: number, toughness: number, label: string) =>
    api.dealDamage({ source: demiurge, target, label: `Demiurge ${label}`, slot: 'memoSkill', tags: ['memosprite'], element: 'ice', scaling: 'hp', multiplier, toughness });
  // E1 and E6 count the Minuets that Ode to Ego itself plays, not the ones Demiurge chooses.
  if (byEgo) {
    if (ctx.eidolon >= 1) gainRecollection(ctx, 6);
    if (ctx.eidolon >= 6) {
      self.data[EGO_TRIGGERS] = Number(self.data[EGO_TRIGGERS] ?? 0) + 1;
      if (Number(self.data[EGO_TRIGGERS]) >= 2) for (const u of api.allies(self)) api.advanceAction(u, 0.24, self);
    }
  }
  for (const t of api.enemies(self)) hit(t, ctx.param('memoSkill', 'minuet'), 10, 'Minuet of Blooms and Plumes');
  const used = Number(self.data[MINUETS] ?? 0);
  const bounce = ctx.param('memoSkill', 'ego') + (ctx.eidolon >= 4 ? 0.06 * Math.min(24, used) : 0);
  const count = egoBounces(self) + (byEgo && ctx.eidolon >= 1 ? 12 : 0);
  for (let i = 0; i < count; i++) {
    const foes = api.enemies(self);
    if (foes.length === 0) break;
    hit(foes[Math.floor(api.rng() * foes.length)]!, bounce, 5 / 3, 'Ode to Ego');
  }
  self.data[MINUETS] = used + 1;
}

function useOde(ctx: KitContext, target: UnitState): void {
  const { api, self } = ctx;
  if (!isChrysosHeir(target)) {
    const def: BuffDef = { id: ALL_LIVES, name: 'This Ode, to All Lives', kind: 'buff', duration: 2, modifiers: [{ stat: 'dmgBoost', value: ctx.param('memoSkill', 'dmgBoost') }] };
    api.addBuff(target, def, { source: self });
    const memo = api.memospriteOf(target);
    if (memo) api.addBuff(memo, def, { source: self });
  } else {
    grantOde(api, self, target);
  }
  idSet(self, BUFFED).add(target.id);
}

/**
 * Auto-play: who gets Demiurge's free turn, undefined = Minuet. See the notes in `meta` for the rule in words.
 * `buffed` = teammates who already got something from it.
 */
export function odeTarget(ctx: KitContext): UnitState | undefined {
  const { api, self } = ctx;
  const team = api.allies(self).filter((u) => u.kind === 'character' && u.id !== self.id && !isDeparted(u));
  const preferred = self.data.skillTargetId as string | undefined;
  const picked = team.find((u) => u.id === preferred);
  const order = picked ? [picked, ...team.filter((u) => u !== picked)] : team;
  const buffed = idSet(self, BUFFED);
  const waiting = order.find((u) => {
    const ode = odeOf(u);
    return ode && ode.kind !== 'passive' && !api.getBuff(u, ODE);
  });
  if (waiting) return waiting;

  /** Would using it on `u` (again) do anything worth a turn? */
  const useful = (u: UnitState): boolean => {
    if (!isChrysosHeir(u)) return !api.getBuff(u, ALL_LIVES);
    if (odeOf(u)!.kind === 'battle') return false;
    return u.defId !== 'aglaea' || !api.getBuff(u, ROMANCE_DMG);
  };
  if (picked) return useful(picked) ? picked : undefined;
  const again = team.find((u) => ['mydei', 'anaxa', 'aglaea'].includes(u.defId));
  if (again) return useful(again) ? again : undefined;
  // Nobody with an Ode in the team: the DMG buff goes to the teammate with the highest ATK.
  if (team.some(isChrysosHeir) || buffed.size > team.length) return undefined;
  const best = team.reduce<UnitState | undefined>((b, u) => (!b || api.total(u, 'atk') > api.total(b, 'atk') ? u : b), undefined);
  return best && useful(best) ? best : undefined;
}

function demiurgeAction(ctx: KitContext, demiurge: UnitState): MemospriteAction {
  const mode = currentDemiurgeTurn(demiurge);
  const target = mode === 'choice' ? odeTarget(ctx) : undefined;
  if (target) {
    return {
      label: `Demiurge ${odeOf(target)?.name ?? 'This Ode, to All Lives'}`,
      tags: [],
      target: 'singleAlly',
      wanted: target,
      run: (_memo, ally) => useOde(ctx, ally),
    };
  }
  return { label: 'Demiurge Minuet of Blooms and Plumes', tags: ['memosprite'], target: 'allEnemies', run: (memo) => minuet(ctx, memo, mode === 'ego') };
}

function demiurgeDef(ctx: KitContext): MemospriteDef {
  return {
    id: DEMIURGE,
    name: 'Demiurge',
    spd: 0,
    maxHp: ctx.param('ult', 'hpPct') * ctx.api.sheetTotal(ctx.self, 'hp'),
    taunt: 100,
    offTimeline: true,
    outOfBounds: true,
    action: (demiurge) => demiurgeAction(ctx, demiurge),
  };
}

/** "When Cyrene's HP percentage changes, Demiurge's HP percentage also changes." */
function syncHp(ctx: KitContext): void {
  const demiurge = demiurgeOf(ctx);
  if (demiurge) demiurge.hp = (ctx.self.hp / ctx.api.maxHp(ctx.self)) * ctx.api.maxHp(demiurge);
}

const cyrenePolicy: RotationPolicy = {
  chooseAction(ctx) {
    const target = autoTargetEnemy(ctx);
    if (inRipples(ctx)) return { slot: 'enhancedBasic', target };
    return ctx.api.sp > 0 ? { slot: 'skill', target: ctx.self } : { slot: 'basic', target };
  },
  wantsUlt: () => true,
};

export const cyrene: CharacterKit = {
  id: 'cyrene',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'this-love-forever',
  path: 'remembrance',
  element: 'ice',
  buffTarget: { uses: "Demiurge's Ode", auto: 'each Heir once, then repeatable Odes' },
  meta: {
    gameVersion: '4.7',
    releasedIn: '3.7',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1415',
      'https://static.nanoka.cc/hsr/4.7/en/character/1415.json',
      'https://honkai-star-rail.fandom.com/wiki/Cyrene',
      'https://hsr.keqingmains.com/cyrene/',
      'https://www.prydwen.gg/star-rail/characters/cyrene',
    ],
    notes: [
      'No rework ("enhanced") kit and no EX Eidolon on nanoka.',
      'No Energy: her Ultimate runs on Recollection. The first one needs 24 and uses 12, every later one needs and uses 12; the maximum with overflow is 27.',
      'Toughness (show_stance_list / 3): Basic 10, Enhanced Basic 5 to the main target and then 5 to all, Minuet 10 to all, each bounce 1.67.',
      'Memosprite Skill and Talent max Lv6 (E3 / E5 +1). All Odes grow with the Memosprite Skill level in the same way: 50% of the shown numbers at Lv1, 110% at Lv7.',
      'The 13 Odes are written in the files of the teammates they change (see src/kits/odes.ts). Ode to Ego is her own and runs by itself.',
      'Ode to Ego (wiki): one bounce for each different teammate OR teammate\'s memosprite she got Recollection from.',
      'E1 and E6 (Chinese text): only a Minuet that Ode to Ego itself plays (3 Story). E4 counts every Minuet.',
      'Ode to Sky and Ode to Earth do not need to be used on Hyacine / Dan Heng PT: any Memosprite Skill of Demiurge gives them the main part.',
      'Crowd Control removal does nothing here: enemies use no Crowd Control.',
      'Confirmed by lee 2026-12-23: Auto-play: Skill whenever there is a Skill Point (the Zone and 3 Recollection), else Basic ATK. After the first Ultimate always the Enhanced Basic ATK (nothing else is allowed). Ultimate as soon as it can be used.',
      'Confirmed by lee 2026-12-23: Auto-play of Demiurge\'s free turn: first every teammate with an Ode that never got it (your "Buff target" first, then team order; not Hyacine and Dan Heng PT, who get theirs anyway). After that your Buff target again if that does something; with no Buff target Mydei, Anaxa or Aglaea again (the first one in the team). In every other case Minuet.',
      'Confirmed by lee 2026-12-23: Auto-play with a teammate who is no Chrysos Heir: they get the 2-turn DMG buff when they are the Buff target and do not have it, or when the team has no Heir at all (highest ATK).',
      'Confirmed by lee 2026-12-23: "Takes action" (Future): every action counts: turns, extra turns, Ultimates and Follow-Up ATKs. A memosprite\'s half of a joint attack is no action of its own.',
      'Confirmed by lee 2026-12-23: "After Cyrene takes action" = after her Basic ATK, Skill or Ultimate. An unused Future does not add up.',
      'Confirmed by lee 2026-12-23: A2: a teammate\'s memosprite gives 1 Recollection with every action, because its Future is never used up.',
      'Confirmed by lee 2026-12-23: "Activates all teammates\' Ultimate" fills Energy to the maximum and other resources to the cost (Newbud 100%, 12 Coreflame, 6 Flying Aureus, 9 Slashed Dream). A bar that is already higher stays as it is. It is no Energy regeneration: ERR and "when gaining Energy" effects do not count.',
      'Confirmed by lee 2026-12-23: Order of the first Ultimate: Demiurge appears and its extra turn joins the queue, then the teammates\' Ultimates fill. So Demiurge acts before them, unless another action was already waiting.',
      'Confirmed by lee 2026-12-23: Demiurge\'s extra turns use the normal queue (first come, first served).',
      'Confirmed by lee 2026-12-23: Story: the first Ultimate gives 2 (summon + Ultimate), every later one gives 1. The automatic Minuet comes with the 2nd, 5th, 8th ... Ultimate, after the turn that Ultimate gave.',
      'Confirmed by lee 2026-12-23: Demiurge gets +24% Max HP live on its own base (100% of her Max HP before the battle), like all other memosprites.',
      'Confirmed by lee 2026-12-23: Out-of-Bounds: enemy attacks never hit Demiurge, heals and team-wide HP costs skip it (no Newbud from it), and it is nobody\'s neighbour. It still counts as an ally target on the field (Arcadia of Woven Dreams) and gets "all allies" buffs. Those lose 1 turn each time it acts.',
      'Confirmed by lee 2026-12-23: Demiurge\'s Memosprite Skills count for teammates who react to memosprites (Evernight A4, Trailblazer E2, Mem\'s Charge gets nothing).',
      'Confirmed by lee 2026-12-23: Zone True DMG is dealt by the ally whose DMG it follows and counts for them. It follows every instance (hits, Break, Super Break, DoT, Additional DMG), but no other True DMG. Nothing follows a hit that already killed the enemy; if the enemy survives the hit, the True DMG can kill it.',
      'Confirmed by lee 2026-12-23: The Zone and her A6 also work in Phainon\'s Territory; the Talent\'s +20% DMG does not ("while Cyrene is on the field").',
      'Confirmed by lee 2026-12-23: A6: her SPD is read live. Only full points above 180 count.',
      'Confirmed by lee 2026-12-23: E2: Hyacine and Dan Heng PT count as soon as Demiurge used any Memosprite Skill. Cyrene herself (Ode to Ego) does not count.',
      'Confirmed by lee 2026-12-23: E4: +6 percentage points per Minuet (60% to 66% to 72% ...), used from the next Minuet on.',
      'Confirmed by lee 2026-12-23: E6: "all allies" of the 100% and 24% advances includes Cyrene.',
      'Confirmed by lee 2026-12-23: Technique: the Zone starts with its 2 turns and gives no Recollection. The wiki\'s "also triggers Trailblazer (Remembrance)\'s Technique" is not built: switch that Technique on yourself.',
      'Confirmed by lee 2026-12-23: Odes in general: used on a teammate who is off the field they do nothing, and auto-play never does that.',
      'Confirmed by lee 2026-12-23: Ode to Genesis: ATK and CRIT Rate follow Demiurge live (without CRIT Rate that is itself converted). The automatic Minuet gives no Story and is no Ode to Ego Minuet (E1, E6), but it stacks E4.',
      'Confirmed by lee 2026-12-23: Ode to Romance: the 70 Energy are boosted by ERR. The DMG buff can start before Supreme Stance and ends the next time Supreme Stance ends. Without Garmentmaker the SPD stacks are lost.',
      'Confirmed by lee 2026-12-23: Ode to Passage: the extra Additional DMG comes with her Talent\'s Follow-Up ATK only, when the Zone is up, once per attack.',
      'Confirmed by lee 2026-12-23: Ode to Strife: the free Godslayer is an extra turn in the normal queue, on the last Ultimate target like the normal one. It is still played if Vendetta ends before that.',
      'Confirmed by lee 2026-12-23: Ode to Life and Death: auto-play still uses Castorice\'s Ultimate at 100% Newbud, it does not wait for 200%. Overflow only builds up when she cannot use it (Netherwing on the field) or in one big gain.',
      'Confirmed by lee 2026-12-23: Ode to Reason: +3 hits until the end of his next turn, and for every free Talent Skill earned in it (two with Coup de Main); True Knowledge starts right before that Basic ATK or Skill, so it already counts.',
      'Confirmed by lee 2026-12-23: Ode to Sky: stacks have no maximum. The extra 72% go to the tally only, no real healing. The 24 Energy are fixed: Energy that comes from an ally\'s ability is not boosted by the receiver\'s ERR (wiki).',
      'Confirmed by lee 2026-12-23: Ode to Trickery: DEF reductions are field effects on all enemies (they cannot be resisted or removed).',
      'Confirmed by lee 2026-12-23: Ode to Worldbearing: the last of the 8 extra turns still deals the final hit; then he stays Khaslana, gets 8 new extra turns and 4 Scourge. Only a killing blow ends it (final hit, then back to Phainon), so his teammates may never return. Used while he is Khaslana it does nothing until the next transformation.',
      'Confirmed by lee 2026-12-23: Auto-play with Phainon in the team: his first transformation waits until he has his Ode, because Cyrene collects no Recollection while his Territory keeps her away. A Demiurge turn still waiting in the queue when he transforms is lost.',
      'Confirmed by lee 2026-12-23: Ode to Worldbearing: Coreflame keeps its normal maximum (15, none at E6), so the CRIT DMG is usually +36%. The 15% HP cost comes at the start of the 7 normal extra turns and the E2 ones, not before the final hit. The Fire Additional DMG also follows the Counter and the final hit.',
      'Confirmed by lee 2026-12-23: Ode to Ocean: the 60 Energy are boosted by ERR. The DoT burst hits every living enemy that attack hit, and the Zone\'s own DoT answers it.',
      'Confirmed by lee 2026-12-23: Ode to Law: the Charge comes after the 6 of Coup de Main are used up.',
      'Confirmed by lee 2026-12-23: Ode to Time: Dew +18% is DMG bonus; the 1 Memoria is a gain of its own (E2 adds 2).',
      'Confirmed by lee 2026-12-23: Ode to Earth: 3 attacks = 3 enhanced Souldragon actions (a normal action is no attack). Every enemy hit takes the 80%; it uses the Bondmate\'s biggest Shield and their CRIT and DMG bonuses. Each Memosprite Skill sets it back to 3.',
      'Confirmed by lee 2026-12-23: Minuet and Basic ATK are one hit per enemy (no hit split listed). The Enhanced Basic ATK is one hit, then 30% + 70% on all enemies.',
      'Confirmed by lee 2026-12-23: Ode to Life and Death: the percentages are added to the multiplier of each Wings hit. With 2 or fewer enemies it is 0.24% + 0.48% = 0.72% for each 1% of overflow ("additionally increases"), not 0.48% in total.',
    ],
    guesses: [],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1397.088, atk: 446.292, def: 582.12, spd: 101 },
  ultResource: { key: RECOLLECTION, label: 'Recollection', cost: LATER_ULT_NEEDS, max: 27, start: 0 },
  maxLevels: { memoSkill: 6, memoTalent: 6 },

  abilities: {
    basic: {
      name: 'Lo, Hope Takes Flight!',
      text: "Gains 1 Recollection and deals Ice DMG equal to 50% of Cyrene's Max HP to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 0,
      toughness: { main: 10 },
      params: { dmg: table([0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7]), recollection: flat(1) },
      run(a) {
        gainRecollection(a, a.param('basic', 'recollection'));
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10, scaling: 'hp' });
      },
    },
    enhancedBasic: {
      name: 'To Love and Tomorrow ♪',
      text: "Gains 3 Recollection. Deals Ice DMG equal to 30% of Cyrene's Max HP to one designated enemy, then Ice DMG equal to 30% of her Max HP to all enemies. Cannot recover Skill Points.",
      tags: ['basic'],
      target: 'allEnemies',
      sp: 0,
      energy: 0,
      toughness: { main: 10, all: 5 },
      params: {
        main: table([0.15, 0.18, 0.21, 0.24, 0.27, 0.3, 0.33, 0.36, 0.39, 0.42]),
        all: table([0.15, 0.18, 0.21, 0.24, 0.27, 0.3, 0.33, 0.36, 0.39, 0.42]),
        recollection: flat(3),
      },
      run(a) {
        gainRecollection(a, a.param('enhancedBasic', 'recollection'));
        a.hit(a.target, a.param('enhancedBasic', 'main'), { toughness: 5, scaling: 'hp' });
        for (const t of a.api.enemies(a.self)) multiHit(a, t, a.param('enhancedBasic', 'all'), [0.3, 0.7], { toughness: 5, scaling: 'hp' });
      },
    },
    skill: {
      name: 'Bloom, Elysium of Beyond',
      text:
        'Gains 3 Recollection and deploys a Zone for 2 turns, counted at the start of her turns. While it lasts, every instance of DMG dealt by allies is followed by True DMG equal to 24% of it.',
      tags: [],
      target: 'self',
      energy: 0,
      params: {
        trueDmg: table([0.12, 0.132, 0.144, 0.156, 0.168, 0.18, 0.195, 0.21, 0.225, 0.24, 0.252, 0.264, 0.276, 0.288, 0.3]),
        turns: flat(2),
        recollection: flat(3),
      },
      canUse: (ctx) => !inRipples(ctx),
      run(a) {
        gainRecollection(a, a.param('skill', 'recollection'));
        deployZone(a, a.param('skill', 'turns'));
      },
    },
    ult: {
      name: 'Verse ◦ Vow ∞',
      displayName: (ctx) => (inRipples(ctx) ? 'Reunion at First Sight' : undefined),
      text:
        'First use (24 Recollection, consumes 12): summons the memosprite Demiurge, gives it 1 extra turn and activates all teammates\' Ultimates. Cyrene enters "Ripples of Past Reverie": her Basic ATK becomes "To Love and Tomorrow ♪" ' +
        "and is all she can use, her and Demiurge's CRIT Rate +50%, and the Skill's Zone has no time limit. Later uses (\"Reunion at First Sight\", 12 Recollection): Demiurge gains 1 extra turn.",
      tags: ['ult'],
      target: 'self',
      energy: 0,
      params: {
        hpPct: flat(1),
        critRate: table([0.25, 0.275, 0.3, 0.325, 0.35, 0.375, 0.40625, 0.4375, 0.46875, 0.5, 0.525, 0.55, 0.575, 0.6, 0.625]),
      },
      canUse: (ctx) => inRipples(ctx) || recollection(ctx.self) >= FIRST_ULT_NEEDS,
      run(a) {
        const { api, self } = a;
        const first = !inRipples(a);
        const demiurge = api.summonMemosprite(self, demiurgeDef(a));
        syncHp(a);
        queueDemiurge(api, demiurge, 'choice');
        if (!first) return;
        for (const u of api.allies(self)) if (u.kind === 'character' && u.id !== self.id) api.activateUlt(u);
        api.addBuff(self, { id: RIPPLES, name: 'Ripples of Past Reverie', kind: 'buff', dispellable: false }, { source: self });
        deployZone(a);
        if (a.eidolon >= 6) for (const u of api.allies(self)) api.advanceAction(u, 1, self);
      },
    },
    talent: {
      name: 'Hearts Gather as One',
      text:
        'At the start of combat and after Cyrene acts, all teammates and their memosprites gain "Future". When they act, it is used up and Cyrene gains 1 Recollection. At 24 Recollection all debuffs on her are dispelled. ' +
        'While Cyrene is on the field, all allies deal 20% more DMG.',
      tags: [],
      target: 'none',
      params: {
        recollection: flat(1),
        dmgBoost: table([0.1, 0.11, 0.12, 0.13, 0.14, 0.15, 0.1625, 0.175, 0.1875, 0.2, 0.21, 0.22, 0.23, 0.24, 0.25]),
      },
    },
    memoSkill: {
      name: 'Minuet of Blooms and Plumes / This Ode, to All Lives',
      text:
        "Minuet: Ice DMG equal to 60% of Demiurge's Max HP to all enemies. Ode: one teammate deals 40% more DMG for 2 turns (their memosprite too); a Chrysos Heir gets an Ode of their own instead. " +
        "Ode to Ego (by itself): for each different teammate or memosprite Cyrene got Recollection from, Minuet also hits a random enemy for 60% of Demiurge's Max HP. When Demiurge appears and after each Ultimate, Demiurge gains 1 Story; at 3 it " +
        'uses them up for an extra turn with an automatic Minuet. ' +
        'Odes: ' +
        "Genesis (Trailblazer · Remembrance): their and Mem's ATK +16% of Demiurge's Max HP, CRIT Rate +72% of Demiurge's; after their Enhanced Basic ATK, Demiurge plays Minuet. " +
        "Romance (Aglaea): Garmentmaker's SPD stacks fill up, 70 Energy after the next attack, DMG +72% and 36% DEF ignore for both until Supreme Stance ends. " +
        'Passage (Tribbie): ignores 12% DEF; her Follow-Up ATK triggers 1 more Zone Additional DMG. ' +
        'Strife (Mydei): in Vendetta he uses Godslayer Be God for free with CRIT DMG +200%, else he acts at once. ' +
        "Life and Death (Castorice): Newbud can reach 200%; when Netherwing is summoned, each 1% above 100% adds 0.24% to Wings Sweep the Ruins, and 0.48% more with 2 or fewer enemies. " +
        'Reason (Anaxa): 1 Skill Point, he acts at once, Skill +3 hits for 1 turn; his next Basic ATK or Skill gives all Erudition characters ATK +60% and Skill DMG +40% until his next turn. ' +
        'Sky (Hyacine): 2 stacks with each Memosprite Skill of Demiurge, 24 Energy when used on Hyacine. With stacks, healing adds 72% more to the tally of Little Ica; Skill and Ultimate use 1 stack. ' +
        'Trickery (Cipher): DMG +36%, DEF of the Patron -20%, of other enemies -12%. ' +
        'Worldbearing (Phainon): 6 Coreflame. When he transforms: CRIT Rate +16%, CRIT DMG +12% for each Coreflame above 12 (up to 72%). When his extra turns run out they all come back with 4 Scourge; each one costs 15% of his current HP. After his attacks, 5 hits of Fire Additional DMG for 10% ATK. ' +
        'Ocean (Hysilens): 60 Energy after her next attack; for the whole battle DMG +120%, and after her Basic ATK / Skill all DoTs on the enemies hit deal 60% / 80% of their DMG at once. ' +
        'Law (Cerydra): CRIT DMG +30% for the Military Merit holder; 1 Charge after each Coup de Main. ' +
        'Time (Evernight): "Dream, Dissolving, as Dew" deals 18% more DMG; 1 more Memoria after Skill and Ultimate; the Skill shares 12% more of her CRIT DMG. ' +
        "Earth (Dan Heng PT): with each Memosprite Skill of Demiurge, the next 3 attacks of Souldragon also deal Additional DMG of 80% of the Bondmate's Shield, and the Bondmate deals 24% more DMG meanwhile. When used on Dan Heng PT, Souldragon acts at once, enhanced, with a 50% bigger Shield.",
      tags: ['memosprite'],
      target: 'allEnemies',
      toughness: { main: 10, all: 10 },
      params: {
        minuet: table([0.3, 0.36, 0.42, 0.48, 0.54, 0.6, 0.66, 0.72, 0.78, 0.84]),
        ego: table([0.3, 0.36, 0.42, 0.48, 0.54, 0.6, 0.66, 0.72, 0.78, 0.84]),
        dmgBoost: table([0.2, 0.24, 0.28, 0.32, 0.36, 0.4, 0.44, 0.48, 0.52, 0.56]),
        story: flat(3),
        /** Growth of all Odes, 1 = the Lv6 numbers in the text. */
        odeScale: table([0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4]),
      },
    },
    memoTalent: {
      name: 'Waiting, In Every Past',
      text:
        "Demiurge has 0 SPD, does not appear on the Action Order and cannot be selected by anyone. Its HP percentage follows Cyrene's. While it is on the field, Cyrene's and Demiurge's Max HP +24%. After it uses an ability, all effects on it lose 1 turn.",
      tags: [],
      target: 'none',
      params: { hpPct: table([0.12, 0.144, 0.168, 0.192, 0.216, 0.24, 0.264, 0.288, 0.312, 0.336]) },
    },
    technique: {
      name: "Peace at West Wind's End",
      text: "At the start of the next battle, deploys the Skill's Zone.",
      tags: [],
      target: 'none',
      params: {},
    },
  },

  traces: {
    minor: { critDmg: 0.373, spdFlat: 9, hpPct: 0.1 },
    a2: { name: 'Child of Remembrance', text: 'Memosprites of teammates gain "Future" when they are summoned, and "Future" on a memosprite is never used up.' },
    a4: { name: 'Ripples Across Time', text: 'With 1/2/3 other Chrysos Heir or Remembrance characters in the team, Cyrene starts combat with 2/3/6 Recollection.' },
    a6: {
      name: 'Causality in Trichotomy',
      text: "When Cyrene's SPD is 180 or higher, all allies deal 20% more DMG. For every 1 SPD above 180 (up to 60), Cyrene's and Demiurge's Ice RES PEN +2%.",
    },
  },

  eidolons: {
    1: { name: 'Epics, Born on a Blank Slate', text: 'When Ode to Ego makes Demiurge use "Minuet of Blooms and Plumes", Cyrene gains 6 Recollection and that attack bounces 12 more times.' },
    2: { name: 'A Tomorrow in Thirteen Shades', text: "Starts combat with 12 more Recollection. For each different ally character with a buff from Demiurge, the Zone's True DMG multiplier +6%, up to 24%." },
    3: { name: "By Thy Being, As I've Written", text: 'Ultimate +2, Talent +2, Memosprite Skill +1.', levelBoosts: { ult: 2, talent: 2, memoSkill: 1 } },
    4: { name: 'Please Write On, With a Smile', text: 'After each "Minuet of Blooms and Plumes", the bounce multiplier of Ode to Ego +6% for the rest of the battle, up to 24 times.' },
    5: { name: 'Gaze, Steeped in Yesterbloom', text: 'Skill +2, Basic ATK +1, Memosprite Talent +1.', levelBoosts: { skill: 2, basic: 1, memoTalent: 1 } },
    6: {
      name: 'Remembrance, Sung in Ripples ♪',
      text: "Her first Ultimate advances all allies by 100%. The first Minuet from Ode to Ego lowers all enemies' DEF by 20% while Demiurge is on the field; from the second on, each one advances all allies by 24%.",
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    self.resources[STORY] = 0;
    self.data[ODE_SCALE] = ctx.param('memoSkill', 'odeScale');
    const both = (u: UnitState) => u.id === self.id || isMemospriteOf(u, self);
    const ally = (u: UnitState) => u.side === self.side;
    const teammate = (u: UnitState) => ally(u) && !both(u) && (u.kind === 'character' || u.kind === 'memosprite');

    // Talent: Future → Recollection.
    ctx.on('beforeAction', ({ unit }) => {
      if (!teammate(unit) || !api.getBuff(unit, FUTURE)) return;
      if (unit.kind === 'character' || !ctx.traces.a2) api.removeBuff(unit, FUTURE);
      gainRecollection(ctx, ctx.param('talent', 'recollection'));
      // A memosprite that is summoned again is still the same teammate.
      idSet(self, GIVERS).add(unit.kind === 'memosprite' ? `${unit.ownerId}:${unit.defId}` : unit.id);
    });
    ctx.on('afterAction', ({ unit, slot }) => {
      if (unit.id === self.id) {
        giveFuture(ctx);
        const demiurge = demiurgeOf(ctx);
        if (slot === 'ult' && demiurge) gainStory(ctx, demiurge);
      } else if (unit.defId === DEMIURGE && isMemospriteOf(unit, self)) {
        api.countDownBuffs(unit);
      }
    });
    ctx.on('extraTurnStart', ({ unit }) => {
      if (isMemospriteOf(unit, self)) startDemiurgeTurn(unit);
    });
    ctx.on('memospriteSummoned', ({ unit, owner }) => {
      if (owner.id === self.id) gainStory(ctx, unit);
      else if (ctx.traces.a2 && teammate(unit)) api.addBuff(unit, FUTURE_DEF, { source: self, field: true });
    });
    api.addAura(self, 'cyrene.talent', (u) => ally(u) && !isDeparted(self), [{ stat: 'dmgBoost', value: ctx.param('talent', 'dmgBoost') }]);

    // Zone: True DMG after every instance of DMG an ally deals.
    ctx.on('damageDealt', ({ result }) => {
      const { source, target, tags, element } = result.request;
      if (result.damage <= 0 || tags.includes('trueDmg') || !ally(source) || ally(target) || !target.alive || !api.getBuff(self, ZONE)) return;
      api.dealDamage({
        source, target, label: "Cyrene's Zone (True DMG)", tags: ['trueDmg'], element, scaling: 'atk', multiplier: 0, fixedDamage: result.damage * zoneMultiplier(ctx),
      });
    });

    // Ultimate and Demiurge.
    api.addAura(self, `${RIPPLES}.critRate`, (u) => both(u) && inRipples(ctx), [{ stat: 'critRate', value: ctx.param('ult', 'critRate') }]);
    api.addAura(self, 'cyrene.demiurge.hp', (u) => both(u) && !!demiurgeOf(ctx), [{ stat: 'hpPct', value: ctx.param('memoTalent', 'hpPct') }]);
    ctx.on('hpReduced', ({ unit }) => {
      if (unit.id === self.id) syncHp(ctx);
    });
    ctx.on('healed', ({ target }) => {
      if (target.id === self.id) syncHp(ctx);
    });
    // Ode to Sky and Ode to Earth reach their owners with any Memosprite Skill (E2 counts them).
    ctx.on('memospriteSkill', ({ unit }) => {
      if (!isMemospriteOf(unit, self)) return;
      for (const u of api.allies(self)) if (ODES[u.defId]?.kind === 'passive') idSet(self, BUFFED).add(u.id);
    });

    if (ctx.traces.a6) {
      const spd = () => api.total(self, 'spd');
      api.addAura(self, 'cyrene.a6.dmg', ally, [{ stat: 'dmgBoost', value: () => (spd() >= 180 - 1e-9 ? 0.2 : 0) }]);
      api.addAura(self, 'cyrene.a6.pen', both, [{ stat: 'resPen', value: () => 0.02 * Math.min(60, Math.max(0, Math.floor(spd() - 180 + 1e-9))), when: { elements: ['ice'] } }]);
    }
    if (ctx.eidolon >= 6) {
      api.addAura(self, 'cyrene.e6', (u) => !ally(u) && !!demiurgeOf(ctx) && Number(self.data[EGO_TRIGGERS] ?? 0) >= 1, [{ stat: 'defReduction', value: 0.2 }]);
    }

    ctx.on('battleStart', () => {
      if (ctx.traces.a4) {
        const others = api.allies(self, { includeDeparted: true }).filter((u) => u.kind === 'character' && u.id !== self.id && (isChrysosHeir(u) || u.path === 'remembrance')).length;
        gainRecollection(ctx, [0, 2, 3, 6][Math.min(3, others)]!);
      }
      if (ctx.eidolon >= 2) gainRecollection(ctx, 12);
      if (ctx.techniqueUsed) deployZone(ctx, ctx.param('skill', 'turns'));
    });
    // Not in battleStart: memosprites summoned at the start of the battle must be there already.
    ctx.on('waveStart', ({ wave }) => {
      if (wave === 1) giveFuture(ctx);
    });
  },

  policy: cyrenePolicy,
};
