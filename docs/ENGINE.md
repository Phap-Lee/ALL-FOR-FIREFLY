# How the combat engine works

This is a walkthrough of `src/core/constants.ts`, `src/core/damage.ts` and `src/engine/`.
Read it top to bottom once; after that, use it as a map when you want to change something.

## 1. The pieces and how they talk

```
 UI (src/ui)                      Kits (src/kits)
   |  simulate(input)                |  setup(ctx), ability.run(ctx)
   v                                 v
 src/engine/index.ts  ----->  Battle (src/engine/battle.ts)  implements BattleApi
                                 |        |            |
                                 v        v            v
                           Timeline   core/damage.ts   core/stats.ts
                         (AV order)  (pure formulas)  (stat sums)
```

- **`core/damage.ts`** is pure math: numbers in, numbers out. No battle state.
  You can test any formula on its own, like in `damage.test.ts`.
- **`engine/timeline.ts`** only knows "who acts next and when".
- **`engine/battle.ts`** glues it together: units, turns, SP, energy, buffs, Toughness and
  Break, and the `BattleApi` that kit scripts call (`dealDamage`, `addBuff`, `advanceAction`, ...).
- **`engine/index.ts`** exposes `simulate()`, the single function the UI calls.

## 2. Action Value and Speed (`timeline.ts`)

Each unit has an action gauge of **10,000**. It shrinks by **SPD per 1 AV**.
So a 100 SPD unit acts after 10,000 / 100 = **100 AV**, a 160 SPD unit after **62.5 AV**.

The loop in `Battle.run()`:

1. `timeline.peek()` finds the unit with the smallest `remaining / SPD`.
2. `timeline.elapse(dt)` moves time forward for everyone (every gauge shrinks by `dt x its SPD`).
3. That unit takes its turn. Its gauge resets to 10,000 **at the start of the turn**, so
   "advance this unit by 20% after attacking" lands on the new gauge (see the Seele-style
   test in `battle.test.ts`).
4. `resolveQueue()` plays everything that was queued during that turn, oldest first (see 5a).

Rules worth remembering:

| Effect | What changes | Example |
|---|---|---|
| Action Advance 25% | remaining distance minus 2,500 (25% of the **full** gauge) | 100 SPD unit with 50 AV left now has 25 AV left |
| Action Delay 25% | remaining distance plus 2,500 | |
| SPD change | distance stays, only the speed changes | 5,000 left at 200 SPD = 25 AV |

We store **distance**, not AV, because distance is what the game keeps fixed when SPD
changes. Memory of Chaos cycles are 150 AV for the first and 100 AV after
(`cycleEndAv()` in `constants.ts`).

## 3. One hit (`Battle.dealDamage` -> `computeHit`)

```
DMG = Base x CRIT x DMG% x Weaken x DEF x RES x Vulnerability x Mitigation x Broken
```

| Zone | Formula | Where the number comes from |
|---|---|---|
| Base | `multiplier x ATK/HP/DEF + flat` | `DamageRequest.multiplier`, `total(source, scaling)` |
| CRIT | expected: `1 + min(CR,100%) x CD` | `critRate`, `critDmg` stats (5% / 50% base) |
| DMG% | `1 + dmgBoost + <element>DmgBoost` (tag bonuses via HitFilter) | attacker stats |
| Weaken | `1 - weaken` (its own multiplier, not part of DMG%; lee 2026-12-19) | attacker `weaken` stat (Natasha's Technique, Luocha E4 on enemies) |
| DEF | `1 - DEF / (DEF + 200 + 10 x attacker level)`, enemy DEF = `(200 + 10 x level) x (1 + DEF% - reduction - ignore)` | `defReduction` on enemy, `defIgnore` on attacker |
| RES | `1 - clamp(RES - PEN, -100%, 90%)` | enemy RES (0 if natively weak, 20% if the definition gives none, the app sends 10%; an implanted weakness keeps the default, see kit-format.md 3b), `resReduction`, `resPen` |
| Vulnerability | `1 + vulnerability` | enemy `vulnerability` stat |
| Mitigation | product of `(1 - dmgReduction)` | enemy `dmgReduction` |
| Broken | 0.9 with Toughness up, 1.0 when Broken | `target.broken` |

The engine averages crits by default (`critMode: 'expected'`), which keeps damage-per-AV
comparisons stable. Use `'rolled'` with a `seed` for single runs.

**Checked against the game:** Tingyun and Qingque Basic ATK numbers from the Prydwen guide
(312 / 346 / 389 and 518 / 648) are reproduced exactly in `damage.test.ts`.

## 4. Toughness and Weakness Break

- A hit lowers Toughness only if it carries `toughness` **and** the enemy is weak to its
  element (or `ignoreWeakness`). Amount = `toughness x min(1 + breakEfficiency, 3)`.
- Toughness uses the in-game **display units** (Basic ATK usually 10). Old sheets use units
  3x bigger, so divide those by 3.
- When Toughness reaches 0 (`triggerBreak`):
  1. **Break DMG** = `LvMult x ElementMult x (0.5 + MaxToughness/40) x (1 + BE) x DEF x RES x Vuln x Mitigation`
     (ElementMult: Physical/Fire 2, Wind 1.5, Ice/Lightning 1, Quantum/Imaginary 0.5;
     LvMult at level 80 = 3767.5533).
  2. The enemy is **delayed 25%**, and on top of that Quantum adds `20% x (1+BE)` (Entanglement)
     and Imaginary `30% x (1+BE)` (Imprisonment).
  3. The element's debuff is applied as a normal buff on the enemy (`break.bleed`, `break.burn`, ...).
     It is a **150% base-chance** debuff (lee 2026-12-20, replacing the old "always lands" rule):
     `1.5 x (1 + breaker EHR) x (1 - Effect RES) x (1 - Debuff RES)`, rolled with the seeded RNG.
- At the start of the enemy's next turn: DoTs tick, Freeze/Entanglement resolve, **then**
  Toughness refills and Broken ends. A Frozen enemy loses that turn and is then advanced 50%.

| Break | Effect per trigger (before `(1+BE)` and the DEF/RES/... zones) |
|---|---|
| Bleed (Physical, 2 turns) | `min(16% Max HP (7% elite/boss), 2 x LvMult x ToughMult)` |
| Burn (Fire, 2 turns) | `1 x LvMult` |
| Shock (Lightning, 2 turns) | `2 x LvMult` |
| Wind Shear (2 turns) | `1 x LvMult x stacks` (1 stack, 3 for elite/boss, max 5) |
| Freeze (Ice, 1 turn) | `1 x LvMult`, turn skipped, then advanced 50% |
| Entanglement (Quantum, 1 turn) | `0.6 x stacks x LvMult x ToughMult`, starts at 1, +1 stack per later attack HIT, max 5 (lee 2026-12-22) |
| Imprisonment (Imaginary, 1 turn) | no damage, SPD -10% |

**Super Break** is not automatic: kits that grant it (Harmony Trailblazer, Firefly, ...)
listen to `afterHit` and call `dealDamage` with `tags: ['superBreak']`. The formula is
`LvMult x (Toughness / 10) x (1 + BE) x SuperBreakMult x DEF x RES x Vuln x Mitigation x Broken`.
It reproduces the community Xueyi example (70,641.6) in `damage.test.ts`. There is a
complete working example in `battle.test.ts` ("a kit can add Super Break").

## 5. Energy, SP and Ultimates

- SP starts at 3, max 5. Basic +1, Skill -1 (an ability's `sp` overrides). If the policy
  picks a Skill without enough SP, the engine uses Basic ATK instead.
- Energy: Basic 20, Skill 30, Ult 5, kill 10, each times `(1 + energyRegen)`. Energy starts at 50%.
- Ultimates are "pressed" as soon as they are ready, unless the kit's `policy.wantsUlt` says
  no. Pressing puts the Ult in the action queue (5a); it never interrupts an action. When its
  turn in the queue comes, the cost is paid, then the Ult runs, then it refunds 5 Energy.
- Enemies without attack scripts attack the team (rules from lee, 2026-12-17):
  1. The kind of attack is rolled from `EnemyDef.attackPattern` weights: single target, Blast
     (main target + the allies next to it) or AoE (whole team). Default: single target only. The
     training dummy and fodder mob use equal chances of all three.
  2. The main target is the ally who put a Taunt debuff (any debuff with flag `'taunt'`) on the
     enemy; otherwise a random ally, chance proportional to aggro (Path base x (1 + `tauntPct`):
     Preservation 150, Destruction 125, Harmony/Nihility/Abundance 100, Hunt/Erudition 75).
     The roll uses the seeded RNG in both crit modes.
  3. Every ally hit takes damage, gains the enemy's `hitEnergy` (default 10) and fires the
     `attacked` event (with `damage` and `hpLost`), which "when hit" gear listens to.
  Damage (`Battle.enemyHitAlly`): enemy ATK x `attackMultiplier` (defaults 250% single, 150% / 75%
  Blast, 100% AoE, a baseline lee keeps) x (1 + enemy DMG Boost) x DEF x RES x Vulnerability x (1 - DMG reduction).
  DEF multiplier = 1 - DEF / (DEF + 200 + 10 x enemy level). Enemies never crit. Shields (buffs
  flagged `'shield'`, amount in `data.shield`) absorb first and do NOT add up: every Shield on the ally loses the full hit at the same time, and the hit is
  reduced only by the biggest one (lee 2026-12-22: two 500 Shields against 1,106 = 606 HP lost). Only a Shield whose
  own text stacks (Aventurine's Fortified Wager) grows, by adding to its one buff. **HP never drops below 1** (lee,
  2026-12-17), so nobody is downed and damage per AV stays comparable. Each enemy action records
  `damageTaken` per ally on its SimEvent, separate from `damage`, so it never counts as team damage.
- `heal()` multiplies the amount by the healer's Outgoing Healing (`healBoost`) and fires `healed`.
- Follow-ups that hit an enemy fire `afterAttack` like any other attack (added 2026-12-17; before
  that, "after a Follow-up ATK" gear such as Wind-Soaring Valorous and Duran never triggered).
- `DamageRequest.noAttackerBuffs` ("not affected by other buffs", Time Waits for No One): no DMG
  Boost, CRIT, DEF ignore or RES PEN from the attacker; target DEF/RES/Vulnerability still count.

## 5a. The action queue (follow-ups, extra turns, Ultimates)

Rule from lee (2026-12-17). Follow-ups, extra turns and Ultimates wait in **one** line,
`Battle.actionQueue`, and are played first in, first out once the current action is over.
A follow-up counts as an automatic attack in an extra turn.

- `queueFollowUp` / `queueExtraTurn` first press every Ult that is already full
  (`queueReadyUlts`), then add the new entry. So an Ult that filled before the trigger stands in
  front of it, and one that fills after the trigger stands behind it.
- At the end of every action (each loop of `resolveQueue`) Ults that filled during it are pressed.
- So an Ult that fills during an extra turn or follow-up always waits for it to end, and
  "extra turn 1 triggered, Ult pressed, extra turn 2 triggered" plays as
  extra turn 1 -> Ult -> extra turn 2.
- Anything triggered while a queued entry plays (a follow-up from an Ult, a second Resurgence)
  joins the back of the line.
- A unit has at most one Ult waiting. A queued Ult is checked again when its turn comes
  (alive, still full, not locked, policy still wants it); if not, it is dropped and pressed again
  later, at the back of the line.
- **Several Ultimates ready together** (lee 2026-12-22, `queueReadyUlts`). Automatic: first ready, first used, and team
  order when they fill up together. An Ultimate that gives teammates Energy (`AbilityDef.givesTeamEnergy`) then steps back
  right behind the ones it waits for (`holdEnergyUlts`), so the Energy lands on a bar that was just emptied: Tingyun and
  Sunday wait only for the ally they aim at, Huohuo for everyone (not for other Energy givers). They do not wait for an
  Ultimate that is not ready, however close it is, or that auto-play is holding (`wantsUlt` says no: Firefly in Complete Combustion, a
  healer saving hers).
- `BattleOptions.ultOrder` / `SimInput.ultOrder` (team positions, highest priority first) replaces the automatic rule: whenever
  two Ultimates are ready, the higher one goes first, Energy givers included. The team planner sets it, and leaves it out
  when the list is in plain slot order (lee 2026-12-22: that counts as no order).
- `queueFollowUp(unit, action, { oncePerAction: true })` is for follow-ups that react to "an ally attacks" (Kafka, Dr.
  Ratio, Archer). One action queues at most one copy, so a joint attack (two attacks, one action) gives one, not two
  (lee 2026-12-22). It returns `false` when nothing was queued: spend the charge only on `true`, and the unused one stays
  for the next action. Herta leaves it out, because one action gives her a follow-up per enemy that drops to 50% HP.
- `QueuedAction.cancelled` is asked when the follow-up's turn in the queue comes; `true` drops it with no action at all.
  Dr. Ratio uses it when the Folly enemy was defeated while he was off the field (lee 2026-12-22).
- One exception to "back of the line": `queueFollowUp(unit, action, { beforeExtraTurnsOf: X })`
  puts the follow-up in front of X's first extra turn that is still waiting (everything else
  stays ahead). Seele's auto-Skill uses it to cut in front of any waiting Resurgence.
- A second exception (4.1): `queueFollowUp(unit, action, { front: true })` puts the follow-up at the very front, right after the
  current action. Ashveil's Ultimate uses it ("then, immediately launches ..."). It is the same as `front` of `queueExtraTurn`.
- A third one (lee 2026-12-24): `queueAssistSkill(owner, { first: true })`, the free Assist Skills of Himeko • Nova. `resolveQueue` looks for such an
  entry before it takes the oldest one, so nothing that waits goes before it, not even what is put at the front later (5zc).
- Seele's Resurgence: a kill queues it at the back of the line at the moment of the kill; her
  auto-Skill cuts in front of any waiting Resurgence, and its kill queues another Resurgence.
  Skill kill -> Ult kill -> auto-Skill kill plays as Skill, Ult, auto-Skill, then the
  Resurgences from the Skill, the Ult and the auto-Skill, in that order. No auto-Skill inside a
  Resurgence turn (not a real turn). See `src/kits/__tests__/seele-queue.test.ts`.
- Optional, not used by any kit now: `queueExtraTurn(unit, { allowUlt: false })` locks that
  unit's Ult from the moment the extra turn is queued until it ends, even if the Ult was pressed
  just before; it is pressed again right after.

Examples live in `src/engine/queue.test.ts`.

**Turns with more than one action.** An ability with `endsTurn: false` (Qingque's Skill; a function for Archer's Skill, see 5v) does not
end the turn: `characterTurn` asks the policy again, in the same turn, until it picks a normal
ability (guard: 20 actions). Ultimates are still pressed only after the whole turn.

**Kit crowd control.** A buff with the flag `'skipTurn'` (March 7th's Freeze) makes its holder
lose its next real turn, after its turn-start effects; the buff's own duration (1 turn) ends it at
that turn's end. If it is a Freeze (flag `'frozen'`), the enemy thaws like a Break Freeze: it is
advanced 50% after every turn it loses (lee 2026-12-22).

**Paying HP.** `api.consumeHp(unit, amount, label)` lowers HP without counting as damage and
never below 1 (Arlan's Skill).

**Extra turns are not real turns** (rule from lee, 2026-12-17, for every kit unless a kit says
otherwise). `takeTurn(unit, true)` does not reset the Action Gauge, does not fire
`turnStart`/`turnEnd` (it fires `extraTurnStart`/`extraTurnEnd`), does not count down any buff,
and skips turn-start effects: DoTs, Break effects and Toughness recovery. So "once per turn"
effects (Seele's auto-Skill, Feixiao's Talent) only reset at the unit's next real turn.

## 5b. Auto-battle targets

When a policy does not name a target, `Battle.pickTarget` chooses one:

- **Blast**: an Elite or Boss is the centre over Normal enemies, even at the edge of the line
  (Elite left of two Normals: the Elite). Otherwise the enemy that hits the most targets,
  then the one nearest the middle. With 3 equal enemies that is the middle one.
- **Single target**: set per fight with `BattleOptions.targeting` / `SimInput.targeting`
  (`Battle.autoTarget`). Ties go to the leftmost enemy.
  - `'lowestHpPct'` (default): lowest HP %. Once a big Elite is scratched it keeps hitting it.
  - `'lowestHp'`: least HP left. Goes for fodder first, which is what on-kill tests need.
  - `'highestRank'`: Boss, then Elite, then fodder.
  Kits that pick a target themselves call `api.autoTarget(self)` (`autoTargetEnemy(ctx)` in
  `kits/runtime.ts`), so their follow-ups follow the same setting.

## 5d. Enemy line and respawns

`addEnemy` puts enemies left to right in the order you add them; that order is the line that
`adjacent()` and Blast use. An `EnemyInput` with `respawn: true` comes back every time it dies
(`maxRespawns` limits how often; leave it out for no limit), like Pure Fiction reinforcements:

1. `applyDamage` kills it and queues it in `pendingRespawns`. `unitDefeated` fires as usual,
   so Seele's Resurgence, kill Energy (+10) and every other on-kill effect trigger.
2. At the top of every `resolveQueue` loop, `flushRespawns()` creates a fresh copy (full HP and
   Toughness, no buffs) with id `<id>#2`, `#3`, ... It is inserted right after the dead one in
   `units`, so it stands in the same place in the line, and fires `unitSpawned`.
3. It joins the timeline with a full Action Gauge: its first turn is 10000 / SPD AV later.

The fight ends early only when every enemy is dead and none of them respawn.
`simulate()` reports each enemy's `line`, `generation` (0 = original, 1 = first respawn),
`rank`, `spawnedAt`, `defeatedAt` and `killerId` in `units`, which the UI uses for kill counts.

## 5c. Techniques

Every character build has `technique` (default `true`). Kits read it as `ctx.techniqueUsed`
and skip their technique effects when it is `false`. In the UI it is the
"Technique used before the fight" checkbox on each team slot.

**Order at the start** (`Battle.start`): every `setup` runs (it only subscribes and switches on what is always on), then the events
`waveOpening`, `battleStart` and `waveStart`, then `openingAttack` and the action queue. Inside one event the kits go in team order.
`waveOpening` is for what must be the very first thing of a wave: Himeko • Nova's Technique Skill (lee 2026-12-25). It even comes before
Aha enters. If the sim gets more waves one day, send `waveOpening` and then `waveStart` at the start of each.

## 5e. Summons (Jing Yuan's Lightning-Lord)

A kit calls `api.addSummon(owner, def)` (usually at `battleStart`). The summon is a unit of
kind `'summon'` with its own entry on the timeline (`def.spd`, changed by buffs on the summon like
any SPD). How the engine treats it:

- On its turn (`Battle.summonTurn`): its gauge resets, `summonTurnStart` fires, `def.onTurn` runs,
  `summonTurnEnd` fires, then buffs on the summon count down. It never fires `turnStart` /
  `turnEnd`, so nothing that counts character turns sees it.
- Its action is logged **under its owner** as a follow-up (`actorId` = owner, label
  `def.label`, tags `def.tags`), with `beforeAttack` / `afterAttack` for the owner. So its damage
  counts toward the owner's damage per AV, and "after the wearer's Follow-Up ATK" gear sees it.
- `allies()`, `enemies()` and `adjacent()` leave summons out: enemies never hit it, ally buffs and
  Action Advance never pick it, and `simulate()` does not list it in `units`.
- A tie with its owner goes to the owner first (confirmed by lee 2026-12-19).

## 5f. EX Eidolons (Affinitive Eidolons)

`CharacterKit.exEidolon` describes the extra Eidolon; `CharacterBuild.exEidolon` (default `false`)
switches it on at any Eidolon level, and kits read `ctx.exEidolon`. In the UI it is the
"EX Eidolon: <name>" checkbox, shown only for characters that have one. An EX Eidolon may also
carry `levelBoosts`, which `resolveLevels` adds like E3/E5.

## 5g. DoT detonation and HP costs (1.2 batch)

- `Battle.detonateDots(target, fraction, { by })` runs each DoT on the target once at `fraction` of a
  normal tick, right now: Break DoTs through `breakTick(..., fraction)`, kit DoTs through `kitDotOnce`.
  Each one is logged as its own `dot` action of the DoT's OWNER (like turn-start ticks), so the owner
  gets the damage in the team view. Nothing counts down and nothing is removed.
- Kit DoTs with `dot.maxHpPct` (character Bleed) use `min(maxHpPct x holder Max HP, multiplier x source
  stat)` as the base, sent as the request's `flat` with multiplier 0, then the normal DMG zones.
- `consumeHp` now fires `hpConsumed { unit, amount, by, label }` (also at 1 HP, amount 0). `setHp` sets
  HP with no event. `heal` multiplies the target's `incomingHealBoost`.
- `BuffDef.countsApplyTurn`: the turn-end countdown is not skipped for a buff applied during the
  holder's own turn.

## 5h. Damage distribution and HP loss (1.3 batch)

- `enemyHitAlly` first computes the raw hit (ATK x multiplier x (1 + enemy DMG Boost)). If the
  target has a buff with `distribute` from another living unit, that fraction goes to the buff's
  source; each part then goes through `takeEnemyDamage` (DEF, RES, Vulnerability, DMG reduction,
  shields, HP floor of 1) for its own receiver. The receiver of the shared part gets no Energy and
  no `attacked`; the turn's `damageTaken` record lists both.
- New event `hpReduced { unit, amount, cause, by, wouldKill }` from enemy hits, distributed damage
  and `consumeHp`. Only fires when HP really went down.

## 5i. DoT damage event (1.4 batch)

- New event `dotDamage { holder, buff, result }` after every DoT trigger: a kit DoT (`kitDotOnce`,
  turn start or detonation) and a Break DoT (`breakTick` for Bleed, Burn, Shock, Wind Shear; Freeze
  and Entanglement damage are not DoTs and do not fire it). Break DoTs never went through
  `dealDamage`, so they fire no `afterHit`; "after a Burn deals DMG" (Guinaifen's Firekiss) listens here.

## 5j. Break recovery hook and hit-aware ATK (1.6 batch)

- New event `breakRecover { unit, frozenTurn, outcome }` at a Broken enemy's turn start, after its
  Break DoTs and buff countdowns, right before Toughness refills. A handler that sets
  `outcome.prevent = true` keeps it Broken, and the enemy loses that turn (logged "Still Weakness
  Broken: turn skipped", no 50% advance). On a Break Freeze turn (`frozenTurn: true`) the Freeze
  rules still apply; preventing only keeps it Broken. Used by Ruan Mei's Thanatoplum Rebloom.
- `dealDamage` reads the attacker's ATK / HP / DEF with the hit (`totalForHit`), so `atkPct` etc.
  modifiers with a `when` filter count for that hit (Ruan Mei E2: ATK +40% vs Broken enemies).
  `api.total()` without a hit is unchanged.

## 5k. Skill Point maximum, overflow and stacking DoTs (2.0 batch)

- `api.addMaxSp(n)` changes the team's Skill Point maximum (Sparkle's Talent: +2, E4 +3, from the
  start of the fight). `maxSp` is now a getter on Battle. Lowering it cuts current Skill Points
  without an event: nobody consumed them. "While X is on the field" maxima use `maxSpWhileOnField` (helpers.ts, lee 2026-12-23).
- `gainSP` puts `overflow` on the `spChanged` event: points recovered past the maximum and lost. The
  event now also fires when the whole recovery overflowed (`delta: 0`), so "including Skill Points
  that exceed the limit" (Earthly Escapade) sees a Basic ATK at full Skill Points.
- Kit DoTs: `dot.perStack` gives "base + X per stack" (Black Swan's Arcana: 240% + 12% x stacks)
  instead of "multiplier x stacks"; detonations use the same formula. `dot.tickLast` makes a DoT tick
  after the holder's other kit DoTs (Arcana is "always at the end of the queue").
- `dotDamage` carries `detonated` (true for Kafka/Luka detonations), so "only when it deals DMG at
  the start of the turn" effects (Arcana's halving and splash) skip detonations.
- Damage with tag `dot` dealt outside any action (Arcana's splash on adjacent enemies, dealt from a
  `dotDamage` handler) is logged as the source's DoT action instead of "other".

## 5l. Final DMG multiplier and stacking Shields (2.1 batch)

- `DamageRequest.finalMultiplier`: a separate multiplier on the final damage of a normal hit, after
  every zone (Acheron's The Abyss: "DMG increases to 160% of the original DMG"). Kits set it in a
  `beforeHit` handler (`req.finalMultiplier = (req.finalMultiplier ?? 1) * 1.6`), so two of them
  multiply. Break, Super Break, Break DoTs and fixed damage ignore it. The hit's breakdown shows it as
  `finalMult`.
- A Shield buff flagged `'stackingShield'` (Aventurine's Fortified Wager, which adds to the old amount)
  records only the part that was added as "shield given" in `hpEvents`, not the whole new total.

## 5m. Leaving the timeline, fixed CRIT and capped Break DMG (2.2 batch)

- `api.leaveTimeline(unit)` takes a living unit off the timeline: no turns, Action Advance / Delay do
  nothing, but it can still be hit, buffed and gain Energy. `api.rejoinTimeline(unit, gauge)` puts it back
  with `gauge` x 10,000 distance left (0 = acts next; ties go by lineup slot). `api.onTimeline(unit)`
  tells which. Robin's Concerto uses both.
- `SummonDef.fixedSpd`: the summon keeps its base SPD whatever SPD buffs say (Concerto countdown, SPD 90).
  `api.removeSummon(summon)` takes a summon off the field and the timeline.
- `DamageRequest.fixedCrit: { rate, dmg }` replaces the attacker's CRIT Rate and CRIT DMG for that hit
  (`didCrit` in helpers.ts follows it too).
- `DamageRequest.maxToughnessCap` caps the target's Max Toughness used by a `'break'` hit (Boothill's
  Talent: 16 x 10 = 160).
- `DamageRequest.ownRecord`: when the hit happens inside another unit's action, it opens its own entry
  (`action: 'other'`, or `'break'` for a hit tagged `'break'`) credited to the source, so the team results give
  the damage to the right character. It never changes how much damage is dealt, only who it is filed under.
  `additionalDamage()` (`src/kits/runtime.ts`) always sets it. `creditedDamage.test.ts` checks that every hit
  counts for its source.

## 5n. Turn order and Technique toggles (2.4 batch)

- `api.turnOrder()` lists living units on the timeline, next to act first, with the same tie-break as the
  main loop (`Timeline.order()`). Summons are in it (check `kind`); units taken off with `leaveTimeline` are
  not. Yunli's policy uses it to cast her Ultimate right before an enemy's turn.
- `api.usedTechnique(unit)` returns that character's Technique toggle (`CharacterBuild.technique`), false
  for enemies and summons. March 7th (The Hunt) gains 1 Charge per teammate that used theirs.
- `enemyAction { unit, extra }` fires right before an enemy acts: after its turn-start DoTs ticked and it
  recovered from Break, and only when the turn was not lost (Freeze, Rebloom, skipTurn). Jiaoqiu's Zone rolls
  here, so a new Ashen Roast stack only counts from the next DoT tick (lee 2026-12-19).

## 5o. Departed allies and summon countdowns (2.5 batch)

- A unit holding a buff flagged `'departed'` (`DEPARTED_FLAG` / `isDeparted` in core/types.ts) is off the
  battlefield: `enemyDefaultAttack` leaves it out of the team before choosing the attack's targets, so
  single-target, Blast and AoE attacks never reach it, and Blast neighbours are taken from the remaining
  allies (the two allies on either side of a Departed one become adjacent). A Taunt from a Departed ally is
  ignored. If every ally is Departed the enemy does not attack. The kit removes the unit from the timeline
  itself with `leaveTimeline` (Moze).
- Teammates cannot target a Departed unit either (lee 2026-12-19): `allies(of)` leaves Departed units out
  (except `of` itself) unless `{ includeDeparted: true }` is passed, so "all allies" heals, buffs and
  policy target choices skip them. As a safety net `heal` from someone else, `addBuff` from a teammate
  (unless `opts.field`) and `gainEnergy` with `opts.by` set to someone else do nothing on a Departed unit,
  and a single-ally ability aimed at one is re-aimed: to the first other ally in lineup order, else the
  caster, unless the ability has `excludesSelf` (March 7th (The Hunt)'s Skill), which turns it into a
  Basic ATK (lee 2026-12-19). Bronya's and Sparkle's Skills on themselves do not Advance them. Buffs it already had, auras (`addAura` predicates
  are not affected) and its own effects keep working. Field effects applied with `addBuff` pass
  `includeDeparted` + `field: true` (Robin's Skill, Fu Xuan's Matrix).
- Damage tags of Break effects (lee 2026-12-19): the Weakness Break hit is `['break']`; Break DoTs are
  `['dot']` only and the delayed Freeze / Entanglement damage is `['additional']` (logged as 'other',
  like any Additional DMG). Neither gets `breakDmgBoost` or any `['break', 'superBreak']`-filtered effect.
- `SummonDef.countdown` is copied to `UnitState.countdown`. Robin's Concerto and Firefly's Complete
  Combustion countdowns set it, so "a target summoned by the wearer" checks can skip them.

## 5p. Front-of-queue extra turns and Break DMG that reduces Toughness (2.6 batch)

- `queueExtraTurn(unit, { front: true })` puts the extra turn at the FRONT of `actionQueue`, so it plays
  right after the current action, ahead of follow-ups, extra turns and Ultimates already waiting (Rappa's
  Ultimate, wiki). Ultimates that become ready during it join the back as usual.
- `DamageRequest.reduceToughness`: a hit tagged `'break'` normally reduces no Toughness; with this flag it
  reduces `toughness` like a normal hit (Weakness or `ignoreWeakness`, Break Efficiency, can Weakness
  Break, reports `toughnessDealt` on Broken enemies). Rappa's Talent and Technique.
- `ActionInfo.targetType` (beforeAction / afterAction / beforeAttack / afterAttack) is the used ability's
  `AbilityDef.target`, for "uses Skill or Ultimate on one ally" (Sacerdos' Relived Ordeal). Unset for
  follow-ups.

## 5q. Second Toughness bar, off-Weakness Toughness, summon hits (2.7 batch)

- Stat `weaknessIgnoreToughness` (Fugue's Foxian Prayer, 0.5): in `dealDamage`, a Toughness-reducing hit on an
  enemy WITHOUT the hit's Weakness reduces `toughness x (1 + WBE) x min(1, stat)` instead of nothing. Skipped
  when the request has `ignoreWeakness` (no stacking with other Weakness-ignoring effects) and for Break DMG
  without `reduceToughness`. On a Broken enemy the reported `toughnessDealt` (for Super Break) uses the same
  reduced amount.
- `UnitState.extraToughness` / `api.setExtraToughness` (Fugue's Cloudflame Luster, rules from lee 2026-12-20):
  while the enemy is Broken and the bar is above 0, hits of ANY element reduce it at 100% (it ignores Weakness
  Type; Break Efficiency applies) and report that Toughness for Super Break. The hit that Breaks the enemy
  carries no leftover into it. At 0 the engine calls `triggerBreak(..., layer)`: a real Weakness Break with the
  hit's element and attacker (Break DMG with full Max Toughness, `weaknessBreak`, then `extraToughnessDepleted`,
  25% delay plus the Quantum / Imaginary extra, and the Break debuff, rolled like every Break debuff). The bar
  refills to `max` when the enemy recovers from Weakness Break.
- `DamageRequest.bySummon` -> `HitInfo.bySummon`: marks summon damage (summon hits use the owner as source).
  Set by Jing Yuan's Lightning-Lord, Topaz's Numby (her Skill too) and Lingsha's Fuyuan. Sunday's E1 reads it.

## 5r. Memosprites, base SPD, True DMG (3.0 batch)

The Path of Remembrance brings memosprites (Aglaea's Garmentmaker, the Trailblazer's Mem). Unlike summons
(Lightning-Lord, Numby) they are real units on the ally side:

- `api.summonMemosprite(owner, def: MemospriteDef)` adds a unit with `kind: 'memosprite'` and `ownerId`,
  spliced into `units` right after its memomaster (wiki: "summoned on the right", so it is a Blast neighbour),
  with a full Action Gauge on the timeline at `def.spd` and `def.maxHp`, `def.taunt` aggro. If the owner's
  memosprite with that id is already out, it is returned unchanged. Fires `memospriteSummoned`.
- Stats: it copies the memomaster's STATIC sheet (light cone stats, relic main/sub stats, traces) except HP and
  SPD (`hpPct`, `hpFlat`, `spdPct`, `spdFlat`, `spdBase` are its own). Relic set bonuses: only unconditional
  ones are copied (no `when`, no function values), so Musketeer 2pc ATK yes, Basic ATK DMG no (lee 2026-12-20:
  in-combat conditional passives are not inherited unless the set names memosprites, like Hero / Poet 4pc). Buffs on the
  memomaster are NOT copied: effects that say "the wearer and their memosprite" put their own copy on it.
- It is in `api.allies()` and `api.adjacent()`, so "all allies" buffs and auras reach it, and enemies can
  attack it by aggro. Its HP stops at 1, unless its MemospriteDef has `diesAtZeroHp` (Netherwing, Little Ica), and hits on it stay out of the
  survival results (`hpEvents`). With `fixedMaxHp` (Netherwing's 34,000) Max HP buffs do nothing to it; the other stats of
  the same buff still count. Only Netherwing has it; other memosprites get every Max HP buff (lee 2026-12-22).
- Max HP, one rule for Evey, Mem, Little Ica and Garmentmaker (lee 2026-12-22): the base is a share of the memomaster's Max HP
  BEFORE the battle (`api.sheetTotal(owner, 'hp')`), whenever it is summoned. In-battle Max HP buffs count when they reach the
  memosprite itself, so nothing counts twice.
- When any buff leaves a character or memosprite, the engine cuts its current HP to its Max HP (`dropBuff`). Not an HP loss. An aura
  that ends must do this for its own targets (After Rain).
- Its turns are REAL turns (`memospriteTurn`): `turnStart` / `turnEnd`, buff countdowns, turn-start DoTs. On its
  turn it calls `def.action(memo)` and acts through `api.memospriteAct(memo, action)`: target choice
  (`action.wanted` first), `beforeAction` / `beforeAttack`, `run`, Energy (`action.energy`, 10 for Memosprite
  Skills) to the MEMOMASTER, `afterAttack`, `afterAction`. The action is logged as kind `'memosprite'` under the
  memomaster (`actorId`), and all its damage counts for the memomaster in the results (`creditOf`).
- A joint attack (Aglaea's Enhanced Basic ATK, Castorice's Enhanced Skill, the Trailblazer's Enhanced Basic ATK) is
  TWO attacks inside ONE action (lee 2026-12-22). The memomaster's kit deals its own hits, then calls
  `api.memospriteHalf(memo, pickTargets, hit)`, which ends the first attack and starts the memosprite's. The events are:

  ```
  beforeAction (memomaster)
    beforeAttack (memomaster) -> hits -> afterAttack (memomaster, its hits)
    beforeAttack (memosprite) -> hits -> afterAttack (memosprite, its hits)
  afterAction (memomaster)
  ```

  That order is the whole rule, no kit needs an exception:
  - `afterAttack` with any ally = twice (Robin, Tribbie, The Herta, Feixiao, Luocha, Super Break, ...). Only a follow-up
    it queues comes once (`oncePerAction`, section 5a).
  - The memosprite's half hits what is still alive among the ability's targets, and never picks new ones. With none left
    there is no second attack (lee 2026-12-22). Known difference: in the live game defeated enemies stay until the action
    ends, so the second half still fires its on-attack effects (Energy, stacks) on them. To copy that,
    `memospriteHalf` would have to report hits of 0 DMG on the defeated targets.
  - `afterAttack` with one unit's id = once (Jade's Debt Collector, Tingyun's Benediction, March 7th's Shifu).
  - `slot` in an attack event = once: the memosprite's half has no `slot`, because only the memomaster used an ability
    (Hanya's Burden).
  - `beforeAction` / `afterAction` = once (Yukong A6, Castorice A2, The Hell Where Ideals Burn), and only the
    memomaster's turn ticks buffs.

  Mem's hits in the Trailblazer's Ultimate are not a joint attack: Mem is the only attacker (`attackerOf(unit, hits)`).
  Use `memospriteAttacked(owner, info)` (kits/helpers.ts) for "after the memosprite attacks".
- `api.removeMemosprite(memo, reason)`: off the field and timeline, its buffs dropped, `memospriteRemoved`
  fires (Garmentmaker's countdown, "When Mem disappears"). `memospriteOf(owner)` / `memomasterOf(memo)`.
- `simulate()` leaves memosprites out of the unit list (like summons); the UI shows their actions as
  "Memosprite". Tie on the timeline: a memosprite goes right after its memomaster (lee confirmed 2026-12-20, like summons).
- `api.sheetTotal(unit, stat)` / `getStat(..., { sheetOnly: true })`: the pre-combat stat sheet only (no buffs,
  no auras), for "from Aglaea's pre-combat SPD" and "before entering battle".
- lee 2026-12-20: heals, shields, team buffs and team Action Advances reach memosprites; Energy and "ally
  characters" effects (Robin's Ultimate advance) do not. Garmentmaker and Mem stop at 1 HP (no downs), but kit
  self-destructs (Garmentmaker's countdown) still remove them.
- Stat `spdBase` (Time Woven Into Gold "base SPD +12"): SPD = (base + spdBase) x (1 + SPD%) + flat SPD.
- `damageDealt { result }`: fires for EVERY damage instance (hits, Additional DMG, Break and Super Break, DoTs,
  True DMG), after `afterHit`. Mem's Support follows it.
- True DMG: a request with tag `'trueDmg'` and `fixedDamage` deals exactly that and skips `beforeHit` /
  `afterHit` (no on-hit effects, no loops), but still fires `damageDealt`.

## 5s. DEF locked at 0, killing blows, two abilities in one slot (3.1 batch)

Mydei (3.1) needed three small additions:

- Buff flag `'zeroDef'` (`ZERO_DEF_FLAG` in core/types.ts): while a unit has a buff with it, `total(unit, 'def')`
  (and the DEF used for DEF-scaling hits) is 0 whatever DEF bonuses it has ("DEF remains at 0" in Vendetta).
  `sheetTotal` is not changed. Enemy hits on the unit then use DEF 0 in the mitigation formula.
- `attacked` now carries `wouldKill`: the part of the hit that got past Shields was at least the HP the target had
  before it, so it would have downed the target if HP did not stop at 1. Unlike `hpReduced.wouldKill`, it is also
  true when the target was already at 1 HP and lost nothing (Mydei's "when receiving a killing blow").
- `AbilityDef.displayName(ctx)`: the timeline label for one use of an ability, when one slot plays two abilities
  (Mydei's Enhanced Skill is "Kingslayer Be King" on his turns and "Godslayer Be God" in his extra turn).

## 5t. Memosprites that die, HP past the 1 HP floor, borrowed scaling stats (3.2 batch)

Castorice (3.2), her memosprite Netherwing, and Anaxa needed these additions (with lee's answers of 2026-12-21):

- `MemospriteDef.diesAtZeroHp`: this memosprite really loses HP down to 0 (everyone else stops at 1). Enemy hits
  and `consumeHp(unit, amount, label, by, { canDeplete: true })` can take it to 0; `hpReduced` fires with
  `unit.hp === 0`, and once the handlers ran the engine removes it (reason "HP 0") unless a handler already did
  (Castorice's kit plays "Wings Sweep the Ruins" there first).
- Event `hpOverflow { unit, amount, cause, by }`: the part of an enemy hit (after Shields), of shared-out damage or
  of an HP cost that the 1 HP floor stopped. It fires after `hpReduced`, and also when the unit was already at 1 HP.
  Netherwing takes this at 500% ("Mooncocoon Shrouds the Form").
- `consumeHp(..., { ofCurrentHp: true })`: the cost is X% of CURRENT HP (Castorice's and Mydei's Skills). Such a
  cost has no unpayable part (at 1 HP it is 0, lee), so it never fires `hpOverflow`.
- Event `enemyActionEnd { unit, extra }`: an enemy's action is over (also when it died before acting). With
  `afterAction` it covers "after any unit takes action" (Contained Dark Tide's reset, one HP-loss event per action).
- `DamageRequest.scalingFrom`: read the scaling stat from another unit. Netherwing's hits keep Netherwing as the
  attacker (its own buffs, DMG Boost, CRIT, RES PEN) but deal "X% of Castorice's Max HP".
- "Deals X% of the original DMG" multiplies per source (lee 2026-12-25, until then it was one additive bucket): Castorice E1 140% with
  Evernight E1 150% is x2.1. Stacks of one effect still add up (Feixiao E1). Two ways in: `DamageRequest.finalMultiplier`
  (per hit; kits MULTIPLY it: `(req.finalMultiplier ?? 1) * 1.4`; Acheron, Feixiao E1, Tribbie E2, Castorice E1) and
  the stat `finalDmgBoost` (everything the holder deals, Anaxa E6; `sumStat` multiplies it). It applies to normal hits, Break DMG, Super
  Break, the Weakness Break hit and Break DoT / Freeze / Entanglement ticks; not to fixed / True DMG.
- HP-loss packets (lee 2026-12-22): `hpReduced.packet` numbers what is lost at the same moment. Each HP cost
  (`consumeHp`) is one packet, each enemy attack is one packet (all its targets, distributed damage), and
  `api.asOneHpLoss(fn)` makes one packet of a drain of several allies (Castorice's Skills, Jingliu). What a handler
  passes on inside it (Mooncocoon) joins the same packet. "When allies lose HP" effects count packets.
- Fix: `ownRecord` damage from a memosprite during someone else's action no longer loops forever (the record is
  filed under the memomaster, whose id never matched the memosprite's).

## 5u. Memosprites outside the Action Order, damage without overkill (3.3 batch)

Hyacine (3.3), her memosprite Little Ica, and Cipher needed these additions:

- `MemospriteDef.offTimeline`: the memosprite never enters the Action Order ("maintains 0 SPD"). It has no real
  turns; it only acts when the kit grants an extra turn (`api.queueExtraTurn(memo, { front: true })`, which runs
  `MemospriteDef.action`) or calls `api.memospriteAct`. Action Advance / Delay and SPD changes do nothing to it.
- `api.countDownBuffs(holder)`: takes 1 turn off every buff and debuff on the holder that counts the holder's own
  turns, outside a real turn. Little Ica calls it after each of its abilities. Buffs that count on their caster's
  turns are not touched.
- `DamageResult.hpLost`: the HP the target really lost, so `damage` minus overkill. Set for normal hits, the
  Weakness Break hit and DoT / Break ticks. Cipher's tally reads it ("Overflow DMG will not be tallied").
- `MemospriteAction.slot`: `'memoSkill'` (default) or `'memoTalent'`. It becomes the action's slot in
  `beforeAction` / `afterAction` and in the results, so "when the memosprite uses Memosprite Skill" effects skip a
  Memosprite Talent attack (Castorice's Wings Sweep the Ruins).

## 5v. Leaving the field with frozen gauges, turns with a chain of Skills (3.4 batch)

Phainon, Saber and Archer (3.4) needed these additions:

- `api.departTeammates(by)` / `api.returnTeammates(by)` (Phainon's Territory). Step by step, `departTeammates`:
  1. takes every teammate, their memosprites, summons and countdowns off the timeline and **remembers the distance**
     each one still had to cover (`frozenGauges`); a unit that was already off it (Robin in Concerto) stays off;
  2. gives characters and memosprites a buff with the flags `departed` (enemies and abilities cannot reach them, see
     5o) and `cannotAct` (the queue skips their Ultimates, follow-ups and extra turns; the entries stay in line);
  3. takes `by` off the timeline too, because Khaslana "does not enter his own turn";
  4. if it happened during an ally's turn (`by`'s own turn included), makes that ally's buffs last 1 turn longer (only
     buffs that count the ally's own turns) and ends the turn. An extra turn queued with `sameTurn: true` (Boothill's Enhanced Basic ATK) is dropped with it.

  `returnTeammates` undoes it: everyone gets the remembered distance back. A unit that wanted to rejoin in between
  (Moze when his Prey dies) keeps its new gauge for that moment.
- While a unit cannot act, the same follow-up (same `label`) waits in the queue at most once (in
  `queueFollowUp`, confirmed by lee 2026-12-22).
- `AbilityDef.pressedInTurn` (Phainon's Ultimate): when it is ready after an ability in an ally's real turn,
  `playUltsPressedInTurn` plays the line up to and including it **before** the turn-end countdowns. All other Ultimates
  still wait for the end of the turn, so nothing changes for teams without him.
- `AbilityDef.adjacentAllies` (Huohuo's Skill): the allies next to the target are in `ActionInfo.targets` too.
- `SummonDef.liveSpd`: a countdown whose SPD the kit computes and the engine reads again after every buff change.
  `SummonDef.takesOwnerAdvance`: while the owner is off the timeline, Action Advance / Delay on the owner moves the
  owner's next countdown instead. Khaslana's extra turns are 8 countdowns with both.
- `AbilityDef.endsTurn` can be a function, asked after every use, and `AbilityDef.queueBetween: true` lets the action
  queue play between two uses in one turn. Archer's Skill has both: Skill, waiting Ultimates and follow-ups, Skill, ...
- `AbilityDef.isAttack`: for one ability slot that is sometimes an attack and sometimes not (Foundation / Calamity).
  When it returns false there is no `beforeAttack` / `afterAttack`, so "after attacking" effects stay quiet.
- `QueuedAction.slot` and `kind`: a queued action that is really part of an ability (Khaslana's final hit) shows up as
  that ability in the timeline and results, without counting as a newly used Ultimate.
- Events `energyOverflow` (Energy lost to the maximum; Saber stores it) and `energyReceived` (a teammate gave Energy,
  also to a unit with no Energy bar, even when "20% of Max Energy" is 0 for it; Phainon turns it into Coreflame). `gainEnergy` got `evenDeparted` for Energy that
  comes from a buff the unit already holds (Tingyun E2, Bailu E1).

## 5w. Coup de Main, DoTs on demand (3.5 batch)

Cerydra and Hysilens (3.5) needed these additions:

- **Coup de Main** (`useInTurn`, called by `characterTurn` instead of `performAbility`; the doubling itself is `withCoupDeMain`). When the acting ally has a buff with
  the flag `coupDeMain`, used a Skill (`skill` / `enhancedSkill`) with an enemy target type, and `AbilityDef.isAttack` does
  not say no:
  1. event `coupDeMain` with `phase: 'start'`;
  2. the copy: a normal `performAbility` with `ActionInfo.copy: true` and " (Coup de Main)" in its name. While it plays,
     `api.isCopy(unit)` is true. The Skill Points are paid here, once: Skill Points the copy gives back (Archer's E1) do
     not overflow, and a lost original is not refunded. `gainSP` ignores what the original would pay;
  3. replacements for defeated enemies arrive;
  4. the original, if the unit can still use it (`canUse`) and an enemy is left;
  5. event `coupDeMain` with `phase: 'end'`.

  Both are ONE action choice of one turn: no Ultimate or follow-up plays in between, and buffs count down once.
- `QueuedAction.uses: 'skill'` (Seele's automatic Skill): the queued action counts as a use of that ability. Events carry it
  as `slot`, so it gives Cerydra Charge, and `withCoupDeMain` plays it twice when Peerage is active. No Skill Points, no Energy.
- `api.useAbility(unit, slot, target)`: an ability outside a turn, without Skill Points (kind `technique`).
- `api.triggerDot(holder, buff, dot, { label, times, detonated })`: DoT DMG of a debuff that has no turn-start tick of its
  own. One timeline entry for all `times`, one `dotDamage` event for each.
- Event `turnStartDots`: after all DoTs of an enemy's turn start, before it recovers from Weakness Break.

## 5x. A summon that acts for someone else (3.6 batch)

Dan Heng • Permansor Terrae's Souldragon is summoned FOR an ally (the Bondmate), but its Shields and Follow-Up ATK are his:

- `SummonDef.actor`: `summonTurn` logs and events the action as this unit's (`ActionInfo.unit`), so "after an ally's
  Follow-Up ATK" effects see Dan Heng. Everything about HAVING the summon stays with the owner: `ownerId`, the tie-break
  on the timeline, `departTeammates` (Phainon's own Souldragon stays in his Territory) and "only while the owner is alive".
- `SummonDef.isAttack(summon)`: false = no `beforeAttack` for this turn (the normal Souldragon only Shields).
  `afterAttack` already came only when something was hit.

Evernight needed one small addition after lee's review:

- Event `memospriteSkill { unit }`: a memosprite uses a Memosprite Skill. `memospriteAct` sends it once per action. A kit that uses
  several in one action calls `api.anotherMemospriteSkill(memo)` for each further one (Netherwing's Breaths and Claw).

## 5y. Out-of-Bounds memosprites, filled Ultimates, Super Break without a Break (3.7 and 3.8 batch)

Cyrene's memosprite Demiurge (3.7) is on the field, but nobody can select it:

- `MemospriteDef.outOfBounds`, copied to `UnitState.outOfBounds`. Enemy attacks skip it (`enemyTurn`, AoE too), `adjacent()` leaves it
  out of the row, and `heal` and `consumeHp` do nothing on it. Buffs and auras for "all allies" reach it.
  Kits that look for an ally to heal or shield filter with `canBeSelected(u)` (helpers.ts).
- `activateUlt(unit)`: fills an Ultimate. Energy goes to the maximum as fixed Energy (no ERR), an own resource to its cost.
- `UltResource.maxNow(ctx)`: a maximum that can change during the fight (Castorice's Newbud, 100% or 200%). `gainResource` asks it.
- `refreshSpeeds()` also runs when a memosprite comes or goes, for auras such as "SPD +8% while the memosprite is on the field".

The Dahlia (3.8) changes how Toughness is used:

- `reduceToughness(source, target, amount, { fixed: true, element? })`: a fixed Toughness Reduction. Weakness Break Efficiency does
  not change it and the enemy needs no matching Weakness (lee 2026-12-23). It can Break the enemy. It is not part of a hit, so it turns into no Super Break.
- `UNBROKEN_SUPER_BREAK_FLAG`: a buff flag. While an ally holds a buff with it, Super Break also works on enemies that are not
  Broken. The engine does not read it. Every Super Break source asks `superBreakToughness(api, result)` (helpers.ts), which returns the
  Toughness that may be converted, or 0.
- Event `openingAttack { unit, hits }`: once, after the first `waveStart`, when `unit` started the fight with an attack Technique. `hits`
  is what that attack really took off each Toughness bar. The Dahlia's Technique, her Talent and Fugue's Talent convert it.

## 5z. Punchline, Aha and Elation DMG (4.0 batch, the Path of Elation)

All of it lives in one block of `battle.ts` ("Punchline, Aha and Certified Banger") and starts only when somebody on the team has an
`elationSkill`. The rules come from the wiki pages Punchline, Aha Instant, Certified Banger and Elation DMG.

**Elation DMG** (`elationDamage` in `core/damage.ts`) has its own formula. A hit with the tag `'elation'` uses it:

```
7535.107 (Lv80) x ability multiplier x CRIT x (1 + Elation) x (1 + 5P / (P + 240)) x (1 + merrymake) x DEF x RES x Vulnerability x mitigation x Broken
```

- No ATK, no DMG Boost and no Weaken. `P` is the Punchline taken into account: 20 = x1.38, 60 = x2, 240 = x3.5, never above x6.
- Elation Skills use the team's Punchline (or Aha's fixed amount), everything else the holder's Certified Banger.
- `DamageRequest`: `punchline`, `elationFrom` (use this unit's Elation: Great Boon), `notAnAttack` (no Entanglement stack).

**The loop of a fight:**

1. `enterElation()`, after `waveOpening` and before `battleStart`: 1 Punchline and 20 Certified Banger per Elation character, and Aha joins the timeline.
   Aha is a countdown unit with the id `aha`. SPD (`ahaSpd`, live) = 80 + 1/5, 1/10, 1/20, 1/40 of the Elation characters' SPD, fastest first.
2. Kits add Punchline with `gainPunchline`. The team shares one number (`api.punchline`).
3. Aha's turn is an **Aha Instant** (`playAhaInstant`): crowd control on the Elation characters goes away, then every Elation Skill
   plays, by `CharacterKit.participantId`. Ultimates, follow-ups and extra turns wait in the queue until it is over.
4. Every Elation character on the field (not in someone's Territory) gets **Certified Banger** with the Punchline taken into account. Each one is its own buff (flag
   `CERTIFIED_BANGER_FLAG`, amount in `data.punchline`) with its own 2 turns; helper `certifiedBanger(unit)` adds them up.
5. All Punchline is consumed. Then the team gains 1 per Elation character in the team again, on the field or not, and that counts as
   gained Punchline (Ever-Glorious Magical Girl).

- Aha's turn fires no `turnStart` / `turnEnd`. It is nobody's turn, so "once per turn" and "in the same turn" effects do not reset.
- `queueAhaExtraTurn(by, fixed)` (Yao Guang's Ultimate): an Aha Instant at the back of the action queue with a fixed Punchline. Step 4
  runs with that amount, step 5 does not. `api.ahaInstant` tells a kit which Instant is going on (`{ fixedPunchline, by }`).
- Events: `punchlineChanged`, `ahaInstantStart`, `ahaInstantEnd`.
- `countAsSpSpent(by, n)`: a payment that counts as consumed Skill Points without taking any (Sparxie's Thrill). `spChanged` carries
  `offset: true`.
- `AbilityDef.notCounted`: "not considered as using a Skill". The action events carry no `slot`, so nothing that looks for a Skill reacts.
- Phainon's Territory (5v) holds Aha back while every Elation character is away.

Not built: "Let There Be Laughter", what Aha does without any Elation Skill in the team. The "Faces of Elation ★" Traces came with
Aeon ★ Aha (4.7), see 5zf.

## 5za. Elation Skills without Aha, Base RES and the respawn brake (4.2 batch)

- `queueElationSkill(unit, { fixedPunchline? })`: one unit uses its own Elation Skill once, without Aha (Trailblazer (Elation)'s
  Ultimate, Evanescia's E1). A new entry type of the action queue (5a): it goes to the back of the line and waits while no enemy is on the
  field. It is no Aha Instant: no `ahaInstantStart` / `ahaInstantEnd`, no Certified Banger for the team, and the Punchline stays.
- `api.fixedPunchline`: the fixed amount of the Elation Skill going on, from an extra turn of Aha or from `queueElationSkill`. Kits
  read it with `elationSkillPunchline(api)`.
- `gainCertifiedBanger(unit, amount)`: a kit gives Certified Banger. Every gain is a state of its own with its own 2 turns.
- `UnitState.participantId`: copied from the kit, for "a teammate with a lower Participant ID" (Evanescia's A2). Only characters with an
  Elation Skill have one (`hasElationSkill` in `src/kits/elation.ts`).
- `baseRes(unit, element)`: the RES before every buff and debuff (Silver Wolf LV.999's E6 sets it to 0).
- `notAnAttack` hits no longer turn a queued action into an attack. If an action has only such hits, there is no `afterAttack` (Top Loot
  Box).
- `AbilityDef.notCounted` can be a function: the second half of an interrupted Enhanced Basic ATK is not a second use.
- **Respawn brake** (`MAX_RESPAWN_CHAIN` = 50): kills give Energy, and respawning mobs come back at once. A character whose attacks pay for
  the next attack (Evanescia E6 against 5 mobs) would never stop. After 50 steps of the queue without any Action Value passing, the
  replacements wait for the next turn. Normal fights stay far below that (Silver Wolf LV.999 with Sparxie reaches about 20).
- `getStat` skips every buff and aura that has nothing to do with the stat it reads. Same numbers, about 4 times faster in long fights.

## 5zb. Ultimates that count as Follow-Up ATKs, DMG reductions multiply (4.3 batch)

- `ULT_AS_FOLLOW_UP_FLAG` (`core/types.ts`): while a character has a buff with this flag, the Ultimate DMG of its Ultimates also gets the
  tag `followUp` (Mortenax Blade's E2). `dealDamage` adds it before the first `beforeHit` handler, so the order of the team does not
  matter, and `afterAttack` lists both tags. `info.kind` stays `'ult'`: a kit that means "my own Follow-Up ATK and nothing else" checks
  `kind === 'followUp'` instead of the tag (Jade's Charge).
- **DMG reductions multiply** (wiki, "DMG Mitigation"): `sumStat` combines `dmgReduction` as `1 - (1 - a) x (1 - b)`, for enemies and
  for allies. Before 4.3 they were added up, so 90% and 50% meant no damage at all; now 5% gets through.

## 5zc. Assist Skills, follow-ups of two characters (4.4 batch)

- **Assist Skill** (Himeko • Nova): an ability its owner lends to the team. The kit calls `api.offerAssistSkill(self, { wants, use })` once.
  At the start of every character's action choice `characterTurn` asks `wants(user, extraTurn)`. True = the turn is spent on the Assist
  Skill: `use(user)` pays for it and calls `api.queueAssistSkill(self, { user, front: true })`. Nothing else happens in that turn, so its
  end (countdowns included) comes first and the attack plays from the action queue right after it (wiki: "launched in an Extra Turn").
  - The attack is the owner's ability slot `assistSkill`: its ATK, its buffs, its damage in the results. `AbilityDef.countsAs: 'skill'` makes
    events say `slot: 'skill'`, so "after using a Skill" effects of the owner work without a change. `ActionInfo.assist` marks it, and
    `HitInfo.slot` stays `assistSkill` for "Assist Skill DMG" bonuses. Its level is the Talent's.
  - `queueAssistSkill` without `user` is a free one; `cause` is a word of the kit's own for what launched it.
  - Himeko • Nova's free ones are queued with `first: true` (lee 2026-12-24): right after the action that filled the counter, before every
    Ultimate, follow-up and extra turn that waits, the user's extra turn from A4 included. Only beams of her own Ultimate that wait for the next
    enemies come before them: that Ultimate is not over (`BEAMS_WAIT` in the kit). To send them to the back of the line again, drop
    `first: true` in `launchFree`.
  - It starts a Coup de Main like any Skill on enemies.
  - `CharacterKit.actsAutomatically` = this character's action cannot be chosen (Gilgamesh, Mydei in Vendetta), so it is not asked.
- **Joint Follow-Up ATK** (`QueuedAction.joint`, Archer + Rin, Saber + Gilgamesh): several attacks of different characters in one follow-up
  action. Every part has its own `afterAttack`, timeline entry and damage credit; `beforeAction` / `afterAction` fire once, for the unit
  that queued it, and `oncePerAction` follow-ups still queue only once.
- **Rin saves Archer's chain**: her Joint Follow-Up ATK sets `CIRCUIT_HOLD` on Archer, which skips his next check for Skill Points once. The attack
  plays, gives its 4 Skill Points, and the check after the queue decides whether Circuit Connection goes on.
- **Territories**: a kit whose Territory is up all the time sets `self.data[TERRITORY]`; `permanentTerritory(ctx)` (helpers.ts) is the check in
  the Ultimates of Phainon and Castorice.
- `ultEnergySpent(ctx)` (helpers.ts): the Energy an Ultimate really consumed.

## 5zd. Songbirds, Special Guest and a faster Aha (4.5 batch)

- **A memosprite that waits** (Robin • Summeretto's Songbirds): the kit takes it off the timeline right after `summonMemosprite`
  (`leaveTimeline`), so it stands on the field without turns, and brings it back with `rejoinTimeline(memo, 1)` when Fever starts. A memosprite
  that rejoins keeps its place on ties, right after its memomaster.
- `MemospriteDef.spdFlat`: bonus SPD next to the base `spd`. SPD% buffs multiply only `spd` (wiki: the Songbirds have a base SPD of 171).
- `NO_ALLY_ADVANCE_FLAG` (`core/types.ts`): while a character has a buff with this flag, `advanceAction` does nothing when it, its memosprite or its
  summon is the `source` and the target belongs to another character of the same side. No `actionAdvanced` event is sent. So always pass `source`.
- `UltResource.maxNow` works for Energy too, and `maxEnergy(unit)` returns the maximum of this moment. Energy above a maximum that has dropped is
  kept but does not grow (her E6: 280 in Fever, 140 outside).
- `addAhaSpd(amount)`: more SPD for Aha until the next Aha Instant ends. Several calls add up.
- `queueElationSkill(unit, { after })`: runs right after that Elation Skill. Aventurine • Waveflair prepares "All In!" only after his own ones.
- `dealElation(..., { followUp: true })`: the hit has the tags `elation` and `followUp`, and so does the attack in `afterAttack`.

## 5ze. Repellency, an extra turn with its own rules, a teammate's stats (4.6 batch)

- **Blocking part of a hit** (`damageIncoming`, Pearl's Repellency): fires in `takeEnemyDamage` after DEF, RES and DMG reduction and before Shields, for
  hits and for the DMG Fu Xuan's Matrix moves to her. A handler calls `block(source, amount, label)`; it returns what was really blocked. The
  survival results count it as absorbed by `source`. `damage` in `attacked` stays the full hit. HP costs never come here.
- **`queueExtraTurn(unit, { onStart, onEnd })`**: runs right before and right after exactly this extra turn. `extraTurnStart` / `extraTurnEnd` fire for
  every extra turn, so they cannot tell Pearl's from Seele's.
- **`gainCertifiedBanger` returns the new state**, so a kit can take exactly that one away again (`removeBuff(unit, buff.def.id)`). Punchline is taken
  away with a negative `gainPunchline`; "for every Punchline gained" effects only look at `delta > 0`.
- **`CharacterKit.certifiedBanger: { max }`**: this character's Certified Banger has no duration and stops at `max`. The engine cuts the gain before the
  buff exists, so Evanescia can only take half of what was really gained.
- **`DamageRequest.statsFrom`** (Elation DMG only, `dealElation(..., { statsFrom })`): CRIT Rate, CRIT DMG, Elation and RES PEN of another unit. DEF
  ignore, merrymake, Punchline and the credit stay the source's. `elationFrom` (Great Boon) still changes only the Elation.

## 5zf. Aeon ★ Aha: Aha's base SPD, the last Elation Skill, Faces of Elation (4.7 batch)

Two names that are easy to mix up: **Aha** is the unit on the Action Order that starts the Aha Instants (5z), **Aeon ★ Aha** is a playable character
(kit `aeonaha`).

- **`CharacterKit.setsAhaBaseSpd`**: with this character in the team, `ahaSpd()` starts from the character's base SPD (`spdBase` from the light cone
  included) instead of 80. The shares of the Elation characters' SPD come on top as before.
- **`CharacterKit.elationSkillLast`**: this Elation Skill is always the last one of an Aha Instant, whatever its Participant ID.
- **`advanceAha(pct, source)`**: Action Advance for Aha. Kits cannot use `advanceAction` for that, because `allies()` never lists Aha.
- **`AhaInstant.taken`**: the Punchline the Instant took into account, set before `ahaInstantEnd`. Aeon ★ Aha gives 10% of it back.
- **`queueElationSkill`**: `before` runs right before the Elation Skill, and `fixedPunchline` may be a function that is read at that moment (Trailblazer
  (Elation)'s Plot Armor takes the highest Certified Banger of the team when it really plays).
- **`CharacterKit.certifiedBanger.maxNow`**: a maximum that changes during the fight (Pearl 50 / 75), like `UltResource.maxNow`. For Certified Banger, Energy
  and resources of their own the same rule holds now: what is above a maximum that has dropped stays, but does not grow.
- **`dealElation(..., { element })`**: Elation DMG of another Type than the source's.
- **Faces of Elation** is a normal buff on Aeon ★ Aha. `ascension(api, self)` in `src/kits/elation.ts` finds it and returns 0, 1 or 2 (2 = the values of Aeon ★
  Aha's E2). Punchline / Bliss and Certified Banger / Party Trick are the same numbers in the engine.
- **Elation Debt** needs nothing from the engine: the kit keeps it in `enemy.data.elationDebt` and calls `setHp` when current HP is above what is left of
  Max HP. It is no DMG and never shows in the results.

## 5zg. A chain of abilities, an Ultimate inside an extra turn, who buffs whom (4.8 batch)

Built for Ellen and Astra Yao (`ellen.ts`, `astrayao.ts`, their joint effect in `src/kits/zonedInOnZero.ts`):

- **`queueAbilities(steps, { front })`**: units use abilities of their own one after the other, outside their turns. A step is
  `{ unit, slot, target?, cause?, before?, after? }`. It is a normal use of that ability (`beforeAction`, `afterAttack` ... and its Energy) with the new
  action kind `'linked'`, which moves no Skill Points. `cause` is shown on the timeline in brackets.
  - Every step is an entry of its own in the action queue. So what a step puts at the front plays before the next step (Ellen's E2: Sharkboo attacks right
    after Ice Sea Diving), and fresh enemies can enter in between.
  - It does not ask `canUse`: Ice Sea Diving works without points and Cadenza Cascade without the Skill.
  - `useAbility` (3.5) stays the tool for "uses the Skill once at the start of the battle". It runs at once and must not be called during an action.
    Call it from `waveStart`, or from `waveOpening` when it must come before everything else (see 5c).
- **Slot `linkBasic`**: a Basic ATK that only such a chain uses (Minuet Pianissimo). Level = the Basic ATK's. `countsAs: 'enhancedBasic'` makes "after a Basic
  ATK" effects see it.
- **`queueExtraTurn(unit, { ultFirst: true })`**: "1 extra turn in which the Ultimate can be used". When that extra turn comes up and the Ultimate is ready and
  wanted, it is cast first and the extra turn stays right behind it. Normally an Ultimate that is ready waits behind an extra turn that was queued before it.
- **`buffProviders(unit, hit?)`**: the other allies, memosprites too, whose buff is on the unit right now: buffs (kind `buff`) and auras with a value that is not
  0. While the list is being made the function answers with an empty list, so an aura that asks for it (Ellen's A2) cannot start an endless loop.
- Helpers in `src/kits/helpers.ts`: `tallyAttacks` (the total DMG of one attack, taken out of Tribbie's E1 so Astra Yao's E1 can use it), `onTeamAttack` (once
  for every attack of the team, before its first hit; a queued follow-up fires no `beforeAttack`, so there the first hit is the sign), `notCountingItself`
  (a buff made from its giver's own live stat) and `dispelCrowdControl`.

## 5zh. The Path of Finality: Finality Chorus, Contra-Time and Contra-Break DMG (5.0 beta)

Everything here comes from the beta (nanoka build 4.8.51) and can change until release. Built for Trailblazer (Finality), Firefly • Afterflare, Hearthlorn and the reworks of Luocha, Lingsha, Boothill and Rappa.

**The team's bar and Finality Chorus** (`battle.ts`, section "Finality Energy and Finality Chorus")

- **The Leader** (`finalityLeader`) is the first Finality character in the lineup, so the one in slot 1. A Finality character has `CharacterKit.finality:
  { countdownSpd }`. Only the Leader's own rule fills the bar, only the Leader has the countdown and the Finality Skill: a kit asks
  `api.finalityLeader === self`.
- **Finality Energy** (0 to `FINALITY_ENERGY_MAX` = 1000) belongs to the team. `gainFinalityEnergy(by, amount, { fixed })` multiplies by 1 + the stat
  `finalityEnergyRate` of `by`, unless the text says "a fixed X".
- **The Finality Skill** (slot `finalitySkill`) is used like an Ultimate: no turn, for the whole bar. `queueReadyUlts` puts it in front of Ultimates that are ready at
  the same moment. `RotationPolicy.wantsFinalitySkill` can hold it back.
- The Finality Skill is no action of the character (lee 2026-12-25): its `ActionInfo` has `notAnAction`. An effect for "takes action" or "after each action" asks
  for that one flag (Trailblazer's Charge, Firefly • Afterflare's E1, Bronya's E2).
- **Finality Chorus** starts right before the Finality Skill runs (`finalityChorusStart`, "Contra-Time Overture") and ends when the Finality Countdown takes action
  (`finalityChorusEnd`). It lasts 10000 / SPD: 143 AV at SPD 70, 125 AV at SPD 80. The timeline shows both moments (`TurnMark` kind `chorus`).
  Nothing changes the countdown's SPD or place. It also goes on during Phainon's Territory (lee 2026-12-25, for now), and at exactly the same AV allies act before it, enemies after.

**Damage** (`contraBreakDamage` in `core/damage.ts`, the numbers are for Lv80)

- **Contra-Time DMG** = a normal hit with the tag `contraTime` next to its own tags. It has two more zones: 1 + `contraTimeBase`, and 1 + `contraTimeBoost`.
- **Contra-Break DMG** = 1600 x multiplier x Toughness part x (1 + Break Effect) x (1 + Break DMG increase) x (1 + `contraTimeBase` + `contraBreakBase`) x
  (1 + `contraTimeBoost` + `contraBreakBoost`) x CRIT x DEF x RES x vulnerability x mitigation x Broken (0.9 or 1). It can CRIT, and has no Type multiplier and no DMG
  Boost. The Toughness part:
  - of an ability ("X% Contra-Break DMG"): Toughness Reduction / 10, with Weakness Break Efficiency. In full also against enemies that are not weak or not Broken;
  - of a full Contra-Toughness bar and of "upgraded" Break DMG: 0.5 + Max Toughness / 40.
- **Final Amplification** (stat `finalAmplification`) is one more multiplier, 1 + the sum of all of it, for both kinds. It is no DMG Boost and no "X% of the original DMG"
  (lee 2026-12-25), so both of those multiply with it.
- "Takes X% more Contra-Time DMG" is `vulnerability` with `when: { tags: ['contraTime'] }`. Contra-Break DMG has that tag too.
- **"Upgraded"**: a buff with `BREAK_UPGRADE_FLAG` turns the holder's Break DMG (Weakness Breaks, and Talents like Boothill's) into Contra-Break DMG. It does nothing for
  Super Break DMG. `DIRECT_UPGRADE_FLAG` gives Basic ATK, Skill, Ultimate and Follow-Up ATK DMG the tag `contraTime`.
- **Converted Super Break** (lee 2026-12-26): all Super Break DMG of a character in Finality: Contra-Break (`CONTRA_BREAK_STATE_FLAG`, so its own kit put it there)
  becomes Contra-Break DMG, whoever's effect it comes from. The Super Break multiplier is dropped (lee): it is 1600 x Toughness Reduction / 10 x the zones above.
  `CONVERTED_SUPER_BREAK_BASE` in `core/constants.ts` switches to the Max Toughness formula. The kits do nothing for
  it: `upgradeToContra` in `battle.ts` adds the tags `break`, `contraTime` and `contraBreak`. The request keeps `superBreak`, because kits use that tag to skip damage that
  is no hit of the attack; stat filters do not see it any more. Level 80 bases: Super Break 3767.55, Contra-Break 1600. So a character with little CRIT and few
  Contra bonuses deals less DMG than before: a 100% Super Break needs a factor of 2.35 from those zones to break even.
- An ability's Contra-Break DMG has the tag `break`, but it is a hit of an attack. Effects that look for hits ask `isAttackDamage(req)` or
  `isBareBreakDmg(req)` (`src/kits/helpers.ts`) instead of the tag.

**Contra-Toughness** (`setContraToughness(enemy, { stacks, sourceId, multiplierBonus })`)

- It fills only while the enemy is Broken, with the Toughness Reduction it takes, but not with the hit that Breaks it. At the size of the current bar the Leader deals
  Contra-Break DMG (its own event, `contraBreak`) and the bar starts again at 0. No delay, no Break debuff, no `weaknessBreak`.
- What is more than a full bar is lost, one hit triggers Contra-Break at most once. Only Toughness Reduction that would count on a normal bar fills it: a Type the enemy is
  weak to, or an attack that ignores Weakness Types (lee 2026-12-25).
- **`recoveredToughness`** (a stat of the enemy, -0.5 = "recoverable Max Toughness -50%") makes the bar smaller that the enemy gets back when it recovers
  (`UnitState.toughnessBar`). `maxToughness` never changes, and damage formulas use that one.
  The first time an enemy is Broken, Contra-Toughness still fills up to the full Max Toughness, the smaller bar counts from the first recovery on (lee 2026-12-25).
- `reduceToughness` (Toughness without DMG) fills the bar of a Broken enemy too.
- Every `setContraToughness` with a layer fires `contraToughnessApplied`. A layer with `countsAsWeakness: true` counts as an added Weakness for The Dahlia's A6 (SPD +30%),
  although the enemy gets no Weakness. Firefly • Afterflare sets it only as the Leader, for the enemies that are there when Finality Chorus starts (leak of 2026-12-30, rules confirmed by lee).

**Toughness Reduction as a number** (Firefly • Afterflare): `DamageResult.toughnessReduction` is what the hit itself has, after Weakness Break Efficiency, whatever the enemy's
Weaknesses and what was left of its bar. `toughnessDealt` stays the part that really counted.

**Joint Follow-Up ATK**: its hits have the tag `jointFollowUp`, so a light cone can boost only them (`when: { tags: ['jointFollowUp'] }`, see `lightcones/finality.ts`).

**Cannot be advanced** (Hearthlorn's Voyage): while a unit has a buff with `CANNOT_BE_ADVANCED_FLAG`, `advanceAction` only works for it when the unit itself is the
`source`, so his own Eagle of Twilight Line or Dance! Dance! Dance! do advance him and a teammate's Dance! Dance! Dance! does not (lee 2026-12-30, a beta change). Delays still work.

**Weakness Protected**: a buff with `WEAKNESS_PROTECTED_FLAG` locks an enemy's Toughness. No enemy has one yet.

## 6. Things to verify (search the code for `GUESS`)

Open, the 5.0 beta: the guesses in `meta.guesses` of `trailblazer-finality.ts` and `firefly-afterflare.ts`. lee's answers so far (2026-12-25) are
built in already and listed in their `meta.notes`. Tests are in `src/kits/__tests__/v5-0.test.ts`, `v5-0-firefly.test.ts` and `src/core/damage.test.ts`.

Confirmed by lee on 2026-12-23 (the 4.8 batch): all 48 guesses of Ellen, Astra Yao, Zoned In on Zero and the two light cones, now in their `meta.notes`. Tests
are in `src/kits/__tests__/v4-8.test.ts`. Changed in the review: Ellen's Technique does nothing when a teammate starts the fight, Astra Yao's Skill and A2
leave out converted ATK (her own Skill's too), and Syncopation comes before the hits of a Follow-Up ATK as well. To check again if a test turns up: does the
ATK of her own Skill count toward the 4,000 ATK of her A2?

Confirmed by lee on 2026-12-23 (the 4.7 batch): all guesses of Aeon ★ Aha, the two light cones and planar sets, and the "Faces of Elation" lines in the 7 other
Elation kits, now in their `meta.notes`. Tests are in `src/kits/__tests__/v4-7.test.ts`. Two readings to check again if a clip or test turns up: Evanescia's A2
leaves Aeon ★ Aha's Certified Banger alone (player testing, against the plain text), and no damage test of Elation Debt was found.

"At most once after a gap of every N turns" (Upon the First Echo of "Aha") is not "once every N turns": N turns are skipped after the one that triggered it.

Confirmed by lee on 2026-12-23 (the 4.6 batch): all guesses of Pearl, Colors for Tomorrow, Dreamlit Actor and The Edacious Heretic, now in their
`meta.notes`. Tests are in `src/kits/__tests__/v4-6.test.ts`. Two readings rest on the wiki and one guide, not on a damage test of our own: the 60% and 240%
use Pearl's Certified Banger, and her Elation Skill's extra DMG the attacker's (0 for somebody without any).

Confirmed by lee on 2026-12-23 (the 4.5 batch): all guesses of Robin • Summeretto, Aventurine • Waveflair and their light cones, now in
their `meta.notes`. Tests are in `src/kits/__tests__/v4-5.test.ts`. Two readings to check again if a clip or test turns up: her Skill gives no Vibes
when it summons Bessie, and the SPD bonus of her E4 stays the same during a Fever.

One order to check again if a test turns up: an Assist Skill hits after its user's turn has ended, so an E0 Bronya's 1-turn Skill does not
cover Himeko • Nova's own one (see the TODO in `himekonova.ts`).

Confirmed by lee on 2026-12-23 (the 4.4 batch): all guesses of Himeko • Nova, Rin Tohsaka, Gilgamesh, their light cones and the two
planar sets, now in their `meta.notes`. Tests are in `src/kits/__tests__/v4-4.test.ts`.

One line to watch: Trailblazer (Elation)'s A6 adds up without a maximum, because its text names none (see `meta.notes`).

Confirmed by lee on 2026-12-23 (the 4.3 batch): all guesses of Mortenax Blade, Reforged in Hellfire, As Navigator Isee Sees It and
Divine-Querying Master Smith, now in their `meta.notes`. Tests are in `src/kits/__tests__/v4-3.test.ts`.

Confirmed by lee on 2026-12-23 (the 4.1 batch): all guesses of Ashveil, The Finale of a Lie, Elation Brimming With Blessings, Punklorde
Stage Zero and City of Converging Stars, now in their `meta.notes`. Tests are in `src/kits/__tests__/v4-1.test.ts`.

Confirmed by lee on 2026-12-23 (the 4.0 batch): all guesses of Yao Guang, Sparxie, the 6 light cones, the 2 cavern sets and the
engine, now in their `meta.notes`. Tests are in `src/kits/__tests__/v4-0.test.ts`.

Confirmed by lee on 2026-12-23 (the 3.7 and 3.8 batch): all guesses of Cyrene, The Dahlia, their light cones and the two planar
sets, now in their `meta.notes`. Tests are in `src/kits/__tests__/v3-7.test.ts` and `v3-8.test.ts`.

Confirmed by lee on 2026-12-22 (the 3.6 batch): all guesses of Evernight, Dan Heng • Permansor Terrae, their two light cones
and the two cavern sets, now in their `meta.notes`. Tests are in `src/kits/__tests__/v3-6.test.ts`.

Confirmed by lee on 2026-12-22 (the 3.5 batch): all guesses of Hysilens, Cerydra and the three light cones, now in
their `meta.notes`. Tests for the points lee asked to guard are at the end of `src/kits/__tests__/v3-5.test.ts`.

Confirmed by lee on 2026-12-22 (the last pass):

- The auto-play rule of 20 older kits (Seele, Bronya, Feixiao, most of the 1.0 roster, Silver Wolf, Guinaifen) stays as it is. Most
  have no `policy` of their own and use `defaultPolicy` (runtime.ts): Skill whenever there is a Skill Point, Ultimate as
  soon as it is ready.
- Several Ultimates ready together: the ones that give Energy wait for the allies who get it, and a custom order beats that (section 5a).
- Survival results: "support" = healing without overheal + damage absorbed by Shields; "damage taken" = the full hit,
  including the part Shields absorb.
- A newly picked limited 5-star starts at E0 and its light cone at S1 (src/ui/rarityDefaults.ts).

Confirmed by lee on 2026-12-22 (the open-guesses list):

- Shields do not add up (section 5). The biggest one gets the credit in the survival results.
- A memosprite that is hit gives its memomaster the hit Energy (twice if both are hit), and its kills give the
  memomaster the 10 kill Energy. Energy Regeneration Rate applies to both.
- Attack Techniques (`CharacterKit.attackTechnique`) reduce 20 Toughness (Rappa 30), only for the one character who
  starts the fight (`api.startsFight`).
- A hit that empties the Toughness bar and also kills is still a Weakness Break: it deals its Break DMG (overkill: it
  counts as damage, `hpLost` is 0) and fires `weaknessBreak`. `unitDefeated` comes first, but the dead unit keeps its
  rank, Toughness and buffs, so "on Break" effects can still read them. No delay and no Break debuff.
- A kit Freeze gives its 50% Action Advance after EVERY lost turn.
- Multi-hit attacks follow the wiki's hit splits for DMG and Toughness (`multiHit` / `splitHits`). Per-attack effects
  (Energy, Additional DMG, "after attacking") still happen once.
- When several attack Techniques are on, the first in lineup order starts the fight; the others still deal their DMG with
  0 Toughness, except Ellen's and Rappa's, which need their user to start it (a sandbox compromise: in the game only one attack Technique can open a fight). With none on, enemies keep
  all their Toughness (the game's plain overworld attack would take 10).
- Entanglement counts only the hits of attacks, not DoTs, Break / Super Break, Additional or True DMG.
- Memosprites are "ally targets": every "an ally" / "all allies" effect counts them (Huohuo, Night of Fright, Gallagher,
  Aventurine, Jingliu, Yukong, Fu Xuan). Only text that says "ally character" leaves them out (Robin's advance, Tribbie's
  Talent, Lingsha's A6).
- Enemies that join together emit one `enemiesEntered { units }` after their `unitSpawned` events.
- The Training Dummy and Fodder Mob numbers stay as the baseline; Boss Dummy is the same dummy with 40% Effect RES and
  200 Toughness.

Confirmed by lee on 2026-12-19 (from the guesses review doc):

- Blast: "biggest enemy" is read from rank (Elite/Boss over Normal), not raw HP.
- Single-target auto target: lowest HP % by default.
- Respawns enter after the action that killed them ends, before the next queued follow-up,
  Ultimate or extra turn, so a Resurgence extra turn can target the new copy.
- An implanted Weakness (Silver Wolf) only lets that element reduce Toughness; the enemy keeps
  its normal RES to it, and her Skill also lowers that RES by 20%.
- A summon that ties with its owner on the timeline acts right after the owner.

Confirmed by lee on 2026-12-16 (no longer guesses):

- Ties are settled by the full decimals of SPD and AV. The timeline never rounds them; allies
  first is only a fallback for an exact tie.
- (2026-12-20, replaces "Break debuffs always land") Break debuffs roll a 150% base chance with the breaker's EHR against Effect RES and Debuff RES.
- Break Efficiency cap is a total multiplier of 3.
- Quantum/Imaginary delays (20% / 30%) are added on top of the 25%.
- Break DoTs use the breaker's current Break Effect, not a snapshot.
- DoTs tick before Toughness comes back, so they still get the Broken multiplier.
- General Break DMG bonuses also boost Super Break.
- (2026-12-22, replaces "per action") Entanglement starts at 1 stack, the breaking hit adds none, and every later hit
  adds 1, later hits of the same attack included.
- A buff applied during its holder's own turn skips that turn's countdown.
- Enemy hit energy is set per enemy (5-25); the training dummy gives 10.
- (2026-12-17) Respawned enemies enter with a full Action Gauge and are not affected by
  Techniques or other battle-start effects.
- (2026-12-17) Extra turns are not real turns: no turnStart/turnEnd, no buff countdowns, no
  turn-start effects (section 5a). Applies to every kit unless a kit says otherwise.
- (2026-12-17) Follow-ups, extra turns and Ultimates share one first-in, first-out queue
  (section 5a). This replaced the old "follow-ups, then Ults, then extra turns" guess.
- (2026-12-17) Seele's Resurgence uses the shared queue (no special Ult lock any more): an Ult
  pressed during Resurgence waits until it ends. Resurgence is queued at the moment of the kill;
  her auto-Skill cuts in front of any waiting Resurgence and its kill adds another. An Ult kill
  always triggers Resurgence, which queues behind any Resurgence already waiting.

If you find the real answer for one of these, change the constant or the commented line,
then update the matching test.

## 7. How to make common changes

- **A number is wrong** (e.g. energy per Skill): change it in `src/core/constants.ts`, run `npm test`.
- **A new damage zone appears** in a future patch: add a pure function in `core/damage.ts`,
  multiply it into `computeHit` (and `defenderMultipliers` if Break damage uses it too),
  add a stat key in `core/types.ts`, read it in `Battle.defenderZones` or `dealDamage`,
  and add a test with a hand-checked number.
- **A kit needs something the engine cannot do**: add a method to `BattleApi` in
  `core/types.ts`, implement it in `Battle`, and add a test in `battle.test.ts` that uses
  a small `simpleKit(...)` from `engine/fixtures.ts`.
- **Turn starts and ends in the timeline**: `takeTurn` adds a `TurnMark` (`sim-types.ts`) before and after `playTurn`, which does the
  turn itself. That is for characters and memosprites. `playAhaInstant` marks the
  start and end of an Aha Instant, `summonTurn` adds one `'once'` mark for a summon or countdown (not with
  `SummonDef.noTurnMark`), `playElationSkill` one for an Elation Skill without Aha. Enemies get none. Marks live in `battle.turnMarks`, apart from `events`, so no damage or action
  count sees them; `at` is the place between the events. The end comes after the turn-end countdowns and before the queue
  (follow-ups, Ultimates, extra turns). `departTeammates` ends the open turn early.
- **Whom an ability for one ally was aimed at** ("Skill, on Seele"): `newRecord` writes `SimEvent.allyTarget` for every ability or
  memosprite action with target `'singleAlly'`, so a new kit gets it for free.
- **Damage by type** (Skill, Break, Contra-Break...): `recordHit` files every hit under one type with `damageTypeOf`
  (`core/damageType.ts`) and adds it to `SimEvent.parts`. It reads the hit's `tags` and `slot`, so a new kit gets it for free. A new
  damage tag needs a place in that file.
- **Debugging a run**: `battle.log` has every action, hit (with the full zone breakdown)
  and note; `battle.timeline.snapshot()` shows everyone's AV to their next turn.

## Sources

- Damage formula and in-game checks: <https://www.prydwen.gg/star-rail/guides/damage-formula>,
  <https://srl.keqingmains.com/combat-mechanics/damage/damage-formula>
- Toughness, Break effects, level multipliers, Break Efficiency cap: <https://honkai-star-rail.fandom.com/wiki/Toughness>
- Super Break formula and display-unit change: r/HonkaiStarRail "Calculating & understanding Super Break" (May 2024)
