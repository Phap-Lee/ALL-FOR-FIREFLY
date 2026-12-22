/**
 * Huohuo — 5★ Abundance, Wind. Archetype: healer and Energy battery. 1.5.
 * Live kit = her REWORK (nanoka `enhanced["1"]`): bigger Skill heals, Divine Provision lasts 3 turns,
 * also comes from her Ultimate and also heals the lowest-HP ally, A2 gives 30 Energy, A4 gives more
 * ATK to allies with 160+ Max Energy, E1 adds Outgoing Healing.
 *
 * Shows: Max HP scaling heals and Basic ATK (4 hits), an Ultimate that gives every teammate a share of
 * THEIR OWN Max Energy (api.maxEnergy), and a heal that fires on other allies' turn starts and
 * Ultimates (Divine Provision, counted down only on Huohuo's own turns, with a use limit). E2 saves an
 * ally from a killing blow through the hpReduced event's `wouldKill`.
 */
import { canBeSelected, isTeamUnit, needsHeal } from '../helpers';
import { basic, flat, table, ult } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { applyDebuff, autoTargetEnemy, hpPct } from '../runtime';

const PROVISION = 'huohuo.divineProvision';
const ULT = 'huohuo.ult';
const E6 = 'huohuo.e6';
const TECH = 'huohuo.horrorStruck';

/** Basic ATK hit split (wiki): 20% + 20% + 20% + 40%. */
const BASIC_SPLIT = [0.2, 0.2, 0.2, 0.4];

const provision = (self: UnitState) => self.buffs.find((b) => b.def.id === PROVISION);

/** The ally with the lowest HP %. The Talent looks at memosprites too. */
function lowestHpAlly(ctx: KitContext, only: (u: UnitState) => boolean): UnitState {
  return ctx.api.allies(ctx.self).filter((u) => canBeSelected(u) && only(u)).reduce((b, u) => (hpPct(ctx, u) < hpPct(ctx, b) ? u : b), ctx.self);
}

/** Gain Divine Provision for `turns` turns (stacks = turns left). Resets the 6 dispels. */
function gainProvision(ctx: KitContext, turns: number): void {
  const { api, self } = ctx;
  const def: BuffDef = { id: PROVISION, name: 'Divine Provision', kind: 'buff', dispellable: false, maxStacks: 9 };
  api.removeBuff(self, PROVISION);
  api.addBuff(self, def, { source: self, stacks: turns });
  self.data.huohuoUses = ctx.param('talent', 'uses');
}

/** Divine Provision loses 1 turn (her turn start, E2). Gone at 0. */
function shortenProvision(ctx: KitContext): void {
  const p = provision(ctx.self);
  if (!p) return;
  if (p.stacks > 1) p.stacks -= 1;
  else ctx.api.removeBuff(ctx.self, PROVISION);
}

/** Debuffs a dispel can remove. */
const dispellable = (u: UnitState) => u.buffs.filter((b) => b.def.kind === 'debuff' && b.def.dispellable !== false).length;

/**
 * Heal `target` for pct x Huohuo's Max HP + flat. E4 (Skill and Talent heals): up to +80% Outgoing
 * Healing, more the lower the target's HP. `cleanse`: also dispel 1 debuff first.
 */
function hhHeal(ctx: KitContext, target: UnitState, pct: number, flatAmount: number, label: string, cleanse: () => void): void {
  const { api, self } = ctx;
  if (!target.alive) return;
  let amount = pct * api.maxHp(self) + flatAmount;
  if (ctx.eidolon >= 4) {
    const hb = api.getStat(self, 'healBoost');
    amount *= (1 + hb + 0.8 * (1 - hpPct(ctx, target))) / (1 + hb);
  }
  cleanse();
  api.heal(self, target, amount, label);
}

/**
 * Talent dispel: 1 debuff from a healed ally, 6 times per Divine Provision. The count only goes down
 * when a debuff was really removed (lee 2026-12-17).
 */
function talentCleanse(ctx: KitContext, target: UnitState): void {
  const left = Number(ctx.self.data.huohuoUses ?? 0);
  if (left <= 0 || dispellable(target) === 0) return;
  ctx.api.dispel(target, 'debuff', ctx.param('talent', 'dispel'));
  ctx.self.data.huohuoUses = left - 1;
}

/**
 * Talent trigger (ally turn start or ally Ultimate while she has Divine Provision): heal that ally and
 * the lowest-HP ally, then every ally at 50% HP or lower, memosprites included (lee 2026-12-22). No limit on the heals (lee 2026-12-17);
 * only the dispels are limited.
 */
function talentHeal(ctx: KitContext, ally: UnitState): void {
  const { api, self } = ctx;
  if (!self.alive || !provision(self) || ally.side !== self.side || !isTeamUnit(ally)) return;
  const pct = ctx.param('talent', 'heal');
  const add = ctx.param('talent', 'flat');
  const label = 'Huohuo Possession: Ethereal Metaflow';
  let heals = 0;
  const healOne = (u: UnitState) => {
    if (!u.alive) return;
    hhHeal(ctx, u, pct, add, label, () => talentCleanse(ctx, u));
    heals += 1;
  };
  const first = new Set([ally, lowestHpAlly(ctx, isTeamUnit)]);
  for (const u of first) healOne(u);
  for (const u of api.allies(self)) {
    if (isTeamUnit(u) && hpPct(ctx, u) <= ctx.param('talent', 'threshold') + 1e-9) healOne(u);
  }
  // A6: 1 Energy (ERR applies) per heal instance, not per trigger (lee 2026-12-19).
  if (ctx.traces.a6 && heals > 0) api.gainEnergy(self, heals);
}

const provisionTurns = (ctx: KitContext) => ctx.param('talent', 'turns') + (ctx.eidolon >= 1 ? 1 : 0);

export const huohuo: CharacterKit = {
  id: 'huohuo',
  name: 'Huohuo',
  rarity: 5,
  signatureLightCone: 'night-of-fright',
  path: 'abundance',
  element: 'wind',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.5',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1217',
      'https://static.nanoka.cc/hsr/4.7/en/character/1217.json',
      'https://honkai-star-rail.fandom.com/wiki/Huohuo',
    ],
    notes: [
      'Live kit is her rework (nanoka enhanced["1"], same in 4.7 live and 4.7.55 beta). No EX Eidolon.',
      'Wiki: Basic ATK in 4 hits, 20% + 20% + 20% + 40%. Allies next to the Skill target are not "targeted" by it.',
      'Wiki: an Ultimate used during an ally\'s turn does not lose a turn of its ATK buff at the end of that turn. The engine already does this for every buff.',
      'Confirmed by lee 2026-12-19: A6 gives 1 Energy (boosted by ERR) per heal instance of a Talent trigger, not once per trigger: healing the acting ally, the lowest-HP ally and two allies at 50% HP or lower = 4 Energy.',
      'Confirmed by lee 2026-12-19: E6 = any real heal from Huohuo (Skill, Talent, light cone heals like Night of Fright) gives that ally DMG +50% for 2 turns. The E2 killing-blow save is not a heal and does not trigger it. Given by the Talent at the start of an ally\'s turn, it does not count down at the end of that turn.',
      'Confirmed by lee 2026-12-19: E2 (with Divine Provision, a hit that would down an ally restores 50% of their Max HP right after, twice per battle; HP never drops below 1 in this sim) also takes 1 turn off Divine Provision. The restore is flat, not changed by Outgoing/Incoming Healing or E4.',
      'Confirmed by lee 2026-12-17: the 6-time limit is for the Talent\'s DISPELS only and goes down only when a debuff is really removed. The Talent heals on every ally turn start and Ultimate while she has Divine Provision.',
      'Confirmed by lee 2026-12-17: on her own turn start the Talent heals (and dispels) first, then Divine Provision loses 1 turn. Extra turns and summon turns do not trigger it.',
      'Confirmed by lee 2026-12-17: A2\'s 30 Energy is fixed (Energy Regeneration Rate does not boost it).',
      'The Ultimate\'s Energy is a share of each teammate\'s Max Energy and ignores Energy Regeneration Rate.',
      'Confirmed by lee 2026-12-19: If the triggering ally is also the lowest-HP ally, they are healed once. Allies at 50% HP or lower are checked after those heals and get one more heal.',
      'Confirmed by lee 2026-12-19: E4: Outgoing Healing + 80% x (1 - target HP %), read before the heal.',
      'Confirmed by lee 2026-12-19: Technique: 100% base chance (Effect Hit Rate and Effect RES apply) to lower every enemy\'s ATK by 25% for 2 turns.',
      'Confirmed by lee 2026-12-19: Default policy: Skill on the lowest-HP ally when Divine Provision is down or on its last turn, or when an ally is at 50% HP or lower; else Basic ATK. Ultimate whenever ready.',
      'Confirmed by lee 2026-12-22: memosprites are ally targets for the Talent: a memosprite\'s own real turn sets it off (heal, dispel, A6 Energy), and it can be the lowest-HP ally or one of the allies at 50% HP or lower.',
      'Confirmed by lee 2026-12-22: Auto-play: the Skill can also go to a memosprite, once it is below 60% of its own HP.',
    ],
  },
  baseStats: { hp: 1358.28, atk: 601.524, def: 509.355, spd: 98 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },

  abilities: {
    basic: {
      name: 'Banner: Stormcaller',
      text: 'Deals Wind DMG equal to 50% of Huohuo\'s Max HP to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(0.5) },
      run(a) {
        for (const part of BASIC_SPLIT) {
          if (!a.target.alive) break;
          a.hit(a.target, a.param('basic', 'dmg') * part, { toughness: 10 * part, scaling: 'hp' });
        }
      },
    },
    skill: {
      name: 'Talisman: Protection',
      text:
        'Dispels 1 debuff from one ally and heals them for 24% of Huohuo\'s Max HP + 640; allies next to them heal for 19.2% of her Max HP + 512. ' +
        'Huohuo then gains Divine Provision.',
      tags: [],
      target: 'singleAlly',
      adjacentAllies: true,
      energy: 30,
      params: {
        heal: table([0.16, 0.17, 0.18, 0.19, 0.2, 0.208, 0.216, 0.224, 0.232, 0.24, 0.248, 0.256, 0.264, 0.272, 0.28]),
        flat: table([160, 256, 328, 400, 448, 496, 532, 568, 604, 640, 676, 712, 748, 784, 820]),
        adjHeal: table([0.128, 0.136, 0.144, 0.152, 0.16, 0.1664, 0.1728, 0.1792, 0.1856, 0.192, 0.1984, 0.2048, 0.2112, 0.2176, 0.224]),
        adjFlat: table([128, 204.8, 262.4, 320, 358.4, 396.8, 425.6, 454.4, 483.2, 512, 540.8, 569.6, 598.4, 627.2, 656]),
      },
      run(a) {
        const t = a.target.side === a.self.side ? a.target : a.self;
        hhHeal(a, t, a.param('skill', 'heal'), a.param('skill', 'flat'), 'Huohuo Talisman: Protection', () => a.api.dispel(t, 'debuff', 1));
        for (const u of a.api.adjacent(t)) {
          if (isTeamUnit(u)) hhHeal(a, u, a.param('skill', 'adjHeal'), a.param('skill', 'adjFlat'), 'Huohuo Talisman: Protection', () => undefined);
        }
        gainProvision(a, provisionTurns(a));
      },
    },
    ult: {
      name: 'Tail: Spiritual Domination',
      text:
        'Every teammate (not Huohuo) regenerates Energy equal to 20% of their own Max Energy and gets ATK +40% for 2 turns. Huohuo then gains Divine Provision.',
      tags: [],
      target: 'allAllies',
      energy: 5,
      givesTeamEnergy: true,
      params: {
        energy: table([0.15, 0.155, 0.16, 0.165, 0.17, 0.175, 0.18125, 0.1875, 0.19375, 0.2, 0.205, 0.21, 0.215, 0.22, 0.225]),
        atk: ult(0.4),
        turns: flat(2),
      },
      run(a) {
        const { api, self } = a;
        for (const u of api.allies(self)) {
          if (u.id === self.id || !isTeamUnit(u)) continue;
          // Memosprites get the ATK but have no Energy (gainEnergy ignores them).
          api.gainEnergy(u, a.param('ult', 'energy') * api.maxEnergy(u), { fixed: true, by: self });
          const atk = a.param('ult', 'atk') + (a.traces.a4 && api.maxEnergy(u) >= 160 ? 0.24 : 0);
          api.addBuff(u, { id: ULT, name: 'Tail: Spiritual Domination', kind: 'buff', duration: a.param('ult', 'turns') }, { source: self, modifiers: [{ stat: 'atkPct', value: atk }] });
        }
        gainProvision(a, provisionTurns(a));
      },
    },
    talent: {
      name: 'Possession: Ethereal Metaflow',
      text:
        'After her Skill or Ultimate, Huohuo has Divine Provision for 3 turns (counted down at the start of her turns). While she has it, at the start of an ally\'s turn or when an ally uses ' +
        'their Ultimate, that ally and the lowest-HP ally heal for 4.5% of her Max HP + 120, then every ally at 50% HP or lower heals the same. Each heal dispels 1 debuff, 6 dispels per Divine Provision.',
      tags: [],
      target: 'none',
      params: {
        turns: flat(3),
        heal: table([0.03, 0.031875, 0.03375, 0.035625, 0.0375, 0.039, 0.0405, 0.042, 0.0435, 0.045, 0.0465, 0.048, 0.0495, 0.051, 0.0525]),
        flat: table([30, 48, 61.5, 75, 84, 93, 99.75, 106.5, 113.25, 120, 126.75, 133.5, 140.25, 147, 153.75]),
        threshold: flat(0.5),
        dispel: flat(1),
        uses: flat(6),
      },
    },
    technique: {
      name: 'Fiend: Impeachment of Evil',
      text: 'At the start of the fight, 100% base chance to lower every enemy\'s ATK by 25% for 2 turns.',
      tags: [],
      target: 'none',
      params: { chance: flat(1), atk: flat(0.25), turns: flat(2) },
    },
  },

  traces: {
    minor: { hpPct: 0.28, effectRes: 0.18, spdFlat: 5 },
    a2: { name: 'Fearful to Act', text: 'At the start of the fight, Huohuo gains 30 Energy and Divine Provision for 2 turns.' },
    a4: { name: 'The Cursed One', text: 'Crowd Control RES +35% (no effect here). Her Ultimate gives allies with 160 or more Max Energy another ATK +24%.' },
    a6: { name: 'Stress Reaction to Horror', text: 'When her Talent heals, Huohuo regenerates 1 Energy.' },
  },

  eidolons: {
    1: { name: 'Anchored to Vessel, Specters Nestled', text: 'Divine Provision from her Skill/Ultimate lasts 1 more turn. While she has it: her Outgoing Healing +20% and all allies\' SPD +12%.' },
    2: { name: 'Sealed in Tail, Wraith Subdued', text: 'With Divine Provision, an ally hit by a killing blow is not downed and heals 50% of their Max HP; Divine Provision loses 1 turn. Twice per battle.' },
    3: { name: 'Cursed by Fate, Moths to Flame', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    4: { name: 'Tied in Life, Bound to Strife', text: 'Skill and Talent heals are up to 80% stronger the lower the target\'s HP.' },
    5: { name: 'Mandated by Edict, Evils Evicted', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    6: { name: 'Woven Together, Cohere Forever', text: 'An ally she heals deals 50% more DMG for 2 turns.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    // E1: while she has Divine Provision, her Outgoing Healing +20% and all allies' SPD +12%.
    if (ctx.eidolon >= 1) {
      api.addAura(self, 'huohuo.e1spd', (u) => u.side === self.side, [{ stat: 'spdPct', value: () => (provision(self) ? 0.12 : 0) }]);
      api.addAura(self, 'huohuo.e1heal', (u) => u.id === self.id, [{ stat: 'healBoost', value: () => (provision(self) ? 0.2 : 0) }]);
    }

    // Talent triggers. On her own turn: heal first, then Divine Provision loses 1 turn.
    ctx.on('turnStart', ({ unit }) => {
      if (unit.side !== self.side) return;
      talentHeal(ctx, unit);
      if (unit.id === self.id) shortenProvision(ctx);
    });
    ctx.on('ultUsed', ({ unit }) => talentHeal(ctx, unit));

    // E6: allies she heals deal 50% more DMG for 2 turns.
    // Any real heal from her counts (Skill, Talent, light cone heals like Night of Fright); the E2 save does
    // not (it is not a heal). Given on an ally's own turn start, that turn's end does not count it down.
    if (ctx.eidolon >= 6) {
      ctx.on('healed', ({ source, target }) => {
        if (source.id !== self.id || target.side !== self.side) return;
        api.addBuff(target, { id: E6, name: 'Woven Together, Cohere Forever', kind: 'buff', duration: 2, modifiers: [{ stat: 'dmgBoost', value: 0.5 }] }, { source: self });
      });
    }

    // E2: a killing blow while she has Divine Provision. Twice per battle.
    if (ctx.eidolon >= 2) {
      let left = 2;
      ctx.on('hpReduced', ({ unit, wouldKill, cause }) => {
        if (!wouldKill || cause === 'cost' || unit.side !== self.side || left <= 0 || !provision(self)) return;
        left -= 1;
        // A flat revive restore, not a heal: no Outgoing/Incoming Healing, no E4 (lee 2026-12-19).
        api.setHp(unit, unit.hp + 0.5 * api.maxHp(unit), 'Huohuo Sealed in Tail, Wraith Subdued');
        shortenProvision(ctx);
      });
    }

    ctx.on('battleStart', () => {
      if (ctx.traces.a2) {
        api.gainEnergy(self, 30, { fixed: true });
        gainProvision(ctx, 2);
      }
      if (ctx.techniqueUsed) {
        for (const e of api.enemies(self)) {
          applyDebuff(ctx, e, { id: TECH, name: 'Horror-Struck (ATK -25%)', kind: 'debuff', duration: ctx.param('technique', 'turns'), modifiers: [{ stat: 'atkPct', value: -ctx.param('technique', 'atk') }] }, ctx.param('technique', 'chance'));
        }
      }
    });
  },

  policy: {
    chooseAction(ctx) {
      const hurt = needsHeal(ctx, 0.5);
      const p = provision(ctx.self);
      if (ctx.api.sp > 0 && (!p || p.stacks <= 1 || hurt)) return { slot: 'skill', target: hurt ?? lowestHpAlly(ctx, (u) => u.kind === 'character') };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: () => true,
  },
};
