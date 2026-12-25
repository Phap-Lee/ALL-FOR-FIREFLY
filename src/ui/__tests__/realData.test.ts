import { describe, expect, it } from "vitest";
import { emptySlot, type SlotConfig } from "../gear";
import { dataNotes, realCatalog, realStats, toBuild, traceBonuses } from "../realData";
import { BETA_KITS, CHARACTERS, LIGHT_CONES, PLANAR_SETS, RELIC_SETS } from "../../kits";

describe("real kit data in the UI", () => {
  it("lists every registered character", () => {
    expect(realCatalog().characters.length).toBe(Object.keys(CHARACTERS).length);
  });

  it("maps gear to a CharacterBuild with the character's element DMG", () => {
    const kit = Object.values(CHARACTERS)[0]!;
    const b = toBuild({ ...emptySlot(), characterId: kit.id }, kit);
    expect(b.relicStats[`${kit.element}DmgBoost`]).toBeCloseTo(0.3888);
    expect(b.relicStats.critRate).toBeCloseTo(0.324 + 0.15);
    expect(b.relicStats.atkFlat).toBeCloseTo(352.8);
  });

  it("out-of-combat stats include base crit and minor traces", () => {
    const kit = Object.values(CHARACTERS)[0]!;
    const s = realStats({ ...emptySlot(), characterId: kit.id })!;
    const traceCr = kit.traces.minor.critRate ?? 0;
    expect(s.critRate).toBeCloseTo(0.05 + 0.324 + 0.15 + traceCr);
    expect(s.spd).toBeGreaterThan(kit.baseStats.spd);
  });

  it("works out HP, DEF, Effect Hit Rate, Effect RES and Break Effect", () => {
    const kit = CHARACTERS["bronya"]!;
    const cone = LIGHT_CONES["but-the-battle-isnt-over"]!;
    const minor = kit.traces.minor;
    const s = realStats({
      ...emptySlot(),
      characterId: "bronya",
      lightConeId: cone.id,
      planarSet: "broken-keel", // Effect RES +10%
      mainStats: { body: "effect_hit", feet: "spd", sphere: "hp_pct", rope: "break_effect" },
      substatRolls: { hp: 1, def: 2, def_pct: 1, effect_hit: 2, effect_res: 3, break_effect: 1 },
    })!;
    expect(s.hp).toBeCloseTo((kit.baseStats.hp + cone.baseStats.hp) * (1 + 0.432 + (minor.hpPct ?? 0)) + 705.6 + 38.103795);
    expect(s.def).toBeCloseTo((kit.baseStats.def + cone.baseStats.def) * (1 + 0.0486 + (minor.defPct ?? 0)) + 2 * 19.051877);
    expect(s.effectHit).toBeCloseTo(0.432 + 2 * 0.03888 + (minor.effectHitRate ?? 0));
    expect(s.effectRes).toBeCloseTo(0.1 + 3 * 0.03888 + (minor.effectRes ?? 0));
    expect(s.breakEffect).toBeCloseTo(0.648 + 0.05832 + (minor.breakEffect ?? 0));
  });

  it("shows Elation from traces and light cones", () => {
    expect(realStats({ ...emptySlot(), characterId: "sparxie" })!.elation).toBeCloseTo(0.28);
    expect(realStats({ ...emptySlot(), characterId: "sparxie", lightConeId: "mushy-shroomys-adventures" })!.elation).toBeCloseTo(0.4);
    expect(realStats({ ...emptySlot(), characterId: "seele" })!.elation).toBe(0);
  });

  it("adds up the DMG bonus for the character's own element only", () => {
    const bronya = { ...emptySlot(), characterId: "bronya" }; // 22.4% from Traces, 38.8803% from the Wind DMG sphere
    expect(realStats(bronya)!.dmgBonus).toBeCloseTo(0.224 + 0.388803);
    expect(realStats({ ...bronya, relicSet: "eagle-of-twilight-line" })!.dmgBonus).toBeCloseTo(0.224 + 0.388803 + 0.1);
    expect(realStats({ ...bronya, relicSet: "hunter-of-glacial-forest" })!.dmgBonus).toBeCloseTo(0.224 + 0.388803);
  });

  it("counts bonuses to all DMG in the elemental DMG line", () => {
    const dmg = (slot: Partial<SlotConfig>) => {
      const plain = realStats({ ...emptySlot(), ...slot, lightConeId: null, planarSet: null })!.dmgBonus;
      return realStats({ ...emptySlot(), ...slot })!.dmgBonus - plain;
    };
    // Always on. S5 of the same cone gives more, and on another Path it gives nothing.
    expect(dmg({ characterId: "pela", lightConeId: "patience-is-all-you-need" })).toBeCloseTo(0.24);
    expect(dmg({ characterId: "arlan", lightConeId: "a-secret-vow", superimposition: 5 })).toBeCloseTo(0.4);
    expect(dmg({ characterId: "bronya", lightConeId: "patience-is-all-you-need" })).toBe(0);
    // Reads the wearer's own stats: SPD (135 and 160), DEF, Max Energy.
    const glamoth = "firmament-frontline-glamoth";
    const spdMain = (feet: "spd" | "atk_pct", spd: number) => ({ mainStats: { ...emptySlot().mainStats, feet }, substatRolls: { spd } });
    expect(dmg({ characterId: "seele", planarSet: glamoth, ...spdMain("atk_pct", 0) })).toBe(0);
    expect(dmg({ characterId: "seele", planarSet: glamoth, ...spdMain("spd", 0) })).toBeCloseTo(0.12);
    expect(dmg({ characterId: "seele", planarSet: glamoth, ...spdMain("spd", 12) })).toBeCloseTo(0.18);
    const threads = { ...emptySlot(), characterId: "gepard", lightConeId: "destinys-threads-forewoven" };
    expect(dmg(threads)).toBeCloseTo(Math.floor(realStats(threads)!.def / 100) * 0.008);
    expect(dmg({ characterId: "argenti", lightConeId: "today-is-another-peaceful-day" })).toBeCloseTo(160 * 0.002);
    // Handed out by a script when the fight starts.
    expect(dmg({ characterId: "bronya", lightConeId: "planetary-rendezvous" })).toBeCloseTo(0.12);
    expect(dmg({ characterId: "trailblazer-remembrance", lightConeId: "fly-into-a-pink-tomorrow" })).toBeCloseTo(0.08);
    expect(dmg({ characterId: "aglaea", planarSet: "cosmic-life-sciences-institute" })).toBeCloseTo(0.3); // 350 Energy
    expect(dmg({ characterId: "seele", planarSet: "cosmic-life-sciences-institute" })).toBe(0);
    // Needs an enemy, a Shield or a type of attack: only in the fight.
    expect(dmg({ characterId: "pela", lightConeId: "good-night-and-sleep-well" })).toBe(0);
    expect(dmg({ characterId: "gepard", lightConeId: "concert-for-two" })).toBe(0);
    expect(dmg({ characterId: "seele", planarSet: "rutilant-arena" })).toBe(0);
  });

  it("works out the stats with every light cone and set", () => {
    for (const kit of Object.values(CHARACTERS)) {
      for (const cone of Object.values(LIGHT_CONES)) {
        if (cone.path === kit.path) expect(realStats({ ...emptySlot(), characterId: kit.id, lightConeId: cone.id })!.dmgBonus, cone.id).toBeGreaterThanOrEqual(0);
      }
    }
    for (const relicSet of Object.keys(RELIC_SETS)) expect(realStats({ ...emptySlot(), characterId: "seele", relicSet })!.dmgBonus).toBeGreaterThanOrEqual(0);
    for (const planarSet of Object.keys(PLANAR_SETS)) expect(realStats({ ...emptySlot(), characterId: "seele", planarSet })!.dmgBonus).toBeGreaterThanOrEqual(0);
  });

  it("lists what the stat Traces give", () => {
    expect(traceBonuses({ ...emptySlot(), characterId: "firefly" })).toEqual([
      { label: "SPD", value: 5, flat: true },
      { label: "Break Effect", value: 0.373, flat: false },
      { label: "Effect RES", value: 0.18, flat: false },
    ]);
    expect(traceBonuses({ ...emptySlot(), characterId: "bronya" }).map((t) => t.label)).toEqual(["CD", "Effect RES", "Wind DMG"]);
    expect(traceBonuses(emptySlot())).toEqual([]);
  });

  it("leaves no stat Trace of any character out", () => {
    for (const [beta, kits] of [[false, CHARACTERS], [true, BETA_KITS]] as const) {
      for (const kit of Object.values(kits)) {
        const shown = traceBonuses({ ...emptySlot(), characterId: kit.id, beta }).map((t) => t.value).sort();
        expect(shown, kit.id).toEqual(Object.values(kit.traces.minor).sort());
      }
    }
  });

  it("collects data notes once per item", () => {
    const kit = Object.values(CHARACTERS)[0]!;
    const slot = { ...emptySlot(), characterId: kit.id };
    expect(dataNotes([slot, slot], ["training-dummy", "training-dummy"]).map((n) => n.name)).toEqual([kit.name, "Training Dummy (Lv95 elite)"]);
  });
});
