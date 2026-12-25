/**
 * Robin • Summeretto — 5★ Remembrance, Wind. Archetype: Max HP scaling support and sub DPS. Attacks, heals and Shields of the team give her
 * Vibes. At 12 Vibes her memosprite, a band of three Songbirds, is complete and "Fever" starts: the band attacks, enemies take more DMG,
 * all allies ignore DEF, and a countdown eats the Vibes until none are left. Her Ultimate advances a teammate by 100%. 4.5. No EX Eidolon.
 *
 * Shows (4.5 engine additions, see docs/ENGINE.md 5zd):
 *  - A memosprite that stands on the field without turns until its moment (`leaveTimeline` / `rejoinTimeline` on the memosprite).
 *  - SPD of a memosprite in two parts, base and bonus (`MemospriteDef.spdFlat`).
 *  - A buff that stops its holder from advancing others (`NO_ALLY_ADVANCE_FLAG`).
 *  - An Energy maximum that changes during the fight (`UltResource.maxNow`, E6).
 * And, with tools that were already there:
 *  - One function for every gain of a counter (`gainVibes`), so per-gain effects (A2, A4, E2) and the thresholds are in one place.
 *  - A countdown that ends the state only when a resource runs out.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, MemospriteDef, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { isDeparted, NO_ALLY_ADVANCE_FLAG } from '../../core/types';
import { isMemospriteOf, isTeamUnit, OWN_TURN_FIRST } from '../helpers';
import { autoTargetEnemy } from '../runtime';

const NAME = 'Robin • Summeretto';
/** Memosprite and summon ids */
export const SONGBIRDS = 'robinsummeretto.songbirds';
const COUNTDOWN = 'robinsummeretto.fever';
/** self.resources keys */
export const VIBES = 'vibes';
export const GROOVE = 'groove';
/** Buff ids */
export const FEVER = 'robinsummeretto.feverState';
export const SPECIAL_GUEST = 'robinsummeretto.specialGuest';
export const A2_ATK = 'robinsummeretto.deviatedChords.atk';
export const A2_CRIT = 'robinsummeretto.deviatedChords.critDmg';
export const E4_SPD = 'robinsummeretto.variation';
export const TECHNIQUE_DMG = 'robinsummeretto.weAreTheMelody';
/** self.data keys */
/** Songbirds on stage: 1 Bessie, 2 Drummie, 3 Paddie. */
export const MEMBERS = 'rsMembers';
/** E1: DMG of the team the Songbirds remember. */
export const TALLY = 'rsTally';
const COUNTDOWN_ID = 'rsCountdown';
const HAD_FEVER = 'rsHadFever';
/** Her first gain of Vibes in the current turn (of anyone) is still to come. */
const FIRST_GAIN = 'rsFirstGain';

export const vibes = (u: UnitState): number => u.resources[VIBES] ?? 0;
export const inFever = (ctx: KitContext): boolean => !!ctx.api.getBuff(ctx.self, FEVER);
export const songbirdsOf = (ctx: KitContext): UnitState | undefined => {
  const m = ctx.api.memospriteOf(ctx.self);
  return m?.defId === SONGBIRDS ? m : undefined;
};
const members = (ctx: KitContext): number => (songbirdsOf(ctx) ? Number(ctx.self.data[MEMBERS] ?? 0) : 0);

// ───────────── Vibes ─────────────

/**
 * Every gain of Vibes goes through here. `by` = the ally target that caused it: it gets the A2 buff, and only such gains count for E2.
 * Without `by` (E4) it is only a number.
 */
function gainVibes(ctx: KitContext, n: number, by?: UnitState): void {
  const { api, self } = ctx;
  if (!self.alive) return;
  const max = ctx.param('talent', 'max') + (ctx.eidolon >= 2 ? 20 : 0);
  let gain = n;
  if (by && self.data[FIRST_GAIN]) {
    self.data[FIRST_GAIN] = false;
    if (ctx.eidolon >= 2) gain += 2;
    if (ctx.traces.a4 && (self.resources[GROOVE] ?? 0) > 0) {
      self.resources[GROOVE]! -= 1;
      api.gainEnergy(self, 3, { fixed: true });
    }
  }
  self.resources[VIBES] = Math.min(max, vibes(self) + gain);
  if (by && ctx.traces.a2) deviatedChords(ctx, by);
  bandTakesStage(ctx);
}

/**
 * A2: ATK for an ally with more ATK than her, else CRIT DMG. The values are those of this moment. They go in the options of addBuff,
 * not in the definition: a refresh keeps the old definition, but takes new modifiers from the options.
 */
function deviatedChords(ctx: KitContext, ally: UnitState): void {
  const { api, self } = ctx;
  const give = (id: string, modifiers: StatModifier[]) =>
    api.addBuff(ally, { id, name: 'Deviated Chords', kind: 'buff', duration: 2 }, { source: self, modifiers });
  if (api.total(ally, 'atk') > api.total(self, 'atk') + 1e-9) {
    give(A2_ATK, [{ stat: 'atkFlat', value: (0.16 + 0.004 * vibes(self)) * api.maxHp(self), conversion: true }]);
  } else {
    give(A2_CRIT, [{ stat: 'critDmg', value: 0.4 + 0.015 * vibes(self) }]);
  }
}

/** Drummie at 6 Vibes, Paddie at 12, and with all three Fever starts. */
function bandTakesStage(ctx: KitContext): void {
  const { self } = ctx;
  // Off the field (Phainon's Territory) nothing starts.
  if (!songbirdsOf(ctx) || inFever(ctx) || isDeparted(self)) return;
  if (members(ctx) < 2 && vibes(self) >= ctx.param('talent', 'drummie')) self.data[MEMBERS] = 2;
  if (members(ctx) < 3 && vibes(self) >= ctx.param('talent', 'paddie')) self.data[MEMBERS] = 3;
  if (members(ctx) === 3) enterFever(ctx);
}

// ───────────── Songbirds ─────────────

function songbirdsDef(ctx: KitContext): MemospriteDef {
  const { api, self } = ctx;
  const share = ctx.param('talent', 'spd');
  const base = robinSummeretto.baseStats.spd;
  return {
    id: SONGBIRDS,
    name: 'Summer Songbirds',
    // Base SPD from her base SPD, the rest from her SPD bonuses before the battle (wiki).
    spd: share * base,
    spdFlat: share * (api.sheetTotal(self, 'spd') - base),
    maxHp: ctx.param('talent', 'hpPct') * api.sheetTotal(self, 'hp'),
    taunt: 100,
    action: () => ({
      label: 'Summer Songbirds Chirrup Quartet',
      tags: ['memosprite'],
      target: 'allEnemies',
      energy: 20,
      run: (birds) => chirrupQuartet(ctx, birds),
    }),
  };
}

function chirrupQuartet(ctx: KitContext, birds: UnitState): void {
  const { api, self } = ctx;
  const multiplier = ctx.param('memoSkill', 'dmg') * (ctx.eidolon >= 6 ? 2 : 1);
  for (const target of api.enemies(self)) {
    api.dealDamage({ source: birds, target, label: 'Summer Songbirds Chirrup Quartet', slot: 'memoSkill', tags: ['memosprite'], element: 'wind', scaling: 'hp', multiplier, toughness: 10 });
  }
  if (ctx.eidolon < 1) return;
  const tally = Number(self.data[TALLY] ?? 0);
  const top = api.enemies(self).reduce<UnitState | undefined>((best, u) => (!best || u.hp > best.hp ? u : best), undefined);
  if (!top || tally <= 0) return;
  api.dealDamage({
    source: birds, target: top, label: 'Summer Songbirds Chirrup Quartet (True DMG)', tags: ['trueDmg'], element: 'wind', scaling: 'hp', multiplier: 0,
    fixedDamage: (0.11 + 0.001 * vibes(self)) * tally, notAnAttack: true,
  });
  self.data[TALLY] = tally / 2;
}

/** Bessie appears. The Songbirds are on the field, but take no turns before Fever. */
function summonSongbirds(ctx: KitContext): void {
  const { api, self } = ctx;
  self.data[MEMBERS] = 1;
  self.data[TALLY] = 0;
  api.leaveTimeline(api.summonMemosprite(self, songbirdsDef(ctx)));
}

// ───────────── Fever ─────────────

function enterFever(ctx: KitContext): void {
  const { api, self } = ctx;
  const birds = songbirdsOf(ctx);
  if (!birds) return;
  api.addBuff(self, { id: FEVER, name: 'Fever', kind: 'buff', dispellable: false }, { source: self });
  for (const u of [self, birds]) {
    for (const b of [...u.buffs]) if (b.def.kind === 'debuff' && b.def.flags?.some((f) => f === 'cc' || f === 'skipTurn')) api.removeBuff(u, b.def.id);
  }
  api.leaveTimeline(self);
  if (ctx.eidolon >= 4) {
    gainVibes(ctx, 12);
    // "Current Vibes": counted once, when Fever starts. The buff goes when the Songbirds go.
    api.addBuff(birds, { id: E4_SPD, name: 'Her Variation on the Theme', kind: 'buff', dispellable: false, modifiers: [{ stat: 'spdPct', value: 0.2 + 0.005 * vibes(self) }] }, { source: self });
  }
  api.rejoinTimeline(birds, 1);
  const countdown = api.addSummon(self, {
    id: COUNTDOWN,
    name: 'Fever',
    spd: ctx.param('memoTalent', 'countdownSpd'),
    fixedSpd: true,
    countdown: true,
    label: `${NAME} Fever countdown`,
    canAct: () => false,
    onTurn: () => {},
  });
  self.data[COUNTDOWN_ID] = countdown.id;
  if (ctx.eidolon >= 6 && !self.data[HAD_FEVER]) api.gainEnergy(self, 140, { fixed: true });
  self.data[HAD_FEVER] = true;
}

/** The countdown's turn: half of the Vibes are gone, at least 12. At 0 the Songbirds leave and she is back. */
function countdownTurn(ctx: KitContext): void {
  const { api, self } = ctx;
  if (ctx.eidolon >= 6) api.gainEnergy(self, 140, { fixed: true });
  const cost = Math.max(ctx.param('memoTalent', 'minCost'), Math.ceil(ctx.param('memoTalent', 'costPct') * vibes(self) - 1e-9));
  self.resources[VIBES] = Math.max(0, vibes(self) - cost);
  if (vibes(self) === 0) endFever(ctx);
}

function endFever(ctx: KitContext): void {
  const { api, self } = ctx;
  api.removeBuff(self, FEVER);
  const countdown = api.unit(String(self.data[COUNTDOWN_ID] ?? ''));
  if (countdown) api.removeSummon(countdown);
  self.data[COUNTDOWN_ID] = undefined;
  // Back with a full gauge; "Astride Summer's Nightwind" (memospriteRemoved in setup) then advances her by 50%.
  api.rejoinTimeline(self, 1);
  const birds = songbirdsOf(ctx);
  if (birds) api.removeMemosprite(birds, '0 Vibes');
}

// ───────────── Auto-play ─────────────

/** Ultimate target: the ally picked in the team planner, else the teammate with the highest ATK (supports last). */
export function guestFor(ctx: KitContext): UnitState | undefined {
  const { api, self } = ctx;
  const others = api.allies(self).filter((u) => u.id !== self.id && u.kind === 'character');
  const picked = others.find((u) => u.id === (self.data.skillTargetId as string | undefined));
  if (picked) return picked;
  const support = (u: UnitState) => ['harmony', 'abundance', 'preservation'].includes(u.path ?? '');
  const best = (list: UnitState[]) => list.reduce<UnitState | undefined>((b, u) => (!b || api.total(u, 'atk') > api.total(b, 'atk') ? u : b), undefined);
  return best(others.filter((u) => !support(u))) ?? best(others);
}

/**
 * Skill whenever there is a Skill Point (she has no turns during Fever). Ultimate as soon as it is ready, but not while its target is the
 * next one to act anyway: that would waste the 100% advance.
 */
const robinSummerettoPolicy: RotationPolicy = {
  chooseAction: (ctx) => (ctx.api.sp > 0 ? { slot: 'skill' } : { slot: 'basic', target: autoTargetEnemy(ctx) }),
  wantsUlt: (ctx) => {
    const guest = guestFor(ctx);
    return guest && ctx.api.turnOrder()[0] !== guest ? guest : false;
  },
};

export const robinSummeretto: CharacterKit = {
  id: 'robinsummeretto',
  name: NAME,
  rarity: 5,
  signatureLightCone: 'rise-and-sing',
  path: 'remembrance',
  element: 'wind',
  meta: {
    gameVersion: '4.8',
    releasedIn: '4.5',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1512',
      'https://static.nanoka.cc/hsr/4.8/en/character/1512.json',
      'https://honkai-star-rail.fandom.com/wiki/Robin_%E2%80%A2_Summeretto',
      'https://honkai-star-rail.fandom.com/wiki/Energy',
      'https://starguide.gg/character/robin-summeretto',
      'https://www.hoyolab.com/article/46494259',
      'https://www.sdwyzx.com/view/3116.html',
    ],
    notes: [
      'Numbers from nanoka 4.8 (the same as in 4.7).',
      "Songbirds' SPD (wiki): base 171 = 180% of her base SPD, plus 180% of her SPD bonuses before the battle. SPD changes on her during the battle do not reach them.",
      'Energy not boosted by Energy Regeneration Rate (wiki list): the 20% Max Energy of the Ultimate, the 3 of Improvised Blues, the 140 of E6. The 20 for summoning the Songbirds is not on the list, so it is boosted.',
      'The countdown rounds the Vibes it takes up, a joint attack counts as two attacks, and Chirrup Quartet gives 1 Vibe itself (starguide.gg).',
      'Confirmed by lee 2026-12-23: Skill: summoning Bessie gives no Vibes, the 6 are only for a Skill used while a Songbird is already on the field. With the 6 of the Technique, Bessie and Drummie appear together, and attacks and heals of the team bring Paddie and Fever. Several guides read it this way (HoYoLAB 46494259, sdwyzx.com), a few others give 6 on the summon too. If a clip of a first turn shows 12 Vibes, call gainVibes in both branches of the Skill.',
      'Confirmed by lee 2026-12-23: Vibes past the maximum (50, E2: 70) are lost. A gain at the maximum still counts as a gain (A2 buff, Groove, E2).',
      'Confirmed by lee 2026-12-23: Each attack of an ally target (characters and memosprites, herself and the Songbirds included) gives 1 Vibe, with no limit per turn. Attacks of summons (Numby, Lightning-Lord) count for their owner. A Technique that hits at the start of the battle gives none.',
      'Confirmed by lee 2026-12-23: Heals and Shields: 1 Vibe for every ally the first time they heal or shield anyone in the turn of any unit (healing and Shields share that one use). Heals from light cones and relics count, overheal counts, heals before the first turn do not. Her own Skill healing the Songbirds counts too.',
      'Confirmed by lee 2026-12-23: "In any target\'s turn" (Talent, A4, E2) starts again with every real turn of a character, a memosprite or an enemy. Extra turns, Aha, summons and the countdown start no new one.',
      'Confirmed by lee 2026-12-23: Vibes gained without Songbirds on the field stay, so Drummie and Paddie can appear together with Bessie.',
      'Confirmed by lee 2026-12-23: Fever starts the moment she reaches 12 Vibes with Bessie on the field, also in the middle of her own turn, whose end then still counts. The "Follow-Up Action" the wiki mentions is only the animation: it is no Follow-Up ATK.',
      'Confirmed by lee 2026-12-23: The Songbirds take no turns before Fever. Before that they are on the field: enemies can hit them, buffs reach them, and Bessie alone already makes enemies take 8% more DMG (12% with Drummie).',
      'Confirmed by lee 2026-12-23: When Fever starts, the Songbirds and the countdown both start with a full Action Gauge. The countdown always has 140 SPD: SPD buffs do not reach it.',
      'Confirmed by lee 2026-12-23: When Fever ends she comes back with a full Action Gauge and then advances by 50%. Where she was on the Action Order before Fever is forgotten.',
      'Confirmed by lee 2026-12-23: While she has no turns in Fever, buffs on her that count her turns do not run out (New Melody of her light cone, the Technique). The same goes for the Songbirds before Fever.',
      'Confirmed by lee 2026-12-23: Order on the countdown\'s turn: E6 Energy, then the Vibes are taken. The Vibes it takes are not "consumed" by anyone.',
      'Confirmed by lee 2026-12-23: The Zone (DEF ignore for all allies, memosprites included) and the DMG bonus of Fever follow the current Vibes live. The DMG taken is a field effect on all enemies, late arrivals included.',
      'Confirmed by lee 2026-12-23: A2: the buff goes to the one unit that caused the Vibes (a memosprite for its own attack, not its memomaster), after the gain is added. ATK or CRIT DMG is fixed at that moment and a new gain refreshes it for 2 turns of the holder.',
      'Confirmed by lee 2026-12-23: A2: total ATK in battle is compared, all buffs included. Equal ATK means CRIT DMG, so she and the Songbirds always get CRIT DMG from their own gains. An ally who changes sides keeps the other buff until it runs out.',
      'Confirmed by lee 2026-12-23: A2: the ATK counts as converted from another stat, so effects that leave such ATK out (Trailblazer (Elation), Sparxie, Tingyun) do not see it. Her Max HP includes all buffs.',
      'Confirmed by lee 2026-12-23: A4: Groove comes back to 12 with every heal or Shield from a teammate (never from herself or the Songbirds) and stays until it is used. 1 Groove per turn of any unit at most.',
      'Confirmed by lee 2026-12-23: Ultimate: "Special Guest" reaches attacks of the guest, their memosprite and their summons. Several guests at once are possible.',
      'Confirmed by lee 2026-12-23: Ultimate: a Special Guest (and their memosprite and summons) cannot advance other characters or the memosprites and summons of others, light cone effects (Dance! Dance! Dance!) included. They can still advance themselves and their own memosprite or summon.',
      'Confirmed by lee 2026-12-23: Ultimate: order is 100% advance, then Energy, then "Special Guest". She can use it during Fever.',
      'Confirmed by lee 2026-12-23: The 20 Energy for summoning the Songbirds come once per Fever cycle, with Bessie. Drummie and Paddie give none.',
      'Confirmed by lee 2026-12-23: The Songbirds stand on her right, have 100 Aggro and stay on the field at 1 HP like other memosprites.',
      'Confirmed by lee 2026-12-23: Technique: the 6 Vibes count as given by herself (she gets the A2 buff), and the DMG bonus also reaches memosprites that are there at the start.',
      'Confirmed by lee 2026-12-23: Territory of a teammate (Phainon): the Zone stays and the countdown is frozen, her Vibes still grow, but Fever cannot start until she is back, and the DMG taken pauses.',
      'Confirmed by lee 2026-12-23: E1: the tally starts when Bessie appears and is gone when the Songbirds disappear. DMG with overkill, DoT, Break and Additional DMG of all characters, memosprites and summons count, the Memosprite Skill itself too (it lands before the True DMG).',
      'Confirmed by lee 2026-12-23: E1: "highest HP" is current HP, not a percentage. The True DMG is no attack of its own and halves the tally afterwards.',
      'Confirmed by lee 2026-12-23: E2: the 2 extra Vibes come once in the turn of any unit, for the first ally target of the team that gives Vibes (not once per ally).',
      'Confirmed by lee 2026-12-23: E4: the 12 Vibes come first, then the SPD bonus is worked out once and stays the same until this Fever ends (if a test shows it changing during Fever, make the value a function). It is a SPD% bonus, so it counts on the base 171 SPD only.',
      'Confirmed by lee 2026-12-23: E6: the maximum Energy is 280 during Fever and 140 outside of it. Energy above 140 is kept when Fever ends, but does not grow. She starts the battle with 70 Energy as at E0. "20% of Max Energy" effects of teammates read the maximum of that moment.',
      'Confirmed by lee 2026-12-23: E6: +100% of the original multiplier: 150% becomes 300% (E5: 165% becomes 330%).',
      'Confirmed by lee 2026-12-23: Auto-play: Skill in every turn she has if there is a Skill Point, else Basic ATK.',
      'Confirmed by lee 2026-12-23: Auto-play, Ultimate: as soon as it is ready, but it waits while its target is the next one to act (that would waste the advance). In test fights this was between equal and 22% better than using it at once.',
      'Confirmed by lee 2026-12-23: Auto-play, Ultimate target: the ally picked in the team planner, else the teammate with the highest ATK who is not Harmony, Abundance or Preservation. Next to Himeko • Nova and Mortenax Blade that is Himeko: 19% better than Blade against 1 enemy, 2% against 3.',
      'Confirmed by lee 2026-12-23: The app starts her with an HP% Planar Sphere, because her DMG and the A2 ATK both come from Max HP.',
      'Confirmed by lee 2026-12-23: Auto-play, next to Himeko • Nova without a Trailblaze Companion: she uses her own turns for her Skill and leaves the Assist Skill to the others, unless she is the pick in the team planner. In test fights her own Skill first was 42% better against 1 enemy and 15% against 3 (with Hyacine and Feixiao 4% and 7%).',
    ],
  },
  // Lv80 base stats (nanoka: base + add x 79).
  baseStats: { hp: 1203.048, atk: 601.524, def: 485.1, spd: 95 },
  // E6: "While in the Fever state, she can store her Ultimate up to 2 times" (wiki: Max Energy 280).
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140, maxNow: (ctx) => (ctx.eidolon >= 6 && inFever(ctx) ? 280 : 140) },
  buffTarget: { uses: 'Ultimate', auto: 'highest ATK, supports last' },

  abilities: {
    basic: {
      name: 'The Sea Sings in My Key',
      text: "Deals Wind DMG equal to 50% of Robin • Summeretto's Max HP to one enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(0.5) },
      run: (a) => void a.hit(a.target, a.param('basic', 'dmg'), { scaling: 'hp', toughness: 10 }),
    },
    skill: {
      name: 'Summer Strums the Soul',
      text: 'Summons the memosprite "Summer Songbirds" Bessie. If any of the Songbirds is already on the field, restores their HP by 100% of their Max HP and gains 6 Vibes instead.',
      tags: [],
      target: 'self',
      energy: 30,
      params: { heal: skill(1), vibes: flat(6) },
      run(a) {
        const { api, self } = a;
        const birds = songbirdsOf(a);
        if (!birds) {
          // Summoning gives no Vibes, but the ones she has may bring Drummie and Paddie at once.
          summonSongbirds(a);
          bandTakesStage(a);
          return;
        }
        api.heal(self, birds, a.param('skill', 'heal') * api.maxHp(birds), `${NAME} Summer Strums the Soul`);
        gainVibes(a, a.param('skill', 'vibes'), self);
      },
    },
    ult: {
      name: 'Ascend That Rhapsody in Blue',
      text:
        'Advances the action of one other ally character by 100% and regenerates fixed Energy equal to 20% of their Max Energy. They become the "Special Guest" for 2 turns (counted at the start of their turns): when they or their summon attack, ' +
        'Robin • Summeretto gains 2 more Vibes, but they cannot advance the action of other allies.',
      tags: [],
      target: 'singleAlly',
      excludesSelf: true,
      givesTeamEnergy: true,
      energy: 5,
      params: { energy: ult(0.2), advance: flat(1), vibes: flat(2), turns: flat(2) },
      run(a) {
        const { api, self, target } = a;
        if (target.id === self.id) return;
        api.advanceAction(target, a.param('ult', 'advance'), self);
        api.gainEnergy(target, a.param('ult', 'energy') * api.maxEnergy(target), { fixed: true, by: self });
        api.addBuff(target, { id: SPECIAL_GUEST, name: 'Special Guest', kind: 'buff', duration: a.param('ult', 'turns'), tick: 'holderTurnStart', flags: [NO_ALLY_ADVANCE_FLAG] }, { source: self });
      },
    },
    talent: {
      name: 'Wings Heed No Borders',
      text:
        "The Songbirds have 70% of her Max HP and 180% of her SPD. When an ally target uses an attack, or provides healing or a Shield for the first time in any target's turn, gains 1 Vibe (up to 50). With Bessie on the field, Drummie joins at 6 Vibes " +
        'and Paddie at 12. When all are on stage, "Fever" starts: inside the Zone, ally targets ignore 15% + 0.5% per Vibe of DEF. She takes no turns until Fever ends.',
      tags: [],
      target: 'none',
      params: {
        hpPct: flat(0.7), spd: flat(1.8), max: flat(50), drummie: flat(6), paddie: flat(12), perVibe: flat(0.005),
        defIgnore: table([0.1, 0.105, 0.11, 0.115, 0.12, 0.125, 0.13125, 0.1375, 0.14375, 0.15, 0.155, 0.16, 0.165, 0.17, 0.175]),
      },
    },
    memoSkill: {
      name: 'Chirrup Quartet',
      text: "Deals Wind DMG equal to 150% of the Songbirds' Max HP to all enemies.",
      tags: ['memosprite'],
      target: 'allEnemies',
      energy: 20,
      toughness: { main: 10, all: 10 },
      params: { dmg: basic(1.5) },
    },
    memoTalent: {
      name: "A Warble of Wings / Near the Sea's Heartbeat / Astride Summer's Nightwind",
      text:
        'In Fever, the Songbirds and a countdown (140 SPD) join the Action Order, and she and the Songbirds deal 60% + 2% per Vibe more DMG. Each turn of the countdown takes 50% of the Vibes (at least 12). At 0 Vibes the Songbirds disappear and ' +
        'Fever ends. Enemies take 8% / 12% / 16% more DMG with 1 / 2 / 3 Songbirds on the field. Summoning the Songbirds regenerates 20 Energy; when they disappear, she is advanced by 50%.',
      tags: [],
      target: 'none',
      params: {
        dmgBoost: basic(0.6), dmgPerVibe: basic(0.02), vuln1: basic(0.08), vuln2: basic(0.12), vuln3: basic(0.16),
        minCost: flat(12), costPct: flat(0.5), countdownSpd: flat(140), energy: flat(20), advance: flat(0.5),
      },
    },
    technique: {
      name: 'We Are the Melody',
      text: "At the start of the battle, advances her action by 20%, gains 6 Vibes, and all allies' DMG +30% for 2 turns.",
      tags: [],
      target: 'none',
      params: { advance: flat(0.2), vibes: flat(6), dmg: flat(0.3), turns: flat(2) },
    },
  },

  traces: {
    minor: { spdFlat: 14, hpPct: 0.18, critRate: 0.067 },
    a2: {
      name: 'Deviated Chords',
      text: 'When an ally target gives her Vibes: if their ATK is higher than hers, their ATK +16% + 0.4% per Vibe of her Max HP, otherwise their CRIT DMG +40% + 1.5% per Vibe, for 2 turns.',
    },
    a4: {
      name: 'Improvised Blues',
      text: "When she or the Songbirds receive healing or a Shield from a teammate, gains 12 Groove (up to 12). Her first gain of Vibes in any target's turn consumes 1 Groove and regenerates a fixed 3 Energy.",
    },
    a6: { name: 'Rebuilt Harmony', text: "Her and the Songbirds' CRIT Rate +50%." },
  },

  eidolons: {
    1: { name: 'Stray Bird of Summer', text: 'The Songbirds tally all non-True DMG of ally targets. The Memosprite Skill also deals True DMG equal to 11% + 0.1% per Vibe of the tally to the enemy with the highest HP, then clears 50% of it.' },
    2: { name: 'A Heart of Still Water', text: "All allies' All-Type RES PEN +18%. She can hold 20 more Vibes. The first time an ally target gives her Vibes in any target's turn, she gains 2 more." },
    3: { name: 'Echoes Left Along the Way', text: 'Skill +2, Talent +2, Memosprite Talent +1.', levelBoosts: { skill: 2, talent: 2, memoTalent: 1 } },
    4: { name: 'Her Variation on the Theme', text: "When Fever starts, gains 12 Vibes, and the Songbirds' SPD +20% + 0.5% per Vibe." },
    5: { name: 'To Chase the Dawn Anew', text: 'Ultimate +2, Basic ATK +1, Memosprite Skill +1.', levelBoosts: { ult: 2, basic: 1, memoSkill: 1 } },
    6: { name: 'A Song Yet Unnamed', text: "The Memosprite Skill's multiplier +100% of its original value. In Fever she can store 2 Ultimates. The first Fever of the battle and every turn of the countdown regenerate a fixed 140 Energy." },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isBirds = (u: UnitState) => isMemospriteOf(u, self) && u.defId === SONGBIRDS;
    const mine = (u: UnitState) => u.id === self.id || isBirds(u);
    const team = (u: UnitState) => u.side === self.side && isTeamUnit(u);
    const enemy = (u: UnitState) => u.side !== self.side;
    self.resources[VIBES] = 0;
    self.resources[GROOVE] = 0;
    self.data[OWN_TURN_FIRST] = true;

    // Vibes: every attack, and the first heal or Shield of each ally in anyone's turn.
    ctx.on('afterAttack', ({ unit }) => {
      if (!team(unit)) return;
      const guest = api.unit(unit.ownerId ?? unit.id);
      const extra = guest && api.getBuff(guest, SPECIAL_GUEST)?.sourceId === self.id ? ctx.param('ult', 'vibes') : 0;
      gainVibes(ctx, 1 + extra, unit);
    });
    const supported = new Set<string>();
    let started = false;
    ctx.on('turnStart', () => {
      started = true;
      supported.clear();
      self.data[FIRST_GAIN] = true;
    });
    const support = (from: UnitState | undefined, to: UnitState | undefined) => {
      if (!from || !to || !team(from)) return;
      if (ctx.traces.a4 && mine(to) && !mine(from)) self.resources[GROOVE] = 12;
      if (!started || supported.has(from.id)) return;
      supported.add(from.id);
      gainVibes(ctx, 1, from);
    };
    ctx.on('healed', ({ source, target, amount }) => {
      if (amount > 0) support(source, target);
    });
    ctx.on('buffApplied', ({ buff }) => {
      if (buff.def.flags?.includes('shield')) support(api.unit(buff.sourceId), api.unit(buff.holderId));
    });

    // Songbirds and Fever.
    ctx.on('memospriteSummoned', ({ unit, owner }) => {
      if (owner.id === self.id && isBirds(unit)) api.gainEnergy(self, ctx.param('memoTalent', 'energy'));
    });
    ctx.on('memospriteRemoved', ({ unit, owner }) => {
      if (owner.id === self.id && unit.defId === SONGBIRDS) api.advanceAction(self, ctx.param('memoTalent', 'advance'), self);
    });
    ctx.on('summonTurnStart', ({ unit }) => {
      if (unit.id === self.data[COUNTDOWN_ID]) countdownTurn(ctx);
    });
    api.addAura(self, 'robinsummeretto.vuln', enemy, [
      { stat: 'vulnerability', value: () => (isDeparted(self) ? 0 : [0, ctx.param('memoTalent', 'vuln1'), ctx.param('memoTalent', 'vuln2'), ctx.param('memoTalent', 'vuln3')][members(ctx)]!) },
    ]);
    api.addAura(self, 'robinsummeretto.zone', team, [{ stat: 'defIgnore', value: () => (inFever(ctx) ? ctx.param('talent', 'defIgnore') + ctx.param('talent', 'perVibe') * vibes(self) : 0) }]);
    api.addAura(self, 'robinsummeretto.warble', mine, [{ stat: 'dmgBoost', value: () => (inFever(ctx) ? ctx.param('memoTalent', 'dmgBoost') + ctx.param('memoTalent', 'dmgPerVibe') * vibes(self) : 0) }]);

    if (ctx.traces.a6) api.addAura(self, 'robinsummeretto.a6', mine, [{ stat: 'critRate', value: 0.5 }]);
    if (ctx.eidolon >= 1) {
      ctx.on('damageDealt', ({ result }) => {
        const { source, target, tags } = result.request;
        if (team(source) && enemy(target) && !tags.includes('trueDmg') && songbirdsOf(ctx)) self.data[TALLY] = Number(self.data[TALLY] ?? 0) + result.damage;
      });
    }
    if (ctx.eidolon >= 2) api.addAura(self, 'robinsummeretto.e2', team, [{ stat: 'resPen', value: 0.18 }]);

    ctx.on('battleStart', () => {
      if (!ctx.techniqueUsed) return;
      api.advanceAction(self, ctx.param('technique', 'advance'), self);
      gainVibes(ctx, ctx.param('technique', 'vibes'), self);
      const def: BuffDef = { id: TECHNIQUE_DMG, name: 'We Are the Melody', kind: 'buff', duration: ctx.param('technique', 'turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.param('technique', 'dmg') }] };
      for (const u of api.allies(self)) if (isTeamUnit(u)) api.addBuff(u, def, { source: self });
    });
  },

  policy: robinSummerettoPolicy,
};
