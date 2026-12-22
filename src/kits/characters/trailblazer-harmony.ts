/**
 * Trailblazer (Harmony) — 5★ Harmony, Imaginary. The male Trailblazer's third Path (2.2).
 *
 * Shows: Super Break. While Backup Dancer is up, every ally attack on a Weakness Broken enemy turns
 * the Toughness it would have removed into Super Break DMG. The wiki says this is ONE instance per
 * attack (per enemy), so the Toughness is collected hit by hit in `afterHit` and dealt in
 * `afterAttack`. Also: a bounce Skill (first hit on the target, the rest on random enemies), a team
 * Break Effect aura that reads a state on the Trailblazer live (like Ruan Mei's Zone), Energy on any
 * Weakness Break, and an extra delay on Broken enemies (A6).
 *
 * The Trailblazer's Eidolons come free with the story, so the UI starts this kit at E6
 * (`defaultEidolon: 6`) even though it is a 5★.
 */
import { basic, flat, skill } from '../../core/scaling';
import type { BuffDef, CharacterKit, DamageResult, KitContext, UnitState } from '../../core/types';
import { superBreakToughness } from '../helpers';
import { autoTargetEnemy, randomEnemy } from '../runtime';

const NAME = 'Trailblazer (Harmony)';
const DANCER = 'tb-harmony.backupDancer';
const E2 = 'tb-harmony.e2';
const TECHNIQUE = 'tb-harmony.technique';
/** self.data key: E1's Skill Point was already given this battle. */
const E1_DONE = 'tbhE1Done';

/** A2 "Dance With the One": Super Break DMG bonus by the number of enemies on the field (1, 2, 3, 4, 5+). */
const A2_BONUS = [0.6, 0.5, 0.4, 0.3, 0.2];

/** Super Break multiplier for Backup Dancer: 100%, plus A2 by enemy count. */
export function backupDancerMultiplier(ctx: KitContext): number {
  if (!ctx.traces.a2) return 1;
  const n = Math.max(1, ctx.api.enemies(ctx.self).length);
  return 1 + A2_BONUS[Math.min(n, 5) - 1]!;
}

export const trailblazerHarmony: CharacterKit = {
  id: 'trailblazer-harmony',
  name: NAME,
  rarity: 5,
  defaultEidolon: 6,
  path: 'harmony',
  element: 'imaginary',
  meta: {
    gameVersion: '4.7',
    releasedIn: '2.2',
    status: 'live',
    sources: [
      'https://hsr.nanoka.cc/character/8005',
      'https://static.nanoka.cc/hsr/4.7/en/character/8005.json',
      'https://honkai-star-rail.fandom.com/wiki/Trailblazer/Harmony',
    ],
    notes: [
      'Male Trailblazer (nanoka id 8005; the female one, 8006, has the same kit). No rework and no EX Eidolon (nanoka 4.7 live = 4.7.55 beta).',
      'Starts at E6 when picked: the Trailblazer\'s Eidolons come from the story, not from pulls.',
      'Toughness (wiki): Basic 10; Skill 10 on the first hit and 5 on each bounce (A4 doubles the first hit to 20). Ultimate and Talent none.',
      'Energy (wiki): Basic 20, Skill 30 (42 at E6: the 2 extra bounces give 6 each), Ultimate 5. Max Energy 140.',
      'Super Break (wiki): one instance per attack, made from the attack\'s total Toughness Reduction on that enemy, and it goes off after the attack\'s other effects. The attacking ally\'s Break Effect is used and the damage is theirs.',
      'Backup Dancer lasts 3 turns and counts down at the start of the Trailblazer\'s turns.',
      'The game only allows one Trailblazer per team; the sim does not stop you from picking two.',
      'Confirmed by lee 2026-12-18: the A6 delay is an extra fixed 30% that does not scale with Break Effect.',
      'Confirmed by lee 2026-12-19: Hits that land on an enemy after an earlier hit of the same attack Broke it count toward that attack\'s Super Break; the hit that Breaks it does not.',
      'Confirmed by lee 2026-12-20: Backup Dancer Super Break uses the attacking ally\'s element (all Super Break does), and Break DMG hits that reduce Toughness (Rappa\'s Talent) convert too. A hit that empties Fugue\'s Cloudflame Luster converts (the enemy was already Broken).',
      'Confirmed by lee 2026-12-19: A2\'s enemy count is the enemies alive when the Super Break is dealt.',
      'Confirmed by lee 2026-12-19: Talent Energy (10 per Weakness Break, by anyone) is boosted by Energy Regeneration Rate.',
      'Confirmed by lee 2026-12-19: E4 copies 15% of her live Break Effect (Backup Dancer and Technique bonuses included) to every teammate.',
      'Confirmed by lee 2026-12-19: Default policy: Skill when there is a Skill Point, else Basic ATK. Ultimate when it is ready and Backup Dancer is down or has 1 turn left.',
    ],
  },
  baseStats: { hp: 1086.624, atk: 446.292, def: 679.14, spd: 105 },
  ultResource: { key: 'energy', label: 'Energy', cost: 140, max: 140 },

  abilities: {
    basic: {
      name: 'Swing Dance Etiquette',
      text: 'Deals Imaginary DMG equal to 100% of the Trailblazer\'s ATK to one designated enemy target.',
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
      name: 'Halftime to Make It Rain',
      text:
        'Deals Imaginary DMG equal to 50% of the Trailblazer\'s ATK to one designated enemy target and additionally deals DMG for 4 times, ' +
        'with each time dealing Imaginary DMG equal to 50% of the Trailblazer\'s ATK to a random enemy.',
      tags: ['skill'],
      target: 'singleEnemy',
      energy: 30,
      toughness: { main: 10 },
      params: { dmg: skill(0.5), bounces: flat(4) },
      run(a) {
        const dmg = a.param('skill', 'dmg');
        a.hit(a.target, dmg, { toughness: a.traces.a4 ? 20 : 10 });
        const bounces = a.param('skill', 'bounces') + (a.eidolon >= 6 ? 2 : 0);
        for (let i = 0; i < bounces; i++) {
          const t = randomEnemy(a);
          if (t) a.hit(t, dmg, { toughness: 5 });
        }
        if (a.eidolon >= 6) a.api.gainEnergy(a.self, 12);
        if (a.eidolon >= 1 && !a.self.data[E1_DONE]) {
          a.self.data[E1_DONE] = 1;
          a.api.gainSP(1, a.self);
        }
      },
    },
    ult: {
      name: 'All-Out Footlight Parade',
      text:
        'Grants all allies the Backup Dancer effect, lasting for 3 turn(s). This duration decreases by 1 at the start of Trailblazer\'s every turn. ' +
        'Allies with the Backup Dancer effect have their Break Effect increased by 30%. And when they attack enemy targets that are in the Weakness Broken state, ' +
        'the Toughness Reduction of the attack will be converted into 1 instance of Super Break DMG.',
      tags: [],
      target: 'self',
      energy: 5,
      params: { turns: flat(3), be: skill(0.3) },
      run(a) {
        a.api.addBuff(a.self, { id: DANCER, name: 'Backup Dancer', kind: 'buff', duration: a.param('ult', 'turns'), tick: 'holderTurnStart', dispellable: false }, { source: a.self });
      },
    },
    talent: {
      name: 'Full-on Aerial Dance',
      text: 'The Trailblazer immediately regenerates 10 Energy when an enemy target\'s Weakness is Broken.',
      tags: [],
      target: 'self',
      params: { energy: skill(10) },
    },
    technique: {
      name: 'Now! I\'m the Band!',
      text: 'After the Technique is used, at the start of the next battle, all allies\' Break Effect increases by 30%, lasting for 2 turn(s).',
      tags: [],
      target: 'allAllies',
      params: { be: flat(0.3), turns: flat(2) },
    },
  },

  traces: {
    minor: { breakEffect: 0.373, imaginaryDmgBoost: 0.144, effectRes: 0.1 },
    a2: {
      name: 'Dance With the One',
      text: 'When the number of enemy targets on the field is (≥5)/4/3/2/1, the Super Break DMG triggered by the Backup Dancer effect increases by 20%/30%/40%/50%/60%.',
    },
    a4: { name: 'Shuffle Along', text: 'When using Skill, additionally increases the Toughness Reduction of the first instance of DMG by 100%.' },
    a6: { name: 'Hat of the Theater', text: 'After ally targets break weakness, additionally delays the action of the enemy target by 30%.' },
  },

  eidolons: {
    1: { name: 'Best Seat in the House', text: 'After using Skill for the first time, immediately recovers 1 Skill Point(s).' },
    2: { name: 'Jailbreaking Rainbowwalk', text: 'When the battle starts, the Trailblazer\'s Energy Regeneration Rate increases by 25%, lasting for 3 turn(s).' },
    3: { name: 'Sanatorium for Rest Notes', text: 'Skill +2, Talent +2.', levelBoosts: { skill: 2, talent: 2 } },
    4: {
      name: 'Dove in Tophat',
      text: 'While the Trailblazer is on the field, increases the Break Effect of all teammates (excluding the Trailblazer), by an amount equal to 15% of the Trailblazer\'s Break Effect.',
    },
    5: { name: 'Poem Favors Rhythms of Old', text: 'Ultimate +2, Basic ATK +1.', levelBoosts: { ult: 2, basic: 1 } },
    6: { name: 'Tomorrow, Rest in Spotlight', text: 'The number of additional DMG applications by the Skill increases by 2.' },
  },

  setup(ctx) {
    const { api, self } = ctx;
    const team = (u: UnitState) => u.side === self.side;
    const dancing = () => self.alive && !!api.getBuff(self, DANCER);

    // Backup Dancer: team Break Effect while it is up (read live, like Ruan Mei's Zone).
    api.addAura(self, 'tb-harmony.backupDancer', team, [{ stat: 'breakEffect', value: () => (dancing() ? ctx.param('ult', 'be') : 0) }]);

    // E4: teammates get 15% of her Break Effect.
    if (ctx.eidolon >= 4) {
      api.addAura(self, 'tb-harmony.e4', (u) => team(u) && u.id !== self.id, [
        { stat: 'breakEffect', value: () => 0.15 * api.getStat(self, 'breakEffect'), conversion: true },
      ]);
    }

    // Super Break: mark hits that landed on an enemy that was ALREADY Broken (the engine reports the
    // Toughness such a hit would have removed), then add them up per enemy when the attack ends.
    const onBroken = new WeakSet<DamageResult>();
    ctx.on('afterHit', ({ result }) => {
      const { source, target, tags, reduceToughness } = result.request;
      if (!dancing() || source.side !== self.side || target.side === self.side) return;
      // Break DMG that reduces Toughness (Rappa's Talent) converts too (lee 2026-12-20).
      if (tags.some((t) => t === 'dot' || t === 'superBreak' || (t === 'break' && !reduceToughness))) return;
      if (superBreakToughness(api, result) <= 0) return;
      onBroken.add(result);
    });
    ctx.on('afterAttack', ({ unit, hits }) => {
      if (unit.side !== self.side) return;
      const totals = new Map<UnitState, { source: UnitState; toughness: number }>();
      for (const h of hits) {
        if (!onBroken.has(h)) continue;
        const t = h.request.target;
        const cur = totals.get(t) ?? { source: h.request.source, toughness: 0 };
        cur.toughness += h.toughnessDealt;
        totals.set(t, cur);
      }
      for (const [target, { source, toughness }] of totals) {
        if (!target.alive) continue;
        api.dealDamage({
          // Super Break uses the ATTACKER's element (lee 2026-12-20).
          source, target, label: `${NAME} Backup Dancer Super Break`, tags: ['superBreak'], element: source.element ?? 'imaginary',
          scaling: 'atk', multiplier: backupDancerMultiplier(ctx), toughness,
        });
      }
    });

    // Talent: Energy on every Weakness Break. A6: extra 30% delay when an ally Breaks an enemy.
    ctx.on('weaknessBreak', ({ target, breaker }) => {
      if (target.side === self.side) return;
      if (self.alive) api.gainEnergy(self, ctx.param('talent', 'energy'));
      if (ctx.traces.a6 && breaker.side === self.side && target.alive) api.delayAction(target, 0.3, self);
    });

    ctx.on('battleStart', () => {
      if (ctx.eidolon >= 2) {
        api.addBuff(self, { id: E2, name: 'Jailbreaking Rainbowwalk', kind: 'buff', duration: 3, modifiers: [{ stat: 'energyRegen', value: 0.25 }] }, { source: self });
      }
      if (ctx.techniqueUsed) {
        const def: BuffDef = {
          id: TECHNIQUE, name: 'Now! I\'m the Band!', kind: 'buff', duration: ctx.param('technique', 'turns'),
          modifiers: [{ stat: 'breakEffect', value: ctx.param('technique', 'be') }],
        };
        for (const u of api.allies(self)) api.addBuff(u, def, { source: self });
      }
    });
  },

  policy: {
    chooseAction(ctx) {
      return ctx.api.sp > 0 ? { slot: 'skill', target: autoTargetEnemy(ctx) } : { slot: 'basic', target: autoTargetEnemy(ctx) };
    },
    wantsUlt: (ctx) => (ctx.api.getBuff(ctx.self, DANCER)?.remaining ?? 0) <= 1,
  },
};
