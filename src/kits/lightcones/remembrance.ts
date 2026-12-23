/**
 * Remembrance light cones (3.0, the Path of memosprites). Layout explained at the top of hunt.ts.
 *
 * "The wearer and their memosprite" effects: a memosprite takes the wearer's STATS (static sheet: light cone
 * stats, relic main/sub stats) but not the wearer's buffs, so each buff below is put on the memosprite too
 * (helpers buffWithMemosprite / an aura that follows whichever memosprite is on the field).
 */
import type { LightConeDef, UnitState } from '../../core/types';
import { attackedEnemies, buffWithMemosprite, isMemospriteOf, isTeamUnit, memospriteAttacked } from '../helpers';
import { BASIC_SLOTS, SKILL_SLOTS, buffSelf, lcMeta } from './common';

// ───────────── 3 stars ─────────────

export const shadowburn: LightConeDef = {
  id: 'shadowburn',
  name: 'Shadowburn',
  rarity: 3,
  path: 'remembrance',
  meta: lcMeta(20021, '3.0', [], [
    'Confirmed by lee 2026-12-20: the Energy is boosted by Energy Regeneration Rate; "for the first time" = once per battle.',
  ]),
  baseStats: { hp: 846.72, atk: 317.52, def: 264.6 },
  passive: {
    name: 'Beautify',
    text: 'When the wearer summons memosprite for the first time, recovers 1 Skill Point(s) and regenerates 12 Energy for this unit.',
    params: { sp: [1, 1, 1, 1, 1], energy: [12, 14, 16, 18, 20] },
    setup(ctx) {
      const { api, self } = ctx;
      let done = false;
      ctx.on('memospriteSummoned', ({ owner }) => {
        if (done || owner.id !== self.id) return;
        done = true;
        api.gainSP(ctx.lc('sp'), self);
        api.gainEnergy(self, ctx.lc('energy'));
      });
    },
  },
};

export const reminiscence: LightConeDef = {
  id: 'reminiscence',
  name: 'Reminiscence',
  rarity: 3,
  path: 'remembrance',
  meta: lcMeta(20022, '3.0', [], [
    'Confirmed by lee 2026-12-20: Commemoration does not count down by turns; it is removed from the wearer and the memosprite when the memosprite disappears. Only real memosprite turn starts add a stack (not extra turns).',
  ]),
  baseStats: { hp: 635.04, atk: 423.36, def: 264.6 },
  passive: {
    name: 'Going to Sleep',
    text:
      'When memosprite\'s turn starts, the wearer and memosprite each gain 1 stack of "Commemoration." Each stack increases DMG dealt by 8%, stacking up to 4 time(s). ' +
      'When memosprite disappears, removes "Commemoration" from the wearer and memosprite.',
    params: { dmg: [0.08, 0.09, 0.1, 0.11, 0.12], stacks: [4, 4, 4, 4, 4] },
    setup(ctx) {
      const { api, self } = ctx;
      const ID = `lc.reminiscence.${self.id}`;
      ctx.on('turnStart', ({ unit }) => {
        if (!isMemospriteOf(unit, self)) return;
        buffWithMemosprite(api, self, { id: ID, name: 'Commemoration', kind: 'buff', maxStacks: ctx.lc('stacks'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] }, 1);
      });
      ctx.on('memospriteRemoved', ({ owner }) => {
        if (owner.id === self.id) api.removeBuff(self, ID);
      });
    },
  },
};

// ───────────── 4 stars ─────────────

export const victoryInABlink: LightConeDef = {
  id: 'victory-in-a-blink',
  name: 'Victory In a Blink',
  rarity: 4,
  path: 'remembrance',
  meta: lcMeta(21050, '3.0', [], [
    'Confirmed by lee 2026-12-20: "an ability on an ally target" = a memosprite action on one ally or all allies (Mem\'s "Lemme! Help You!"; Garmentmaker never triggers it). The DMG buff goes on every ally incl. memosprites and counts down on each holder\'s own turns; a new trigger refreshes it.',
  ]),
  baseStats: { hp: 846.72, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Final Hit',
    text: "Increases the wearer's CRIT DMG by 12%. When the wearer's memosprite uses an ability on an ally target, increases the DMG dealt by all ally targets by 8%, lasting for 3 turn(s).",
    params: { cd: [0.12, 0.15, 0.18, 0.21, 0.24], dmg: [0.08, 0.1, 0.12, 0.14, 0.16], turns: [3, 3, 3, 3, 3] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAction', ({ unit, targetType }) => {
        if (!isMemospriteOf(unit, self) || (targetType !== 'singleAlly' && targetType !== 'allAllies')) return;
        for (const ally of api.allies(self)) {
          api.addBuff(ally, { id: 'lc.victoryInABlink', name: 'Final Hit', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] }, { source: self });
        }
      });
    },
  },
};

export const geniusesGreetings: LightConeDef = {
  id: 'geniuses-greetings',
  name: "Geniuses' Greetings",
  rarity: 4,
  path: 'remembrance',
  meta: lcMeta(21051, '3.0', [], [
    'Confirmed by lee 2026-12-20: given after the Ultimate ends (so a memosprite summoned by that Ultimate gets it too); a memosprite summoned later does not. Each copy counts down on its holder\'s own turns.',
  ]),
  baseStats: { hp: 952.56, atk: 476.28, def: 330.75 },
  passive: {
    name: 'Congratulations',
    text: "Increases the wearer's ATK by 16%. After the wearer uses Ultimate, increases the Basic ATK DMG dealt by the wearer and their memosprite by 20%, lasting for 3 turn(s).",
    params: { atk: [0.16, 0.2, 0.24, 0.28, 0.32], dmg: [0.2, 0.25, 0.3, 0.35, 0.4], turns: [3, 3, 3, 3, 3] },
    stats: (lc) => [{ stat: 'atkPct', value: lc('atk') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id || slot !== 'ult') return;
        buffWithMemosprite(api, self, {
          id: 'lc.geniusesGreetings',
          name: 'Congratulations',
          kind: 'buff',
          duration: ctx.lc('turns'),
          modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg'), when: { tags: ['basic'] } }],
        });
      });
    },
  },
};

export const sweatNowCryLess: LightConeDef = {
  id: 'sweat-now-cry-less',
  name: 'Sweat Now, Cry Less',
  rarity: 4,
  path: 'remembrance',
  meta: lcMeta(21052, '3.0'),
  baseStats: { hp: 1058.4, atk: 529.2, def: 198.45 },
  passive: {
    name: 'Come Train!',
    text: "Increases the wearer's CRIT Rate by 12%. When the wearer's memosprite is on the field, increases the DMG dealt by the wearer and their memosprite by 24%.",
    params: { cr: [0.12, 0.14, 0.16, 0.18, 0.2], dmg: [0.24, 0.27, 0.3, 0.33, 0.36] },
    stats: (lc) => [{ stat: 'critRate', value: lc('cr') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('battleStart', () => {
        api.addAura(self, 'lc.sweatNowCryLess', (u) => (u.id === self.id || isMemospriteOf(u, self)) && api.memospriteOf(self) !== undefined, [
          { stat: 'dmgBoost', value: ctx.lc('dmg') },
        ]);
      });
    },
  },
};

// ───────────── 5 stars ─────────────

export const timeWovenIntoGold: LightConeDef = {
  id: 'time-woven-into-gold',
  name: 'Time Woven Into Gold',
  rarity: 5,
  path: 'remembrance',
  meta: lcMeta(23036, '3.0', [], [
    '"Base SPD +12" adds to the base before SPD% (stat spdBase): SPD = (base + 12) x (1 + SPD%) + flat SPD. The memosprite does not take it (its SPD is its own).',
    'Confirmed by lee 2026-12-20: 1 Brocade for the wearer\'s attack + 1 for the memosprite\'s, so a Joint ATK (Aglaea\'s Enhanced Basic ATK) gives 2. The Trailblazer\'s Ultimate, where only Mem attacks, gives 1.',
    'Confirmed by lee 2026-12-20: Brocade never expires and is kept when the memosprite leaves; a new memosprite gets the CRIT DMG of the current stacks at once.',
    'The max-stack bonus is +9% Basic ATK DMG per stack (= +54% at 6 stacks, S1) for the wearer AND their memosprite (Garmentmaker\'s half of the joint Basic ATK is Basic ATK DMG).',
  ]),
  baseStats: { hp: 1058.4, atk: 635.04, def: 396.9 },
  passive: {
    name: 'Establishment',
    text:
      'Increases the wearer\'s base SPD by 12. After the wearer and the wearer\'s memosprite attacks, the wearer gains 1 stack of "Brocade." Each stack of "Brocade" increases the ' +
      "wearer's and their memosprite's CRIT DMG by 9%, stacking up to 6 time(s). When reaching maximum stacks, each \"Brocade\" stack additionally increases Basic ATK DMG dealt by 9%.",
    params: { spd: [12, 14, 16, 18, 20], stacks: [6, 6, 6, 6, 6], basic: [0.09, 0.105, 0.12, 0.135, 0.15], cd: [0.09, 0.105, 0.12, 0.135, 0.15] },
    stats: (lc) => [{ stat: 'spdBase', value: lc('spd') }],
    setup(ctx) {
      const { api, self } = ctx;
      const ID = `lc.brocade.${self.id}`;
      const max = ctx.lc('stacks');
      const stacks = () => api.getBuff(self, ID)?.stacks ?? 0;
      ctx.on('battleStart', () => {
        // The memosprite's share follows the wearer's stack count (aura on whichever memosprite is out).
        api.addAura(self, `${ID}.memo`, (u) => isMemospriteOf(u, self), [
          { stat: 'critDmg', value: () => ctx.lc('cd') * stacks() },
          { stat: 'dmgBoost', value: () => (stacks() >= max ? ctx.lc('basic') * max : 0), when: { tags: ['basic'] } },
        ]);
      });
      ctx.on('afterAttack', (info) => {
        // The wearer attacked (its own hits, or an attack with no hits at all) and/or the memosprite did: 1 each.
        const wearer = info.unit.id === self.id && (info.hits.length === 0 || info.hits.some((h) => h.request.source.id === self.id));
        const n = (wearer ? 1 : 0) + (memospriteAttacked(self, info) ? 1 : 0);
        if (n === 0) return;
        api.addBuff(self, { id: ID, name: 'Brocade', kind: 'buff', dispellable: false, maxStacks: max, modifiers: [{ stat: 'critDmg', value: ctx.lc('cd') }] }, { source: self, stacks: n });
        if (stacks() >= max && !api.getBuff(self, `${ID}.max`)) {
          api.addBuff(
            self,
            { id: `${ID}.max`, name: 'Brocade (max stacks)', kind: 'buff', dispellable: false, modifiers: [{ stat: 'dmgBoost', value: ctx.lc('basic') * max, when: { tags: ['basic'] } }] },
            { source: self },
          );
        }
      });
    },
  },
};

// ───────────── Version 3.1 ─────────────

export const memorysCurtainNeverFalls: LightConeDef = {
  id: 'memorys-curtain-never-falls',
  name: "Memory's Curtain Never Falls",
  rarity: 5,
  path: 'remembrance',
  meta: lcMeta(24005, '3.1', [], [
    'Herta Store light cone (nanoka id 24005, like the other 24xxx 5-star cones).',
    'Confirmed by lee 2026-12-20: "After the wearer uses Skill": the wearer\'s own Skill (Enhanced Skills too), not the memosprite\'s Memosprite Skill.',
    'Confirmed by lee 2026-12-20: "All allies" = every ally unit, memosprites included (lee\'s 3.0 rule for team buffs). The buff counts down on each holder\'s own turns (3 turns) and a new Skill refreshes it.',
    'lee 2026-12-20: two wearers do NOT stack here (one shared buff, refreshed by either wearer); lee: harmless, a Herta Store cone means one copy per account.',
  ]),
  baseStats: { hp: 1058.4, atk: 529.2, def: 396.9 },
  passive: {
    name: 'Reception',
    text: "Increases the wearer's SPD by 6%. After the wearer uses Skill, increases the DMG dealt by all allies by 8%, lasting for 3 turn(s).",
    params: { spd: [0.06, 0.075, 0.09, 0.105, 0.12], dmg: [0.08, 0.1, 0.12, 0.14, 0.16], turns: [3, 3, 3, 3, 3] },
    stats: (lc) => [{ stat: 'spdPct', value: lc('spd') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id !== self.id || (slot !== 'skill' && slot !== 'enhancedSkill')) return;
        for (const u of api.allies(self)) {
          if (u.kind !== 'character' && u.kind !== 'memosprite') continue;
          api.addBuff(u, { id: 'lc.memorysCurtain', name: 'Reception', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'dmgBoost', value: ctx.lc('dmg') }] }, { source: self });
        }
      });
    },
  },
};

export const makeFarewellsMoreBeautiful: LightConeDef = {
  id: 'make-farewells-more-beautiful',
  name: 'Make Farewells More Beautiful',
  rarity: 5,
  path: 'remembrance',
  meta: lcMeta(23040, '3.2', [], [
    'Confirmed by lee 2026-12-21: "During their own turn" = while the wearer or their memosprite is taking a turn (real or extra), and the HP loss is the wearer\'s or the memosprite\'s: Castorice\'s Skills and Netherwing\'s Breath both count.',
    'Confirmed by lee 2026-12-21: Death Flower is one buff on the wearer (2 turns, counting down on the wearer\'s turns, refreshed by each new HP loss); the memosprite on the field uses it too.',
    'Confirmed by lee 2026-12-21: The 12% advance comes when the memosprite leaves for any reason; it can happen once, and using the Ultimate makes it available again.',
  ]),
  baseStats: { hp: 1270.08, atk: 529.2, def: 396.9 },
  passive: {
    name: 'Engrave',
    text:
      'Increases the wearer\'s Max HP by 30%. When the wearer or their memosprite loses HP during their own turn, the wearer gains "Death Flower": the wearer and their memosprite ignore 30% ' +
      "of the target's DEF for 2 turn(s). When the wearer's memosprite disappears, advances the wearer's action by 12%; once, reset each time the wearer uses their Ultimate.",
    params: { hp: [0.3, 0.375, 0.45, 0.525, 0.6], def: [0.3, 0.35, 0.4, 0.45, 0.5], turns: [2, 2, 2, 2, 2], advance: [0.12, 0.15, 0.18, 0.21, 0.24] },
    stats: (lc) => [{ stat: 'hpPct', value: lc('hp') }],
    setup(ctx) {
      const { api, self } = ctx;
      const ID = `lc.makeFarewells.${self.id}`;
      const mine = (u: UnitState) => u.id === self.id || isMemospriteOf(u, self);
      let turnOf: string | undefined;
      ctx.on('turnStart', ({ unit }) => (turnOf = unit.id));
      ctx.on('extraTurnStart', ({ unit }) => (turnOf = unit.id));
      ctx.on('turnEnd', () => (turnOf = undefined));
      ctx.on('extraTurnEnd', () => (turnOf = undefined));
      ctx.on('hpReduced', ({ unit, amount }) => {
        if (amount <= 0 || !mine(unit) || !turnOf) return;
        const actor = api.unit(turnOf);
        if (!actor || !mine(actor)) return;
        api.addBuff(self, { id: ID, name: 'Death Flower', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'defIgnore', value: ctx.lc('def') }] }, { source: self });
      });
      api.addAura(self, `${ID}.memo`, (u) => isMemospriteOf(u, self), [{ stat: 'defIgnore', value: () => (api.getBuff(self, ID) ? ctx.lc('def') : 0) }]);
      let used = false;
      ctx.on('memospriteRemoved', ({ owner }) => {
        if (owner.id !== self.id || used) return;
        used = true;
        api.advanceAction(self, ctx.lc('advance'), self);
      });
      ctx.on('ultUsed', ({ unit }) => {
        if (unit.id === self.id) used = false;
      });
    },
  },
};

// ───────────── Version 3.3 ─────────────

export const longMayRainbowsAdornTheSky: LightConeDef = {
  id: 'long-may-rainbows-adorn-the-sky',
  name: 'Long May Rainbows Adorn the Sky',
  rarity: 5,
  path: 'remembrance',
  meta: lcMeta(23042, '3.3', [], [
    'Confirmed by lee 2026-12-22: The HP cost is taken as the ability starts, before its heals: 1% of the CURRENT HP of every ally unit, memosprites included, as one HP loss for the whole team (one packet). At 1 HP nothing is taken.',
    'Confirmed by lee 2026-12-22: The Additional DMG is one hit of 250% of the stored HP on EACH enemy the memosprite attacked, after that attack. It can CRIT and gets DMG Boost like other Additional DMG, with the memosprite\'s stats. The stored HP is then reset.',
    'Confirmed by lee 2026-12-22: Any attack of the memosprite pays it out (its Memosprite Skill, a joint attack, or a Memosprite Talent attack like Netherwing\'s Wings).',
    'Confirmed by lee 2026-12-22: The +18% DMG taken lands as the Memosprite Skill starts, so that Skill already gets it. No chance roll. "Cannot stack": one shared debuff for all wearers, refreshed; the enemies\' own turns count it down.',
    'Confirmed by lee 2026-12-22: Memosprite Skill = the memosprite\'s own actions listed as Memosprite Skill (Rainclouds, Netherwing\'s Breaths, Garmentmaker\'s and Mem\'s Skills). Garmentmaker\'s half of Aglaea\'s joint attack does not count.',
  ]),
  baseStats: { hp: 1164.24, atk: 476.28, def: 529.2 },
  passive: {
    name: 'Tolerant',
    text:
      "Increases the wearer's SPD by 18%. When the wearer uses Basic ATK, Skill, or Ultimate, consumes all allies' HP equal to 1% of their current HP; after the next attack of the wearer's memosprite, it " +
      "deals 1 instance of Additional DMG equal to 250% of the total consumed HP to the attacked target, of the memosprite's type. The total is then reset. When the memosprite uses Memosprite Skill, " +
      'all enemies take 18% more DMG for 2 turn(s). Effects of the same type cannot stack.',
    params: { spd: [0.18, 0.21, 0.24, 0.27, 0.3], hp: [0.01, 0.0125, 0.015, 0.0175, 0.02], dmg: [2.5, 3.125, 3.75, 4.375, 5], vuln: [0.18, 0.225, 0.27, 0.315, 0.36], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'spdPct', value: lc('spd') }],
    setup(ctx) {
      const { api, self } = ctx;
      let stored = 0;
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (unit.id === self.id && slot && (BASIC_SLOTS.includes(slot) || SKILL_SLOTS.includes(slot) || slot === 'ult')) {
          api.asOneHpLoss(() => {
            for (const u of api.allies(self)) {
              if (isTeamUnit(u)) stored += api.consumeHp(u, ctx.lc('hp') * u.hp, 'Long May Rainbows Adorn the Sky', self, { ofCurrentHp: true });
            }
          });
        }
        if (isMemospriteOf(unit, self) && slot === 'memoSkill') {
          for (const e of api.enemies(self)) {
            api.addBuff(e, { id: 'lc.longMayRainbows', name: 'Tolerant', kind: 'debuff', duration: ctx.lc('turns'), modifiers: [{ stat: 'vulnerability', value: ctx.lc('vuln') }] }, { source: self });
          }
        }
      });
      ctx.on('afterAttack', (info) => {
        if (stored <= 0 || !memospriteAttacked(self, info)) return;
        const hits = info.hits.filter((h) => isMemospriteOf(h.request.source, self));
        const memo = hits[0]?.request.source;
        if (!memo) return;
        const amount = ctx.lc('dmg') * stored;
        stored = 0;
        for (const target of attackedEnemies(self, hits)) {
          if (!target.alive) continue;
          api.dealDamage({ source: memo, target, label: 'Long May Rainbows Adorn the Sky', tags: ['additional'], element: memo.element ?? self.element ?? 'physical', scaling: 'hp', multiplier: 0, flat: amount });
        }
      });
    },
  },
};

// ───────────── Version 3.4 ─────────────

export const WRITTEN_DOWN = 'lc.theStorysNextPage';

export const theStorysNextPage: LightConeDef = {
  id: 'the-storys-next-page',
  name: "The Story's Next Page",
  rarity: 4,
  path: 'remembrance',
  meta: lcMeta(21054, '3.4', [], [
    'Confirmed by lee 2026-12-22: A memosprite attack = the memosprite\'s own attack, or its hits in a joint attack with the wearer (the same rule as the other memosprite light cones). Refreshes, does not stack.',
    'Confirmed by lee 2026-12-22: The 1 turn counts on each holder\'s own turns: the wearer and the memosprite count it down separately. Little Ica takes no turns of its own: each Rainclouds first uses up the old turn, then the buff comes back for 1 turn.',
  ]),
  baseStats: { hp: 1058.4, atk: 370.44, def: 396.9 },
  passive: {
    name: 'Written Down',
    text: "Increases the wearer's Max HP by 16%. After the wearer's memosprite attacks, the Outgoing Healing of the wearer and their memosprite increases by 12%, lasting for 1 turn(s).",
    params: { hp: [0.16, 0.2, 0.24, 0.28, 0.32], heal: [0.12, 0.15, 0.18, 0.21, 0.24], turns: [1, 1, 1, 1, 1] },
    stats: (lc) => [{ stat: 'hpPct', value: lc('hp') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAttack', (info) => {
        if (memospriteAttacked(self, info)) buffWithMemosprite(api, self, { id: WRITTEN_DOWN, name: 'Written Down', kind: 'buff', duration: ctx.lc('turns'), modifiers: [{ stat: 'healBoost', value: ctx.lc('heal') }] });
      });
    },
  },
};

export const theFlowerRemembers: LightConeDef = {
  id: 'the-flower-remembers',
  name: 'The Flower Remembers',
  rarity: 4,
  path: 'remembrance',
  meta: lcMeta(21057, '3.4', [], [
    'Confirmed by lee 2026-12-22: The memosprite inherits the wearer\'s CRIT DMG (24%) like every always-on light cone stat, and gets its own 24% on top (48% at S1).',
    'Confirmed by lee 2026-12-22: The memosprite value at S2 to S5 is 30 / 36 / 42 / 48% (nanoka); the wiki page shows the wearer\'s 28 / 32 / 36 / 40% there.',
  ]),
  baseStats: { hp: 1058.4, atk: 529.2, def: 330.75 },
  passive: {
    name: 'Interdependence',
    text: "Increases the wearer's CRIT DMG by 24%. The CRIT DMG dealt by the wearer's memosprite increases by 24%.",
    params: { cd: [0.24, 0.28, 0.32, 0.36, 0.4], memo: [0.24, 0.3, 0.36, 0.42, 0.48] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx) {
      ctx.api.addAura(ctx.self, 'lc.theFlowerRemembers', (u) => isMemospriteOf(u, ctx.self), [{ stat: 'critDmg', value: ctx.lc('memo') }]);
    },
  },
};

// ───────────── Version 3.6 ─────────────

export const NOCTIS = 'lc.toEvernightsStars';

export const toEvernightsStars: LightConeDef = {
  id: 'to-evernights-stars',
  name: "To Evernight's Stars",
  rarity: 5,
  path: 'remembrance',
  meta: lcMeta(23049, '3.6', [], [
    'Confirmed by lee 2026-12-22: Noctis comes with the first Memosprite Skill action of the wearer\'s memosprite, right before its damage, and then stays for the whole battle (the text gives no duration). The memosprite\'s half of a joint attack does not give it.',
    'Confirmed by lee 2026-12-22: The +30% DMG and the 8 Energy need Noctis too: the English text is unclear, the Chinese text lists them inside "while holding Noctis".',
    'Confirmed by lee 2026-12-22: "Effects of the same type cannot stack": with several wearers, all ally memosprites ignore the 20% DEF once. Each wearer keeps their own +30% DMG and Energy.',
    'Confirmed by lee 2026-12-22: The Energy is boosted by Energy Regeneration Rate, and comes however the memosprite disappears (its own ability or enemy hits).',
  ]),
  baseStats: { hp: 1164.24, atk: 529.2, def: 463.05 },
  passive: {
    name: 'Sleepless',
    text:
      'Increases the wearer\'s Max HP by 30%. When the wearer\'s memosprite uses an ability, the wearer gains "Noctis." While the wearer has "Noctis," the DMG dealt by all ally memosprites ignores 20% of the ' +
      "targets' DEF, the DMG dealt by the wearer and their memosprite increases by 30%, and when the wearer's memosprite disappears, the wearer recovers 8 Energy. Effects of the same type cannot stack.",
    params: { hp: [0.3, 0.375, 0.45, 0.525, 0.6], def: [0.2, 0.225, 0.25, 0.275, 0.3], dmg: [0.3, 0.375, 0.45, 0.525, 0.6], energy: [8, 10, 12, 14, 16] },
    stats: (lc) => [{ stat: 'hpPct', value: lc('hp') }],
    setup(ctx) {
      const { api, self } = ctx;
      const active = () => !!api.getBuff(self, NOCTIS);
      ctx.on('beforeAction', ({ unit, slot }) => {
        if (slot === 'memoSkill' && isMemospriteOf(unit, self) && !active()) {
          api.addBuff(self, { id: NOCTIS, name: 'Noctis', kind: 'buff', dispellable: false }, { source: self, data: { def: ctx.lc('def') } });
        }
      });
      // Only the wearer with the highest value gives the team its DEF ignore (the first one on a tie).
      const leads = () => {
        const wearers = api.allies(self, { includeDeparted: true }).filter((u) => api.getBuff(u, NOCTIS));
        const best = Math.max(...wearers.map((u) => api.getBuff(u, NOCTIS)!.data.def!));
        return wearers.find((u) => api.getBuff(u, NOCTIS)!.data.def === best) === self;
      };
      api.addAura(self, `${NOCTIS}.def`, (u) => u.side === self.side && u.kind === 'memosprite' && active() && leads(), [{ stat: 'defIgnore', value: ctx.lc('def') }]);
      api.addAura(self, `${NOCTIS}.dmg`, (u) => (u.id === self.id || isMemospriteOf(u, self)) && active(), [{ stat: 'dmgBoost', value: ctx.lc('dmg') }]);
      ctx.on('memospriteRemoved', ({ owner }) => {
        if (owner.id === self.id && active()) api.gainEnergy(self, ctx.lc('energy'));
      });
    },
  },
};

// ───────────── Version 3.7 ─────────────

/** Buff ids on the wearer of This Love, Forever */
export const BLANK = 'lc.thisLoveForever.blank';
export const VERSE = 'lc.thisLoveForever.verse';

export const thisLoveForever: LightConeDef = {
  id: 'this-love-forever',
  name: 'This Love, Forever',
  rarity: 5,
  path: 'remembrance',
  meta: lcMeta(23052, '3.7', [], [
    'Confirmed by lee 2026-12-23: Blank and Verse stay for the whole battle once they are there (the text gives no duration).',
    'Confirmed by lee 2026-12-23: They come right before the Memosprite Skill does its work, so the first attack already has Verse. The memosprite\'s half of a joint attack is no Memosprite Skill.',
    'Confirmed by lee 2026-12-23: Several wearers add up (the text has no "cannot stack" line). The 60% bonus needs both on the same wearer and boosts only that wearer\'s values.',
    'Confirmed by lee 2026-12-23: DMG taken is a field effect on all enemies, late arrivals included.',
  ]),
  baseStats: { hp: 1270.08, atk: 476.28, def: 463.05 },
  passive: {
    name: 'A Promise',
    text:
      'Increases the wearer\'s SPD by 18%. When the wearer\'s memosprite uses a Memosprite Skill on one ally, gains "Blank": all enemies take 10% more DMG. When it uses one on an enemy, gains "Verse": all allies\' CRIT DMG +16%. With both, ' +
      'both effects are 60% stronger.',
    params: { spd: [0.18, 0.21, 0.24, 0.27, 0.3], cd: [0.16, 0.19, 0.22, 0.25, 0.28], vuln: [0.1, 0.12, 0.14, 0.16, 0.18], both: [0.6, 0.65, 0.7, 0.75, 0.8] },
    stats: (lc) => [{ stat: 'spdPct', value: lc('spd') }],
    setup(ctx) {
      const { api, self } = ctx;
      const has = (id: string) => !!api.getBuff(self, id);
      const boost = () => (has(BLANK) && has(VERSE) ? 1 + ctx.lc('both') : 1);
      ctx.on('beforeAction', ({ unit, slot, targets, targetType }) => {
        if (slot !== 'memoSkill' || !isMemospriteOf(unit, self)) return;
        if (targetType === 'singleAlly' && !has(BLANK)) api.addBuff(self, { id: BLANK, name: 'Blank', kind: 'buff', dispellable: false }, { source: self });
        if (targets.some((t) => t.side !== self.side) && !has(VERSE)) api.addBuff(self, { id: VERSE, name: 'Verse', kind: 'buff', dispellable: false }, { source: self });
      });
      api.addAura(self, `${BLANK}.${self.id}`, (u) => u.side !== self.side && has(BLANK), [{ stat: 'vulnerability', value: () => ctx.lc('vuln') * boost() }]);
      api.addAura(self, `${VERSE}.${self.id}`, (u) => u.side === self.side && has(VERSE), [{ stat: 'critDmg', value: () => ctx.lc('cd') * boost() }]);
    },
  },
};

export const flyIntoAPinkTomorrow: LightConeDef = {
  id: 'fly-into-a-pink-tomorrow',
  name: 'Fly Into a Pink Tomorrow',
  rarity: 4,
  path: 'remembrance',
  meta: lcMeta(22006, '3.7', [], [
    'Confirmed by lee 2026-12-23: The +60% is DMG bonus for both halves of "Together, We Script Tomorrow!" (the Trailblazer\'s and Mem\'s).',
    'Confirmed by lee 2026-12-23: "All ally targets" includes memosprites and summons.',
  ]),
  baseStats: { hp: 846.72, atk: 476.28, def: 396.9 },
  passive: {
    name: 'Gaze',
    text:
      'Increases the wearer\'s CRIT DMG by 12%. When equipped by Trailblazer (Remembrance), all allies deal 8% more DMG, and their Enhanced Basic ATK "Together, We Script Tomorrow!" deals 60% more DMG.',
    params: { cd: [0.12, 0.15, 0.18, 0.21, 0.24], dmg: [0.08, 0.1, 0.12, 0.14, 0.16], enhanced: [0.6, 0.7, 0.8, 0.9, 1] },
    stats: (lc) => [{ stat: 'critDmg', value: lc('cd') }],
    setup(ctx) {
      const { api, self } = ctx;
      if (self.defId !== 'trailblazer-remembrance') return;
      api.addAura(self, `lc.flyIntoAPinkTomorrow.${self.id}`, (u) => u.side === self.side, [{ stat: 'dmgBoost', value: ctx.lc('dmg') }]);
      api.addAura(self, `lc.flyIntoAPinkTomorrow.enhanced.${self.id}`, (u) => u.id === self.id || isMemospriteOf(u, self), [
        { stat: 'dmgBoost', value: ctx.lc('enhanced'), when: { custom: (q) => q.hit?.slot === 'enhancedBasic' } },
      ]);
    },
  },
};

// ───────────── Version 4.5 ─────────────

/** Buff id on the wearer of Rise and Sing */
export const NEW_MELODY = 'lc.riseAndSing.newMelody';

export const riseAndSing: LightConeDef = {
  id: 'rise-and-sing',
  name: 'Rise and Sing',
  rarity: 5,
  path: 'remembrance',
  meta: lcMeta(23063, '4.5', [], [
    'Confirmed by lee 2026-12-23: Entering combat gives "New Melody" first, then the advance. The 2 turns are the wearer\'s own, so with Robin • Summeretto it lasts through the whole first Fever.',
    'Confirmed by lee 2026-12-23: The SPD reaches memosprites. Several wearers add up (the text has no "cannot stack" line).',
    'Confirmed by lee 2026-12-23: The Skill Point comes after the Ultimate has done its work.',
  ]),
  baseStats: { hp: 1164.24, atk: 582.12, def: 396.9 },
  passive: {
    name: 'Improvisation',
    text:
      'Increases the wearer\'s Max HP by 30%. After the wearer uses their Ultimate, recovers 1 Skill Point. When entering combat, advances the wearer\'s action by 30% and gains "New Melody" for 2 turns: all allies\' SPD +20%.',
    params: { hp: [0.3, 0.375, 0.45, 0.525, 0.6], sp: [1, 1, 1, 1, 1], advance: [0.3, 0.325, 0.35, 0.375, 0.4], spd: [0.2, 0.25, 0.3, 0.35, 0.4], turns: [2, 2, 2, 2, 2] },
    stats: (lc) => [{ stat: 'hpPct', value: lc('hp') }],
    setup(ctx) {
      const { api, self } = ctx;
      ctx.on('afterAction', ({ unit, slot }) => {
        if (unit.id === self.id && slot === 'ult') api.gainSP(ctx.lc('sp'), self);
      });
      api.addAura(self, `${NEW_MELODY}.${self.id}`, (u) => u.side === self.side && isTeamUnit(u) && !!api.getBuff(self, NEW_MELODY), [{ stat: 'spdPct', value: ctx.lc('spd') }]);
      ctx.on('battleStart', () => {
        buffSelf(ctx, { id: NEW_MELODY, name: 'New Melody', kind: 'buff', duration: ctx.lc('turns') });
        api.advanceAction(self, ctx.lc('advance'), self);
      });
    },
  },
};

export const REMEMBRANCE_LIGHT_CONES: LightConeDef[] = [shadowburn, reminiscence, victoryInABlink, geniusesGreetings, sweatNowCryLess, timeWovenIntoGold, memorysCurtainNeverFalls, makeFarewellsMoreBeautiful, longMayRainbowsAdornTheSky, theStorysNextPage, theFlowerRemembers, toEvernightsStars, thisLoveForever, flyIntoAPinkTomorrow, riseAndSing];
