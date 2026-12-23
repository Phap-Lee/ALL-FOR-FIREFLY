/**
 * Sparkle — 5★ Harmony, Quantum. Archetype: Skill Point battery + CRIT DMG buffer. 2.0 (live kit =
 * her rework, nanoka "enhanced").
 *
 * Shows: raising the team's Skill Point maximum (api.addMaxSp), counting every Skill Point an ally
 * spends (the spChanged event with a negative delta and `by`), keeping Skill Points that overflowed
 * (spChanged `overflow`) and handing them back at the end of ally turns, a CRIT DMG buff that is a
 * snapshot of her own CRIT DMG (like Bronya's Ultimate), and a team-wide "enemies take more DMG"
 * aura whose size depends on WHO attacks (allies with Cipher get more).
 */
import { isTeamUnit, maxSpWhileOnField } from '../helpers';
import { basic, flat, skill, ult } from '../../core/scaling';
import type { BuffDef, BuffInstance, CharacterKit, KitContext, RotationPolicy, StatModifier, UnitState } from '../../core/types';
import { autoTargetEnemy } from '../runtime';

const DREAMDIVER = 'sparkle.dreamdiver';
const FIGMENT = 'sparkle.figment';
const CIPHER = 'sparkle.cipher';
const E1_SPD = 'sparkle.e1';
/** self.data keys */
const RECORD = 'sparkleSpRecord';
const FREE_SKILL = 'sparkleFreeSkill';

const isCharacterAlly = (self: UnitState, u: UnitState) => u.side === self.side && u.kind === 'character';
const hasCipher = (u: UnitState, from: UnitState) => u.buffs.some((b) => b.def.id === CIPHER && b.sourceId === from.id);

/** Skill: CRIT DMG = 24% of her CRIT DMG + 45% (E6: +30% of her CRIT DMG), snapshot at cast. A6: All-Type RES PEN +10%. */
function dreamdiverBuff(ctx: KitContext): { def: BuffDef; critDmg: number } {
  const own = ctx.api.getStat(ctx.self, 'critDmg', undefined, { excludeConversion: true });
  const pct = ctx.param('skill', 'cdPct') + (ctx.eidolon >= 6 ? 0.3 : 0);
  const critDmg = pct * own + ctx.param('skill', 'cdFlat');
  const def: BuffDef = { id: DREAMDIVER, name: 'Dreamdiver', kind: 'buff', duration: ctx.param('skill', 'turns') };
  return { def, critDmg };
}

function giveDreamdiver(ctx: KitContext, ally: UnitState, critDmg: number, duration?: number): BuffInstance {
  const { def } = dreamdiverBuff(ctx);
  const modifiers: StatModifier[] = [{ stat: 'critDmg', value: critDmg, conversion: true }];
  if (ctx.traces.a6) modifiers.push({ stat: 'resPen', value: 0.1 });
  ctx.api.removeBuff(ally, DREAMDIVER);
  return ctx.api.addBuff(ally, def, { source: ctx.self, modifiers, duration, data: { critDmg } });
}

/** Skill: the strongest other ally by ATK (or the one in data.skillTargetId, picked in the team planner); Basic ATK when she cannot pay. */
const sparklePolicy: RotationPolicy = {
  chooseAction(ctx) {
    const others = ctx.api.allies(ctx.self).filter((u) => u.id !== ctx.self.id && u.kind === 'character');
    const preferred = ctx.self.data.skillTargetId as string | undefined;
    const target =
      others.find((u) => u.id === preferred) ??
      others.reduce<UnitState | undefined>((b, u) => (!b || ctx.api.total(u, 'atk') > ctx.api.total(b, 'atk') ? u : b), undefined) ??
      ctx.self;
    if (ctx.api.sp > 0 || ctx.self.data[FREE_SKILL]) return { slot: 'skill', target };
    return { slot: 'basic', target: autoTargetEnemy(ctx) };
  },
  wantsUlt: () => true,
};

export const sparkle: CharacterKit = {
  id: 'sparkle',
  name: 'Sparkle',
  rarity: 5,
  signatureLightCone: 'earthly-escapade',
  path: 'harmony',
  element: 'quantum',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.0',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1306',
      'https://static.nanoka.cc/hsr/4.7/en/character/1306.json',
      'https://honkai-star-rail.fandom.com/wiki/Sparkle',
    ],
    notes: [
      'Uses her reworked kit (nanoka enhanced["1"]): the Ultimate recovers 6 Skill Points and records what overflows (up to 10), the Talent makes enemies take more DMG instead of raising allies\' DMG, the Skill lasts 2 turns, A4 gives a free Skill. Same text in 4.7 live and 4.7.55 beta. No EX Eidolon.',
      'Max Skill Points +2 (E4 +3) from the start of the fight.',
      'Every Skill Point any ally spends counts (Sparkle\'s own Skill too): 1 Figment stack per point.',
      'The Skill\'s CRIT DMG is a snapshot of her CRIT DMG at cast, leaving out other converted CRIT DMG (same rule as Bronya\'s Ultimate). Using it on herself gives no Action Advance.',
      'Confirmed by lee 2026-12-19: Figment lasts 2 of Sparkle\'s turns (it is on her); every new stack refreshes it.',
      'Confirmed by lee 2026-12-19: Cipher\'s extra +6% per Figment stack applies to hits from allies holding Cipher; the base 4% per stack applies to everyone\'s hits.',
      'Confirmed by lee 2026-12-19: Recorded Skill Points are given back at the end of every ally character\'s real turn (not extra turns), as many as fit.',
      'Confirmed by lee 2026-12-19: A2: 1 extra Energy per Skill Point spent by an ally holding her Skill buff.',
      'Confirmed by lee 2026-12-19: A4: "consumes 3 or more Skill Points in a single turn" is counted per ally from the start of that ally\'s turn; the free Skill is kept until she uses a Skill.',
      'Confirmed by lee 2026-12-19: E6: the Skill\'s buff spreads to teammates with Cipher (not Sparkle herself) with the same value; on the Ultimate the buff of one holder is copied with its remaining turns.',
      'Confirmed by lee 2026-12-19: Default policy: Skill on the ally with the highest ATK whenever she can pay (or it is free), else Basic ATK. Ultimate whenever it is ready.',
    ],
  },
  baseStats: { hp: 1397.088, atk: 523.908, def: 485.1, spd: 101 },
  ultResource: { key: 'energy', label: 'Energy', cost: 110, max: 110 },
  buffTarget: { uses: 'Skill', auto: 'highest ATK' },

  abilities: {
    basic: {
      name: 'Monodrama',
      text: "Deals Quantum DMG equal to 100% of Sparkle's ATK to one designated enemy.",
      tags: ['basic'],
      target: 'singleEnemy',
      energy: 20,
      toughness: { main: 10 },
      params: { dmg: basic(1.0) },
      run(a) {
        a.hit(a.target, a.param('basic', 'dmg'), { toughness: 10 });
        if (a.traces.a2) a.api.gainEnergy(a.self, 10);
      },
    },
    skill: {
      name: 'Dreamdiver',
      text:
        "Increases the CRIT DMG of one ally by 24% of Sparkle's CRIT DMG plus 45% for 2 turns, and advances that ally's action by 50% " +
        '(no Action Advance when she uses it on herself).',
      tags: [],
      target: 'singleAlly',
      energy: 30,
      // Paid in run(), so A4 can make it free.
      sp: 0,
      params: { cdPct: skill(0.24), cdFlat: ult(0.45), turns: flat(2), advance: flat(0.5) },
      canUse: (ctx) => ctx.api.sp > 0 || !!ctx.self.data[FREE_SKILL],
      run(a) {
        const { api, self } = a;
        if (self.data[FREE_SKILL]) self.data[FREE_SKILL] = false;
        else api.gainSP(-1, self);
        const target = a.target.side === self.side ? a.target : self;
        const { critDmg } = dreamdiverBuff(a);
        giveDreamdiver(a, target, critDmg);
        if (a.eidolon >= 6) {
          for (const u of api.allies(self)) if (u.id !== self.id && u.id !== target.id && u.kind === 'character' && hasCipher(u, self)) giveDreamdiver(a, u, critDmg);
        }
        if (target.id !== self.id) api.advanceAction(target, a.param('skill', 'advance'), self);
        if (a.eidolon >= 1) api.addBuff(self, { id: E1_SPD, name: 'Suspension of Disbelief', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: 0.15 }] }, { source: self });
      },
    },
    ult: {
      name: 'The Hero with a Thousand Faces',
      text:
        'Recovers 6 Skill Points. Points that overflow are recorded (up to 10) and given back at the end of an ally\'s turn while Skill Points are below the maximum. ' +
        'Then all allies get Cipher for 3 turns: each Figment stack makes enemies take 6% more DMG from allies with Cipher.',
      tags: [],
      target: 'allAllies',
      energy: 5,
      params: { sp: flat(6), cipherPerStack: ult(0.06), turns: flat(3), recordMax: flat(10) },
      run(a) {
        const { api, self } = a;
        const want = a.param('ult', 'sp') + (a.eidolon >= 4 ? 1 : 0);
        const before = api.sp;
        api.gainSP(want, self);
        const overflow = want - (api.sp - before);
        if (overflow > 0) self.data[RECORD] = Math.min(a.param('ult', 'recordMax'), Number(self.data[RECORD] ?? 0) + overflow);
        const cipher: BuffDef = {
          id: CIPHER,
          name: 'Cipher',
          kind: 'buff',
          duration: a.param('ult', 'turns'),
          modifiers: a.eidolon >= 1 ? [{ stat: 'atkPct', value: 0.4 }] : [],
        };
        for (const u of api.allies(self)) if (isTeamUnit(u)) api.addBuff(u, cipher, { source: self });
        // E6: one holder of her Skill buff spreads it to teammates with Cipher. A Departed Moze can be that holder, but
        // nothing new reaches him: no Cipher and no copy (lee 2026-12-22).
        if (a.eidolon >= 6) {
          const holder = api.allies(self, { includeDeparted: true }).find((u) => u.buffs.some((b) => b.def.id === DREAMDIVER && b.sourceId === self.id));
          const buff = holder?.buffs.find((b) => b.def.id === DREAMDIVER);
          if (holder && buff) {
            for (const u of api.allies(self)) {
              if (u.id === self.id || u.id === holder.id || u.kind !== 'character' || !hasCipher(u, self)) continue;
              giveDreamdiver(a, u, buff.data.critDmg ?? 0, buff.remaining);
            }
          }
        }
      },
    },
    talent: {
      name: 'Red Herring',
      text:
        'While Sparkle is on the battlefield, Max Skill Points +2. Whenever an ally spends 1 Skill Point, Sparkle gains 1 stack of Figment for 2 turns (up to 3): ' +
        'each stack makes all enemies take 4% more DMG.',
      tags: [],
      target: 'none',
      params: { turns: flat(2), vuln: skill(0.04), maxSp: flat(2), stacks: flat(3) },
    },
    technique: {
      name: 'Unreliable Narrator',
      text: 'Entering combat recovers 3 Skill Points for the team and regenerates 20 Energy for Sparkle.',
      tags: [],
      target: 'none',
      params: { sp: flat(3), energy: flat(20) },
    },
  },

  traces: {
    minor: { hpPct: 0.28, critDmg: 0.24, effectRes: 0.1 },
    a2: { name: 'Almanac', text: 'Basic ATK regenerates 10 more Energy. When an ally holding her Skill buff spends Skill Points, Sparkle regenerates 1 Energy.' },
    a4: { name: 'Artificial Flower', text: 'If an ally spends 3 or more Skill Points in a single turn, her next Skill costs no Skill Point.' },
    a6: { name: 'Nocturne', text: 'All allies ATK +45%. An ally holding her Skill buff has All-Type RES PEN +10%.' },
  },

  eidolons: {
    1: { name: 'Suspension of Disbelief', text: 'Allies with Cipher ATK +40%. At the start of battle and when she uses her Skill, Sparkle SPD +15% for 2 turns.' },
    2: { name: 'Purely Fictitious', text: 'Each Figment stack also lowers all enemies\' DEF by 10%.' },
    3: { name: 'Pipedream', text: 'Skill +2, Basic ATK +1.', levelBoosts: { skill: 2, basic: 1 } },
    4: { name: 'Life Is a Gamble', text: 'The Ultimate recovers 1 more Skill Point. The Talent raises Max Skill Points by 1 more.' },
    5: { name: 'Parallax Truth', text: 'Ultimate +2, Talent +2.', levelBoosts: { ult: 2, talent: 2 } },
    6: {
      name: 'Narrative Polysemy',
      text:
        "The Skill's CRIT DMG gains another 30% of Sparkle's CRIT DMG. Her Skill also applies to all teammates with Cipher; her Ultimate spreads one ally's Skill buff to teammates with Cipher.",
    },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const isTeam = (u: UnitState) => u.side === self.side;
    const isFoe = (u: UnitState) => u.side !== self.side;
    const figment = () => api.getBuff(self, FIGMENT)?.stacks ?? 0;

    // Talent: Max Skill Points +2 (E4 +1) while she is on the field.
    maxSpWhileOnField(ctx, () => ctx.param('talent', 'maxSp') + (ctx.eidolon >= 4 ? 1 : 0));

    // Figment: enemies take more DMG; more from allies with Cipher. E2: DEF -10% per stack.
    api.addAura(self, 'sparkle.figment', isFoe, [
      {
        stat: 'vulnerability',
        value: (q) => {
          const n = figment();
          if (n === 0) return 0;
          const cipher = q.hit && hasCipher(q.hit.attacker, self) ? ctx.param('ult', 'cipherPerStack') : 0;
          return n * (ctx.param('talent', 'vuln') + cipher);
        },
      },
      ...(ctx.eidolon >= 2 ? [{ stat: 'defReduction' as const, value: () => figment() * 0.1 }] : []),
    ]);

    if (ctx.traces.a6) api.addAura(self, 'sparkle.a6', isTeam, [{ stat: 'atkPct', value: 0.45 }]);

    ctx.on('battleStart', () => {
      if (ctx.techniqueUsed) {
        api.gainSP(ctx.param('technique', 'sp'), self);
        api.gainEnergy(self, ctx.param('technique', 'energy'));
      }
      if (ctx.eidolon >= 1) api.addBuff(self, { id: E1_SPD, name: 'Suspension of Disbelief', kind: 'buff', duration: 2, modifiers: [{ stat: 'spdPct', value: 0.15 }] }, { source: self });
    });

    // Skill Points spent by allies: Figment (Talent), A2 Energy, A4 counter.
    const spentThisTurn = new Map<string, number>();
    ctx.on('turnStart', ({ unit }) => {
      if (isTeam(unit)) spentThisTurn.set(unit.id, 0);
    });
    ctx.on('spChanged', ({ delta, by }) => {
      if (delta >= 0 || !by || !isCharacterAlly(self, by)) return;
      const n = -delta;
      api.addBuff(self, { id: FIGMENT, name: 'Figment', kind: 'buff', duration: ctx.param('talent', 'turns'), maxStacks: ctx.param('talent', 'stacks') }, { source: self, stacks: n });
      if (ctx.traces.a2 && by.buffs.some((b) => b.def.id === DREAMDIVER && b.sourceId === self.id)) api.gainEnergy(self, n);
      if (ctx.traces.a4) {
        const total = (spentThisTurn.get(by.id) ?? 0) + n;
        spentThisTurn.set(by.id, total);
        if (total >= 3) self.data[FREE_SKILL] = true;
      }
    });

    // Recorded Skill Points come back at the end of an ally character's turn.
    ctx.on('turnEnd', ({ unit }) => {
      if (!isCharacterAlly(self, unit)) return;
      const record = Number(self.data[RECORD] ?? 0);
      if (record <= 0 || api.sp >= api.maxSp) return;
      const give = Math.min(record, api.maxSp - api.sp);
      self.data[RECORD] = record - give;
      api.gainSP(give, self);
    });
  },

  policy: sparklePolicy,
};
