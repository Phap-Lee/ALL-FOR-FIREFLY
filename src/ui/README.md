# Damage per Action Value team view (src/ui)

Pick four characters, set their gear, choose how many cycles to fight, and see
damage per Action Value (DPAV) per character and for the team.

## Run it

```bash
npm install
npm run dev      # opens http://localhost:5173
npm test         # unit tests for the DPAV math and the turn loop
```

## How the pieces fit

```
 App.tsx  (owns state: 4 slots + fight settings, saved in localStorage)
   │
   ├─ components/TeamSlot.tsx          one slot: character, light cone, relics, stats
   │     └─ PresetBar.tsx              save / load build presets (rules in presets.ts)
   ├─ components/UltOrderPanel.tsx     who uses their Ultimate first (rules in teamPlan.ts)
   ├─ components/FightSettingsPanel    cycles, enemy line (type, HP, respawn, Weaknesses, RES), crit mode
   │
   ├─ adapter.ts   ── runFight() ──►  engine simulate()  ──►  SimResult (event list)
   ├─ realData.ts  kit registries → dropdowns, CharacterBuild, stats, data notes
   ├─ metrics.ts   ── summarize() ──►  FightSummary (DPAV, per cycle, per action...)
   │
   └─ components/Results.tsx
        ├─ DamageCharts.tsx           the four damage charts, split by character or by damage type
        │    ├─ charts/BarChart.tsx        DPAV by character (stacked in the damage type view)
        │    ├─ charts/PieChart.tsx        share of team damage, or damage types
        │    ├─ charts/LineChart.tsx       cumulative damage by AV, cycle lines
        │    └─ charts/StackedColumns.tsx  damage per cycle
        └─ tables                     breakdown + action timeline
                                      (actionType.ts adds "(Skill)", "(Follow-up)"...)
```

Data only flows one way: inputs → simulate → summarize → render. Every time
an input changes, React re-runs the fight (`useMemo` in App.tsx). A fight takes
well under a millisecond, so there is no "Run" button.

**contract.ts** is the only shape the UI depends on: a list of events, each
with an AV timestamp, who acted, what kind of action, and how much damage.
Anything the engine adds later (crit rolls, toughness, buffs) can be shown
without changing how the existing charts work.

## The math

**Action Value.** Each unit needs `10000 / SPD` AV to reach its turn. The
unit with the lowest remaining AV acts next. A 134 SPD unit acts at AV 74.6
and 149.3, which is two turns in the first cycle. (The engine does this in
`src/engine/timeline.ts`.)

**Cycles (Memory of Chaos).** Cycle 0 lasts 150 AV, each later cycle 100 AV.
So 5 cycles = 550 AV. An event exactly on a boundary counts in the earlier
cycle. (`metrics.ts`: `avForCycles`, `cycleOf`.)

**DPAV.** Total damage ÷ the AV the fight lasted (not the AV of the last hit),
so idle time at the end of a fight counts against a team.

**Stats** (`gear.ts`). Same formula the game uses:
`ATK = (character base + light cone base) × (1 + ATK%) + flat ATK`.
Characters start with 5% CRIT Rate and 50% CRIT DMG. Relic main stats are the
+15 five-star values. The panel shows out-of-combat stats: HP, ATK, DEF, SPD, CR,
CD, Break Effect, ER, Effect Hit Rate, Effect RES and the DMG bonus for the
character's own element (plus Elation on that Path).
Always-on set and light cone bonuses are counted. Bonuses with a condition (such
as Belobog's extra DEF at 50% Effect Hit Rate) and buffs only apply in the fight.
The "Stat Traces" line below them shows how much of that comes from the character's
stat Traces (`traces.minor` in the kit file, all unlocked).
The elemental DMG line also counts bonuses to all DMG from the light cone and sets, as
far as the character's own build decides them: always-on ones, and ones that read the
wearer's stats or Max Energy (Glamoth). Ones that need an enemy, a teammate, HP, a Shield
or a type of attack only apply in the fight. (`allDmg()` and `SETUP_ALL_DMG` in `realData.ts`.)

## Enemy line (Fight panel)

`FightSettings.enemies` is the enemy line from left to right (1 to 5 slots). Each
`EnemySlotConfig` has `enemyId` (any id in `src/kits/enemies`), `respawn`, and an
optional `hp` override. `toEnemyInputs()` in `adapter.ts` turns them into engine
`EnemyInput`s (id `<enemy>-<slot>`, e.g. `fodder-mob-3`). Old saves with
`enemyId` + `enemyCount` are converted by `normalizeSettings()`.

### Weaknesses and elemental RES (per enemy slot)

Under each enemy is a row of the 7 elements. Click an icon to make that enemy weak
to it (lit up = weak); the box under it is its RES in %. The rules live in
`enemyRes.ts`, so they can be tested without the page:

1. **Where it is stored.** `EnemySlotConfig` has two optional fields:
   `weaknesses` (list of element ids) and `res` (element id → fraction, only for
   boxes you typed in). Left out = use the enemy definition. They are saved in
   localStorage with the rest of the settings; `cleanOverrides()` drops bad data.
2. **The defaults.** `slotRes()` fills every element: a typed number wins,
   otherwise 0% (`WEAK_RES`) if weak, otherwise 10% (`DEFAULT_RES`, lee's number).
   Ticking or unticking a Weakness clears that element's typed number, so it
   snaps to the new default. Switching the enemy type or pressing Reset clears both.
3. **Into the engine.** `toEnemyInputs()` gives each slot its own copy of the
   enemy definition with `weaknesses` and the full 7-element `res` table, so the
   engine's 20% fallback is never used. Respawns reuse the same copy.
4. **Silver Wolf.** The engine sets `nativeWeaknesses` from these `weaknesses`.
   Her implant adds a Weakness on top, so that element can reduce Toughness, but
   it keeps the RES from this table (0% only applies to native Weaknesses).

To change the 10% default, edit `DEFAULT_RES` in `enemyRes.ts`. Tests:
`__tests__/enemyRes.test.ts` (rules + real damage through the engine).

`FightSettings.targeting` is the "Single-target focus" dropdown, passed straight
to the engine (see docs/ENGINE.md 5b). Use "Least HP left" to farm fodder kills.

Results: `summarize()` fills `kills` per character (a column that only shows when
something died) and `enemies` per line position ("Enemies" panel: how many copies
appeared, how many died, and who killed them).

## Searchable pickers (characters, light cones, relic and planar sets)

These are not plain `<select>`s any more. `components/Picker.tsx` is a dropdown
with a search box: click it, type, and the list shrinks. ArrowUp/ArrowDown move,
Enter picks, Escape or a click outside closes.

- **Search rules** live in `search.ts` (no React, so they are unit tested in
  `__tests__/search.test.ts`). Case, accents and punctuation are ignored, and
  every typed word must appear in the name, in any order: `lunae dan` finds
  "Dan Heng • Imbibitor Lunae", `march 7` finds "March 7th".
- **Character chips** (`components/CharacterPicker.tsx`): Rarity, Path and
  Element. Chips in one row are OR (Fire + Ice = either), rows are AND
  (Fire + The Hunt = both). The chips are built from the characters in the
  catalog, so a new Path or Element shows up on its own; its place in the row
  comes from `PATH_ORDER` / `ELEMENT_ORDER` in `search.ts` (unknown values go last).
  Each slot remembers its own chips until the page reloads.
- **Light cones** keep the old grouping: same Path first ("passive on"), then
  the rest, each part 5★ first. The group heading is the option's `group` field.

**Pictures and colours.** Each option can carry a `thumb` (picture on a rarity
card) and a rich `detail` (stars, Element and Path icons), built from the
pieces in `components/Badges.tsx`:

- Pictures load from nanoka.cc's image server (`images.ts`), the same files as
  in-game. The picture id is the game id already in each kit's nanoka link in
  `meta.sources`. Relic sets also need a line in `SET_ICON` (set id → picture id).
  A test fails if any character, light cone or set has no picture, and offline
  the picture falls back to the first letter of the name.
- Element and rarity colours are in `theme.ts`. Change a colour there and every
  chip, star and Element name follows.

To make any other dropdown searchable, build a `PickerOption[]` (`id`, `label`,
optional `detail`, `badge`, `group`) and render
`<Picker value={...} options={...} onChange={...} emptyLabel="(none)" ariaLabel="..." />`.
Do not wrap it in a `<label>`: a label re-clicks the button inside it when you
pick an option, which reopens the list. Use `<div className="field">` instead.

## Substats are roll counts

You don't type substat totals. You say how many times each substat rolled across
the six relics, and the slot shows what that adds up to (`+29.2%` under 10 CRIT
Rate rolls).

- **One roll** is the first value a substat gets on a relic, or one upgrade of
  it. A 5★ roll is Low (80% of High), Mid (90%) or High (100%). Every roll counts
  as **Mid (Avg)** for now: `ROLL_QUALITY` in `gear.ts`. The sizes are in
  `SUBSTAT_ROLL` (fandom wiki "Relic/Stats", 5★ tab), e.g. CRIT Rate 2.916%,
  CRIT DMG 5.832%, SPD 2.3, ATK%/HP%/EHR/Effect RES 3.888%.
- **Limits.** A +15 5★ relic starts with 4 substats (1 roll each) and gets 5
  upgrades, so one substat has at most 6 rolls on one relic, and one relic has at
  most 9 rolls (54 across six). A relic never has its main stat as a substat, so
  with a CRIT Rate body, CRIT Rate fits on only 5 relics: 30 rolls max
  (`maxRollsFor()`). Flat HP never rolls on the head and flat ATK never on the
  hands. The box shows "23 / 54 rolls used" and turns red above 54.
- **Old saves** stored totals (CRIT Rate 0.15). `upgradeSlot()` turns them into
  the nearest whole number of Avg rolls (0.15 / 0.02916 → 5) when the page loads
  a team or a preset file.
- To try High or Low rolls everywhere, change `ROLL_QUALITY`. Mixing qualities per
  roll would need `substatRolls` to store counts per quality; `substatValue()`
  already takes the quality as its last argument.

## Buff target and Ultimate order

Two choices that are about the team, not about one character. Their rules are in `teamPlan.ts` (no React,
tested in `__tests__/teamPlan.test.ts`).

**Buff target** is a dropdown in the slot of every support that buffs one teammate: Bronya, Tingyun, Sunday,
Sparkle, Hanya, Jade, March 7th (The Hunt), Fugue, Trailblazer (Remembrance) and Trailblazer (Elation). "Automatic" is
the kit's own pick (highest ATK for most).

**Himeko • Nova** has the same dropdown under the name "Assist Skill user": the teammate you pick uses her Assist Skill first. From E2 on a
second dropdown appears, so two teammates can share it (`SlotConfig.secondTarget`, `allowsSecondTarget()` and `activeTargets()` in
`teamPlan.ts`), 1 use each until she recovers them. Anybody else only takes a use that is left when she is the next character to
have a turn, and only if it does not cost them their own turn (`pickedWants()` in `himekonova.ts`). "Automatic" in the first one
clears both. At E0 and E1 the second pick is ignored, but kept for when you go back to E2.

1. The dropdown saves a **slot number** in `SlotConfig.buffTarget`. So you can swap the damage dealer in slot 2 to
   compare two of them and Bronya keeps buffing slot 2. An empty slot means automatic. Presets do not store it.
2. `runFight()` in `adapter.ts` turns the slot number into a position in the engine's team (`TeamMemberInput.buffTarget`).
3. The engine writes that ally's id to `self.data.skillTargetId`, and the kit's policy reads it.
- **Give another support the dropdown**: see "Letting the player pick who gets buffed" in `docs/kit-format.md`.

**Ultimate order** is the box under the four slots. On "Automatic" the first Ultimate to fill up goes first, slot
order decides ties, and an Ultimate that gives Energy lets whoever gets it go first: Tingyun and Sunday wait for their
buff target, Huohuo for everyone. Without a picked buff target the kit chooses during the fight, so the list shows
Tingyun behind everyone she could choose. Press an arrow and the list becomes a custom order (`FightSettings.ultOrder`, slot numbers), which is strict: whenever two Ultimates are
ready, the higher one goes first. "Back to automatic" removes it. Plain slot order counts as automatic
(`activeUltOrder()`), so the Energy rule applies then too.

- Those three also buff the team, so putting them first can deal more damage. Save a baseline, move one up, compare.
- **Change the automatic rule**: `waitsForUltOf()` in `src/engine/battle.ts` (who an Energy giver waits for), and
  `automaticUltOrder()` in `teamPlan.ts` so the list on screen matches.

## Build presets (save a character's gear)

Each slot has a **Build preset** row under the character's picture.

- **Save as new** stores everything in the slot except the character: Eidolon,
  Technique and EX Eidolon toggles, light cone + Superimposition, the 4-piece
  relic set, the planar set, the four main stats and the substat roll counts.
- A character's **first** preset becomes its **default**. Whenever you pick that
  character in any slot (switching or filling an empty slot), the default loads
  straight away. A character with no preset keeps whatever gear the slot had.
- Pick another preset in the dropdown to load it. **Make default** changes which
  one loads on pick.
- Edit any gear after loading and a **Changed** tag appears. **Save** overwrites
  the loaded preset; **Save as new** keeps the old one and adds a copy.
- Presets live in this browser's localStorage (key `hsr-sim.presets.v1`),
  separate from the team. **Export** / **Import** in the "Build presets" box
  save them to a `.json` file and load them back (import adds to what you have;
  a preset that is already here is replaced by the file's copy).

How it is built:

- `presets.ts` holds every rule as plain functions with no React
  (`addPreset`, `switchCharacter`, `slotMatchesPreset`, `deletePreset`...), so they
  are unit tested in `__tests__/presets.test.ts`.
- `SlotConfig.presetId` (in `gear.ts`) remembers which preset a slot was loaded
  from, so the dropdown and the Changed tag know what to compare against.
- `components/PresetBar.tsx` is the row in each slot; `components/PresetFilePanel.tsx`
  is the Export/Import box. `App.tsx` owns the store and saves it on every change.
- **Add a new gear field to presets** (say, trace levels): add it to `SlotConfig`
  in `gear.ts`, copy it in `buildFromSlot()` and compare it in `sameBuild()` in
  `presets.ts`. The TypeScript check fails until `buildFromSlot()` has it.

## Starting Eidolon and Superimposition

Picking a 4★ character puts the slot at **E6**; picking a 3★ or 4★ light cone
puts it at **S5**. 5★ picks start at E0 / S1, so a leftover E6 or S5 from a
4★ in the same slot doesn't carry over. You can still change both by hand.

- The numbers live in `rarityDefaults.ts` (`defaultEidolon`, `defaultSuperimposition`).
  Change them there; `__tests__/rarityDefaults.test.ts` checks them.
- `switchCharacter()` and `switchLightCone()` in `presets.ts` apply them.
  A character's **default preset wins**: if you saved one, its Eidolon loads instead.

## Signature light cones

Picking a 5★ character with no saved preset also equips their **signature light
cone at S1** (Seele gets In the Night, Jing Yuan gets Before Dawn...). If the
signature isn't in the sim yet, the slot keeps whatever cone it had.

1. Each 5★ kit names its cone: `signatureLightCone: 'in-the-night'` in
   `src/kits/characters/<name>.ts`, right under `rarity: 5`. The value is the
   light cone's `id` from `src/kits/lightcones/<path>.ts`.
2. `realCatalog()` in `realData.ts` copies it onto the catalog character, but only
   when `LIGHT_CONES` has that id. That is the "not in the sim yet" check.
3. `switchCharacter()` in `presets.ts` equips it through `switchLightCone()`, so the
   S1 comes from `defaultSuperimposition(5)` in `rarityDefaults.ts`.
- **New 5★ character**: add the `signatureLightCone` line to the kit, even if the
  cone comes later. `src/kits/__tests__/signatures.test.ts` fails if a 5★ has none,
  and checks the cone's Path and rarity once it exists.
- **Don't want it for one character**: save a preset for them. A preset always wins.

## Damage types

"Split damage by: Damage type" above the charts shows what kind of damage it was (Skill, Ultimate, Break, Contra-Time,
Contra-Break, DoT...) instead of who dealt it, for the whole team or one character. How it works, step by step:

1. **The engine sorts every hit.** `recordHit()` in `src/engine/battle.ts` asks `damageTypeOf()` (`src/core/damageType.ts`) for
   the type and adds the damage to `SimEvent.parts`: `{ type, label, slot, damage }`. One Skill can have three parts: Skill,
   Super Break and True DMG. The parts of an event add up to its `damage`.
2. **One type per hit**, so the shares add up to 100%. Damage with its own formula or rules comes first (Contra-Break, True DMG,
   Super Break, Break, Elation, DoT, Additional, Contra-Time, Technique), then the ability (Follow-up, Counter, Summon, Basic ATK,
   Skill, Ultimate, Memosprite). A Contra-Break Ultimate is therefore Contra-Break, and the list "Where each type comes from" names the ability.
3. **`damageTypes.ts` adds up** (`byDamageType()`): damage, share, cycles, the line and the abilities of each type. Give it one
   character's events and you get that character.
4. **`components/DamageCharts.tsx` draws it** with the same charts as the character view.

### Damage summary (the thick bars on top)

One bar per character, as long as their total damage, cut into what kind of damage it was. The idea is from
honkai.asagi-game.com. Hover over a bar for every number and its share of that character's damage.

- **What the pieces are:** `damagePieces()` in `damageTypes.ts` splits the damage types further by ability slot: Enhanced
  Skill next to Skill, "Contra-Break: Ultimate" next to "Contra-Break", Break DoT next to DoT. Which types are split:
  `SPLIT_BY_ABILITY` (every slot) and `OWN_SLOTS` (only the slots listed there).
- **Shades and order inside one colour:** `SLOT_SHADE`. 100 is the full colour of the type, a lower number is paler.
- **Bar thickness and pictures:** `rowH`, `barH` and `PICTURE` in `charts/BarChart.tsx` (used with `tall`).

### Tweaks

- **File a hit under another type:** change the order in `src/core/damageType.ts`. The fight itself does not change.
- **Rename or reorder types:** `TYPE_LABEL` in `damageTypes.ts`. **Colours:** `--type-...` in `styles.css` (light and dark).
- **Add a type:** add it to `DamageType` and `damageTypeOf()`, then give it a name in `TYPE_LABEL` (TypeScript complains until you
  do) and a colour in `styles.css`.

## Common tweaks

- **Add a filter row to the character picker** (say, "unreleased only"): add
  the field to `CharacterFilters` and the check to `filterCharacters()` in
  `search.ts`, then add a `<ChipRow>` in `CharacterPicker.tsx`.

- **New kind of enemy** (a Boss dummy, a fast mob...): copy `fodderMob` in
  `src/kits/enemies/index.ts`, change `id`, `name`, `rank` and stats, and add it to
  the list in `ENEMIES`. It appears in every enemy slot dropdown.
- **More than 5 enemies:** `MAX_ENEMIES` in `adapter.ts`.

- **Change a chart colour:** the `--series-1..4` variables in `styles.css`.
  Slot 1 is always the first colour, whatever character is in it.
- **Change the pie chart:** `charts/PieChart.tsx`. `RADIUS` is its size and
  `MIN_LABEL_SHARE` the thinnest slice that still gets a number on the pie (4%).
  What goes into it is the `parts` list in `DamageCharts.tsx`: swap `a.totalDamage` for
  another number of `UnitSummary` (say `a.kills`) and the pie shows that instead.
- **Add a stat to a slot's panel:** add a `<Stat>` in `TeamSlot.tsx`. The numbers
  come from `realStats()` in `realData.ts`; a stat it doesn't return yet also needs a
  field in `FinalStats` (`gear.ts`). The two columns are `.slot-hero .slot-stats` in
  `styles.css`.
- **Change the "Stat Traces" line:** names and order are `TRACE_LABEL` in
  `realData.ts`, the look is `.slot-traces` / `.trace` in `styles.css`. The numbers
  are each kit's `traces.minor`.
- **Add a new number per character:** add a field to `UnitSummary` in
  `metrics.ts`, fill it in the loop over events, then show it in `Results.tsx`.
- **Add a substat:** add the key to `SUBSTAT_KEYS` and its roll sizes to `SUBSTAT_ROLL` in `gear.ts`.
- **Rename an action type in the timeline** (say "Basic ATK" to "Basic"): edit
  the tables at the top of `actionType.ts`. The type comes from, in order, the
  event's `tags` (a queued follow-up is "Follow-up", a Technique opener is
  "Technique"), its ability `slot` (`basic`, `enhancedBasic`, `skill`, `ult`...),
  then its coarse `action`. The engine fills `slot`, `tags` and `extraTurn` in
  `newRecord()` in `src/engine/battle.ts`. If a kit label already ends in
  brackets, like `Feixiao Thunderhunt (from Skill)`, the type is merged in:
  `(Follow-up, from Skill)`.

- **Reword the turn rows in the timeline** ("Welt's turn starts"): `turnLabel()` in
  `actionType.ts`. Their look is `.turn-start` / `.turn-end` in `styles.css`. The engine
  sends them as `turnMarks`; `timelineRows()` in `metrics.ts` puts them between the actions.

## Where the numbers come from

- Characters, light cones, relic sets and enemies: the registries in
  `src/kits/index.ts`. Add a kit there and it appears in the dropdowns.
- The fight: `simulate()` from `src/engine`. `adapter.ts` turns each slot into
  the engine's `TeamMemberInput` (kit + `CharacterBuild` + light cone + sets).
- `realData.ts` maps the UI's gear fields to the engine's stat keys (for example
  the Elemental DMG% sphere becomes `quantumDmgBoost` for Seele) and works out
  the out-of-combat stats with the same `buildStaticSheet()` the engine uses.
- **Data notes** under the results lists each kit's status (live, beta, leak,
  custom), its game version and every guess its author flagged. A banner at the
  top warns when a fight uses beta or leaked data.
- Enemy level, SPD and toughness come from the enemy definition in
  `src/kits/enemies`. Edit that file to test a different target. Weaknesses
  start from that definition too, but each slot can change them and its RES
  (see "Weaknesses and elemental RES" above).
- **Crits:** "Average" uses expected crit damage, so a run gives the same result
  every time. "Rolled" rolls each crit (fixed seed), so you see one possible fight.

If the engine throws (for example a bug in a new kit), the page shows the error
message instead of the charts.
