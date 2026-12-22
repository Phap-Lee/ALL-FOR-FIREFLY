import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, normalizeSettings, runFight, type FightSettings } from "../adapter";
import { emptySlot, type SlotConfig } from "../gear";
import { addPreset, applyPreset, emptyStore, slotMatchesPreset, switchCharacter } from "../presets";
import { realCatalog } from "../realData";
import { activeBuffTarget, activeUltOrder, automaticUltOrder, buffTargetSlots, cleanUltOrder, moveUlt, ultOrderFor, type Lineup } from "../teamPlan";

const catalog = realCatalog();
const lineup = (...ids: (string | null)[]): Lineup => ids.map((id) => catalog.characters.find((c) => c.id === id));
const slot = (characterId: string | null, more: Partial<SlotConfig> = {}): SlotConfig => ({ ...emptySlot(), characterId, ...more });
const HUGE = [{ enemyId: "training-dummy", respawn: false, hp: 1e12 }];
const settings = (more: Partial<FightSettings> = {}): FightSettings => ({ ...DEFAULT_SETTINGS, enemies: HUGE, ...more });

describe("buff target", () => {
  const team = lineup("bronya", null, "blade", "luocha");

  it("offers every other slot with a character in it", () => {
    expect(buffTargetSlots(team, 0)).toEqual([2, 3]);
    expect(buffTargetSlots(team, 3)).toEqual([0, 2]);
  });

  it("falls back to automatic when the picked slot is empty", () => {
    expect(activeBuffTarget(team, 0, 2)).toBe(2);
    expect(activeBuffTarget(team, 0, 1)).toBeUndefined();
    expect(activeBuffTarget(team, 0, undefined)).toBeUndefined();
  });

  it("reaches the engine as the right teammate, also with an empty slot in between", () => {
    const skillTargets = (buffTarget?: number) =>
      new Set(
        runFight([slot("bronya", { buffTarget }), slot(null), slot("blade"), slot("luocha")], settings())
          .result.events.filter((e) => e.actorId === "bronya" && e.slot === "skill").map((e) => e.targetIds[0]),
      );
    expect(skillTargets()).toEqual(new Set(["luocha"])); // highest ATK
    expect(skillTargets(2)).toEqual(new Set(["blade"]));
    expect(skillTargets(1)).toEqual(new Set(["luocha"])); // empty slot = automatic
  });

  it("belongs to the team, not to a build preset", () => {
    const bronya = slot("bronya", { buffTarget: 2 });
    const { preset } = addPreset(emptyStore(), bronya, "speed");
    expect(preset.build).not.toHaveProperty("buffTarget");
    expect(applyPreset(slot("bronya", { buffTarget: 3 }), preset).buffTarget).toBe(3);
    expect(slotMatchesPreset({ ...bronya, buffTarget: 1 }, preset)).toBe(true);
  });

  it("stays when you switch the support, so you can compare two of them", () => {
    expect(switchCharacter(slot("bronya", { buffTarget: 2 }), "sunday", emptyStore()).buffTarget).toBe(2);
  });
});

describe("Ultimate order", () => {
  const team = lineup("tingyun", "seele", null, "huohuo");

  it("automatic: slot order, Energy givers last", () => {
    expect(automaticUltOrder(team)).toEqual([1, 0, 3]);
    expect(ultOrderFor(team, undefined)).toEqual([1, 0, 3]);
  });

  it("custom: empty slots are skipped, new characters go to the end", () => {
    expect(ultOrderFor(team, [3, 2, 1, 0])).toEqual([3, 1, 0]);
    expect(ultOrderFor(team, [3, 0])).toEqual([3, 0, 1]);
  });

  it("plain slot order counts as no order, so the Energy rule applies (lee 2026-12-22)", () => {
    expect(activeUltOrder([0, 1, 3], [0, 1, 3])).toBeUndefined();
    expect(activeUltOrder([0, 1, 3], [0, 1, 2, 3])).toBeUndefined(); // slot 3 is empty
    expect(activeUltOrder([0, 1, 3], [1, 0, 3])).toEqual([1, 0, 3]);
    expect(ultOrderFor(team, [0, 1, 3])).toEqual([1, 0, 3]);
    const ults = (ultOrder?: number[]) =>
      runFight([slot("huohuo"), slot("tribbie"), slot("the-herta"), slot("anaxa")], settings({ cycles: 20, ultOrder }))
        .result.events.filter((e) => e.slot === "ult").map((e) => e.actorId).join(" ");
    expect(ults([0, 1, 2, 3])).toBe(ults());
    expect(ults([0, 2, 1, 3])).not.toBe(ults());
  });

  it("moves one place at a time and stops at the ends", () => {
    expect(moveUlt([1, 0, 3], 2, -1)).toEqual([1, 3, 0]);
    expect(moveUlt([1, 0, 3], 0, 1)).toEqual([0, 1, 3]);
    expect(moveUlt([1, 0, 3], 0, -1)).toEqual([1, 0, 3]);
    expect(moveUlt([1, 0, 3], 2, 1)).toEqual([1, 0, 3]);
  });

  it("is saved with the settings; bad data means automatic", () => {
    expect(normalizeSettings({ ...DEFAULT_SETTINGS, ultOrder: [2, 0, 1] }).ultOrder).toEqual([2, 0, 1]);
    expect(normalizeSettings(DEFAULT_SETTINGS).ultOrder).toBeUndefined(); // saves from before this field
    for (const bad of [[], [1, 1], [-1, 0], ["a"], "0,1", null]) expect(cleanUltOrder(bad)).toBeUndefined();
  });

  it("reaches the engine as the right characters, also with an empty slot in between", () => {
    const ults = (slots: SlotConfig[], ultOrder?: number[]) =>
      runFight(slots, settings({ cycles: 20, ultOrder })).result.events.filter((e) => e.slot === "ult").map((e) => e.actorId).join(" ");
    const [huohuo, tribbie, herta] = [slot("huohuo"), slot("tribbie"), slot("the-herta")];
    const herta1st = ults([huohuo, tribbie, herta, slot(null)], [2, 0, 1]);
    expect(ults([huohuo, slot(null), tribbie, herta], [3, 0, 2])).toBe(herta1st);
    expect(herta1st).not.toBe(ults([huohuo, tribbie, herta, slot(null)])); // the order changes the fight
  });
});
