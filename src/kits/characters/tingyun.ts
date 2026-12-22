/**
 * Tingyun — 4★ Harmony, Lightning. Archetype: ATK buffer and Energy battery.
 *
 * Shows: a buff whose value is capped by the caster's live stat (Benediction), Additional DMG dealt
 * with another unit's stats, and an Ultimate that targets an ally and gives fixed Energy.
 */
import { basic, flat, skill, table, ult } from '../../core/scaling';
import type { CharacterKit, KitContext, RotationPolicy, UnitState } from '../../core/types';
import { additionalDamage, autoTargetEnemy, multiHit, totalWithoutConversions } from '../runtime';

const BENEDICTION = 'tingyun.benediction';

/** The ally Tingyun supports: the one in data.skillTargetId (picked in the team planner), else the highest-ATK other character. */
function supportTarget(ctx: KitContext): UnitState | undefined {
  const others = ctx.api.allies(ctx.self).filter((u) => u.id !== ctx.self.id && u.kind === 'character');
  const preferred = ctx.self.data.skillTargetId as string | undefined;
  return (
    others.find((u) => u.id === preferred) ??
    others.reduce<UnitState | undefined>((b, u) => (!b || ctx.api.total(u, 'atk') > ctx.api.total(b, 'atk') ? u : b), undefined)
  );
}

/** Who holds Tingyun's Benediction right now (only her most recent Skill target). */
function benedictionHolder(ctx: KitContext): UnitState | undefined {
  const id = ctx.self.data.benedictionHolderId as string | undefined;
  const u = id ? ctx.api.unit(id) : undefined;
  return u && u.alive && ctx.api.getBuff(u, BENEDICTION) ? u : undefined;
}

/** Skill as soon as Benediction has run out (and there is SP), Basic otherwise. */
const tingyunPolicy: RotationPolicy = {
  chooseAction(ctx) {
    const target = supportTarget(ctx);
    if (ctx.api.sp > 0 && target && !benedictionHolder(ctx)) return { slot: 'skill', target };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: (ctx) => supportTarget(ctx) ?? true,
};

export const tingyun: CharacterKit = {
  id: 'tingyun',
  name: 'Tingyun',
  rarity: 4,
  path: 'harmony',
  element: 'lightning',
  meta: {
    gameVersion: '4.7',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1202', 'https://honkai-star-rail.fandom.com/wiki/Tingyun'],
    notes: [
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework, every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Benediction ATK = min(50% of the ally\'s base ATK, 25% of Tingyun\'s current ATK), read live, so Tingyun\'s own buffs raise the cap right away. ATK converted from another unit\'s stats (Robin\'s Concerto) does not raise it (confirmed by lee 2026-12-22).',
      'Confirmed by lee (2026-12-17): Benediction counts down on the turns of the ally who has it; once it is gone, Tingyun re-casts her Skill on that ally if there is a Skill Point.',
      'Confirmed by lee 2026-12-19: Benediction\'s Additional DMG on the holder\'s attack hits the attack\'s main target; Follow-ups count as attacks.',
      'Confirmed by lee 2026-12-19: Technique Energy (50) and Ultimate Energy (50) are fixed amounts, not raised by Energy Regeneration Rate. A6 (+5 at turn start) is raised by it.',
      'Confirmed by lee 2026-12-19: The Ultimate goes to the same ally as the Skill (data.skillTargetId, picked in the team planner, else the highest ATK teammate).',
    ],
  },
  baseStats: { hp: 846.72, atk: 529.2, def: 396.9, spd: 112 },
  ultResource: { key: 'energy', label: 'Energy', cost: 130, max: 130 },
  buffTarget: { uses: 'Skill and Ultimate', auto: 'highest ATK' },

  abilities: {
    basic: {
      name: 'Dislodged',
      text: 'Deals Lightning DMG equal to 100% of Tingyun\'s ATK to one enemy. (A4: Basic ATK DMG +40%.)',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        multiHit(a, a.target, a.param('basic', 'dmg'), [0.3, 0.7], {
          toughness: 10,
          extraModifiers: a.traces.a4 ? [{ stat: 'dmgBoost', value: 0.4 }] : [],
        });
      },
    },
    skill: {
      name: 'Soothing Melody',
      text:
        'Gives one ally Benediction for 3 turns: ATK +50%, up to 25% of Tingyun\'s current ATK. When that ally attacks, ' +
        'they deal Lightning Additional DMG equal to 40% of their ATK. Only her latest Skill target keeps it.',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: { addDmg: skill(0.4), atk: skill(0.5), turns: flat(3), cap: ult(0.25) },
      run(a) {
        const { api, self } = a;
        const t = a.target;
        // Only the most recent receiver keeps Benediction.
        const prev = benedictionHolder(a);
        if (prev && prev.id !== t.id) api.removeBuff(prev, BENEDICTION);
        api.removeBuff(t, BENEDICTION);

        // Base ATK (character + light cone) never changes, so work it out once, now, before the buff:
        // total = base x (1 + ATK%) + flat ATK.
        const baseAtk = (api.total(t, 'atk') - api.getStat(t, 'atkFlat')) / (1 + api.getStat(t, 'atkPct'));
        const atkPct = a.param('skill', 'atk');
        const cap = a.param('skill', 'cap');
        // Live value. On herself, snapshot it to avoid reading her own ATK inside her own ATK.
        // The cap leaves out ATK converted from another unit's stats, like Robin's Concerto (lee 2026-12-22).
        const bonus = () => Math.min(atkPct * baseAtk, cap * totalWithoutConversions(api, self, 'atk'));
        const value = t.id === self.id ? bonus() : bonus;
        api.addBuff(
          t,
          // Counts down at the end of the holder's own turns, like most buffs (confirmed by lee).
          { id: BENEDICTION, name: 'Benediction', kind: 'buff', duration: a.param('skill', 'turns') },
          { source: self, modifiers: [{ stat: 'atkFlat', value }], data: { baseAtk } },
        );
        self.data.benedictionHolderId = t.id;

        // A2: SPD +20% for 1 turn after using the Skill.
        if (a.traces.a2) {
          api.addBuff(
            self,
            { id: 'tingyun.a2', name: 'Nourished Joviality', kind: 'buff', duration: 1, modifiers: [{ stat: 'spdPct', value: 0.2 }] },
            { source: self },
          );
        }
      },
    },
    ult: {
      name: 'Amidst the Rejoicing Clouds',
      text: 'One ally regenerates 50 Energy and deals 50% more DMG for 2 turns.',
      tags: [],
      target: 'singleAlly',
      energy: 5,
      givesTeamEnergy: true,
      params: {
        energy: flat(50),
        turns: flat(2),
        dmg: table([0.2, 0.23, 0.26, 0.29, 0.32, 0.35, 0.3875, 0.425, 0.4625, 0.5, 0.53, 0.56, 0.59, 0.62, 0.65]),
      },
      run(a) {
        const t = a.target;
        a.api.gainEnergy(t, a.param('ult', 'energy') + (a.eidolon >= 6 ? 10 : 0), { fixed: true, by: a.self });
        a.api.addBuff(
          t,
          { id: 'tingyun.ult', name: 'Amidst the Rejoicing Clouds', kind: 'buff', duration: a.param('ult', 'turns') },
          { source: a.self, modifiers: [{ stat: 'dmgBoost', value: a.param('ult', 'dmg') }] },
        );
      },
    },
    talent: {
      name: 'Violet Sparknado',
      text: 'When Tingyun attacks an enemy, the ally with Benediction deals Lightning Additional DMG equal to 60% of their ATK to it.',
      tags: [],
      target: 'self',
      params: { dmg: skill(0.6) },
    },
    technique: {
      name: 'Gentle Breeze',
      text: 'Tingyun regenerates 50 Energy when she uses her Technique.',
      tags: ['technique'],
      target: 'none',
      params: { energy: flat(50) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, defPct: 0.225, lightningDmgBoost: 0.08 },
    a2: { name: 'Nourished Joviality', text: 'SPD +20% for 1 turn after using Skill.' },
    a4: { name: 'Knell Subdual', text: 'Basic ATK DMG +40%.' },
    a6: { name: 'Jubilant Passage', text: 'Regenerates 5 Energy at the start of her turn.' },
  },

  eidolons: {
    1: { name: 'Windfall of Lucky Springs', text: 'After the ally with Benediction uses their Ultimate, their SPD +20% for 1 turn.' },
    2: { name: 'Gainfully Gives, Givingly Gains', text: 'The ally with Benediction regenerates 5 Energy after defeating an enemy. Once per turn.' },
    3: { name: 'Halcyon Bequest', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Jovial Versatility', text: 'Benediction\'s Additional DMG multiplier +20%.' },
    5: { name: 'Sauntering Coquette', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'Peace Brings Wealth to All', text: 'Ultimate regenerates 10 more Energy.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      if (ctx.techniqueUsed) api.gainEnergy(self, ctx.param('technique', 'energy'), { fixed: true });
    });

    ctx.on('turnStart', ({ unit }) => {
      if (unit.id === self.id && ctx.traces.a6) api.gainEnergy(self, 5);
      if (unit.id === self.data.benedictionHolderId) self.data.e2UsedThisTurn = false;
    });

    ctx.on('afterAttack', (info) => {
      if (!self.alive) return;
      const holder = benedictionHolder(ctx);
      if (!holder) return;
      const main = info.targets.find((t) => t.side !== self.side && t.alive);
      if (!main) return;
      // Benediction: the holder's own attack adds 40% (+20% at E4) of their ATK.
      if (info.unit.id === holder.id) {
        const mult = ctx.param('skill', 'addDmg') + (ctx.eidolon >= 4 ? 0.2 : 0);
        additionalDamage(ctx, main, mult, 'Tingyun Benediction', { source: holder, element: 'lightning' });
      }
      // Talent: Tingyun's attack makes the holder add 60% of the holder's ATK on the same enemy.
      if (info.unit.id === self.id) {
        additionalDamage(ctx, main, ctx.param('talent', 'dmg'), 'Tingyun Violet Sparknado', { source: holder, element: 'lightning' });
      }
    });

    // E1: SPD +20% for 1 turn after the Benediction holder uses their Ultimate.
    if (ctx.eidolon >= 1) {
      ctx.on('afterAction', ({ unit, kind }) => {
        if (kind !== 'ult' || unit.id !== benedictionHolder(ctx)?.id) return;
        api.addBuff(
          unit,
          { id: 'tingyun.e1', name: 'Windfall of Lucky Springs', kind: 'buff', duration: 1, modifiers: [{ stat: 'spdPct', value: 0.2 }] },
          { source: self },
        );
      });
    }

    // E2: the holder regenerates 5 Energy after a kill, once per (their) turn.
    if (ctx.eidolon >= 2) {
      ctx.on('unitDefeated', ({ killer }) => {
        const holder = benedictionHolder(ctx);
        if (!killer || !holder || killer.id !== holder.id || self.data.e2UsedThisTurn) return;
        self.data.e2UsedThisTurn = true;
        api.gainEnergy(holder, 5, { by: self, evenDeparted: true });
      });
    }
  },

  policy: tingyunPolicy,
};
