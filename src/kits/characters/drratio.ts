/**
 * Dr. Ratio — 5★ The Hunt, Imaginary. Archetype: debuff-scaling Follow-Up DPS. 1.6.
 *
 * Shows: a Follow-Up ATK whose FIXED chance grows with the number of debuffs on the target, a
 * permanent stacking buff fed by the same count (Summation), a mark that lets TEAMMATES' attacks
 * trigger his Follow-Up a limited number of times (Wiseman's Folly), and a DMG bonus that only
 * starts at 3 debuffs (Deduction).
 */
import { basic, flat, skill, ult } from '../../core/scaling';
import { cannotAct } from '../../core/types';
import type { BuffDef, CharacterKit, KitContext, UnitState } from '../../core/types';
import { attackedEnemies, countDebuffs } from '../helpers';
import { additionalDamage, applyDebuff, autoTargetEnemy, randomEnemy, rolls } from '../runtime';

const SUMMATION = 'drratio.summation';
const INFERENCE = 'drratio.inference';
const FOLLY = 'drratio.folly';
const FUA_LABEL = 'Dr. Ratio Cogito, Ergo Sum';

/** Summation: CRIT Rate +2.5% and CRIT DMG +5% per stack; max 6 (E1: 10). Permanent. */
function summationDef(ctx: KitContext): BuffDef {
  return {
    id: SUMMATION,
    name: 'Summation',
    kind: 'buff',
    dispellable: false,
    maxStacks: 6 + (ctx.eidolon >= 1 ? 4 : 0),
    modifiers: [{ stat: 'critRate', value: 0.025 }, { stat: 'critDmg', value: 0.05 }],
  };
}

function gainSummation(ctx: KitContext, n: number): void {
  if (!ctx.traces.a2 || n <= 0) return;
  ctx.api.addBuff(ctx.self, summationDef(ctx), { source: ctx.self, stacks: n });
}

/** The enemy holding Wiseman's Folly (only his latest Ultimate target). */
function follyHolder(ctx: KitContext): UnitState | undefined {
  return ctx.api.enemies(ctx.self).find((e) => e.buffs.some((b) => b.def.id === FOLLY && b.sourceId === ctx.self.id));
}

/** One Talent Follow-Up ATK on `wanted` (a random enemy if it died first). */
function talentFollowUp(ctx: KitContext, wanted: UnitState): void {
  const { api, self } = ctx;
  const target = wanted.alive ? wanted : randomEnemy(ctx);
  if (!target) return;
  api.dealDamage({
    source: self, target, label: FUA_LABEL, slot: 'talent', tags: ['followUp'],
    element: 'imaginary', scaling: 'atk', multiplier: ctx.param('talent', 'dmg'), toughness: 10,
    extraModifiers: ctx.eidolon >= 6 ? [{ stat: 'dmgBoost', value: 0.5 }] : undefined,
  });
  api.gainEnergy(self, 5 + (ctx.eidolon >= 4 ? 15 : 0));
  // E2: 20% ATK Additional DMG per debuff on the target, at most 4.
  if (ctx.eidolon >= 2 && target.alive) {
    const n = Math.min(4, countDebuffs(target));
    for (let i = 0; i < n && target.alive; i++) additionalDamage(ctx, target, 0.2, 'Dr. Ratio The Divine Is in the Details', { element: 'imaginary' });
  }
}

export const drratio: CharacterKit = {
  id: 'drratio',
  name: 'Dr. Ratio',
  rarity: 5,
  signatureLightCone: 'baptism-of-pure-thought',
  path: 'hunt',
  element: 'imaginary',
  meta: {
    gameVersion: '4.7',
    releasedIn: '1.6',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/1305',
      'https://static.nanoka.cc/hsr/4.7/en/character/1305.json',
      'https://honkai-star-rail.fandom.com/wiki/Dr._Ratio',
      'https://honkai-star-rail.fandom.com/wiki/Intellectual_Midwifery',
    ],
    notes: [
      'Confirmed by lee 2026-12-22: Two separate actions each queue their own Follow-Up, e.g. a teammate\'s Ultimate that cuts in before the first copy plays: they then play back to back and spend a second trigger. The cap of 1 is per action only.',
      'No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta). "Dr. Ratio (Zero-Sum Game)" on the wiki is a separate, later character, not this kit.',
      'The Follow-Up chance is a FIXED chance (Effect Hit Rate does not change it): 40% + 20% per debuff, so 3 debuffs = 100%.',
      'Wiseman\'s Folly is not a buff or a debuff (wiki: "Others"), so it does not count as a debuff.',
      'Toughness: Basic 10, Skill 20, Ultimate 30, Follow-Up 10. Single hits.',
      'Confirmed by lee 2026-12-17: Summation stays for the whole fight; each Skill ADDS one stack per debuff on the target (counted when he uses it, before the hit), up to 6.',
      'Confirmed by lee 2026-12-17: the Follow-Up chance counts the debuffs after the Skill hit, so his own A4 Effect RES debuff counts.',
      'Confirmed by lee 2026-12-19: Wiseman\'s Folly: any teammate attack that hits the Folly enemy (follow-ups and Blast/AoE included) triggers 1 Follow-Up on it; each attack counts once. These Follow-Ups also give E4 Energy.',
      'Confirmed by lee 2026-12-22: A joint attack (Aglaea + Garmentmaker) queues only 1: both halves end before the first copy can play, and a follow-up holds one place in the queue per action. Wiseman\'s Folly keeps the unused trigger. The same goes for a trigger lost while he is off the field (Phainon\'s Territory).',
      'Confirmed by lee 2026-12-22: if the Folly enemy is defeated while he is off the field, the Follow-Up waiting for him is cancelled (no attack, no Energy). Otherwise a target that is defeated first still sends it to a random enemy, as the Talent says.',
      'Confirmed by lee 2026-12-19: E2 Additional DMG counts the debuffs on the target right after the Follow-Up hit.',
      'Confirmed by lee 2026-12-19: Technique: 100% base chance SPD -15% for 2 turns on every enemy (rolled vs Effect RES).',
      'Confirmed by lee 2026-12-19: Default policy: Skill when there is a Skill Point (on the auto-battle target), else Basic ATK; Ultimate as soon as it is ready.',
    ],
  },
  baseStats: { hp: 1047.816, atk: 776.16, def: 460.845, spd: 103 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },

  abilities: {
    basic: {
      name: 'Mind is Might',
      text: 'Deals Imaginary DMG equal to 100% of Dr. Ratio\'s ATK to one enemy.',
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
      name: 'Intellectual Midwifery',
      text: 'Deals Imaginary DMG equal to 150% of Dr. Ratio\'s ATK to one enemy. Then the Talent may launch a Follow-Up ATK.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 20 },
      params: { dmg: skill(1.5) },
      run(a) {
        const { api, self, target } = a;
        gainSummation(a, countDebuffs(target));
        a.hit(target, a.param('skill', 'dmg'), { toughness: 20 });
        if (a.traces.a4 && target.alive) {
          applyDebuff(a, target, { id: INFERENCE, name: 'Inference', kind: 'debuff', duration: 2, modifiers: [{ stat: 'effectRes', value: -0.1 }] }, 1);
        }
        // Talent: fixed chance 40% + 20% per debuff on the target.
        const chance = a.param('talent', 'chance') + a.param('talent', 'perDebuff') * (target.alive ? countDebuffs(target) : 0);
        if (rolls(a, chance)) api.queueFollowUp(self, { label: FUA_LABEL, tags: ['followUp'], run: () => talentFollowUp(a, target) });
      },
    },
    ult: {
      name: 'Syllogistic Paradox',
      text:
        'Deals Imaginary DMG equal to 240% of Dr. Ratio\'s ATK to one enemy and puts Wiseman\'s Folly on it. When his teammates attack the Folly enemy, ' +
        'he launches 1 Talent Follow-Up ATK on it, up to 2 times. Only his latest Ultimate target has Folly.',
      tags: ['ult'],
      target: 'singleEnemy',
      energy: 5,
      toughness: { main: 30 },
      params: { dmg: ult(2.4), triggers: flat(2) },
      run(a) {
        const { api, self, target } = a;
        a.hit(target, a.param('ult', 'dmg'), { toughness: 30 });
        for (const e of api.enemies(self)) if (api.getBuff(e, FOLLY)?.sourceId === self.id) api.removeBuff(e, FOLLY);
        if (!target.alive) return;
        const left = a.param('ult', 'triggers') + (a.eidolon >= 6 ? 1 : 0);
        api.addBuff(target, { id: FOLLY, name: "Wiseman's Folly", kind: 'neutral', dispellable: false }, { source: self, data: { left } });
      },
    },
    talent: {
      name: 'Cogito, Ergo Sum',
      text:
        'After his Skill, a 40% fixed chance (+20% per debuff on the target) to launch a Follow-Up ATK on it for 270% of his ATK as Imaginary DMG. ' +
        'If the target is defeated first, it goes to a random enemy.',
      tags: ['followUp'],
      target: 'singleEnemy',
      params: { dmg: skill(2.7), chance: flat(0.4), perDebuff: flat(0.2) },
    },
    technique: {
      name: 'Mold of Idolatry',
      text: 'At the start of the fight, 100% base chance to lower every enemy\'s SPD by 15% for 2 turns.',
      tags: [],
      target: 'none',
      params: { chance: flat(1), spd: flat(0.15), turns: flat(2) },
    },
  },

  traces: {
    minor: { atkPct: 0.28, critRate: 0.12, defPct: 0.125 },
    a2: { name: 'Summation', text: 'When he uses his Skill, he gains 1 stack per debuff on the target (max 6): CRIT Rate +2.5% and CRIT DMG +5% per stack.' },
    a4: { name: 'Inference', text: 'His Skill has a 100% base chance to lower the target\'s Effect RES by 10% for 2 turns.' },
    a6: { name: 'Deduction', text: 'Against a target with 3 or more debuffs, his DMG +10% per debuff, up to 50%.' },
  },

  eidolons: {
    1: { name: 'Pride Comes Before a Fall', text: 'Summation can stack 4 more times, and he starts the fight with 4 stacks (needs Summation).' },
    2: { name: 'The Divine Is in the Details', text: 'When his Talent Follow-Up hits, it deals 20% ATK Imaginary Additional DMG per debuff on the target, up to 4 times.' },
    3: { name: 'Know Thyself', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    4: { name: 'Ignorance Is Blight', text: 'When the Talent triggers, he regenerates 15 more Energy.' },
    5: { name: 'Sic Itur Ad Astra', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    6: { name: 'Vincit Omnia Veritas', text: 'Wiseman\'s Folly can trigger 1 more time. The Talent Follow-Up deals 50% more DMG.' },
  },

  setup(ctx) {
    const { api, self } = ctx;

    if (ctx.traces.a6) {
      api.addAura(self, 'drratio.a6', (u) => u.id === self.id, [
        {
          stat: 'dmgBoost',
          value: (q) => {
            const n = q.hit ? countDebuffs(q.hit.target) : 0;
            return n >= 3 ? Math.min(0.5, 0.1 * n) : 0;
          },
        },
      ]);
    }

    // Enemies that were defeated while he was off the field (Phainon's Territory).
    const diedWhileAway = new WeakSet<UnitState>();
    ctx.on('unitDefeated', ({ unit }) => {
      if (cannotAct(self)) diedWhileAway.add(unit);
    });

    // Wiseman's Folly: a teammate's attack on the Folly enemy -> 1 Follow-Up on it.
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.id === self.id || unit.side !== self.side || !self.alive) return;
      const holder = follyHolder(ctx);
      if (!holder || !attackedEnemies(unit, hits).some((e) => e.id === holder.id)) return;
      const queued = api.queueFollowUp(self, {
        label: FUA_LABEL, tags: ['followUp'],
        // Defeated during a Territory: the waiting Follow-Up is dropped, not sent to another enemy (lee 2026-12-22).
        cancelled: () => diedWhileAway.has(holder),
        run: () => talentFollowUp(ctx, holder),
      }, { oncePerAction: true });
      if (!queued) return;
      const b = api.getBuff(holder, FOLLY)!;
      b.data.left = (b.data.left ?? 0) - 1;
      if (b.data.left <= 0) api.removeBuff(holder, FOLLY);
    });

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 1) gainSummation(ctx, 4);
      if (!ctx.techniqueUsed) return;
      for (const e of api.enemies(self)) {
        applyDebuff(ctx, e, { id: 'drratio.technique', name: 'Mold of Idolatry', kind: 'debuff', duration: ctx.param('technique', 'turns'), modifiers: [{ stat: 'spdPct', value: -ctx.param('technique', 'spd') }] }, ctx.param('technique', 'chance'));
      }
    });
  },

  policy: {
    chooseAction(ctx) {
      const target = autoTargetEnemy(ctx);
      return ctx.api.sp > 0 ? { slot: 'skill', target } : { slot: 'basic', target };
    },
    wantsUlt: (ctx) => autoTargetEnemy(ctx) ?? false,
  },
};
