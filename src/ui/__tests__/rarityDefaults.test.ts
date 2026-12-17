import { describe, expect, it } from "vitest";
import { emptySlot, type SlotConfig } from "../gear";
import { addPreset, emptyStore, switchCharacter, switchLightCone } from "../presets";
import { defaultEidolon, defaultSuperimposition } from "../rarityDefaults";

describe("rarity defaults", () => {
  it("4★ characters start at E6, 5★ at E0", () => {
    expect(defaultEidolon(4)).toBe(6);
    expect(defaultEidolon(5)).toBe(0);
  });

  it("3★ and 4★ light cones start at S5, 5★ at S1", () => {
    expect(defaultSuperimposition(3)).toBe(5);
    expect(defaultSuperimposition(4)).toBe(5);
    expect(defaultSuperimposition(5)).toBe(1);
  });

  it("picking a 4★ character with no preset sets E6; a 5★ after it goes back to E0", () => {
    const four = switchCharacter(emptySlot(), "asta", emptyStore(), { rarity: 4 });
    expect(four.eidolon).toBe(6);
    const five = switchCharacter(four, "seele", emptyStore(), { rarity: 5 });
    expect(five.eidolon).toBe(0);
  });

  it("a saved default preset wins over the rarity default", () => {
    const gear: SlotConfig = { ...emptySlot(), characterId: "asta", eidolon: 2 };
    const { store } = addPreset(emptyStore(), gear, "E2 Asta");
    expect(switchCharacter(emptySlot(), "asta", store, { rarity: 4 }).eidolon).toBe(2);
  });

  it("picking a light cone sets its Superimposition by rarity; clearing it keeps the number", () => {
    const four = switchLightCone(emptySlot(), "dance-dance-dance", 4);
    expect(four.lightConeId).toBe("dance-dance-dance");
    expect(four.superimposition).toBe(5);
    expect(switchLightCone(four, "in-the-night", 5).superimposition).toBe(1);
    expect(switchLightCone(four, null, undefined)).toMatchObject({ lightConeId: null, superimposition: 5 });
  });
});
