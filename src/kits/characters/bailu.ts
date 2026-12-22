/**
 * Bailu — 5★ Abundance, Lightning. Archetype: healer with heal-on-hit (Invigoration). Standard banner, 1.0.
 *
 * Shows: heals scaled on Max HP (the engine adds Outgoing Healing), a heal that bounces to random allies
 * and shrinks each time, a buff on allies that heals them when they are hit (the `attacked` event) a
 * limited number of times, detecting overheal (A2) and extending a buff that is already there.
 */
import { basic, flat, table } from '../../core/scaling';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { autoTargetEnemy, hpPct } from '../runtime';
import { canBeSelected, pickRandom } from '../helpers';

const INVIGORATION = 'bailu.invigoration';

/** Heal `pct` x Bailu's Max HP + flat, scaled by `scale`. A2: overheal gives the target +10% Max HP for 2 turns. */
function bailuHeal(ctx: KitContext, target: UnitState, pct: number, flatAmount: number, label: string, scale = 1): void {
  const { api, self } = ctx;
  if (!target.alive) return;
  const amount = (pct * api.maxHp(self) + flatAmount) * scale;
  const missing = api.maxHp(target) - target.hp;
  const full = amount * (1 + api.getStat(self, 'healBoost'));
  api.heal(self, target, amount, label);
  if (ctx.traces.a2 && full > missing + 1e-9) {
    api.addBuff(target, { id: 'bailu.a2', name: 'Qihuang Analects', kind: 'buff', duration: 2, modifiers: [{ stat: 'hpPct', value: 0.1 }] }, { source: self });
  }
}

function invigorationDef(ctx: KitContext, turns: number): BuffDef {
  return {
    id: INVIGORATION,
    name: 'Invigoration',
    kind: 'buff',
    duration: turns,
    modifiers: ctx.traces.a6 ? [{ stat: 'dmgReduction', value: 0.1 }] : [],
  };
}

/** Give Invigoration (with its heal uses), or add 1 turn if the ally already has it. */
function invigorate(ctx: KitContext, u: UnitState, turns: number, extendIfPresent: boolean): void {
  const existing = ctx.api.getBuff(u, INVIGORATION);
  if (existing && extendIfPresent) {
    if (existing.remaining !== undefined) existing.remaining += 1;
    return;
  }
  const uses = ctx.param('talent', 'uses') + (ctx.traces.a4 ? 1 : 0);
  ctx.api.addBuff(u, invigorationDef(ctx, turns), { source: ctx.self, data: { uses } });
}

export const bailu: CharacterKit = {
  id: 'bailu',
  name: 'Bailu',
  rarity: 5,
  signatureLightCone: 'time-waits-for-no-one',
  path: 'abundance',
  element: 'lightning',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.0',
    status: 'live',
    sources: ['https://hsr.nanoka.cc/character/1211', 'https://honkai-star-rail.fandom.com/wiki/Bailu'],
    notes: [
      'Checked on nanoka.cc (4.7 live and 4.7.55 beta): no rework ("enhanced") version, same numbers in both. Every ability level 1-15, Lv80 base stats, traces and eidolons.',
      'Allies are never downed here (HP stops at 1, lee 2026-12-17), so her revive (Talent second half) and E6 never trigger.',
      'Invigoration heals only when enemies attack, so pick enemies that attack to see it work.',
      'Default policy (lee 2026-12-19): Skill the lowest-HP ally when someone is below 60% HP, otherwise Basic ATK; Ultimate only when at least one ally is below 60% HP.',
      'Confirmed by lee 2026-12-19: Skill bounces: each heal is 15% smaller than the one before (100%, 85%, 72.25%).',
      'Confirmed by lee 2026-12-19: Skill bounce targets are random living allies (the first target can be picked again).',
      'Confirmed by lee 2026-12-19: Invigoration keeps its A6 DMG reduction after its heals are used up; it ends only when its turns run out.',
      'Confirmed by lee 2026-12-19: Ultimate on an ally who already has Invigoration adds 1 turn and does not refill its heal uses.',
      'Confirmed by lee 2026-12-19: E1 checks the ally\'s HP when Invigoration runs out (expires), not when it is removed in another way.',
      'Confirmed by lee 2026-12-22: the 8 Energy from E1 is fixed, Energy Regeneration Rate does not raise it.',
    ],
  },
  baseStats: { hp: 1319.472, atk: 562.716, def: 485.1, spd: 98 },
  ultResource: { key: 'energy', label: 'Energy', cost: 100, max: 100 },

  abilities: {
    basic: {
      name: 'Diagnostic Kick',
      text: 'Deals Lightning DMG equal to 100% of Bailu\'s ATK to one enemy.',
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
      },
    },
    skill: {
      name: 'Singing Among Clouds',
      text: 'Heals one ally for 11.7% of Bailu\'s Max HP + 312, then heals random allies 2 more times. Each heal is 15% smaller than the one before.',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      params: {
        hp: table([0.078, 0.082875, 0.08775, 0.092625, 0.0975, 0.1014, 0.1053, 0.1092, 0.1131, 0.117, 0.1209, 0.1248, 0.1287, 0.1326, 0.1365]),
        flat: table([78, 124.8, 159.9, 195, 218.4, 241.8, 259.35, 276.9, 294.45, 312, 329.55, 347.1, 364.65, 382.2, 399.75]),
        drop: flat(0.15),
        bounces: flat(2),
      },
      run(a) {
        const heal = (t: UnitState, scale: number) => {
          bailuHeal(a, t, a.param('skill', 'hp'), a.param('skill', 'flat'), 'Bailu Singing Among Clouds', scale);
          if (a.eidolon >= 4) {
            a.api.addBuff(t, { id: 'bailu.e4', name: 'Evil Excision', kind: 'buff', duration: 2, maxStacks: 3, modifiers: [{ stat: 'dmgBoost', value: 0.1 }] }, { source: a.self });
          }
        };
        let scale = 1;
        heal(a.target, scale);
        for (let i = 0; i < a.param('skill', 'bounces'); i++) {
          scale *= 1 - a.param('skill', 'drop');
          const t = pickRandom(a.api, a.api.allies(a.self));
          if (t) heal(t, scale);
        }
      },
    },
    ult: {
      name: 'Felicitous Thunderleap',
      text: 'Heals all allies for 13.5% of Bailu\'s Max HP + 360 and gives them Invigoration for 2 turns (an ally who already has it gets 1 more turn).',
      tags: [],
      target: 'allAllies',
      energy: 5,
      params: {
        hp: table([0.09, 0.095625, 0.10125, 0.106875, 0.1125, 0.117, 0.1215, 0.126, 0.1305, 0.135, 0.1395, 0.144, 0.1485, 0.153, 0.1575]),
        flat: table([90, 144, 184.5, 225, 252, 279, 299.25, 319.5, 339.75, 360, 380.25, 400.5, 420.75, 441, 461.25]),
        turns: flat(2),
      },
      run(a) {
        for (const u of a.api.allies(a.self)) {
          bailuHeal(a, u, a.param('ult', 'hp'), a.param('ult', 'flat'), 'Bailu Felicitous Thunderleap');
          invigorate(a, u, a.param('ult', 'turns'), true);
        }
        if (a.eidolon >= 2) {
          a.api.addBuff(a.self, { id: 'bailu.e2', name: 'Sylphic Slumber', kind: 'buff', duration: 2, modifiers: [{ stat: 'healBoost', value: 0.15 }] }, { source: a.self });
        }
      },
    },
    talent: {
      name: 'Gourdful of Elixir',
      text:
        'After an ally with Invigoration is hit, they are healed for 5.4% of Bailu\'s Max HP + 144 (2 times per Invigoration). ' +
        'Once per battle, an ally who takes a killing blow is not knocked down and is healed for 18% of her Max HP + 480 (never triggers here: allies are never downed).',
      tags: [],
      target: 'none',
      params: {
        hp: table([0.036, 0.03825, 0.0405, 0.04275, 0.045, 0.0468, 0.0486, 0.0504, 0.0522, 0.054, 0.0558, 0.0576, 0.0594, 0.0612, 0.063]),
        flat: table([36, 57.6, 73.8, 90, 100.8, 111.6, 119.7, 127.8, 135.9, 144, 152.1, 160.2, 168.3, 176.4, 184.5]),
        uses: flat(2),
      },
    },
    technique: {
      name: 'Saunter in the Rain',
      text: 'At the start of battle, all allies get Invigoration for 2 turns.',
      tags: [],
      target: 'allAllies',
      params: { turns: flat(2) },
    },
  },

  traces: {
    minor: { hpPct: 0.28, defPct: 0.225, effectRes: 0.1 },
    a2: { name: 'Qihuang Analects', text: 'When Bailu heals an ally above their Max HP, their Max HP +10% for 2 turns.' },
    a4: { name: 'Vidyadhara Ichor Lines', text: 'Invigoration can heal 1 more time.' },
    a6: { name: 'Aquatic Benediction', text: 'Allies with Invigoration take 10% less DMG.' },
  },

  eidolons: {
    1: { name: 'Ambrosial Aqua', text: 'If an ally is at full HP when Invigoration ends, they regenerate 8 extra Energy.' },
    2: { name: 'Sylphic Slumber', text: 'After using her Ultimate, Bailu\'s Outgoing Healing +15% for 2 turns.' },
    3: { name: 'Omniscient Opulence', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: { name: 'Evil Excision', text: 'Each Skill heal makes the ally deal 10% more DMG for 2 turns, up to 3 stacks.' },
    5: { name: 'Waning Worries', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: { name: 'Drooling Drop of Draconic Divinity', text: 'She can save allies from a killing blow 1 more time per battle. (Never triggers here.)' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    ctx.on('battleStart', () => {
      if (ctx.techniqueUsed) for (const u of api.allies(self)) invigorate(ctx, u, ctx.param('technique', 'turns'), false);
    });

    // Talent: Invigorated ally hit -> heal, limited uses per Invigoration.
    ctx.on('attacked', ({ target }) => {
      if (target.side !== self.side) return;
      const inv = api.getBuff(target, INVIGORATION);
      if (!inv || (inv.data.uses ?? 0) <= 0) return;
      inv.data.uses = (inv.data.uses ?? 0) - 1;
      bailuHeal(ctx, target, ctx.param('talent', 'hp'), ctx.param('talent', 'flat'), 'Bailu Invigoration');
    });

    // E1: Invigoration runs out on an ally at full HP -> 8 Energy (fixed: Energy Regeneration Rate does not raise it, lee 2026-12-22).
    if (ctx.eidolon >= 1) {
      ctx.on('buffRemoved', ({ buff, reason }) => {
        if (buff.def.id !== INVIGORATION || reason !== 'expired') return;
        const u = api.unit(buff.holderId);
        if (u?.alive && hpPct(ctx, u) >= 1 - 1e-9) api.gainEnergy(u, 8, { by: self, evenDeparted: true, fixed: true });
      });
    }
  },

  policy: {
    chooseAction(ctx) {
      const low = ctx.api.allies(ctx.self).filter(canBeSelected).reduce((b, u) => (hpPct(ctx, u) < hpPct(ctx, b) ? u : b), ctx.self);
      if (ctx.api.sp > 0 && hpPct(ctx, low) < 0.6) return { slot: 'skill', target: low };
      return { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    // Ultimate when at least one ally is below 60% HP (lee 2026-12-19).
    wantsUlt: (ctx) => ctx.api.allies(ctx.self).some((u) => u.kind !== 'summon' && hpPct(ctx, u) < 0.6),
  },
};
