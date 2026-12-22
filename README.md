# ALL FOR FIREFLY

A local web app that simulates Honkai: Star Rail combat (Action Value and Speed, kits,
Toughness and Break, the full damage formula) to show **damage per Action Value** for a team,
and to test unreleased kits as if you owned them.

## Layout

```
src/
  core/    Shared contract and pure math, used by everything else.
           types.ts    the data/kit/BattleApi contract (kits <-> engine <-> UI)
           scaling.ts  ability level curves
           constants.ts, damage.ts  game constants and damage/break formulas
  engine/  The battle: AV timeline, turn loop, SP, energy, Toughness/Break,
           implements BattleApi and exposes simulate() for the UI.
  kits/    Characters, light cones, relics, enemies as data + small hook scripts.
  ui/      The damage-per-AV team view (Vite + React).
docs/      How each part works, written so you can extend it yourself.
```

Rule of thumb: `core` imports nothing from the other folders; `engine` imports only `core`;
`kits` import only `core`; `ui` may import everything.

## Commands

```
npm install        # once
npm test           # run all unit tests (Vitest)
npm run typecheck  # TypeScript check without building
npm run dev        # start the web app (once the UI lands)
```

## Conventions

- Percentages are fractions: `0.28` means 28%.
- Toughness uses the in-game display units since 2.3 (a Basic ATK is usually `10`).
  Older community sheets use 3x larger internal units.
- Anything not confirmed from a primary source is marked `GUESS` in a comment, and kits
  list guesses in `meta.guesses` (shown as "Guess: ..." in the app's Data notes). Once an answer is confirmed the line
  moves to `meta.notes`, so `meta.guesses` only ever holds what still needs checking.
