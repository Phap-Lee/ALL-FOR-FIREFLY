import { describe, expect, it } from "vitest";
import { Battle } from "../../engine/battle";
import { simpleBuild } from "../../engine/fixtures";
import { himeko } from "../../kits/characters/himeko";
import { ENEMIES } from "../../kits";
import { normalizeSettings, toEnemyInputs, type EnemySlotConfig } from "../adapter";
import { DEFAULT_RES, cleanOverrides, isDefault, setRes, slotRes, slotWeaknesses, toggleWeakness } from "../enemyRes";

const dummy = ENEMIES["training-dummy"]!; // weak to Quantum, Wind, Fire

describe("enemy Weaknesses and RES rules (enemyRes.ts)", () => {
  it("uses the enemy's own Weaknesses: 0% RES to those, 10% to the rest", () => {
    const slot = {};
    expect(slotWeaknesses(slot, dummy)).toEqual(["fire", "wind", "quantum"]);
    expect(slotRes(slot, dummy)).toEqual({
      physical: 0.1, fire: 0, ice: 0.1, lightning: 0.1, wind: 0, quantum: 0, imaginary: 0.1,
    });
    expect(DEFAULT_RES).toBe(0.1);
  });

  it("ticking a Weakness drops its RES to 0%, unticking puts it back to 10%", () => {
    const iceWeak = toggleWeakness({}, dummy, "ice");
    expect(slotWeaknesses(iceWeak, dummy)).toEqual(["fire", "ice", "wind", "quantum"]);
    expect(slotRes(iceWeak, dummy).ice).toBe(0);
    const noFire = toggleWeakness(iceWeak, dummy, "fire");
    expect(slotWeaknesses(noFire, dummy)).toEqual(["ice", "wind", "quantum"]);
    expect(slotRes(noFire, dummy).fire).toBe(0.1);
  });

  it("a typed RES wins, and toggling that element clears it", () => {
    const typed = setRes({}, "physical", 0.4);
    expect(slotRes(typed, dummy).physical).toBe(0.4);
    expect(isDefault(typed)).toBe(false);
    // Weak elements can have a typed RES too (some bosses keep RES to a Weakness).
    expect(slotRes(setRes({}, "fire", 0.2), dummy).fire).toBe(0.2);
    const toggled = toggleWeakness(typed, dummy, "physical");
    expect(slotRes(toggled, dummy).physical).toBe(0);
    expect(slotRes(setRes(typed, "physical", undefined), dummy).physical).toBe(0.1);
    expect(setRes({}, "ice", 5).res?.ice).toBe(1); // capped at 100%
  });

  it("cleans saved data and keeps it through normalizeSettings", () => {
    expect(cleanOverrides({ weaknesses: ["ice", "bogus", "fire"], res: { ice: 0.3, fire: "x" } })).toEqual({
      weaknesses: ["fire", "ice"],
      res: { ice: 0.3 },
    });
    const s = normalizeSettings({ enemies: [{ enemyId: "training-dummy", respawn: false, weaknesses: ["ice"], res: { fire: 0.5 } }] });
    expect(s.enemies[0]).toMatchObject({ weaknesses: ["ice"], res: { fire: 0.5 } });
    // Old saves without the new fields stay on the enemy's defaults.
    expect(isDefault(normalizeSettings({ enemies: [{ enemyId: "fodder-mob", respawn: true }] }).enemies[0]!)).toBe(true);
  });
});

describe("enemy Weaknesses and RES reach the engine (adapter → Battle)", () => {
  /** One Himeko and the enemy built from a UI slot; hit() = one 100% ATK hit of the given element. */
  function fight(slot: EnemySlotConfig) {
    const b = new Battle({ maxAv: 1000 });
    const team = [{ kit: himeko, build: { ...simpleBuild("himeko"), technique: false } }];
    const me = b.addCharacter(team[0]!);
    const foe = b.addEnemy(toEnemyInputs([slot])[0]!);
    b.start(team);
    const hit = (element: "fire" | "ice" | "quantum") =>
      b.dealDamage({ source: me, target: foe, label: "t", tags: ["skill"], element, scaling: "atk", multiplier: 1 }).damage;
    return { b, foe, hit };
  }

  it("builds the engine enemy with the slot's Weaknesses and a full RES table", () => {
    const [input] = toEnemyInputs([{ enemyId: "training-dummy", respawn: false, weaknesses: ["ice"], res: { fire: 0.4 } }]);
    expect(input!.def.weaknesses).toEqual(["ice"]);
    expect(input!.def.res).toEqual({ physical: 0.1, fire: 0.4, ice: 0, lightning: 0.1, wind: 0.1, quantum: 0.1, imaginary: 0.1 });
    // The kit's own enemy definition is not changed.
    expect(ENEMIES["training-dummy"]!.weaknesses).toEqual(["quantum", "wind", "fire"]);
  });

  // Damage scales with (1 - RES), so comparing the same Fire hit on two set-ups shows the RES used.
  const fireHit = (slot: Partial<EnemySlotConfig>) => fight({ enemyId: "training-dummy", respawn: false, ...slot }).hit("fire");

  it("weak = 0% RES and not weak = 10% RES in the damage", () => {
    expect(fireHit({ weaknesses: ["quantum"] }) / fireHit({ weaknesses: ["fire"] })).toBeCloseTo(0.9);
  });

  it("a typed RES changes the damage", () => {
    expect(fireHit({ weaknesses: ["quantum"], res: { fire: 0.4 } }) / fireHit({ weaknesses: ["fire"] })).toBeCloseTo(0.6);
    expect(fireHit({ res: { fire: -0.2 } }) / fireHit({})).toBeCloseTo(1.2);
  });

  it("an implanted Weakness (Silver Wolf) keeps the slot's RES instead of dropping to 0%", () => {
    const { foe, hit } = fight({ enemyId: "training-dummy", respawn: false, weaknesses: ["quantum"], res: { fire: 0.3 } });
    expect(foe.nativeWeaknesses).toEqual(["quantum"]);
    const before = hit("fire");
    foe.weaknesses.push("fire"); // what an implant does
    expect(hit("fire")).toBeCloseTo(before);
    expect(hit("fire") / fireHit({ weaknesses: ["fire"] })).toBeCloseTo(0.7);
  });

  it("only the slot's Weaknesses reduce Toughness", () => {
    const { foe, b } = fight({ enemyId: "training-dummy", respawn: false, weaknesses: ["ice"] });
    const me = b.units.find((u) => u.side === "ally")!;
    const full = foe.toughness;
    b.dealDamage({ source: me, target: foe, label: "t", tags: ["skill"], element: "fire", scaling: "atk", multiplier: 1, toughness: 10 });
    expect(foe.toughness).toBe(full); // Fire is no longer a Weakness of this slot
    b.dealDamage({ source: me, target: foe, label: "t", tags: ["skill"], element: "ice", scaling: "atk", multiplier: 1, toughness: 10 });
    expect(foe.toughness).toBeLessThan(full);
  });
});
