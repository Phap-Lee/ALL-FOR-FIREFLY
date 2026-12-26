# Kit data format: how to add a character, light cone, relic set or enemy

`src/kits` holds everything the simulator knows about **content**. The engine
(`src/engine`) knows the **rules** (Action Value, SP, Energy, Toughness, the
damage formula). Kits never touch engine internals: they describe numbers as
data and react to battle events through a small API. That split is what lets
you type in an unreleased or beta kit without touching the engine.

```
src/core/types.ts      the contract: every type below lives here
src/core/scaling.ts    ability level curves (Lv1..Lv15 from one number)
src/core/stats.ts      pure stat math: base + gear + buffs -> final stat
src/kits/runtime.ts    helpers every kit gets: ctx.param, ctx.hit, oncePerTurn, default AI
src/kits/characters/   one file per character
src/kits/helpers.ts    shared conditions: debuff counts, "is Burned/Slowed", debuff chance, didCrit
src/kits/lightcones/   light cones, one file per Path (hunt.ts, erudition.ts, ...)
src/kits/relics/       cavern.ts (relic sets) and planar.ts (planar ornaments)
src/kits/enemies/      enemies and test targets
src/kits/index.ts      registries the engine and UI read
src/kits/__tests__/    a fake battle (mockBattle.ts) and tests for each kit
```

## 1. The mental model: data + hooks

Every character is a `CharacterKit` object with two halves.

**Data** (read by the engine and the UI without running any code):
identity (`id`, `path`, `element`, `rarity`, and for 5★ the `signatureLightCone` id that the
UI equips at S1 when there is no preset), Lv80 `baseStats`, `ultResource`
(Energy 120, or a custom resource like Feixiao's Flying Aureus), each ability's
text, tags, target type, Energy gain, Toughness and level-scaled `params`,
minor trace stats, and eidolon text/level boosts. `meta` records the game
version, whether the numbers are `live`, `beta`, `leak` or `custom`, the source
URLs, and a list of **guesses** (anything interpreted from unclear text). The
UI should show those guesses next to the results.

**Hooks** (small scripts):
- `abilities.<slot>.run(a)` runs when the ability is used. `a.hit(target, mult)`
  deals damage with that ability's tags and element already filled in.
- `setup(ctx)` runs once at battle start. Inside it you subscribe to events with
  `ctx.on('afterAttack', ...)`. Talents, major traces, eidolons and techniques
  all live here, gated with `ctx.traces.a2` or `ctx.eidolon >= 4`.

## 2. Events you can listen to

From `BattleEvents` in `types.ts`: `waveOpening`, `battleStart`, `waveStart`, `turnStart`,
`turnEnd`, `extraTurnStart`, `extraTurnEnd`, `beforeAction`, `afterAction`, `beforeAttack`, `afterAttack`,
`beforeHit` (you may push extra modifiers onto `req.extraModifiers`),
`afterHit`, `unitDefeated`, `weaknessBreak`, `buffApplied`, `buffRemoved`,
`actionAdvanced`, `actionDelayed`, `energyChanged`, `spChanged`, `ultUsed`,
`unitSpawned` (a respawned enemy joined; `replaces` is the one it took the place of),
`enemiesEntered` (after them: all enemies that joined together, for "once per entry" effects),
`attacked` (an enemy attack landed on an ally: "when the wearer is hit"), `healed` (someone was
healed; the amount already includes Outgoing Healing and overheal), `hpConsumed` (a unit paid HP
as a cost; `by` is who made it pay, `amount` can be 0 at 1 HP), `hpReduced` (an ally's HP went down:
hit, distributed DMG or cost), `dotDamage` (a DoT dealt damage, Break DoTs and detonations included),
`punchlineChanged`, `ahaInstantStart` and `ahaInstantEnd` (the Path of Elation, 3y).
`finalityEnergyChanged`, `finalityChorusStart`, `finalityChorusEnd` and `contraBreak` (the Path of Finality, 3zh).

Most kits only need four: `battleStart` (opening buffs), `afterAttack`
("after an ally attacks..."), `unitDefeated` ("after defeating an enemy...")
and `turnStart` (reset "once per turn" flags; `oncePerTurn()` does this for you).

**Extra turns are not real turns** (rule from lee, 2026-12-17, for every kit unless a kit
says otherwise). They do not fire `turnStart`/`turnEnd`, do not count down buffs, and skip
turn-start effects (DoTs, Break effects, Toughness recovery). So "once per turn" effects only
reset at the unit's next real turn. Listen to `extraTurnStart`/`extraTurnEnd` if a kit needs to
know it is inside one (Seele does, for her Resurgence rules).

## 3. What a script can do (`ctx.api`, a `BattleApi`)

`dealDamage`, `heal`, `addBuff`/`removeBuff`/`getBuff`/`dispel`, `addAura`
(effects that last while the source is alive, like Bronya's A6),
`advanceAction(unit, 0.3)` (fractions: 1 = act now), `delayAction`,
`gainEnergy`, `gainResource`, `gainSP`, `queueFollowUp` (a follow-up attack that
resolves after the current action), `queueExtraTurn`, `getStat`, `total`,
`allies`, `enemies`, `adjacent`, `autoTarget` (who auto-battle would hit with a
single-target attack, following the fight's "Single-target focus"), `rng`.
When a kit has to pick a target itself, use `autoTargetEnemy(ctx)` from `runtime.ts`
rather than hard-coding "lowest HP".
`consumeHp(unit, amount, label, by?)` pays HP as a cost (never below 1, not damage) and fires
`hpConsumed`. `setHp(unit, hp, label)` sets HP directly with no event (Blade's Ultimate raising him
to 50%). `countDownBuffs(unit)` takes 1 turn off a unit's own-turn buffs (3t). `detonateDots(target, fraction, { by, label?, filter? })` makes DoTs go off at once (3c).

Helpers in `runtime.ts` added with the 1.0 4-star batch:
- `applyDebuff(ctx, target, def, baseChance, { fixed? })`: a debuff with a chance to land.
  **Every chance is rolled** with the battle's seeded RNG (rule from lee, 2026-12-17), so one seed
  always replays the same fight. A base chance becomes
  base x (1 + Effect Hit Rate) x (1 - Effect RES) x (1 - Debuff RES); `fixed: true` uses the
  chance as written. 100%+ never rolls. A landed debuff is applied in full and replaces an older
  copy (a stacking one gains 1 stack).
- `rolls(ctx, chance)`: the same roll for any other chance effect (Sushang's 33% Sword Stance,
  Dan Heng's 50% A4, Qingque's 24% E4). Crits are the exception: the engine averages them
  unless the fight uses rolled crits.
- `isDebuffed`, `isFrozen`, `isSlowed`, `isBurned`: checks for "vs debuffed / Frozen / ..." bonuses.
- `additionalDamage(ctx, target, mult, label, { element?, source? })`: Additional DMG (tag
  `'additional'`, can CRIT, no Toughness). `source` lets Tingyun's Benediction use the ally's stats.
- `randomEnemy`, `hpPct`.

Two ability/buff switches the engine reads:
- `AbilityDef.endsTurn: false`: using it does not end the turn (Qingque's Skill). It can also be a function that is asked
  after every use (Archer's Skill, see 3u).
- `BuffDef.flags: ['skipTurn']`: the holder loses its next real turn (March 7th's Freeze). Add `'frozen'` for a
  Freeze: the engine then advances the enemy 50% after the lost turn, like a Break Freeze.

## 3a. Summons and EX Eidolons (added with the 1.0 5★ batch)

- **Summon** (`api.addSummon(owner, def)`): a unit with its own place on the timeline, e.g. Jing
  Yuan's Lightning-Lord. `def.onTurn` runs on its turn; deal its hits with the OWNER as `source`
  so the damage is the owner's. Change its SPD with a `spdFlat` buff on the summon. Listen to
  `summonTurnStart` / `summonTurnEnd` (payload `{ unit, owner }`) for "after it acts" effects.
  See `jingyuan.ts` and docs/ENGINE.md section 5e.
- **EX Eidolon** (game name "Affinitive Eidolon"): fill `exEidolon: { name, text, releasedIn }` on the
  kit and wrap its effects in `if (ctx.exEidolon)`. It works at any Eidolon level; the UI shows a
  checkbox for it automatically.
- **Reworked kits**: when nanoka has `enhanced["1"]` for a character, the live game uses that kit
  (Seele, Welt). Read skills, ranks and traces from there; minor traces can change too.

## 3b. Weakness implants (added with the 1.1 batch)

Silver Wolf's Skill gives an enemy an extra Weakness. `src/kits/weakness.ts` does the bookkeeping:

- `implantWeakness(ctx, target, element, def)` adds the element to `target.weaknesses` and puts the
  debuff `def` on the enemy (so it counts as a debuff and can be dispelled). Roll the chance first.
- `trackImplants(ctx, def.id)` in `setup` takes the weakness away when that debuff ends.
- `isNativeWeakness(target, el)` reads `UnitState.nativeWeaknesses`, the weaknesses the enemy was made
  with. The engine gives 0% RES only to those: an implanted weakness lets the element reduce Toughness
  but keeps the enemy's normal RES (10% in the app unless you change it), which is why Silver Wolf's Skill also lowers that
  RES by 20%. Enemies also carry `UnitState.rank` now, for "Elite-level and above first" rules.

## 3c. DoT detonation, character Bleed and HP costs (added with the 1.2 batch)

- **Detonation** ("all DoTs on the target immediately deal X% of their original DMG", Kafka, Luka):
  `api.detonateDots(target, 0.75, { by: self, label: 'Kafka Caressing Moonlight' })`. Every DoT on the
  target goes off once at that fraction: the four Break DoTs and every kit DoT (`BuffDef.dot`), from
  any ally. Each one uses its OWNER's stats and is logged as the owner's DoT damage. `filter` picks
  only some (Luka: `b => b.def.flags?.includes('bleed') || b.def.id === 'break.bleed'`). DoT damage
  now carries `DamageRequest.dotId` (the debuff's id), so "DMG from her Shock" (Kafka E4) can be read
  in `afterHit`.
- **Character Bleed** (Luka): `dot: { element: 'physical', multiplier: 3.38, scaling: 'atk', maxHpPct: 0.24 }`
  = 24% of the enemy's Max HP, never more than 338% of the source's ATK.
- **HP costs and the tally** (Blade): pay with `consumeHp`; listen to `hpConsumed` for "when he
  consumes HP"; HP-scaled hits pass `scaling: 'hp'`; extra flat damage ("+120% of the tally") goes in
  the hit's `flat`.
- **Incoming healing**: stat `incomingHealBoost` on the target ("HP restored when receiving healing
  +25%"); `api.heal` multiplies it in.
- **States entered with a Skill that does not end the turn** (Blade's Hellscape): set
  `countsApplyTurn: true` on the buff so its duration counts that same turn (Skill + 3 Forest of Swords).
- **Enhanced Basic / Enhanced Skill levels** follow the Basic ATK / Skill level, eidolon boosts
  included (E5 "Basic ATK +1" also raises Sky-Shatter Fist).

## 3d. Damage sharing, HP loss, heal-over-time and Skill Point stocks (added with the 1.3 batch)

- **Damage distribution** (Fu Xuan's Matrix of Prescience): put `distribute: 0.65` on a buff you
  give to each teammate, with Fu Xuan as its `source`. 65% of every enemy hit on that teammate is
  split off BEFORE DEF, DMG reduction and shields and is taken by the source with her own DEF and
  shields. She gets no Energy and no `attacked` event for it.
- **`hpReduced`** fires whenever an ally's HP actually goes down: `cause` is `'hit'`,
  `'distributed'` or `'cost'` (paying HP), and `wouldKill` says the hit would have downed them if
  HP did not stop at 1 (a "killing blow"). Use it for "when the wearer's HP is reduced" (She Already
  Shut Her Eyes), "when HP drops to 50%" (Fu Xuan's HP Restore) and "tally of HP lost" (Fu Xuan E6).
- **Heal-over-time** (Lynx's continuous healing): a buff with `tick: 'holderTurnStart'` and a
  `turnStart` listener that heals the holder. `turnStart` fires before that countdown, so a
  2-turn buff heals at the start of the next 2 real turns (extra turns never heal).
- **One Enhanced Basic slot with several versions** (Imbibitor Lunae): the policy stores the wanted
  level in `self.data`, `canUse` checks it can be paid, `run` pays the Skill Points itself
  (`sp: 0`, then `api.gainSP(-n, self)`) and gives the Energy itself (`energy: 0`, then
  `api.gainEnergy`). A stock that pays for Skill Points first (Squama Sacrosancta) is a neutral buff
  with stacks.
- **Multi-hit attacks with a hit split**: loop over the split, hit with `multiplier x part` and
  `toughness x part`, and add per-hit stacks between hits. Splits come from each ability page on the
  wiki (`hitsplit` in the infobox, or "DMG distribution across hits" in Gameplay Notes).
- `helpers.hasDotFrom(enemy, unitId)`: the enemy has a DoT from that unit (kit DoT or Break DoT).

## 3e. Stances, summons pushed by the team, and DoT reactions (added with the 1.4 batch)

- **A stance entered by stacks** (Jingliu's Spectral Transmigration): keep the count in `self.data`
  and mirror it on a neutral buff with `stacks` so the UI shows it. Lock the normal Basic ATK and
  Skill with `canUse: (ctx) => !inState(ctx.self)` and give the Enhanced Skill `sp: 0`. "Ends when
  stacks hit 0" waits for her `turnEnd` (wiki note), so an Ultimate in between keeps her in.
- **Draining teammates** (Jingliu): `api.consumeHp(ally, amount, label, self)` with herself as `by`.
  "When allies receive DMG or consume HP" = the `attacked` event plus `hpConsumed` (amount > 0),
  plus `hpReduced` with cause `'distributed'` for Fu Xuan. Count each ally once per enemy attack
  with a key like `av|attacker|target`.
- **An ability that counts as two damage types** (Topaz's Skill = Skill DMG and Follow-Up ATK DMG):
  `tags: ['skill', 'followUp']` on the ability and on its hits. A trace that makes the Basic ATK
  count as a Follow-Up ATK passes `tags: ['basic', 'followUp']` on the hit.
- **A summon pushed forward by the team** (Numby): `api.advanceAction(summonUnit, 0.5, self)` from an
  `afterAttack` listener that looks at `hits` on the marked enemy. "Not during its own turn" = a flag
  set at `summonTurnStart` and cleared at the next `turnStart` / `extraTurnStart`.
- **A debuff only one enemy can hold** (Proof of Debt): remove it from the others before adding it.
- **CRIT DMG that depends on a debuff on the TARGET** (Topaz E1 Debtor, Worrisome, Blissful's Tame):
  in `beforeHit`, push `{ stat: 'critDmg', value }` onto `req.extraModifiers` when the target has it.
- **"After a Burn deals DMG"** (Guinaifen's Firekiss): the `dotDamage` event `{ holder, buff, result }`
  fires for every DoT trigger, Break DoTs and detonations included. Check `buff.def.id === 'break.burn'`
  or `buff.def.flags` for `'burn'`. Burn-only detonation: `detonateDots(e, 0.92, { by, filter })`.

## 3f. Two Ultimates on one bar, action counters and heals on ally turns (added with the 1.5 batch)

- **Two Ultimates sharing one Energy bar** (Argenti: 90 and 180 Energy, max 180): set
  `ultResource: { cost: 90, max: 180 }` so the engine allows the Ultimate from 90. In `ult.run`, if
  90 or more Energy is still left after the engine took 90, he was at 180: pay the rest with
  `api.gainEnergy(self, -90, { fixed: true })` and run the big version. The policy's `wantsUlt`
  decides when to press it (default: only at 180).
- **"For every enemy hit"** (Argenti's Talent): in `afterAttack`, count the DIFFERENT enemies in
  `hits` (`attackedEnemies(self, hits)` in helpers.ts), then give Energy and stacks once for that
  number. Hitting the same enemy again (his bounces) adds nothing (lee 2026-12-17).
- **"When an enemy enters the fight"** (Argenti A4): `battleStart` for the first enemies, plus the
  `unitSpawned` event for respawns.
- **A debuff that counts the team's actions** (Hanya's Burden): keep the counts on the buff instance
  (`addBuff(..., { data: { uses, triggers } })`, then `api.getBuff(enemy, id).data`). Count in
  `afterAttack` with `slot` (Basic ATK / Skill / Ultimate) and the `hits` on that enemy; give a buff
  "for the attack that triggers it" in `beforeAttack` (its `targets` list is known there).
- **A buff whose SPD is a share of the caster's SPD** (Hanya's Ultimate): read
  `api.total(self, 'spd')` at cast and put it in a per-instance `spdFlat` modifier (a snapshot).
- **Heals on other allies' turn starts and Ultimates** (Huohuo's Divine Provision): listen to
  `turnStart` (real turns only, so extra turns and summon turns never trigger it) and `ultUsed`.
  A "duration that counts down on HER turns only" is kept as buff stacks and lowered in her own
  `turnStart`, so the order (heal first, then count down) is under the kit's control.
- **Energy as a share of each ally's own Max Energy** (Huohuo's Ultimate):
  `api.gainEnergy(u, pct * api.maxEnergy(u), { fixed: true })`.
- **Letting the player pick who gets buffed** (Bronya, Tingyun, Sunday, ...): in the policy, read
  `self.data.skillTargetId` first and fall back to the kit's own pick, then add
  `buffTarget: { uses: 'Skill', auto: 'highest ATK' }` to the kit. That line makes the "Buff target" dropdown appear in
  the team planner. A test fails if a kit has one without the other (`team-plan.test.ts`).
  Three optional fields (`BuffTargetDef` in `types.ts`, all used by Himeko • Nova): `label` renames the dropdown, `secondFrom: 2` adds a second
  one from E2 on (read `self.data.secondTargetId` too), `spendsTurn: true` leaves out characters who always act by themselves.
- **An Ultimate that gives teammates Energy** (Tingyun, Huohuo, Sunday): `givesTeamEnergy: true` on the `ult`, so it lets
  the allies who get the Energy use a full Ultimate first. With `target: 'singleAlly'` it waits only for the ally that
  `policy.wantsUlt` returns, so return the target there, not just `true`. The same test file plays every kit and
  fails when the line is missing.
- **Picking a teammate by how they attack** (Jade's Skill policy): `api.abilityTargets(u)` lists the
  target types of that character's abilities (`'allEnemies'`, `'blast'`, ...), read from its kit.
- **Counting DoTs on a target** (Prisoner in Deep Confinement): `countDots(u)` in `helpers.ts` counts
  kit DoTs and Break DoTs (Bleed, Burn, Shock, Wind Shear); Wind Shear counts once.

## 3g. Break support, debuff counting and Toughness counters (added with the 1.6 batch)

- **A state that counts down at the start of the caster's turn** (Ruan Mei's Overtone and Zone): put
  the buff on her with `tick: 'holderTurnStart'`, then give the team its effect with
  `api.addAura(self, id, isTeam, [{ stat, value: () => (api.getBuff(self, ID) ? x : 0) }])`. The aura
  reads the state live, so it switches off the moment the buff expires.
- **"Break DMG equal to X% of her Ice Break DMG"** (Ruan Mei's Talent and Rebloom): `api.dealDamage`
  with `tags: ['break']`, `element: 'ice'` and `multiplier: X`. The engine uses the source's Break
  Effect and the target's Max Toughness; it cannot CRIT and reduces no Toughness.
- **Stopping a Weakness Break recovery** (Thanatoplum Rebloom): listen to `breakRecover` and set
  `outcome.prevent = true`. The enemy stays Broken and loses that turn. `frozenTurn` says the turn
  is already lost to a Break Freeze.
- **"ATK +X% against Broken enemies"** (Ruan Mei E2): a modifier with `when: { targetBroken: true }`.
  Since 1.6 the engine reads the hit's ATK/HP/DEF with the hit, so conditional ATK % works.
- **Counting debuffs** (Dr. Ratio, Baptism of Pure Thought): `countDebuffs(u)` in `helpers.ts`. Marks
  that are neither buff nor debuff (Wiseman's Folly) use `kind: 'neutral'` so they are not counted.
- **A FIXED chance** (Dr. Ratio's Talent): `rolls(ctx, chance)` from runtime.ts (no Effect Hit Rate).
- **Toughness really removed** (Xueyi's Karma): in `afterHit`, `result.toughnessDealt` is the amount;
  ignore it when the target was already Broken (`!causedBreak && target.broken`), because the engine
  reports what the hit WOULD have removed there. Add the hits up and convert in `afterAttack`.
- **"More DMG the more Toughness this hit removes"** (Xueyi's Ultimate): work out the Toughness before
  the hit (`min(current, base x min(1 + breakEfficiency, 3))`, 0 if Broken) and pass the bonus in
  `extraModifiers`.

## 3h. Skill Point economy, Arcana and Ultimate hit counters (added with the 2.0 batch)

- **More Skill Points** (Sparkle's Talent): call `maxSpWhileOnField(ctx, () => 2)` (`helpers.ts`) in `setup` for "while she is on the
  field", or `api.addMaxSp(2)` for a bonus that never leaves.
- **"Whenever an ally consumes 1 Skill Point"** (Sparkle, Misha): listen to `spChanged`; spending is
  `delta < 0` and `by` is the ally who paid. Count `-delta` points (Imbibitor Lunae pays 3 at once).
- **Skill Points that overflow** (Sparkle's record, Earthly Escapade): `spChanged.overflow` is what was
  lost past the maximum. Sparkle stores it in `self.data` and pays it back from a `turnEnd` listener.
- **A Skill that can become free** (Sparkle A4): set `sp: 0` on the ability, pay in `run` with
  `api.gainSP(-1, self)` unless a flag in `self.data` says it is free, and add a `canUse` that allows it
  with 0 Skill Points when free (the engine falls back to Basic ATK when `canUse` is false).
- **A stacking DoT with base + per-stack multiplier** (Black Swan's Arcana): `dot: { multiplier: 2.4,
  perStack: 0.12, ... }`. Give it a huge `maxStacks` when stacks may go past the written limit and cut
  them yourself after the tick (`dotDamage` with `detonated: false`). `flags: ['windShear', 'bleed',
  'burn', 'shock']` makes `hasStatus` see it as all four.
- **"Every time an enemy receives 1 instance of DoT"** (Black Swan's Talent): `dotDamage` fires for
  Break DoTs, kit DoTs and detonations from anyone. DoT damage a kit deals itself with
  `api.dealDamage({ tags: ['dot'] })` does not fire it, so roll for it in the kit too (Arcana's splash).
- **Element RES down for a status** (Black Swan E1): an aura on enemies with a negative `windRes` /
  `physicalRes` / `fireRes` / `lightningRes` modifier whose value checks `hasStatus`.
- **"Enemies take X% more DMG, more from allies with Y"** (Sparkle's Figment and Cipher): an aura on
  enemies with a `vulnerability` value that reads `q.hit.attacker` (the attacker is known during the hit).
- **An Ultimate hit counter** (Misha): keep the extra hits in `self.data`, add from the Skill and from
  `spChanged`, read and reset it in `ult.run`. Bounce: first hit on `a.target`, the rest on
  `randomEnemy(a)`. A Freeze rolled before each hit makes "vs Frozen" bonuses count for that hit.
- **"After the wearer inflicts a debuff"** (It's Showtime, Pioneer Diver 4pc): `onDebuffInflicted(ctx, fn)`
  in `helpers.ts` (a `buffApplied` of a debuff the wearer put on an enemy; refreshes count).

## 3i. Super Break, characters that start at E6 and two-mode Ultimates (added with the Trailblazer kits)

- **Super Break once per attack** (Trailblazer (Harmony)'s Backup Dancer): the wiki says the attack's
  whole Toughness Reduction on an enemy becomes ONE Super Break. In `afterHit`, keep the results that
  landed on an enemy that was already Broken (`!result.causedBreak && target.broken &&
  result.toughnessDealt > 0`; the engine reports what such a hit WOULD have removed). In `afterAttack`,
  add them up per enemy and deal `{ tags: ['superBreak'], toughness: total, multiplier }` with the
  attacking ally as `source`, so their Break Effect is used and the damage is theirs.
- **A 5★ that starts at E6** (the Trailblazer gets Eidolons from the story): set `defaultEidolon: 6`
  on the kit. The UI uses it instead of the rarity default when you pick the character with no preset.
- **One Ultimate with two modes** (Trailblazer (Destruction)): give the Ultimate `target: 'blast'` and
  pick the mode in `run` (a lone target gets the single-target strike). Pass a `label` per mode on the
  hits so the timeline shows which one was used.
- **A buff earned during an attack that should only count after it** (Destruction Talent): count in
  `weaknessBreak` while a flag set in `beforeAction` is on, then add the stacks in `afterAction`.
- **ATK + DEF damage** (Trailblazer (Preservation)'s Ultimate): ATK part as the multiplier, DEF part as
  the hit's `flat` (`1.5 x api.total(self, 'def')`).

## 3j. Debuff-fed resources, field-wide marks and stacking Shields (added with the 2.1 batch)

- **"When any unit inflicts a debuff while using an ability, once per ability use"** (Acheron's Talent):
  open a window in `beforeAction` (any ally action: turns, Ultimates, follow-ups), collect enemies from
  `buffApplied` with `kind === 'debuff'`, and resolve it once in `afterAttack` / `afterAction`. Debuffs
  given while the battle starts are collected the same way and resolved in `waveStart` (it fires right
  after every `battleStart` handler ran).
- **An Ultimate paid with something other than Energy that never comes from Energy** (Slashed Dream):
  `ultResource: { key: 'slashedDream', cost: 9, max: 9, start: 0 }` and `api.gainResource`. Work out
  points past the maximum yourself before calling it (Red Oni turns them into Quadrivalent Ascendance).
- **A mark that is neither buff nor debuff** (Crimson Knot): `kind: 'neutral'`, so it does not feed
  "debuffed enemy" checks or the Talent. A field-wide limit (9 in total) is a sum over `api.enemies`.
  "Moves to another enemy when its holder dies": `unitDefeated`, read the stacks off the dead unit.
- **"DMG increases to X% of the original DMG"** (The Abyss): not DMG Boost. Set `req.finalMultiplier`
  in `beforeHit` (ENGINE.md 5l).
- **"Considered as Ultimate DMG"** (Acheron E6, her EX Follow-Up): add `'ult'` to the hit's `tags`;
  "reduces Toughness regardless of Weakness Types" is `ignoreWeakness: true` on the hit.
- **"Wearer's Ultimate is aimed at X"** (the enemy with the most Crimson Knot): `wantsUlt` may return a unit.
- **A Shield that adds to itself up to a cap** (Aventurine's Fortified Wager): read the old
  `getBuff(u, id).data.shield`, add, cap, and re-add the buff with the new total; flag it
  `['shield', 'stackingShield']` so the results only count what was added.
- **"When a Shielded ally is attacked"** (Aventurine's Blind Bet): the `attacked` event comes after the
  hit, so a Shield the hit broke is gone. Take a snapshot of who is Shielded at the enemy's `turnStart`.
- **"Enemies take X% more Break DMG"** (Gallagher's Besotted): `vulnerability` with
  `when: { tags: ['break', 'superBreak'] }`. Break DoTs carry `['dot', 'break']`, so they count too.
- **"Every time an enemy with X is attacked by an ally, the attacker heals"** (Gallagher's Talent):
  `afterAttack` + `attackedEnemies(unit, hits)`, then `api.heal(self, unit, amount)`.

## 3k. Leaving the Action Order, duels and capped Break DMG (added with the 2.2 batch)

- **"Cannot take action until X ends; a countdown with a fixed SPD appears"** (Robin's Concerto):
  `api.leaveTimeline(self)` in the Ultimate, then `api.addSummon(self, { ..., spd: 90, fixedSpd: true,
  canAct: () => false })` for the countdown. In `summonTurnStart` for that summon: `api.removeSummon(it)`
  and `api.rejoinTimeline(self, 0)` (0 = acts next, "immediately takes action"). Keep the summon's id in
  `self.data`. Block the Ultimate meanwhile with `canUse`.
- **"Increases all allies' ATK by X% of her ATK plus Y"** that follows her ATK live (Concerto): an aura
  whose value reads `api.total(self, 'atk')`. A small `reading` guard returns 0 while her own ATK is being
  read, so the buff does not count itself. Mark it `conversion: true`.
- **"Additional DMG with a fixed CRIT Rate / CRIT DMG"**: `fixedCrit: { rate, dmg }` on the request. Extra
  CRIT DMG that only this hit gets (Robin E6) is added to `dmg`.
- **Damage one character deals inside another's action** (Concerto after each ally attack): pass
  `ownRecord: true`, or the damage counts toward the attacker's action in the results (and in the pie chart).
  `additionalDamage()` already does it. Super Break doesn't need it: its `source` is the attacker.
- **"After an ally attacks, hits a random enemy that was hit"**: `attackedEnemies(self, hits)` in
  `afterAttack`, then pick with `api.rng()`.
- **A duel** (Boothill's Standoff): a debuff on the enemy (flag `'taunt'`, `dispellable: false`) and a
  buff on Boothill (`tick: 'holderTurnStart'` for "decreases at the start of his turn"). "Takes X% more
  DMG from Boothill" is `vulnerability` with `when: { custom: (q) => q.hit?.attacker.id === self.id }`.
  End both together: from `buffRemoved`, and with `whenActionEnds` (helpers.ts) from `weaknessBreak` and `unitDefeated`, because the Standoff
  stays until the attack that Broke or defeated the enemy is over (lee 2026-12-25).
- **"After using this Skill, the current turn does not end"** (Boothill): the wiki counts the next action
  as an extra turn, and an Ultimate can cut in before it (lee 2026-12-18), so the Skill calls
  `api.queueExtraTurn(self)`. In that extra turn the policy picks the Enhanced Basic ATK
  (`slot: 'enhancedBasic'`, `sp: 0` for "cannot recover Skill Points"). Compare `endsTurn: false`
  (Qingque), where nothing can go in between.
- **"Deals Break DMG equal to X% of his Physical Break DMG; the max Toughness taken into account cannot
  exceed N"**: `tags: ['break'], element: 'physical', multiplier: X, maxToughnessCap: N` (display units).
- **CRIT from Break Effect that ignores converted Break Effect** (Boothill A2): read
  `getStat(self, 'breakEffect', undefined, { excludeConversion: true })` inside the modifier value.
- **"When Break Effect is at 150% or more, SPD +12%"** (Sailing Towards a Second Life): a `spdPct`
  modifier whose value reads `q.api.getStat(q.holder, 'breakEffect')`. The engine re-reads SPD whenever
  buffs change.

## 3l. Transformations, Super Break from one's own attacks and Charge counters (added with the 2.3 batch)

No engine changes were needed for 2.3: everything below is built from tools that were already there.

- **A transformation with a countdown that does not take the character off the Action Order**
  (Firefly's Complete Combustion): a buff on her (`dispellable: false`) with the SPD bonus, plus a summon
  with `fixedSpd: true, canAct: () => false` for the countdown. In `summonTurnStart` for that summon, remove
  the buff and the summon. Unlike Robin she stays on the timeline, so no `leaveTimeline`.
  "Advances this unit's Action by 100%" in the same Ultimate is `api.advanceAction(self, 1, self)`.
- **"While using the Enhanced Basic ATK / Enhanced Skill, +X% Break Efficiency and Break DMG, until the
  attack ends"**: add a buff at `beforeAction` for those slots and remove it at `afterAction`. Weakness
  Break DMG and Super Break dealt at the end of the attack (`afterAttack`) still see it.
- **"Delays the countdown by 10%"**: `api.delayAction(countdownSummon, 0.1, self)`. It works on summons.
- **Super Break from her own attacks** (Firefly A4): the Backup Dancer pattern from 3i, limited to her own
  hits. Mark hits in `afterHit` that landed on an enemy that was already Broken (`!result.causedBreak &&
  target.broken`), add up `toughnessDealt` per enemy in `afterAttack`, and deal one Super Break per enemy.
  `toughnessDealt` already includes Break Efficiency.
- **A multiplier that grows with a stat** ("(0.2 x Break Effect + 200%) of ATK, Break Effect capped at
  360%"): read `api.getStat(self, 'breakEffect')` in `run()` and pass the sum as `multiplier`.
- **"For every 10 ATK above 1800, Break Effect +0.8%"** (Firefly A6): an aura whose value is
  `Math.floor((api.total(self, 'atk') - 1800) / 10) * 0.008`, marked `conversion: true`.
- **"Regenerates a fixed amount of Energy"**: `api.gainEnergy(self, x, { fixed: true })` skips Energy
  Regeneration Rate. Set the ability's `energy: 0` so the default Energy is not added on top.
- **A buff on an ally that counts down on the caster's turns** (Jade's Debt Collector): `tick:
  'sourceTurnStart'`. "After the Debt Collector attacks, deals Additional DMG to each enemy hit" is an
  `afterAttack` handler that checks the attacker holds the buff, uses `attackedEnemies(unit, hits)` and
  `additionalDamage(...)`, then `api.consumeHp(unit, ..., self)` for the HP cost.
- **A Charge counter that fires a Follow-up every N points** (Jade): keep the count in `self.data`,
  queue one Follow-up when it reaches N (a "queued" flag stops doubles), take N off inside the
  Follow-up, and check again in `afterAction` when the Follow-up ends. A big hit with 16+ Charge then plays
  two Follow-ups back to back.
- **Light cone "inflicts X on the enemy when the wearer deals Break DMG"** (Whereabouts Should Dreams
  Rest): the Weakness Break hit has no `afterHit`, so listen to `weaknessBreak` (breaker = wearer),
  `afterHit` with tags `break`/`superBreak`, and `dotDamage` for Break DoTs. "Takes X% more Break DMG from
  the wearer" is a `breakDmgBoost` aura on the wearer whose value checks `q.hit.target`.

## 3m. Parry Counters, stacks with a first-stack value and a followed ally (added with the 2.4 batch)

Two small engine additions (see ENGINE.md 5n): `api.turnOrder()` and `api.usedTechnique(unit)`.

- **Damage that counts as two kinds** (Yunli's Intuit: "considered both Ultimate DMG and Follow-up ATK
  DMG"): give the hit every tag, `['ult', 'followUp', 'counter']`. A modifier filtered on `ult` and one
  filtered on `followUp` then both apply; ONE modifier that lists both tags (Inert Salsotto) applies once.
- **A state that ends "at the end of the next ally's or enemy's turn"** (Parry): listen to `turnEnd`
  (any unit, real turns only; summons and extra turns never fire it). Ultimates are only cast between
  turns, so the next `turnEnd` is always the next turn's.
- **"Taunts all enemies"**: a debuff flagged `'taunt'` on every enemy (the engine sends their single
  target and Blast attacks at its source). Remove it when the state ends.
- **Holding an Ultimate for the right moment**: in `wantsUlt`, read `api.turnOrder()` (next to act first;
  skip `kind === 'summon'`). Yunli presses hers when an enemy acts next or her bar is full.
- **A 240 Energy bar with a 120 Energy Ultimate**: `ultResource: { cost: 120, max: 240 }`.
- **Stacks whose first stack is worth more** ("15% at 1 stack, then +5% per stack", Ashen Roast): leave
  the modifiers off the debuff and add an aura from the caster whose value reads the stack count:
  `first + per x (stacks - 1)`. A DoT that does NOT grow with stacks: `dot.perStack: 0`.
- **"Sets the stacks to N"**: `api.addBuff` adds a stack to an existing copy, so read the old count first,
  call `addBuff` (it refreshes the duration), then write `inst.stacks` yourself.
- **A Zone** (Jiaoqiu): a neutral buff on the caster with `tick: 'holderTurnStart'` ("decreases at the start
  of this unit's turn") plus auras on enemies whose value checks the buff is there.
- **"When an enemy takes action"** (Jiaoqiu's Zone roll): listen to `enemyAction`. It fires after the enemy's
  turn-start DoTs ticked and only when it really acts (not when Frozen or kept Broken).
- **A followed ally** (March 7th's Shifu): a buff on that ally with the caster as source; find it with
  `api.allies(self)` + `b.sourceId === self.id`. "After Shifu attacks or uses an Ultimate, +1 (at most 1
  each time)": count in `afterAttack`, then in `afterAction` for `kind === 'ult'` if not counted yet.
- **"Immediately takes action"** when a counter reaches a value: `api.advanceAction(self, 1, self)` once,
  when the value crosses the threshold.
- **"Fixed chance of one more hit, up to N"**: after the last hit, roll `api.rng()` again for each extra.
- **"Can reduce Toughness of enemies weak to X"** (March 7th A4): `ignoreWeakness: true` on hits against
  those enemies; the Break effect still follows the hit's own element.
- **"Whenever a teammate uses Technique"**: `api.usedTechnique(u)` for each other character.

## 3n. Departed, Charge spent by the team, summons with an action count (added with the 2.5 batch)

One small engine addition (see ENGINE.md 5o): the `'departed'` buff flag and `SummonDef.countdown`.

- **Departed** (Moze: "cannot be designated as ability targets and will not appear in the Action Order"):
  put a neutral buff with `flags: [DEPARTED_FLAG]` on him and call `api.leaveTimeline(self)`. Enemy attacks
  (single target, Blast, AoE) skip any ally with that flag, and the allies on either side of him count as
  neighbours for Blast. He can still use his Ultimate (the engine only checks Energy and `canUse`). When it
  ends, remove the buff and `api.rejoinTimeline(self, 1)` ("as if he had taken a turn"), then any Advance.
- **Teammates cannot target a Departed ally either** (lee 2026-12-19): `api.allies(self)` already leaves
  Departed teammates out, and the engine ignores heals, buffs/shields and Energy (`gainEnergy(u, x, { by:
  self })`) that a teammate aims at one. A FIELD effect that still reaches them (Robin's Skill, Fu Xuan's
  Matrix) loops over `api.allies(self, { includeDeparted: true })` and passes `field: true` to `addBuff`.
  Auras (`addAura`) always reach them. When one character gives Energy to another, pass `by`.
- **Break DMG vs DoT vs Additional DMG** (lee's tag table, 2026-12-19, the single source of truth): only
  the Weakness Break hit, Super Break (`'superBreak'`) and kit Break DMG (`tags: ['break']`, Boothill's
  Talent, Ruan Mei's Rebloom) are Break DMG. Break DoTs (Bleed, Burn, Shock, Wind Shear) carry only
  `'dot'`, and the delayed Freeze / Entanglement damage is `'additional'`. Both still scale with Break
  Effect and get universal effects (DEF shred, RES PEN, all-DMG Vulnerability), but filters on
  `['break', 'superBreak']` (Break DMG taken, Break DEF ignore, "after dealing Break DMG") skip them, and
  `breakDmgBoost` is not added to them. To spot a Break DoT, use `buff.def.id` / `dotId` (`break.bleed`, ...).
- **A single-ally ability that cannot target the caster** ("one ally except this unit"): `excludesSelf:
  true` on the AbilityDef. If its target is Departed and nobody else can take it, the unit uses Basic ATK.
- **A Charge counter that the TEAM spends** (Moze's Prey): in `afterAttack` from any ally (summon attacks
  report their owner as `unit`), check `hits` for the Prey enemy; deal the Additional DMG with
  `ownRecord: true` so it is logged as his, spend 1, count a tally, and `queueFollowUp` every 3. His own
  Skill, Ultimate and Follow-ups are ally attacks too, so they spend Charge as well (KQM).
- **A summon with a number of actions** (Lingsha's Fuyuan): keep the count as stacks on a neutral buff on
  the owner, take 1 off in `onTurn`, and `api.removeSummon` at 0. "Summons it, or adds N if it is already
  there (max 5)" is one helper that checks for the living summon first.
- **A bounce that prefers some enemies** ("prioritizes targets with Toughness and a Fire Weakness"): filter
  `api.enemies(self)` for the preferred ones and `pickRandom` among them, or among all if none.
- **"When an ally takes DMG or consumes HP, if anyone is at X% HP or lower"** (Lingsha A6): listen to
  `hpReduced` (enemy hits, Fu Xuan's shared DMG and HP costs all fire it), then check the whole team.
  A cooldown "after 2 turns" is a neutral buff with `duration: 2` on the caster.
- **"While a target summoned by the wearer is on the field"** (The Wondrous BananAmusement Park):
  `q.api.turnOrder()` holds the summons; keep `kind === 'summon' && ownerId === wearer && !countdown`.
  Countdowns (Robin's Concerto, Firefly's Complete Combustion) set `countdown: true` on their SummonDef.
- **"The first character in the team lineup"** (Lushaka): `api.allies(self).find((u) => u.kind ===
  'character')`; units are kept in lineup order.

## 3o. Sealform, Break DMG that reduces Toughness, per-hit Super Break (added with the 2.6 batch)

Small engine additions (see ENGINE.md 5p): `queueExtraTurn(..., { front: true })`,
`DamageRequest.reduceToughness` and `ActionInfo.targetType`.

- **An extra turn that plays right after the Ultimate** (Rappa: "immediately gains 1 extra turn", and the
  wiki says it goes ahead of anything already waiting): `api.queueExtraTurn(self, { front: true })`. The
  default (no `front`) joins the back of the queue like Seele's Resurgence. Ultimates pressed during it still
  join the back.
- **A state that swaps the Basic ATK and locks the Skill / Ultimate** (Sealform): a buff on her; `canUse`
  on `basic`, `skill` and `ult` checks it is absent and on `enhancedBasic` that it is present. A counter
  ("Chroma Ink") is the stacks of a neutral buff; the Enhanced Basic ATK takes 1 off and ends the state at 0.
- **"Break DMG ... can ignore Weakness Type to reduce X Toughness"** (Rappa's Talent and Technique):
  `dealDamage({ tags: ['break'], toughness: X, ignoreWeakness: true, reduceToughness: true, ... })`. Without
  `reduceToughness`, Break DMG hits never touch Toughness.
- **Toughness damage at a reduced rate against enemies without the right Weakness** (Enhanced Basic ATK:
  "equal to 50% of the original"): check `target.weaknesses.includes(element)` and pass
  `toughness: amount * 0.5, ignoreWeakness: true` for the others. Implanted Weaknesses count.
- **Super Break per hit** (A4 Sea Echo, unlike Firefly's one-per-enemy-per-attack): in `afterHit`, for her
  hits on an enemy that was already Broken (`!result.causedBreak && target.broken`), deal
  `{ tags: ['superBreak'], multiplier: 0.6, toughness: result.toughnessDealt }` right away. Skip
  `'superBreak'` hits so it does not loop.
- **"Each time an enemy is Weakness Broken"** (Rappa's Charge): `weaknessBreak` fires for every Break by
  anyone, after the Weakness Break hit. "Elite-level or higher" = `target.rank` of `'elite'` or `'boss'`.
- **ATK without other characters' conversions** (Withered Leaf leaves out Robin's Ultimate): read
  `getStat(self, 'atkPct' | 'atkFlat', undefined, { excludeConversion: true })` and rebuild ATK from the base.
- **"Uses Skill or Ultimate on one ally"** (Sacerdos' Relived Ordeal): `afterAction` now carries
  `targetType`; check `targetType === 'singleAlly'` (self-only and all-ally abilities are different types).

## 3p. Instant actions for summons, a second Toughness bar, off-Weakness Toughness (added with the 2.7 batch)

Small engine additions (see ENGINE.md 5q): stat `weaknessIgnoreToughness`, `api.setExtraToughness` with the
`extraToughnessDepleted` event, and `DamageRequest.bySummon`.

- **"The target and their summon take action immediately"** (Sunday's Skill): summons are not in
  `api.allies()`, so find them with `api.turnOrder().filter((u) => u.kind === 'summon' && u.ownerId === target.id && !u.countdown)`
  and `advanceAction` each one after the character (a summon that ties with its owner goes right after it).
  `countdown` leaves out Robin's Concerto and Firefly's Complete Combustion.
- **"DMG dealt by their summon"** (Sunday's E1: 40% DEF ignore for the summon, 16% for the character):
  summon hits use the owner as `source`, so summon kits pass `bySummon: true` on those hits (Lightning-Lord,
  Numby incl. Topaz's Skill, Fuyuan incl. Lingsha's A6) and a modifier on the owner reads `q.hit?.bySummon`.
  A new summon kit must set it too.
- **A buff that counts down on the caster's turns** (Sunday's The Beatified, "at the start of Sunday's every
  turn, the duration decreases by 1"): `tick: 'sourceTurnStart'` on the buff given to the ally.
- **A state on the caster linked to a buff on an ally** (Fugue's Torrid Scorch and Foxian Prayer): put the
  duration on the caster's state (`tick: 'holderTurnStart'`), give the ally's buff no duration, and remove
  it in `buffRemoved` when the state ends. "Only the most recent target" = remove it from everyone first.
- **"Can reduce Toughness of enemies without the corresponding Weakness Type, at 50%"** as a BUFF on an ally
  (Foxian Prayer): modifier `{ stat: 'weaknessIgnoreToughness', value: 0.5 }`. The engine applies it to every
  Toughness-reducing hit of the holder on enemies without the Weakness, unless the hit already has
  `ignoreWeakness` (they do not stack). For an attack of your own kit, keep the 2.6 way (pass the reduced
  `toughness` with `ignoreWeakness: true`).
- **A second Toughness bar** (Fugue's Cloudflame Luster): `api.setExtraToughness(enemy, { id, name, amount,
  max, sourceId })` at `battleStart`, `waveStart` and in `unitSpawned`. The engine reduces it only while the
  enemy is Broken, by hits of any element at 100%; when it hits 0 the enemy is Weakness Broken again for real
  (`weaknessBreak` fires, delay, Break debuff, which like every Break debuff is a 150% base-chance roll with EHR), then `extraToughnessDepleted`
  fires. It refills when the enemy recovers. The hit that empties it counts for Super Break.
- **Super Break filters**: skip `'dot'`, `'superBreak'`, and `'break'` hits WITHOUT `reduceToughness`. Break
  DMG that reduces Toughness (Rappa's Talent) converts (lee 2026-12-20). Super Break uses the attacker's
  element (`source.element`).
- **Super Break once per attack per enemy from a teammate's attacks** (Fugue's Talent): same pattern as the
  Harmony Trailblazer (3i): mark `afterHit` results on already Broken enemies, add up per enemy in
  `afterAttack`, deal one `['superBreak']` hit each.
- **A team buff whose size depends on the caster's stat** (Fugue's A6: +18% instead of +6% if her Break Effect
  is 220%+): read the caster's stat when the stack is added and pass it as the instance's `modifiers`.
  Reading it live inside a teammate's Break Effect can loop (the Harmony Trailblazer's E4 reads his Break
  Effect, which would read hers).

## 3q. Memosprites, Joint ATKs, True DMG and base SPD (added with the 3.0 batch)

Engine side: ENGINE.md 5r. Kit side, with Aglaea (`aglaea.ts`) and the Remembrance Trailblazer
(`trailblazer-remembrance.ts`) as the examples:

- **A memosprite** is described by a `MemospriteDef` built inside the kit (it can read `ctx.param`):
  `{ id, name, spd, maxHp, taunt, action(memo) }`. `action` returns what it does on its turn: a
  `MemospriteAction { label, tags, target, wanted?, energy, run(memo, target) }`. Deal its hits in `run` with
  `source: memo` and `slot: 'memoSkill'`. Summon it with `api.summonMemosprite(self, def)` from the Skill /
  Ultimate / Technique, and find it later with `api.memospriteOf(self)` (check `defId`).
- **Memosprite Skill / Talent levels**: abilities `memoSkill` and `memoTalent` with their own params; default
  level 6 (`DEFAULT_LEVELS`), Eidolon `levelBoosts: { memoSkill: 1 }` / `{ memoTalent: 1 }` add 1.
  Put `maxLevels: { memoSkill: 6, memoTalent: 6 }` on the kit.
- **"When summoned, its action advances 100%"**: `api.advanceAction(memo, 1, self)` right after summoning.
- **"When X disappears"**: `ctx.on('memospriteRemoved', ({ unit, owner }) => ...)`. Its buffs are gone by then,
  so remember anything you need (Aglaea's A4 stack count) in `buffApplied` or `unit.data`.
- **A countdown that ends the memosprite** (Garmentmaker): an `api.addSummon` with `countdown: true`,
  `fixedSpd: true`, `canAct: () => false`, and `removeMemosprite` in `summonTurnStart` for it.
- **Joint ATK** (two attacks inside one action, lee 2026-12-22): in the memomaster's ability, deal the memomaster's
  hits with `a.hit`, then the memosprite's inside `api.memospriteHalf`:

  ```ts
  api.memospriteHalf(memo, () => api.enemies(self), (foes) => {
    for (const t of foes) api.dealDamage({ source: memo, target: t, ... });
  });
  ```

  `afterAttack` then fires twice, once per attacker with its own `hits`, and `afterAction` once. The targets are a
  function because the first half (and what it sets off) can defeat some of them.
- **"The wearer and their memosprite"** (light cones, relics, Sunday): the memosprite does not get the
  wearer's buffs, so add a copy with `buffWithMemosprite(api, owner, def)`, or an aura
  `api.addAura(self, id, (u) => isMemospriteOf(u, self), [...])` when it must follow whichever memosprite is
  out (Time Woven Into Gold, Poet of Mourning Collapse).
- **"All allies"** already includes memosprites (`api.allies()`). Use `isTeamUnit(u)` (helpers.ts) for "all
  allies" heals, shields and buffs (lee 2026-12-20: heals, shields, team buffs and team Action Advances reach
  memosprites). Energy stays character-only (memosprites have no Energy bar), and "ally CHARACTERS" effects
  (Robin's Ultimate advance, Lingsha's A6) skip them: filter `u.kind === 'character'`. The same goes for "an ally" in
  triggers and lowest-HP picks: use `isTeamUnit` (lee 2026-12-22). For "the attacking ally", use `attackerOf(unit, hits)`
  (Gallagher's Talent, Luocha's Zone): it is Mem in the Trailblazer's Ultimate. Auto-play healers pick
  their Skill target with `needsHeal(ctx, characterLimit)`: memosprites only below 60% HP.
- **"From the memomaster's pre-combat stats"** (Garmentmaker's SPD and HP, Poet of Mourning Collapse):
  `api.sheetTotal(self, 'spd')` reads only the stat sheet (no buffs, no auras).
- **A memosprite gives its memomaster Energy**: `energy` on the action (before ERR).
- **True DMG** (Mem's Support): `api.dealDamage({ ..., tags: ['trueDmg'], fixedDamage: amount, multiplier: 0 })`.
  It skips on-hit effects. To follow every instance of damage a unit deals, listen to `damageDealt`.
- **"Base SPD +X"**: modifier `{ stat: 'spdBase', value: X }` (multiplied by SPD%).
- **"Before entering battle, if SPD is lower than ..."** (Poet of Mourning Collapse): read
  `api.sheetTotal(self, 'spd')` in `setup`.

## 3r. Zones that follow every ally attack, forced actions, DEF 0 and killing blows (added with the 3.1 batch)

Engine side: ENGINE.md 5s. Kit side, with Tribbie (`tribbie.ts`) and Mydei (`mydei.ts`) as the examples:

- **"After an ally attacks, deal Additional DMG"** (Tribbie's Zone): listen to `afterAttack`, keep only allies'
  attacks, count the enemies hit with `attackedEnemies(self, hits)`, and deal the damage with `ownRecord: true`
  so it is logged as the kit owner's damage, not the attacker's. Copy what you need from `hits` FIRST: later
  handlers may add more damage to that same list.
- **Damage the attacker deals because of your effect** (Tribbie E1: "ally targets additionally deal True DMG"):
  deal it with `source:` the attacker (`hits[0].request.source`) and no `ownRecord`, so it counts for them.
- **"X% of the total DMG of this attack"** (Tribbie E1, lee 2026-12-20: Additional DMG counts, True DMG does not):
  keep a tally per action (push at `beforeAction`, add every `damageDealt` to the newest open one, pop at
  `afterAction`) and deal the effect at `afterAction`, when every afterAttack handler has added its damage. In a joint
  attack, the memosprite's `beforeAttack` closes the first half (24% of each half, lee 2026-12-22).
- **Max HP from the whole team** (Tribbie A4) or **"+50% of the current Max HP"** (Mydei's Vendetta): an `hpFlat`
  modifier whose value reads `api.maxHp(...)` behind a `reading` guard (the read inside does not count the
  bonus itself). Mark it `conversion: true`.
- **A resource fed by HP loss** (Mydei's Charge): listen to `hpReduced` (`cause` is `'hit'`, `'distributed'` or
  `'cost'`), and to `healed` for heal-to-resource effects.
- **A state that forces the action** ("automatically uses Kingslayer Be King"): the policy returns that ability
  while the state lasts; `canUse` keeps it out otherwise. Abilities that cost no Skill Point: `sp: 0`.
- **One slot, two abilities** (Kingslayer / Godslayer, both Skill-level): one `enhancedSkill` with both sets of
  params, a flag in `self.data` set at `extraTurnStart` of the special extra turn, `displayName` for the timeline
  label, and Energy given in `run` (`energy: 0` on the ability) when the two give different amounts.
- **"DEF remains at 0"**: put `flags: [ZERO_DEF_FLAG]` on the state's buff.
- **"When receiving a killing blow"**: `ctx.on('attacked', ({ target, wouldKill }) => ...)`. HP never drops below
  1 in the sim, so this is the only way to see one (it is also set at 1 HP).
- **Taunt** ("Taunts the target"): a debuff with `flags: ['taunt']`; the enemy then only attacks its source.

## 3s. Memosprites with their own HP bar, HP-loss resources and Weakness counting (added with the 3.2 batch)

Engine side: ENGINE.md 5t. Kit side, with Castorice (`castorice.ts`) and Anaxa (`anaxa.ts`) as the examples:

- **An Ultimate bar filled by HP loss** (Newbud): `ultResource: { key: 'newbud', cost: MAX, max: MAX, start: 0 }`
  and `api.gainResource(self, 'newbud', amount)` from `hpReduced` (any ally, any cause).
- **"When allies lose HP" once per HP-loss PACKET** (Castorice's Talent stacks, lee 2026-12-21 / 12-22: her Skill
  drains 4 allies = 1 stack, but two separate costs in one action = 2): read `hpReduced.packet` and count a packet
  once (Castorice's `teamLostHp`). The engine gives one packet to each HP cost and each enemy attack (all its
  targets); a kit that drains several allies at once wraps the loop in `api.asOneHpLoss(() => ...)`.
- **An HP cost of X% of CURRENT HP**: `consumeHp(unit, pct * unit.hp, label, by, { ofCurrentHp: true })`, so the
  1 HP floor never turns it into an `hpOverflow` (at 1 HP it costs nothing).
- **A memosprite that can die** ("when its HP is 0, it disappears"): `diesAtZeroHp: true` on the MemospriteDef.
  Do its farewell effect yourself in `hpReduced` when `unit.hp <= 0` (still alive, so its own stats and buffs
  count), then `api.removeMemosprite`. Use one "end" function for every way it can leave so the effect plays once.
  If the farewell is an attack and it can happen outside the memosprite's own turn, run it with
  `api.memospriteAct(memo, action)` so it is a memosprite attack for every ally-attack effect (Wings Sweep the Ruins).
  Effects that happen "while it leaves" (the Wings heal) go before `removeMemosprite`.
- **A buff the memosprite copies at the summon** (Castorice's Talent stacks): in `memospriteSummoned`, add the same
  buff to the memosprite with `stacks` and set `remaining` on the returned instance; after that give each new stack
  to both. Each copy counts down on its holder's own turns.
- **"Allies' HP can drop to 1, then X takes the rest"**: listen to `hpOverflow`.
- **"Converts the healed amount"** (Contained Dark Tide): `healed.amount` already includes overheal (lee: it counts).
  "After any unit takes action" resets: `afterAction` plus `enemyActionEnd`. The Wings heal is skipped (lee: no
  Newbud from it), checked with Netherwing's "ending" flag.
- **HP gained that is not healing** ("converted to HP for Netherwing"): `api.setHp(unit, unit.hp + x, label)`, so
  healing effects do not fire.
- **A memosprite hit on its memomaster's stat** ("X% of Castorice's Max HP"): `source: memo, scalingFrom: owner,
  scaling: 'hp'`.
- **A memosprite turn that repeats an ability** (Breath Scorches the Shadow, held down): loop inside one
  `MemospriteAction.run`; each press pays and hits in turn. Name the plan in the action label.
- **A SPD bonus that depends on HP** (Inverted Torch): re-check in `hpReduced` / `healed` and add or remove a buff,
  since the engine only re-reads SPD when buffs change.
- **Several Weaknesses from one debuff** (Anaxa's Sublimation): `implantWeaknesses(ctx, target, elements, def)` in
  weakness.ts. Each Talent Weakness is its own debuff (`implantWeakness` with an id per element) so each keeps its
  own countdown. `weaknessCount(u)` counts different Types, `hasImplantFrom(u, sourceId)` answers "has a Weakness
  implanted by the wearer".
- **A state that follows the Weakness count** (Qualitative Disclosure): re-check it in `buffApplied` /
  `buffRemoved` for buffs on enemies (every implant is a debuff, so both fire when the count changes).
- **"Unable to act unless it has Control RES"**: `flags: ['skipTurn']` for enemies without it (Normal rank here);
  for the others use `tick: 'holderTurnStart'` so the state ends as their turn starts.
- **A free extra Skill earned by how an attack ENDS** (lee 2026-12-21: Qualitative Disclosure is checked when the
  Basic ATK or Skill finishes): note the main target in `beforeAttack`, watch it in `afterHit`, then
  `queueExtraTurn(self, { front: true })` from `afterAttack` (front = ahead of any Ultimate). Remember the target in
  `self.data` and let the policy pick the Skill (with `sp: 0` and the Skill Point paid in `run` unless it is the
  free one).
- **"Deals X% of the original DMG"**: every source multiplies (lee 2026-12-25).
  On everything the unit deals (Anaxa E6, Break DMG included): a `finalDmgBoost` aura (+0.3 = x1.3). On some hits
  only (Acheron's The Abyss, Feixiao E1, Tribbie E2, Castorice E1): MULTIPLY the request in `beforeHit`,
  `req.finalMultiplier = (req.finalMultiplier ?? 1) * 1.4`, or pass `finalMultiplier` on the hit.
- **"After summoning, advance the owner 100%" and the owner acts first** (Castorice E2): `api.advanceAction(self, 1,
  self)` in `memospriteSummoned`. On an exact tie the lineup order wins, and a memosprite sits right after its owner.

## 3t. Tallies, marks that move and memosprites that only follow (added with the 3.3 batch)

Engine side: ENGINE.md 5u. Kit side, with Hyacine (`hyacine.ts`) and Cipher (`cipher.ts`) as the examples:

- **A healing tally spent as damage** (Rainclouds): add `healed.amount` to `self.data`, then deal a hit with
  `multiplier: 0, flat: share * tally`. The hit still gets DMG Boost, CRIT, DEF and RES. Read the tally once before
  the loop over the enemies, so each one takes the same amount.
- **A damage tally** (Cipher): listen to `damageDealt` (every kind of damage), skip hits tagged `trueDmg`, and use
  `result.hpLost ?? result.damage`. Pay it out with `tags: ['trueDmg'], fixedDamage: amount`.
- **One stack per healing effect, not per ally** (First Light Heals the World): wrap the loop of heals
  (`asOneHealing` in hyacine.ts); lee confirmed this on 2026-12-22, and that After Rain's team heal is one more. To make it 1 stack per ally instead, call `addTalentStack` on every `healed`.
- **"Heal allies that lost HP, at any turn start or after any action"**: collect unit ids in `hpReduced`, resolve
  and clear the list in `turnStart`, `afterAction` and `enemyActionEnd`.
- **A memosprite that attacks right after its memomaster**: `offTimeline: true`, and in the owner's `afterAction`
  `api.queueExtraTurn(memo, { front: true })`. Use `api.countDownBuffs(memo)` in the memosprite's `afterAction`.
- **Outgoing Healing that depends on the target** (Gloomy Grin): set a flag in `self.data` around each `api.heal`
  and let an aura's `healBoost` value read it.
- **Stats that follow SPD** (Tempestuous Halt, Empyrean Strides): aura values are functions, so
  `value: () => ... api.total(self, 'spd')` is always up to date. Never do this for `spdPct` / `spdFlat` itself.
- **One mark that moves** (Patron): one `setPatron` function that removes it from the living enemies and adds it to
  the new one; call it from abilities, and an `ensurePatron` from `battleStart`, `unitDefeated` and `unitSpawned`.
  The dead enemy keeps its mark, so the killing blow still counts as damage to the Patron.
- **A follow-up after OTHER allies' attacks**: in `afterAttack`, check `unit.id !== self.id`, that a real attack hit
  (not DoT / Additional / True DMG) landed on the target, then `oncePerTurn` last, so a failed check does not use
  up the trigger. With charges instead of a turn limit (Kafka, Dr. Ratio, Archer), queue it with
  `{ oncePerAction: true }` and spend the charge only if `queueFollowUp` returned `true`: a joint attack is two
  attacks, but it may leave only one copy waiting.

## 3u. A Territory, extra turns on countdowns, banked Energy and Skill chains (added with the 3.4 batch)

Engine side: ENGINE.md 5v. Kit side, with Phainon (`phainon.ts`), Saber (`saber.ts`) and Archer (`archer.ts`):

- **A character who plays alone for a while** (Khaslana). The Ultimate does four things in this order: put on the
  transformation buff (its flags and stats), `api.departTeammates(self)`, add the Physical Weakness to every enemy,
  place the countdowns. The end does the reverse and calls `api.returnTeammates(self)`.
- **N extra turns at a fixed pace**: N summons with `countdown: true`, each placed at `i / N` of a gauge. When one
  comes up, its `action` removes it and calls `api.queueExtraTurn(self)`. To try another rhythm (for example each
  countdown a full gauge apart), change only the line in `phainon.ts` that advances each marker by `1 - i / turns`.
- **Two abilities in one button** (Foundation / Calamity): one `enhancedSkill` with `displayName` and `isAttack` as
  functions of the state, and one helper (`wantsFoundation`) that both read.
- **A Counter that waits for a group**: Calamity stores the ids of all enemies in `self.data`; every
  `enemyActionEnd` and `unitDefeated` crosses one off, and the last one queues the Counter.
- **DMG reduction that does not grow with stacks**: an aura that is only on while the stacking buff is there. A
  modifier on the buff itself would be multiplied by its stacks.
- **"When an ally uses an ability on me"**: in `afterAction`, look at `targets` and at `targetType` (`singleAlly` or
  `allAllies`). So the `target` of a support ability matters: `self` for a field effect that aims at nobody (Robin, Ruan
  Mei, Fu Xuan's Skill), and `adjacentAllies: true` for one that splashes (Huohuo's Skill).
- **An Ultimate that interrupts the turn it is used in**: `pressedInTurn: true`. Remove that line in `phainon.ts` to have
  him wait for the end of the turn like everyone else.
- **A buff given "after the memosprite attacks" on a memosprite with no turns** (Little Ica): Hyacine counts Ica's buffs
  down in `afterAttack`. Kit scripts run before light cone scripts, so the light cone's buff lands after the countdown.
- **An empowered Skill that depends on what it will give** (Saber): one function `resonanceFills(ctx)` answers "would
  it fill the Energy bar?", used by the Skill, the policy and Mana Burst, so the three can never disagree.
- **Banked overflow Energy**: add `energyOverflow.amount` to a resource with a cap, and pay it back with
  `api.gainEnergy(self, amount, { fixed: true })` after the Ultimate (fixed: ERR was already applied once).
- **A locked next action** (Release, the Golden Scepter): a flag in `self.data`; the policy returns `enhancedBasic`
  while it is set.
- **Several Skills in one turn** (Circuit Connection): count uses in `self.data`, `endsTurn: circuitOver`,
  `queueBetween: true`, and clear the count and the stacks at `turnEnd`. To make each further Skill an Extra Turn like
  Boothill's, remove `endsTurn` / `queueBetween` and call `api.queueExtraTurn(self, { front: true })` in `run`.
- **How greedy Archer is**: `archerPolicy` starts a chain at 4 Skill Points. Change that number to try a team where he
  waits for 6 or 7.
- **Light cones that read a maximum** (`aThanklessCoronation`: Max Energy, `theHellWhereIdealsBurn`: Max Skill Points):
  aura values are functions, so they also notice a maximum that changes later in the fight.

## 3v. A Skill played twice, a Zone that answers DoTs (added with the 3.5 batch)

Engine side: ENGINE.md 5w. Kit side, with Cerydra (`cerydra.ts`) and Hysilens (`hysilens.ts`):

- **Coup de Main**: give an ally a buff with `flags: [COUP_DE_MAIN_FLAG]`. That is all a kit does; the engine plays the
  holder's next Skill on enemies twice. Listen to `coupDeMain` (`phase: 'start' | 'end'`) for what happens around it:
  Cerydra gains no Charge in between, and at the end she spends 6 and takes the buff off.
- **A Skill that costs something other than Skill Points** must ask `api.isCopy(self)` before paying, or the copy eats
  what the real Skill needs: Khaslana's Scourge, Saber's Core Resonance, Jingliu's Syzygy, The Herta's Inspiration,
  Mydei's Charge. A limit per turn is a cost too (Archer's 5 Skills). Remember this for every new kit.
- **An ally's buff that follows the support's live stats** (Military Merit): a modifier with a function as `value` and
  `conversion: true`. When the support can hold the buff too, guard the function against reading itself (`ownAtkShare`).
- **"Only the latest target has it"**: keep the holder's id in `self.data`, and do all the moving in one function
  (`grantMerit`). The policy then asks `meritHolder(ctx)`, so auto-play stays with one ally.
- **A queued action that counts as using the Skill** (Seele's automatic Skill): `uses: 'skill'` on the `queueFollowUp`
  action. "After using a Skill" effects then see it, and it can start a Coup de Main; it costs no Skill Points and gives
  no Energy. Leave it out for ordinary follow-ups.
- **"Automatically uses Skill once"** (her Technique): `api.useAbility(self, 'skill', target)` in `waveStart`, when every
  character and light cone has done its battle-start work.
- **"The very first thing of the battle and of every wave"** (Himeko • Nova's Technique, lee 2026-12-25): the same call in `waveOpening`.
  It fires before `battleStart`, so opening attacks of teammates already profit, but nothing from `battleStart` is there yet.
- **"For each DoT an enemy takes"** (Hysilens' Zone): count in `damageDealt` with the tag `'dot'` (it sees Break DoTs, kit
  DoTs, detonations and splashes), then answer in `turnStartDots` (an enemy's turn start) and `afterAttack` with
  `api.triggerDot(enemy, zoneDebuff, dot, { label, times })`. The Zone's own DoT carries the debuff's id as `dotId`, which
  is how the count skips it. To change the limit of 8, edit `cap` in her `ult.params`.
- **A debuff on "all enemies while the Zone is up"**: put it on at the deployment and in `unitSpawned`, take it off in
  `buffRemoved` of the Zone buff.
- **"Prefers a state the target does not have"**: filter the list first, then `pickRandom` (`inflict` in `hysilens.ts`).
- `primaryTarget(ctx, attack)` in `helpers.ts`: the main enemy of someone else's attack (Archer, Cerydra).

## 3w. A summon that belongs to a teammate, a memosprite that ends itself (added with the 3.6 batch)

Engine side: ENGINE.md 5x. Kit side, with Evernight (`evernight.ts`) and Dan Heng • Permansor Terrae (`permansorterrae.ts`):

- **A summon for an ally**: `api.addSummon(bondmate, { ..., actor: self })`. The first argument is who HAS the summon (for
  BananAmusement Park, Sunday, Though Worlds Apart); `actor` is whose action it is. Damage the summon deals gets
  `source: self` as usual. `isAttack` says whether this turn attacks; leave it out for a summon that always does.
- **Damage an ally deals because of your kit** (the Bondmate's Additional DMG): `source: bondmate`, their `element`, tag
  `'additional'` and `ownRecord: true`, so it shows as the ally's own damage. See `bondmateHit`.
- **A counter with a bonus per gain and a threshold** (Memoria): send every gain through one function (`gainMemoria`).
  E2's +2 and "at 16 Evey acts" are then written once. To change the threshold, edit `need` in her `talent.params`.
- **A memosprite that uses itself up** (Dew): give it `diesAtZeroHp: true` and end the attack with
  `api.consumeHp(evey, evey.hp, label, evey, { canDeplete: true })`. The HP loss counts for everything that watches HP, the
  engine takes it off the field, and `memospriteRemoved` fires. Put what the handler needs on `evey.data` first.
- **"Once per target for each received attack"**: remember the last `packet` of `hpReduced` per unit.
- **A buff on the caster that strengthens the team with a share of a stat**: the caster holds the buff (`startSkillBuff`), and an
  aura gives the share while it is there. Read the stat inside the aura's `value` function and it follows the caster live. Mark
  the modifier `conversion: true` and read with `excludeConversion: true`, so a share is never shared again. Units that arrive
  later get it too, and one buff counts down for everyone. (For a snapshot, put the number in the buff's `data` instead.)
- **"When an ally memosprite uses an ability", with no limit per turn**: listen to `memospriteSkill`. If your own memosprite uses
  several Memosprite Skills in one action, call `api.anotherMemospriteSkill(memo)` before each one after the first (`castorice.ts`).
- **"The ally with the lowest Shield"**: compare `biggestShield(unit)` from `helpers.ts`. Shields do not add up.
- **Memosprite Max HP as a share of the memomaster's**: `maxHp: share * api.sheetTotal(self, 'hp')`, never `api.maxHp(self)`. It is the
  Max HP before the battle. In-battle buffs reach the memosprite itself, so they count once.
- **"If the target has summons"**: `hasSummon(api, unit)` in `helpers.ts`.

## 3x. Effects written in someone else's kit, Super Break before the Break (added with the 3.7 and 3.8 batch)

Engine side: ENGINE.md 5y. Kit side, with Cyrene (`cyrene.ts`, `odes.ts`) and The Dahlia (`thedahlia.ts`):

- **One kit that changes 13 others** (the Odes): the text is in Cyrene's kit, the effect is in the file of the character it changes.
  `odes.ts` connects them. `grantOde` puts a buff on the teammate. In the teammate's `setup`, `onOde(ctx, ({ scale }) => ...)` runs at
  that moment, and `odeScale(ctx)` is 0 without the Ode and 1 at Memosprite Skill Lv6. So `value: () => 0.36 * odeScale(ctx)` is an
  effect that switches itself on. To change a number of an Ode, search the teammate's file for `odeScale` or `onOde`.
- **An Ode for a new Chrysos Heir**: one line in the `ODES` table, then the effect in the new character's file.
- **Who gets the Ode in auto-play**: `odeTarget` in `cyrene.ts`. The team planner's "Buff target" is read there first.
- **A memosprite that only takes extra turns**: `spd: 0`, `offTimeline: true`, then `api.queueExtraTurn(memo, ...)`. If its turns can have
  different reasons, remember the reason in the order they were queued (`queueDemiurge`).
- **"Any ally acts" as a resource**: put a marker buff on the teammates (`Future`), remove it in `beforeAction` and gain there.
- **Super Break in a new kit**: never test `target.broken` yourself. Use `superBreakToughness(api, result)` from `helpers.ts` in
  `afterHit`: it returns the Toughness to convert, and The Dahlia's Zone then works with your kit too.
- **"When an ally adds a Weakness"**: `onWeaknessAdded(ctx, (by, enemy, elements) => ...)` from `weakness.ts`. It sees every implant that
  went through `implantWeaknesses`.
- **"Once per turn" without a reset in the text**: use `oncePerTurn(ctx, key)`, which resets at the start of the owner's own turn (lee's
  rule). "Cannot trigger repeatedly within one turn" is once per turn of any unit (Dahlia's A2, Phainon's A4).
- **"The teammate who triggered combat"**: `combatStarter(ctx)` in `helpers.ts`: Buff target, then the attack Technique that starts the
  fight, then the highest Break Effect.

## 3y. The Path of Elation (added with the 4.0 batch)

Engine side: ENGINE.md 5z. Kit side, with Yao Guang (`yaoguang.ts`), Sparxie (`sparxie.ts`) and the helpers in `src/kits/elation.ts`:

- **An Elation character** needs `path: 'elation'`, an ability in the slot `elationSkill` and a `participantId` (the wiki lists it; it
  decides the order in an Aha Instant). That is all: Aha, Punchline and Certified Banger then come from the engine.
- **One hit of Elation DMG**: `dealElation(ctx, target, 0.5, { label, punchline, toughness })` for "50% Elation DMG". Inside an Elation Skill
  pass `punchline: elationSkillPunchline(api)`, everywhere else `certifiedBanger(self)`. "While holding Certified Banger" is
  `certifiedBanger(self) > 0`.
- **Gaining Punchline**: `api.gainPunchline(3, self)`. "For every Punchline the team owns" reads `api.punchline` in an aura with
  `value: () => ...`, so it follows the number live (Sparxie's A6).
- **Stats**: `elation`, and `merrymake` for the rare "Elation DMG merrymakes by X%", which is its own multiplier. "Elation DMG ignores DEF" is
  `defIgnore` with `when: { tags: ['elation'] }`.
- **Elation converted from Elation** (Yao Guang's Zone): give the modifier `conversion: true` and read the source with
  `{ excludeConversion: true }`, or it feeds itself.
- **After an Aha Instant**: `ctx.on('ahaInstantEnd', ({ by, fixedPunchline }) => ...)`. An extra turn of Aha has a `fixedPunchline`.
- **A Skill that is not a Skill**: `notCounted: true` with `endsTurn: false` (Sparxie's livestream).
- **A currency that counts as Skill Points**: take it from `self.resources` yourself, then call `api.countAsSpSpent(self, 1)`.

- **"If this attack consumes Skill Points"** when an earlier ability of the turn paid: `spentSpBefore: (ctx) => ...` on the ability. Its events
  then carry `spentSpBefore: true`, and Yao Guang's Great Boon triggers twice.
- **A draw without putting back** (`farm` in `sparxie.ts`): the chance is what is left of it divided by what is left in the pool.
- **Default Planar Sphere**: `DEFAULT_SPHERE` in `src/ui/rarityDefaults.ts`, for characters a DMG Boost Sphere does nothing for.

Things to play with in `sparxie.ts`: `GIFT_POOL` and `STRAIGHT_FIRES_IN_POOL` (how lucky she is) and `farmsOn` (how many Skill Points
she leaves).

## 3z. A mark that is always somewhere, a follow-up that eats stacks (added with the 4.1 batch)

Kit side, with Ashveil (`ashveil.ts`). The only engine addition is `front: true` for `queueFollowUp` (ENGINE.md 5a).

- **"When there is no Bait, the enemy with the lowest HP becomes it"**: `setBait` moves the mark, `ensureBait` picks a new one. Call it from
  `battleStart`, `unitDefeated` and `unitSpawned`, as for Cipher's Patron (3t). Nothing else in the kit has to think about it.
- **"While the Bait exists, all enemies' DEF is reduced"**: one debuff on every enemy whose `value` is a function that asks for the Bait. It
  switches itself on and off, and E1's "at 50% HP or lower" works the same way.
- **"After the Bait gets attacked" when that attack defeats it** (Cipher's Patron too): the kill moves the mark, so asking for the Bait in
  `afterAttack` is too late. The helper `attacksOnMark` remembers each hit while it lands on the mark, and answers once per attack.
- **Counters the player should see** (Charge, Gluttony): stacks of a neutral buff, changed by one function each. `gainGluttony` holds the
  maximum and E6's "for every stack gained", so no caller can forget them.
- **A follow-up that repeats while it can pay**: a loop inside one `run`. It reads the target and the stacks again for every instance, because
  a kill moves the Bait and gives a stack. One `run` = one attack, however many instances it has.
- **"Then, immediately launches a Follow-Up ATK"**: `api.queueFollowUp(self, action, { front: true })` at the end of the Ultimate.
- **"When the wearer uses a Follow-Up ATK" in time for that attack** (City of Converging Stars): `beforeHit`, once per action. The first hit
  is the earliest moment where a Skill that counts as a Follow-Up ATK, or Numby's turn, can be recognised.
- **"Reaches 40% for the first time in battle"** (Punklorde Stage Zero): keep the best step reached in a variable of `setup` and check it
  whenever the stat can have changed.

Things to play with in `ashveil.ts`: the target line in `ashveilPolicy` (follow the team or stay on the Bait), and `wantsUlt`, for example
`(ctx) => gluttonyOf(ctx.self) >= 8` to save the Ultimate for more Gluttony (in test fights that was usually worse).

## 3za. A resource the team fills, two resources that feed each other (added with the 4.2 batch)

Engine side: ENGINE.md 5za. Kits: `silverwolf-lv999.ts`, `evanescia.ts`, `trailblazer-elation.ts`.

- **An Ultimate without Energy that the team pays for**: `ultResource: { key: 'hiddenMmr', cost: 60, max: 300 }` and a
  `punchlineChanged` handler that calls `api.gainResource`. The engine takes the 60 away when the Ultimate is used.
- **A stat that spills over into another one** (Silver Wolf LV.999: CRIT Rate, past 100% CRIT DMG): an aura whose value reads the stat it
  changes would call itself forever. `reading = true` while it looks up the rest (`setup` of `silverwolf-lv999.ts`).
- **An attack that goes on later**: `playStage` returns false when the field is empty, keeps its progress in `self.data` and queues an
  extra turn with `front: true`. The queue waits by itself until an enemy is there.
- **Damage that is no attack**: `queueFollowUp` with hits marked `notAnAttack: true`.
- **Two resources that feed each other** (Evanescia: Energy and Certified Banger): the `converting` flag marks a gain that is already the
  result of a conversion, so it does not turn back.
- **A teammate's Certified Banger**: `buffApplied` / `buffRemoved` with `isCertifiedBanger(buff)`; the amount is `buff.data.punchline`.
  "Converts 50%" (Evanescia's A2) takes it away from the teammate: write the rest back into `buff.data.punchline`.
- **Let a teammate use their Elation Skill**: `api.queueElationSkill(target, { fixedPunchline: 20 })`.
- **"All buffs last 1 turn longer"**: `extendBuffs(unit)` in `helpers.ts`.

Things to play with: `giftWeights` in `silverwolf-lv999.ts` (odds of the three Loot Box effects), `HEARTY_LAUGHTER_CHANCE` in
`trailblazer-elation.ts`, and `wantsUlt` of Silver Wolf LV.999, for example `(ctx) => hiddenMmr(ctx.self) >= 120` to start with both DMG
steps.

## 3zb. A Zone with its own countdown, an extra Skill paid with Charge (added with the 4.3 batch)

Engine side: ENGINE.md 5zb. Kit: `mortenaxblade.ts`.

- **Two Ultimates on one Energy bar, one of them no attack**: one `ult` slot whose `run` looks at the state. `isAttack: (ctx) => inFury(ctx.self)`
  tells the engine which one it is, `displayName` gives it the right name in the results.
- **A Zone that ends on a countdown**: `openZone` adds the state and a summon with `countdown: true` and `fixedSpd: true`; `closeZone` takes
  both away. Everything that is "while the Zone is active" is an aura whose value asks `zone()`, so nothing has to be cleaned up.
- **A killing blow that ends a state**: the `attacked` event with `wouldKill`. The engine keeps every ally at 1 HP, the kit does the rest.
- **An extra Skill that costs Charge**: `queueFollowUp` with `uses: 'skill'`. The Charge is taken when the Skill joins the queue, so new Charge
  can build up under the hard limit while it waits; `cancelled` gives it back when the Skill must not play (as for Ashveil and Kafka), and `closeZone` does so at once. A Coup
  de Main calls `run` twice, so what happens once sits behind `if (first)`. The engine gives a queued action no Energy: the Skill's own 30
  are a line in `run`.
- **"Can trigger again after any target's turn ends"** (E6): a `ready` flag that `turnEnd` sets back. Countdowns and summons send
  `summonTurnEnd` instead, extra turns `extraTurnEnd`, so they do not count.
- **"DEF reduction state"**: `isDefReduced(unit)` asks for the state, `lowersDef(buff)` looks at one debuff (Divine-Querying Master Smith).

Things to play with: `mortenaxPolicy` in `mortenaxblade.ts`. `wantsUlt: (ctx) => ctx.self.hp > 0.3 * ctx.api.maxHp(ctx.self)` would save the
Ultimates while his HP is low. The numbers of the Traces and Eidolons are the constants `A2` to `E6_TENAX` at the top of the file.

## 3zc. An ability for the whole team, attacks of two characters at once (added with the 4.4 batch)

Engine side: ENGINE.md 5zc. Kits: `himekonova.ts`, `rintohsaka.ts`, `gilgamesh.ts`.

- **An Assist Skill**: `offerAssistSkill` in `setup`. `wantsAssist` answers "may this unit use it, and does auto-play want it to", `useAssist` pays
  and queues. Both live in the kit, so another way to play is one changed line there. Queue the user's extra turn first and the attack second,
  both with `front: true`: the last one in front plays first.
- **Who is a Trailblaze Companion**: the list in `src/kits/companions.ts`, with the protocol each one gives Himeko • Nova.
- **A resource that switches the Skill**: `isEnhanced(ctx)` in `rintohsaka.ts` is asked by `canUse` and by the policy. The Enhanced Skill reads its
  fuel once, then counts hits; with `api.isCopy(self)` (Coup de Main) it leaves the resource alone.
- **A follow-up of two characters**: `queueFollowUp(self, { label, tags, run: () => {}, joint: { parts, after } })`. A part is `{ unit, label, run }`; deal the
  damage with `source: unit`. What happens once (Energy, Skill Points, resets) goes into `after`.
- **Reacting to every action of the team**: `afterAction` of any `isTeamUnit`, minus what plays between `summonTurnStart` and `summonTurnEnd`
  (Gilgamesh's Interest).
- **A light cone aura that cannot stack**: `teamAuraWhileHeld` (lightcones/common.ts) lets only the wearer with the highest value give it.

Things to play with: `wantsAssist` in `himekonova.ts` (who uses the Assist Skill), the `3` in `rinPolicy` (how many Skill Points she leaves
Archer), and the constants `A2` to `E6` at the top of each file.

## 3zd. A band that plays until the Vibes run out, a trace with two versions (added with the 4.5 batch)

`robinsummeretto.ts` and `aventurinewaveflair.ts`:

- **One door for a counter.** All Vibes go through `gainVibes(ctx, n, by)`. That one function applies the cap, the "first time in this turn"
  effects (A4, E2), the buff for whoever caused it (A2) and the thresholds. To change one of these rules you change one place.
- **A state that ends when a resource is empty.** Fever = a buff on her, the Songbirds on the timeline, and a countdown summon. The countdown's turn
  (`summonTurnStart`) takes the Vibes, and `endFever` undoes everything in the reverse order.
- **"In any target's turn"**: reset on every `turnStart`, not only the owner's (`oncePerTurn` in runtime.ts is only for the owner's turn).
- **Live or fixed?** An aura with `value: () => ...` follows the number live (the Zone's DEF ignore). A buff whose value is worked out when you add it
  stays as it is (A2's ATK).
- **Thresholds crossed upwards**: `before < t && after >= t` (`gainFervor`), so staying above 10 triggers nothing.
- **A trace with two versions**: decide once in `battleStart`, save it in `self.data`, and let auras and handlers read it (A4 of Aventurine • Waveflair).
- **Two abilities in one slot**: one function decides which one it is (`allInNow`), and both `run` and `displayName` ask it. Light cones tell them apart by
  the label (Summer Rides the Surf).

## 3ze. Paying with a buff, a state on a teammate (added with the 4.6 batch)

`pearl.ts`:

- **A buff that is also a wallet.** Her Certified Banger is Repellency. The `damageIncoming` handler works out how much she can block, calls `block`, and
  hands the result to `spendBanger`, which empties the oldest states first. `block` returns what was really used, so she never pays too much.
- **A state on somebody else that belongs to her.** Deep Learning is a buff on the Aesthetic Archetype, its stacks are the Charge. `archetype(ctx)` finds
  the holder, and the policy, the Enhanced Basic ATK, A6 and E6 all ask it. `startDeepLearning` is the only place that moves it.
- **Something that lasts exactly one extra turn**: give it in `onStart`, keep what `gainCertifiedBanger` returned, take it away in `onEnd`.
- **"After your next attack"**: a buff without modifiers whose number sits in `data.multiplier`. The `afterAttack` handler removes it first and then
  deals the damage. With `notAnAttack: true` it does not count as an attack.
- **A number on another curve**: the 15% of her Enhanced Basic ATK follow the Skill curve but are read at the Basic ATK's level: `skill(0.2)` in the
  `enhancedBasic` params (Lv6 = 15%, Lv7 = 16.25%).

Things to play with: `pearlPolicy` (the `0.5` = from which HP on she uses her Skill) and `archetypePick` (who gets the Ultimate without a pick in
the team planner). `const MAX_BANGER = 50` is her limit.

## 3zf. A state that switches on Traces in other kits (added with the 4.7 batch)

`aeonaha.ts` and the seven other Elation kits:

- **One state, many kits.** Aeon ★ Aha only puts the buff `FACES_OF_ELATION` on. Every other kit asks `ascension(api, self)` (0, 1 or 2) or
  `byAscension(api, self, atE0, atE2)`, which returns 0 while the state is off. So an effect is often one line in an aura:
  `{ stat: 'defIgnore', value: () => byAscension(api, self, 0.15, 0.2) }`. A new Elation character's own Trace works the same way.
- **An Ultimate paid with a counter that overflows**: `ultResource: { key: 'wishpower', cost: 8, max: 10, start: 0 }`. All gains go through `wish(ctx, n)`.
- **"Then immediately launches a Follow-Up ATK"**: the Skill's `run` only gives the buff and queues the attack with `{ front: true }`. The queued attack has no
  `slot`, so nothing takes it for a second Skill.
- **"After X reaches 40 for the first time ... can trigger again after"**: a local `armed` flag in `setup`.
- **A total over an Aha Instant**: set to 0 in `ahaInstantStart`, added up in `damageDealt`, read by the Elation Skill, which is the last one.
- **Two kits that work together**: Trailblazer (Elation) leaves a number in `aeon.data[TRUE_DMG_BASE]`, and Aeon ★ Aha's next Elation Skill outside an Aha
  Instant reads it and clears it.

Things to play with: `ahaPolicy` (when to use the Skill), `emanatorPick` (who becomes the Emanator without a pick in the team planner), and `DEBT_SHARE`,
`DEBT_CAP`, `DEBT_FLOOR_E6` at the top of the file.

## 3zg. Two characters with one joint effect (added with the 4.8 batch)

`ellen.ts`, `astrayao.ts` and `src/kits/zonedInOnZero.ts`:

- **A joint effect gets a file of its own.** Both kits have the same Talent text, so the two chains are written once. A kit only says "my Ultimate is over":
  `const astra = linkPartner(ctx, ASTRA_YAO); if (astra) linkAfterEllen(api, self, astra);`. `linkPartner` answers nothing when the other one is missing or
  cannot act.
- **A chain is a list of steps** for `api.queueAbilities([...], { front: true })`. To change the order, move a line. What belongs to exactly one step goes
  into its `before` / `after` (Ellen's `LINKED_DIVE`: "this Ice Sea Diving consumes nothing").
- **A counter with an overflow effect**: every gain goes through one function (`gainBite`), which decides point by point whether it fits or advances her.
- **Bonuses for one single attack** ("this use of Ice Sea Diving"): `extraModifiers` on its hits, built once per use (`diveModifiers`), not a buff.
- **A mark that is always on somebody**: `ensureMark` in `turnStart` and `beforeAction`, like Topaz's Proof of Debt.
- **"X% of her ATK" for the team, without converted ATK**: `totalWithoutConversions(api, self, 'atk')`, and the ATK it gives is marked `conversion: true` itself,
  so it is never shared again (`ownAtk` in `astrayao.ts`; her A2 reads it too).
- **A Technique that needs its user to start the fight**: `if (!ctx.techniqueUsed || !api.startsFight(self)) return;` (Ellen).
- **Team buffs that live on the giver**: Astra Yao only holds `SONG`, `ZONE` and `SYNCOPATION` herself. Auras read them, so allies summoned later get the
  effect too, and one buff has to count down instead of four.

Things to play with: `ellenPolicy` (from how many points she dives), `astraPolicy`, the lists in `zonedInOnZero.ts`, and `markedTarget` (who the chain aims at).

## 3zh. The Path of Finality (added with the 5.0 beta)

`trailblazer-finality.ts`, `firefly-afterflare.ts` and the helpers in `src/kits/finality.ts`:

- **A Finality character** has `path: 'finality'`, `finality: { countdownSpd: 80 }` and an ability in the slot `finalitySkill`. Its level comes from `DEFAULT_LEVELS`.
- **The Leader's rule for Finality Energy** is a normal listener that first asks `api.finalityLeader === self`. "A fixed 100" = `{ fixed: true }`.
- **"During Finality Chorus"**: an aura whose value asks `api.finalityChorus`. So it needs no cleaning up, and enemies that arrive later have it too.
- **States**: `setFinalityState(ctx, 'contraBreak' | 'contraTime' | undefined)` in `finalityChorusStart` / `finalityChorusEnd`, `finalityState(unit)` to read one.
  "While in any Finality state" = it is not undefined.
- **"Deals 200% Contra-Break DMG instead"**: ask the state in one function for all attacks (`strike`), then `dealContraBreak(ctx, target, 2, { label, slot,
  toughness })`. The DMG grows with `toughness`, so a hit without it deals 0.
- **"Deals Contra-Time DMG"**: the tag `contraTime` next to `basic`, `ult` or `followUp`.
- **"Applies Contra-Toughness"**: `api.setContraToughness(enemy, { stacks: Infinity, sourceId: self.id })`, also in `unitSpawned` for enemies that arrive later.
- **A counter that is paid from any side** (Charge): one function `useCharge` that is called after every gain and when a state begins.

- **What works for every Leader and what only for the kit's own lead** (Firefly • Afterflare): her Innate Trace listens to `finalityChorusStart` and never asks who leads,
  her Finality Skill always asks `api.finalityLeader === self`.
- **A resource from Toughness Reduction**: add up `toughnessReduction` of the attack's hits in `afterAttack` (`reductions`).
- **An Ultimate with its own resource that only a state unlocks**: `ultResource: { key: 'emberglow', ... }` and `canUse` on the Ultimate.
- **A smaller Toughness bar**: a debuff with `{ stat: 'recoveredToughness', value: -0.5 }` (`DREAMWARD`).

Things to play with in `firefly-afterflare.ts`: `fireflyPolicy`, `highestHpEnemy` (who the single hits aim at), and `emberglow` in the Talent's `params` (0.08 = 8%).

- **A supporter that is not on the Path of Finality** (Hearthlorn): `hasFinalityCharacter(api, self)` chooses the Filmset, `setFinalityState` works for every Path, and
  "Contra-Time Overture" is a listener on `finalityChorusStart`. A kit with a Finality-type Innate Trace sets `self.data[FINALITY_TRACE] = true` in setup.
- **One ability that is also a Follow-Up ATK**: one function with the hits (`joinMyVoyage`), called by the ability with the tags `['skill']` and by `queueFollowUp` with
  `['skill', 'followUp']` and `uses: 'enhancedSkill'`.

- **The 5.0 reworks** (`luocha-rework.ts`, `lingsha-rework.ts`, `boothill-rework.ts`, `rappa-rework.ts`) are full kits with the id and name of the live kit. They are not in
  `CHARACTERS` but in `BETA_KITS` (`src/kits/index.ts`), so the picker shows the character once and the team slot gets a "Beta changes" checkbox (`SlotConfig.beta`,
  `kitOf` in `src/ui/realData.ts`). Another rework needs only its kit and its place in `V5_0_REWORKS`. When the version is live, the rework becomes the live kit.
- **An ability that changes its DMG with the state** (Lingsha): one function (`strike`) with both multipliers that asks the state for every hit.
- **"X% of Break DMG" that is upgraded** (the Talents of Boothill and Rappa): nothing to do. The kit deals its hit with the tag `break`, the state's
  `BREAK_UPGRADE_FLAG` does the rest, `maxToughnessCap` counts as well.
- **Super Break DMG in Finality: Contra-Break**: nothing to do either. Deal it with the tag `superBreak` as always, `setFinalityState` is enough for the engine to convert it.
- **A Contra-Break attack with several hits** (Boothill): every hit has the full multiplier and only its part of the Toughness. Splitting both would lose DMG.
- **50% Toughness without the right Weakness** (Rappa): the hit has the full `toughness` and `{ stat: 'weaknessIgnoreToughness', value: 0.5 }` in `extraModifiers`.
  So the DMG counts all of it and the enemy's bar half.

Things to play with in `hearthlorn.ts`: `hearthlornPolicy`, `firstMateTarget` (who becomes the First Mate without a pick in the team planner), and his protocol for
Himeko • Nova in `companions.ts`.

Things to play with in the reworks: `OFF_WEAKNESS_CONTRA_BREAK` in `rappa-rework.ts` (to check in the game), `BREAK_EFFECT_ENDS_WITH_CHORUS` in `lingsha-rework.ts`, `SPARE_SP` in `luocha-rework.ts` (how many Skill Points are enough to keep his Zone up all the time), `boothillPolicy`, `rappaPolicy` (`wantsUlt`:
whether she waits for Finality Chorus), `chooseAction` in `lingsha-rework.ts`.

Things to play with in `trailblazer-finality.ts`: `trailblazerPolicy` (when to use the Skill and the Finality Skill), `harbingerTarget` (who becomes the Harbinger without a
pick in the team planner), the numbers in `params`. The Lv80 base of Contra-Break DMG is `CONTRA_BREAK_LEVEL_MULTIPLIER` in `src/core/constants.ts`.

## 4. Stats and buffs

All percentages are fractions (`0.28` = 28%). Stat keys are in `StatKey`:
`atkPct`, `atkFlat`, `critRate`, `critDmg`, `dmgBoost`, `quantumDmgBoost`,
`resPen`, `windResPen`, `defIgnore`, `breakEffect`, `energyRegen`, `elation`, and the
debuffs read off a target: `vulnerability`, `defReduction`, `resReduction`.

A `StatModifier` can be conditional with `when`:

```ts
// Feixiao A4: Follow-up CRIT DMG +36% (only on follow-up hits)
{ stat: 'critDmg', value: 0.36, when: { tags: ['followUp'] } }
// In the Night: value computed live from the holder's SPD
{ stat: 'dmgBoost', value: (q) => spdStacks(q) * 0.06, when: { tags: ['basic', 'skill'] } }
```

A buff is a `BuffDef` (id, duration in turns, max stacks, modifiers per stack)
applied with `api.addBuff(target, def, { source })`. Durations count down at the
end of the holder's turn unless you set `tick`. For a snapshot buff (Bronya's
Ultimate copies her CRIT DMG **at cast time**), compute the number in `run` and
pass it as `modifiers` in the options.

A modifier converted from another stat (Bronya's or Sunday's Ult giving a % of
their CRIT DMG) gets `conversion: true`. Snapshots that such buffs cannot pump up
read the stat with `api.getStat(unit, 'critDmg', undefined, { excludeConversion: true })`.

## 5. Level scaling

The wiki shows the max level (Basic Lv6, others Lv10). Write that number with a
curve helper and every other level comes for free, including E3/E5 levels:

```ts
params: { dmg: skill(3.6) }   // 360% at Lv10 -> 396% at Lv12 (E3)
params: { dmg: basic(1.0) }   // 100% at Lv6  -> 110% at Lv7  (E5)
params: { atk: ult(0.55) }    // 55%  at Lv10 -> 59.4% at Lv12
params: { x: flat(0.25) }     // does not scale
params: { x: table([...]) }   // explicit Lv1..Lv15 table when the curve is unusual
```

Read it in a script with `a.param('skill', 'dmg')`. Eidolon level boosts are
declared once: `3: { ..., levelBoosts: { skill: 2, talent: 2 } }`.

## 6. Walkthrough: adding a new character

1. Copy the closest sample: `seele.ts` (DPS, extra turns), `bronya.ts` (buffer,
   ally-target skill, snapshot buff, aura), `feixiao.ts` (follow-ups, custom
   ult resource). From the 1.0 batch: `tingyun.ts` (capped ATK buff, Additional DMG
   with an ally's stats), `serval.ts`/`hook.ts`/`sampo.ts` (DoTs), `qingque.ts`
   (turn that does not end, Enhanced Basic), `hook.ts` (Enhanced Skill), `herta.ts`
   (HP-threshold follow-up), `march7th.ts` (Freeze), `arlan.ts` (HP cost). From the 1.0 5★ batch:
   `jingyuan.ts` (summon + EX Eidolon), `clara.ts` (Counters, Enhanced Counters), `welt.ts`
   (bounce, Slow / Imprison delays), `himeko.ts` (charges from Weakness Break), `bailu.ts`
   (heal-on-hit buff), `gepard.ts` (team Shield, DEF to ATK), `yanqing.ts` (buff lost on HP loss).
   From the 1.1 batch: `silverwolf.ts` (Weakness implant, random debuffs, "per debuff on the target"),
   `luocha.ts` (automatic heal with a cooldown, stacks that open a Zone), `yukong.ts` (team buff
   stacks used up by ally turns, an Ult buff tied to them, Basic ATK enhanced every other turn).
   From the 1.2 batch: `kafka.ts` (DoT detonation, Follow-Up on teammates' attacks with limited uses),
   `blade.ts` (Max HP scaling, HP costs, tally spent as flat damage, Follow-Up charged by HP loss),
   `luka.ts` (character Bleed, stack resource for an Enhanced Basic, random extra hits).
   From the 1.3 batch: `fuxuan.ts` (damage distribution), `imbibitorlunae.ts` (one Enhanced Basic slot
   with three versions), `lynx.ts` (heal-over-time). From the 1.4 batch: `jingliu.ts` (stance entered
   by stacks, team HP drain), `topaz.ts` (summon pushed by the team's Follow-Up ATKs, one-target
   debuff), `guinaifen.ts` (Burn, Burn-only detonation, reacting to any Burn's damage). From the 2.0 batch:
   `blackswan.ts` (stacking DoT past its limit, reacting to every DoT instance, splash DoT),
   `sparkle.ts` (Skill Point maximum, overflow record, a Skill that can be free, attacker-dependent
   vulnerability aura), `misha.ts` (Ultimate hit counter fed by spent Skill Points, Freeze before each hit). The Trailblazer:
   `trailblazer-harmony.ts` (Super Break per attack, bounce Skill), `trailblazer-preservation.ts` (stacks from
   being hit, Enhanced Basic, team Shield, Taunt), `trailblazer-destruction.ts` (two-mode Ultimate).
   From the 2.1 batch: `acheron.ts` (Ultimate resource fed by everyone's debuffs, field-wide mark, final DMG
   multiplier, EX Eidolon Follow-Up), `aventurine.ts` (stacking Shield, charge counter from being attacked,
   DEF scaling), `gallagher.ts` (Break DMG taken debuff, heals on hits, Enhanced Basic from the Ultimate).
   From the 3.2 batch: `castorice.ts` (Ultimate bar from HP loss, memosprite with its own HP that can die, repeated
   memosprite skill), `anaxa.ts` (Weakness implants per hit, state tied to the Weakness count, free extra Skill).
   From the 3.3 batch: `hyacine.ts` (healing tally turned into damage, memosprite outside the Action Order),
   `cipher.ts` (damage tally paid out as True DMG, a mark that moves, once-per-turn follow-up).
   From the 3.4 batch: `phainon.ts` (transformation without teammates, extra turns on countdowns, a Counter that waits
   for all enemies), `saber.ts` (stacks turned into Energy, banked overflow, a locked next action), `archer.ts`
   (several Skills in one turn, Skill Point maximum, Follow-Up ATK on teammates' attacks).
   From the 3.5 batch: `hysilens.ts` (a DoT on every ally attack, a Zone that answers DoTs), `cerydra.ts` (one backed
   ally, Charge, that ally's Skill played twice).
   From the 3.6 batch: `evernight.ts` (a counter filled by HP losses, a memosprite that ends itself), `permansorterrae.ts`
   (stacking team Shields, a summon that belongs to a teammate).
   From the 3.7 and 3.8 batch: `cyrene.ts` (a memosprite nobody can select, effects inside other kits), `thedahlia.ts` (Super Break
   before the Break, a Follow-Up ATK whose every hit converts).
   From the 4.0 batch: `yaoguang.ts` (extra turns of Aha, Elation DMG on every ally attack), `sparxie.ts` (a Skill that spends
   any number of Skill Points, a second currency, chances with pity).
   From the 4.2 batch: `silverwolf-lv999.ts` (an Ultimate paid with Punchline, an attack that continues later), `evanescia.ts` (Energy
   and Certified Banger that feed each other), `trailblazer-elation.ts` (a teammate's Elation Skill on demand).
   From the 4.3 batch: `mortenaxblade.ts` (a Zone on a countdown, two Ultimates on one bar, an extra Skill paid with Charge).
   From the 4.7 batch: `aeonaha.ts` (a state that switches on Traces in other kits, True DMG from a team total).
   From the 4.8 batch: `ellen.ts` and `astrayao.ts` (two characters with one joint effect, see 3zg).
   From the 5.0 beta: `trailblazer-finality.ts`, `firefly-afterflare.ts` and `hearthlorn.ts` (the Path of Finality, see 3zh).
   From the 4.4 batch: `himekonova.ts` (Assist Skill), `rintohsaka.ts` (a resource that switches the Skill), `gilgamesh.ts` (SPD per ally action).
2. Fill the data: base stats at Lv80, `ultResource`, each ability's text,
   `tags`, `target`, `energy`, `toughness` and `params`.
3. Write each `run`. Pass Toughness on the hit itself (`a.hit(t, m, { toughness: 20 })`);
   the `toughness` field on the ability is display data only.
4. Put talents, traces, eidolons and technique in `setup`. Wrap the technique in
   `if (ctx.techniqueUsed)` so the UI checkbox can turn it off.
5. Fill `meta`: version, `status: 'beta'` for unreleased kits, sources, and
   every guess you made.
6. Register it in `src/kits/index.ts`.
7. Add a test in `__tests__/` using `MockBattle` (see `kits.test.ts`) for the one
   or two mechanics that matter most, then run `npm test`.

For a beta kit that changes an existing character (like Seele's 4.2 rework),
make a new file, e.g. `seele-beta.ts` with `id: 'seele-beta'`, so you can put
the live and beta versions in the same team view and compare.

## 7. Light cones, relics, enemies

Each light cone lives in its Path's file and is added to that file's list at the bottom; the
registry in `lightcones/index.ts` picks the lists up. `meta.releasedIn` records the version an
item came out in (the 1.0 batch is `'1.0'`), so content can be filtered by release later.
Numbers come from nanoka (section 10): `refinements.level.<1..5>.param_list` gives the S1..S5
column of each `#n` in the text, so `#1 = [0.12, 0.15, 0.18, 0.21, 0.24]` becomes one entry in
`passive.params`. Relic set numbers are all in `relicset.json` under the set id (101, 302, ...).

Patterns the 1.0 batch uses (copy the closest one):

| Effect text | How it is written | Example |
| --- | --- | --- |
| Always-on stat | `passive.stats` / `modifiers` | Collapsing Sky, Musketeer 2pc |
| Stat with a live condition | modifier `value: (q) => ...` | Space Sealing Station (SPD >= 120), Only Silence Remains |
| "vs enemies that are X" | `when: { custom: (q) => !!q.hit && ... }` | Woof! Walk Time!, Wastelander 4pc |
| "When the wearer defeats an enemy" | `onKill(ctx, ...)` from `lightcones/common.ts` | Darting Arrow |
| "When the wearer is attacked / hit" | `onAttacked(ctx, ...)` / the `attacked` event | Meshing Cogs, Champion 4pc |
| "When using Skill, +X for this attack" | `duringOwnAction(ctx, slots, buff)` | In the Name of the World |
| "Once per turn" | `oncePerTurn` from runtime.ts: resets on the wearer's own turn (lee, 2026-12-17) | Passkey, Something Irreplaceable |
| Base-chance debuff | `tryDebuff(ctx, target, def, chance)` | Resolution Shines As Pearls of Sweat |
| "After a CRIT hit" | `didCrit(api, hit)` | Return to Darkness, Sleep Like the Dead |
| Next ally to act gets a buff | `nextAllyBuff` in `harmony.ts` (`tick: 'holderTurnStart'`) | Past and Future, BTBIO |

Status names: "Burned", "Shocked", "Slowed", ... are checked with `hasStatus(target, 'burn')`.
A Break debuff counts, and so does any debuff whose `flags` include the name (`'burn'`,
`'bleed'`, `'shock'`, `'windShear'`, `'freeze'`, `'entanglement'`, `'imprisonment'`, `'slow'`).
Any debuff that lowers SPD also counts as Slow. A debuff flagged `'taunt'` on an enemy makes
it attack only the ally who applied it (the buff's source). Flag a character's own DoTs this way when
characters are added, so these light cones and relics see them. Shields are buffs flagged
`'shield'` with the amount in `data.shield`; enemy hits drain them before HP (they do not add up, see 8a).

- **Light cone**: `baseStats`, `passive.params` as `[S1, S2, S3, S4, S5]`,
  `passive.stats(lc)` for always-on stats (applied only on matching Path),
  `passive.setup(ctx)` for conditional effects (`ctx.lc('dmg')` reads the
  current superimposition).
- **Relic set / planar**: `bonuses[2]` and `bonuses[4]`, each with static
  `modifiers` and/or a `setup` script.
- **Enemy**: level, HP, ATK, SPD, Toughness, weaknesses, RES (missing = 20% in code; the app sends 10%,
  weakness = 0%). DEF defaults to 200 + 10 x level. `trainingDummy` attacks the team at random
  (HP stops at 1, so damage per AV stays comparable); `fodderMob` dies fast, for kill triggers.
  `bossDummy` is the same dummy with 40% Effect RES and 200 Toughness, to test debuffs and Breaks.
  `rank` (`normal` = fodder, `elite`, `boss`) drives Blast targeting, Wind Shear stacks and the
  "Biggest enemy" focus. Anything added to `ENEMIES` shows up in the UI's enemy-line dropdowns.

## 8. Engine behaviour kits can rely on

- `afterAttack.tags` is the union of the ability's tags and every hit's tags.
- Toughness comes only from each hit's `toughness`. Exception: an ability with
  no `run` uses the engine's default "hit with `params.dmg`" path, which reads
  `AbilityDef.toughness`.
- SP from `ability.sp` applies only on the unit's own turns; `ability.energy`
  (default Basic 20 / Skill 30 / Ult 5) on own turns and Ultimates. Queued
  follow-ups get neither.
- Custom ult resources: the engine checks `canUse` and pays `cost` before `run`.
- A buff applied during the holder's own turn skips that turn's countdown
  (confirmed by lee), so "3 turns" really means 3 later turns.
- Extra turns never count down any buff, so `skipExtraTurns` on a `BuffDef` no longer
  changes anything (kept for older kit files).
- Technique effects go inside `if (ctx.techniqueUsed)`; the build's `technique`
  flag (default true) controls it, and the UI has a checkbox per slot.
- Break debuffs are normal buffs with ids `break.bleed`, `break.burn`,
  `break.shock`, `break.windShear`, `break.freeze`, `break.entanglement`,
  `break.imprisonment`; the four DoTs also carry flags `['dot', 'breakDot']`.
- Super Break: in `afterHit`, if `target.broken && !result.causedBreak`, deal
  `{ tags: ['superBreak'], toughness: result.toughnessDealt, multiplier }`.
  A `'break'`-tagged request deals `multiplier` x one full Break DMG.

## 8a. Shields, taunt, Counters and "when attacked"

Enemies hit allies (HP never drops below 1), so defensive kit text now does something:

- **Shield**: a buff flagged `'shield'` with the amount in `data.shield`. Shields do not add up: every
  Shield loses the full hit, only the biggest one reduces it, and each is removed at 0 (March 7th's Skill).
- **Taunt / aggro**: enemies pick a target with weight Path aggro x (1 + `tauntPct`). March 7th's
  Skill puts a live `tauntPct` +5 (+500%) on the Shielded ally while their HP is 30% or more;
  `lowHpAggroCut` in `runtime.ts` gives -50% at 50% HP or lower (Dan Heng, Sushang A2).
- **"After being attacked"**: listen to the `attacked` event `{ attacker, target, damage, hpLost }`
  (Natasha E1/E4, Arlan A6). It fires after the hit, so a Shield the hit broke is already gone:
  March 7th reads "Shielded" when the enemy's turn starts instead.
- **Counter**: a Follow-Up ATK. Queue it from `attacked` with `api.queueFollowUp`, tags
  `['followUp', 'counter']`; it plays right after the enemy's attack ends.
- **Heals**: `api.heal` adds the healer's Outgoing Healing itself. Only pass extra bonuses that
  depend on the target (Natasha's Talent) by scaling the amount.

## 8b. Hit splits and Techniques that start the fight

- **Multi-hit attacks**: the wiki's ability pages list a "Hit Split". Write it with `multiHit`:
  `multiHit(a, a.target, a.param('basic', 'dmg'), [0.3, 0.7], { toughness: 10 })` deals 30% then 70% of the multiplier
  (and of the 10 Toughness). For a Blast where the main and adjacent targets have different hit counts, use `splitHits`
  with one entry per target; a 0 in the split means "not hit by this one":

  ```ts
  splitHits([
    { target: a.target, multiplier: a.param('skill', 'dmg'), toughness: 20, split: [0.2, 0.3, 0.5] },
    ...adj.map((target) => ({ target, multiplier: a.param('skill', 'adj'), toughness: 10, split: [0, 0, 1] })),
  ], a.hit);
  ```

  Every hit rolls its own CRIT and adds an Entanglement stack. Put things that happen once per attack (debuffs, Energy,
  Additional DMG) outside the split.
- **Attack Techniques**: a Technique that can start a fight gets `attackTechnique: true` on the kit. Pass
  `toughness: openingToughness(ctx)` to its damage, or call `openingHit(ctx)` when it deals no damage to everyone. Both
  give 20 Toughness for the one character who starts the fight and 0 for everyone else.
- **A stat without converted buffs** (Robin's Concerto ATK...): `totalWithoutConversions(api, unit, 'atk')`.
- **A random pick or tie**: `pickRandom(ctx, list)` uses the battle's seeded RNG.

## 9. Rules of thumb

- Never import from `src/engine` in a kit. Use only `ctx.api`.
- Keep per-unit state in `ctx.self.data` (counters, flags), never in module variables,
  so two copies of the same character in two simulations don't share state.
- If the in-game text is ambiguous, pick one reading, write it in
  `meta.guesses`, and if it matters, expose a constant (see
  `SEELE_AUTO_SKILL_FROM_SELF`). Once it is confirmed, move the line to `meta.notes` as "Confirmed by ... <date>: ...".
  Light cones and relics: guesses are the 3rd argument of `lcMeta` / `relicMeta`, notes the 4th.

## 10. Getting numbers from nanoka.cc

The site <https://hsr.nanoka.cc> is only the page shell. Its data is plain JSON on
`static.nanoka.cc` (both hosts must be allowed in the environment's network settings):

1. `https://static.nanoka.cc/manifest.json` → `hsr.live` is the live version (e.g. `4.7`),
   `hsr.latest` the newest beta build (e.g. `4.7.55`), `hsr.new` the ids added in it.
2. `https://static.nanoka.cc/hsr/<version>/character.json` (also `lightcone.json`,
   `relicset.json`, `monster.json`) → id → name, Path, element. Seele is `1102`.
3. `https://static.nanoka.cc/hsr/<version>/en/character/<id>.json` → the full kit:
   - `skills.<id>.level.<1..15>.param_list`: the `#1`, `#2`, ... numbers in `desc`,
     per level. Compare the Lv10 value and one level above 10 with the curve helper you
     used; if they disagree, write the column into `Scaling.table`.
   - `skills.<id>.show_stance_list[0]`: Toughness in the old units, divide by 3.
   - `ranks` (eidolons), `skill_trees` (traces; minor traces in `status_add_list`).
   - `stats["6"]`: Lv80 base = `*_base + *_add x 79`. Keep the decimals.
   - `enhanced["1"]`: the reworked ("enhanced") version of a kit, same layout.
4. Light cones: `.../en/lightcone/<id>.json` → `refinements.level.<1..5>.param_list` and
   `stats[-1]` (`base_attack + base_attack_add x 79`, ...).

Use the live version for `status: 'live'` kits and the newest beta build for beta kits.
