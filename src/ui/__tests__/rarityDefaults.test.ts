import { describe, expect, it } from "vitest";
import { emptySlot, MAIN_STAT_OPTIONS, type SlotConfig } from "../gear";
import { addPreset, emptyStore, switchCharacter, switchLightCone } from "../presets";
import { DEFAULT_SPHERE, defaultEidolon, defaultSuperimposition, STANDARD_FIVE_STARS } from "../rarityDefaults";
import { CHARACTERS } from "../../kits";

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

  it("standard-banner 5★ characters start at E6, limited 5★ stay at E0", () => {
    for (const id of ["himeko", "welt", "clara", "gepard", "bronya", "yanqing", "bailu"]) {
      expect(defaultEidolon(5, id)).toBe(6);
      expect(switchCharacter(emptySlot(), id, emptyStore(), { rarity: 5 }).eidolon).toBe(6);
    }
    expect(defaultEidolon(5, "seele")).toBe(0);
    const bronya = switchCharacter(emptySlot(), "bronya", emptyStore(), { rarity: 5 });
    expect(switchCharacter(bronya, "seele", emptyStore(), { rarity: 5 }).eidolon).toBe(0);
  });

  it("every standard-banner id is a real 5★ kit", () => {
    for (const id of STANDARD_FIVE_STARS) {
      const kit = CHARACTERS[id];
      expect(kit, id).toBeDefined();
      expect(kit?.rarity).toBe(5);
    }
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

describe("Planar Sphere of Elation characters (lee 2026-12-23)", () => {
  const pick = (slot: ReturnType<typeof emptySlot>, id: string) => switchCharacter(slot, id, emptyStore(), { rarity: 5 });

  it("Sparxie starts with ATK%, Yao Guang with HP%, both keep SPD Boots", () => {
    expect(pick(emptySlot(), "sparxie").mainStats).toMatchObject({ sphere: "atk_pct", feet: "spd" });
    expect(pick(emptySlot(), "yaoguang").mainStats).toMatchObject({ sphere: "hp_pct", feet: "spd" });
  });

  it("Pearl starts with DEF%, everything she does scales with DEF", () => {
    expect(pick(emptySlot(), "pearl").mainStats).toMatchObject({ sphere: "def_pct", feet: "spd" });
  });

  it("Aeon ★ Aha starts with HP%: no Sphere raises THEIR DMG", () => {
    expect(pick(emptySlot(), "aeonaha").mainStats).toMatchObject({ sphere: "hp_pct", feet: "spd" });
  });

  it("the next character gets the usual Sphere back, but a Sphere you chose stays", () => {
    const sparxie = pick(emptySlot(), "sparxie");
    expect(pick(sparxie, "seele").mainStats.sphere).toBe("dmg_bonus");
    expect(pick({ ...sparxie, mainStats: { ...sparxie.mainStats, sphere: "def_pct" } }, "seele").mainStats.sphere).toBe("def_pct");
  });

  it("only uses main stats a Sphere can have", () => {
    for (const stat of Object.values(DEFAULT_SPHERE)) expect(MAIN_STAT_OPTIONS.sphere).toContain(stat);
  });
});
