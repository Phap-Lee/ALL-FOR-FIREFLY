import { describe, expect, it } from "vitest";
import { emptySlot, type SlotConfig } from "../gear";
import { addPreset, emptyStore, switchCharacter } from "../presets";
import { realCatalog } from "../realData";
import { CHARACTERS } from "../../kits";

const withAsta: SlotConfig = { ...emptySlot(), characterId: "asta", eidolon: 6, lightConeId: "meshing-cogs", superimposition: 5 };

describe("signature light cone on pick", () => {
  it("a 5★ with no preset gets its signature at S1 and E0", () => {
    const next = switchCharacter(withAsta, "seele", emptyStore(), { rarity: 5, signatureLightCone: "in-the-night" });
    expect(next).toMatchObject({ characterId: "seele", eidolon: 0, lightConeId: "in-the-night", superimposition: 1 });
  });

  it("a 5★ whose signature is not in the sim keeps the slot's light cone", () => {
    const next = switchCharacter(withAsta, "seele", emptyStore(), { rarity: 5 });
    expect(next).toMatchObject({ eidolon: 0, lightConeId: "meshing-cogs", superimposition: 5 });
  });

  it("a saved default preset wins over the signature", () => {
    const gear: SlotConfig = { ...emptySlot(), characterId: "seele", lightConeId: "cruising-in-the-stellar-sea", superimposition: 5 };
    const { store } = addPreset(emptyStore(), gear, "F2P Seele");
    const next = switchCharacter(withAsta, "seele", store, { rarity: 5, signatureLightCone: "in-the-night" });
    expect(next).toMatchObject({ lightConeId: "cruising-in-the-stellar-sea", superimposition: 5 });
  });

  it("the catalog passes on every 5★ signature that exists, and picking uses it", () => {
    const catalog = realCatalog();
    for (const c of catalog.characters.filter((c) => c.rarity === 5)) {
      const sig = CHARACTERS[c.id]!.signatureLightCone;
      const inSim = !!sig && catalog.lightCones.some((l) => l.id === sig);
      expect(c.signatureLightCone).toBe(inSim ? sig : undefined);
    }
    const jy = catalog.characters.find((c) => c.id === "jingyuan")!;
    expect(switchCharacter(withAsta, "jingyuan", emptyStore(), jy)).toMatchObject({ lightConeId: "before-dawn", superimposition: 1 });
  });
});
