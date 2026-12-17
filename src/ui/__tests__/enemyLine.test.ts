import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, normalizeSettings, runFight, toEnemyInputs, type FightSettings } from "../adapter";
import { emptySlot } from "../gear";
import { summarize } from "../metrics";

describe("enemy line settings", () => {
  it("turns an old save (enemyId + enemyCount) into one slot per enemy", () => {
    const s = normalizeSettings({ cycles: 3, enemyId: "fodder-mob", enemyCount: 3, critMode: "rolled" });
    expect(s).toEqual({
      cycles: 3,
      critMode: "rolled",
      targeting: "lowestHpPct",
      enemies: [
        { enemyId: "fodder-mob", respawn: false, hp: undefined },
        { enemyId: "fodder-mob", respawn: false, hp: undefined },
        { enemyId: "fodder-mob", respawn: false, hp: undefined },
      ],
    });
  });

  it("falls back to the default line when nothing was saved", () => {
    expect(normalizeSettings(undefined).enemies).toEqual(DEFAULT_SETTINGS.enemies);
  });

  it("builds one engine enemy per slot, with HP override and respawn", () => {
    const inputs = toEnemyInputs([
      { enemyId: "training-dummy", respawn: false },
      { enemyId: "fodder-mob", respawn: true, hp: 5000 },
    ]);
    expect(inputs.map((e) => [e.id, e.def.rank, e.def.baseStats.hp, e.respawn])).toEqual([
      ["training-dummy-1", "elite", 1_000_000, false],
      ["fodder-mob-2", "normal", 5000, true],
    ]);
  });
});

describe("Seele vs respawning fodder (real kits)", () => {
  const team = [{ ...emptySlot(), characterId: "seele", lightConeId: "in-the-night" }, emptySlot(), emptySlot(), emptySlot()];
  const settings = (respawn: boolean): FightSettings => ({
    ...DEFAULT_SETTINGS,
    targeting: "lowestHp",
    enemies: [
      { enemyId: "fodder-mob", respawn, hp: 5000 },
      { enemyId: "training-dummy", respawn: false },
      { enemyId: "fodder-mob", respawn, hp: 5000 },
    ],
  });

  it("Resurgence triggers again and again when the fodder keeps respawning", () => {
    const run = runFight(team, settings(true));
    const s = summarize(run.result);
    const extraTurns = run.result.events.filter((e) => e.actorId === "seele" && e.extraTurn);
    expect(s.allies[0]!.kills).toBeGreaterThan(4);
    expect(extraTurns.length).toBeGreaterThan(2);
    // Both fodder positions keep coming back; the elite never died.
    expect(s.enemies.map((e) => e.appeared - e.defeated)).toEqual([1, 1, 1]);
    expect(s.enemies[1]!.defeated).toBe(0);
  });

  it("without respawn, Resurgence can only trigger for the two starting mobs", () => {
    const run = runFight(team, settings(false));
    const s = summarize(run.result);
    expect(s.kills).toBe(2);
    const withRespawn = summarize(runFight(team, settings(true)).result);
    expect(withRespawn.allies[0]!.actions).toBeGreaterThan(s.allies[0]!.actions);
  });
});
