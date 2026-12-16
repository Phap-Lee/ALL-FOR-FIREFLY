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
   ├─ components/FightSettingsPanel    cycles, enemy count/level/SPD, weakness
   │
   ├─ adapter.ts   ── runFight() ──►  engine simulate()  ──►  SimResult (event list)
   │                                  (placeholder/engine.ts for now)
   ├─ metrics.ts   ── summarize() ──►  FightSummary (DPAV, per cycle, per action...)
   │
   └─ components/Results.tsx
        ├─ charts/BarChart.tsx        DPAV by character
        ├─ charts/LineChart.tsx       cumulative damage by AV, cycle lines
        ├─ charts/StackedColumns.tsx  damage per cycle
        └─ tables                     breakdown + action timeline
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
and 149.3, which is two turns in the first cycle. (See `placeholder/engine.ts`
and the test in `__tests__/metrics.test.ts`.)

**Cycles (Memory of Chaos).** Cycle 0 lasts 150 AV, each later cycle 100 AV.
So 5 cycles = 550 AV. An event exactly on a boundary counts in the earlier
cycle. (`metrics.ts`: `avForCycles`, `cycleOf`.)

**DPAV.** Total damage ÷ the AV the fight lasted (not the AV of the last hit),
so idle time at the end of a fight counts against a team.

**Stats** (`gear.ts`). Same formula the game uses:
`ATK = (character base + light cone base) × (1 + ATK%) + flat ATK`.
Characters start with 5% CRIT Rate and 50% CRIT DMG. Relic main stats are the
+15 five-star values. The panel shows out-of-combat stats; set effects and
light cone passives belong to the engine.

## Common tweaks

- **Change a chart colour:** the `--series-1..4` variables in `styles.css`.
  Slot 1 is always the first colour, whatever character is in it.
- **Add a stat to a slot's summary line:** add a `<Stat>` in `TeamSlot.tsx`.
- **Add a new number per character:** add a field to `UnitSummary` in
  `metrics.ts`, fill it in the loop over events, then show it in `Results.tsx`.
- **Add a substat input:** add the key to `SUBSTAT_KEYS` in `gear.ts`.

## What is placeholder right now

Until the engine and kit data are ready, `adapter.ts` uses `placeholder/`:
six invented test characters and a simple engine (expected-value crits, no
toughness or break, no set effects or passives, buffs approximated by AV
window, everyone starts at 50% energy). The banner at the top of the page says
so. To switch to the real engine, only `adapter.ts` changes; then delete
`placeholder/`.
