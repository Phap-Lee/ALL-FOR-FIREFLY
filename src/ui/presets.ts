/**
 * presets.ts — saved character builds ("presets").
 *
 * A preset is everything in a team slot except the character itself: Eidolon,
 * Technique, EX Eidolon and Beta changes toggles, light cone + Superimposition, the 4-piece
 * relic set, the planar set, the four main stats and the substat totals.
 *
 * Each character can have any number of presets. One of them is the character's
 * DEFAULT: picking that character in a slot (switching or adding) loads it
 * straight away. The first preset you save for a character becomes its default.
 *
 * Everything here is plain data in, plain data out (no React, no localStorage),
 * so it is unit tested in __tests__/presets.test.ts. App.tsx keeps the store in
 * React state and writes it to localStorage under PRESET_STORAGE_KEY.
 */
import { emptySlot, upgradeSlot, withMainStat, type MainSlot, type SlotConfig, type SubstatKey } from "./gear";
import { DEFAULT_SPHERE, defaultEidolon, defaultSuperimposition } from "./rarityDefaults";

export const PRESET_STORAGE_KEY = "hsr-sim.presets.v1";

/**
 * The gear part of a slot: SlotConfig without the character, the loaded-preset marker and the buff targets
 * (those are about the team, so loading a preset leaves them alone).
 */
export type PresetBuild = Omit<SlotConfig, "characterId" | "presetId" | "buffTarget" | "secondTarget">;

export interface BuildPreset {
  /** Unique id, never shown. */
  id: string;
  /** Your name for it, e.g. "Crit 2pc speed" or "E6S5 whale". */
  name: string;
  characterId: string;
  build: PresetBuild;
}

export interface PresetStore {
  version: 1;
  presets: BuildPreset[];
  /** characterId → id of the preset that loads when the character is picked. */
  defaults: Record<string, string>;
}

export function emptyStore(): PresetStore {
  return { version: 1, presets: [], defaults: {} };
}

/**
 * Copy the gear out of a slot (or out of another preset). Objects are copied so
 * later slot edits don't change the preset, and missing toggles get their defaults.
 */
export function buildFromSlot(slot: PresetBuild): PresetBuild {
  return {
    eidolon: slot.eidolon,
    technique: slot.technique ?? true,
    exEidolon: slot.exEidolon ?? false,
    beta: slot.beta ?? false,
    lightConeId: slot.lightConeId,
    superimposition: slot.superimposition,
    relicSet: slot.relicSet,
    planarSet: slot.planarSet,
    mainStats: { ...slot.mainStats },
    substatRolls: { ...slot.substatRolls },
  };
}

/** Put a preset's gear on a slot (the character becomes the preset's character). */
export function applyPreset(slot: SlotConfig, preset: BuildPreset): SlotConfig {
  return { ...slot, ...buildFromSlot(preset.build), characterId: preset.characterId, presetId: preset.id };
}

/** A character's presets, the default first, then A to Z. */
export function presetsFor(store: PresetStore, characterId: string): BuildPreset[] {
  const def = store.defaults[characterId];
  return store.presets
    .filter((p) => p.characterId === characterId)
    .sort((a, b) => Number(b.id === def) - Number(a.id === def) || a.name.localeCompare(b.name));
}

export function findPreset(store: PresetStore, id: string | undefined): BuildPreset | undefined {
  return id ? store.presets.find((p) => p.id === id) : undefined;
}

export function defaultPresetFor(store: PresetStore, characterId: string): BuildPreset | undefined {
  return findPreset(store, store.defaults[characterId]);
}

/** What switchCharacter needs to know about the picked character (a CatalogCharacter fits). */
export interface PickedCharacter {
  rarity: number;
  /** Signature light cone id, only when it exists in the sim. */
  signatureLightCone?: string;
  /** Starting Eidolon when it is not the rarity default (the Trailblazer kits: 6). */
  defaultEidolon?: number;
}

/**
 * What happens when you pick a character in a slot.
 * - It has a default preset: the slot gets that build.
 * - No preset yet: the slot keeps the gear it had (same as before presets existed),
 *   except:
 *   - the Eidolon starts at the rarity default (4★ and standard-banner 5★ = E6,
 *     other 5★ = E0, see rarityDefaults.ts), unless the character names its own
 *     (CharacterKit.defaultEidolon: the Trailblazer kits start at E6);
 *   - a character with a signature light cone gets it equipped, at the light cone's
 *     rarity default (5★ = S1). If the signature is not in the sim, the cone stays;
 *   - a character in DEFAULT_SPHERE (rarityDefaults.ts) gets that Planar Sphere.
 */
export function switchCharacter(slot: SlotConfig, characterId: string | null, store: PresetStore, picked?: PickedCharacter): SlotConfig {
  // Another character starts with its live kit.
  const base: SlotConfig = { ...slot, characterId, presetId: undefined, beta: false };
  if (!characterId) return base;
  const preset = defaultPresetFor(store, characterId);
  if (preset) return applyPreset(base, preset);
  if (!picked) return base;
  const withEidolon: SlotConfig = { ...base, eidolon: picked.defaultEidolon ?? defaultEidolon(picked.rarity, characterId) };
  const withSphere = switchSphere(withEidolon, slot.characterId, characterId);
  // Signature cones are all 5★, so this lands on S1 (defaultSuperimposition(5)).
  return picked.signatureLightCone ? switchLightCone(withSphere, picked.signatureLightCone, 5) : withSphere;
}

/** The Sphere follows DEFAULT_SPHERE, and the one the previous character brought along goes back to the usual start. */
function switchSphere(slot: SlotConfig, from: string | null, to: string): SlotConfig {
  const own = DEFAULT_SPHERE[to];
  if (own) return withMainStat(slot, "sphere", own);
  const left = from ? DEFAULT_SPHERE[from] : undefined;
  return left && slot.mainStats.sphere === left ? withMainStat(slot, "sphere", emptySlot().mainStats.sphere) : slot;
}

/** Picking a light cone: it starts at the rarity default (3★/4★ = S5, 5★ = S1). */
export function switchLightCone(slot: SlotConfig, lightConeId: string | null, rarity?: number): SlotConfig {
  const next: SlotConfig = { ...slot, lightConeId };
  return lightConeId && rarity !== undefined ? { ...next, superimposition: defaultSuperimposition(rarity) } : next;
}

/** True when the slot's gear is exactly what the preset holds (used for the "changed" hint). */
export function slotMatchesPreset(slot: SlotConfig, preset: BuildPreset): boolean {
  return sameBuild(buildFromSlot(slot), buildFromSlot(preset.build));
}

function sameBuild(a: PresetBuild, b: PresetBuild): boolean {
  const scalar: (keyof PresetBuild)[] = ["eidolon", "technique", "exEidolon", "beta", "lightConeId", "superimposition", "relicSet", "planarSet"];
  if (scalar.some((k) => a[k] !== b[k])) return false;
  const mains = Object.keys({ ...a.mainStats, ...b.mainStats }) as MainSlot[];
  if (mains.some((k) => a.mainStats[k] !== b.mainStats[k])) return false;
  // A missing substat and 0 rolls are the same thing.
  const subs = Object.keys({ ...a.substatRolls, ...b.substatRolls }) as SubstatKey[];
  return subs.every((k) => (a.substatRolls[k] ?? 0) === (b.substatRolls[k] ?? 0));
}

/** "Seele build", or "Seele build 2" if that name is taken. */
export function suggestName(store: PresetStore, characterId: string, characterName: string): string {
  const taken = new Set(presetsFor(store, characterId).map((p) => p.name));
  for (let n = 1; ; n++) {
    const name = n === 1 ? `${characterName} build` : `${characterName} build ${n}`;
    if (!taken.has(name)) return name;
  }
}

let counter = 0;
function newId(): string {
  counter += 1;
  return `p${Date.now().toString(36)}${counter.toString(36)}`;
}

/** Save the slot's gear as a new preset. The character's first preset becomes its default. */
export function addPreset(store: PresetStore, slot: SlotConfig, name: string): { store: PresetStore; preset: BuildPreset } {
  if (!slot.characterId) throw new Error("Pick a character before saving a preset.");
  const preset: BuildPreset = { id: newId(), name: name.trim() || "Unnamed build", characterId: slot.characterId, build: buildFromSlot(slot) };
  const defaults = store.defaults[slot.characterId] ? store.defaults : { ...store.defaults, [slot.characterId]: preset.id };
  return { store: { ...store, presets: [...store.presets, preset], defaults }, preset };
}

/** Overwrite a preset's gear with the slot's current gear (name and id stay). */
export function updatePreset(store: PresetStore, presetId: string, slot: SlotConfig): PresetStore {
  return { ...store, presets: store.presets.map((p) => (p.id === presetId ? { ...p, build: buildFromSlot(slot) } : p)) };
}

export function renamePreset(store: PresetStore, presetId: string, name: string): PresetStore {
  const trimmed = name.trim();
  if (!trimmed) return store;
  return { ...store, presets: store.presets.map((p) => (p.id === presetId ? { ...p, name: trimmed } : p)) };
}

export function setDefaultPreset(store: PresetStore, presetId: string): PresetStore {
  const p = findPreset(store, presetId);
  return p ? { ...store, defaults: { ...store.defaults, [p.characterId]: p.id } } : store;
}

/** Delete a preset. If it was the default, the character's next preset (A to Z) becomes the default. */
export function deletePreset(store: PresetStore, presetId: string): PresetStore {
  const gone = findPreset(store, presetId);
  if (!gone) return store;
  const presets = store.presets.filter((p) => p.id !== presetId);
  const defaults = { ...store.defaults };
  if (defaults[gone.characterId] === presetId) {
    const next = presets.filter((p) => p.characterId === gone.characterId).sort((a, b) => a.name.localeCompare(b.name))[0];
    if (next) defaults[gone.characterId] = next.id;
    else delete defaults[gone.characterId];
  }
  return { ...store, presets, defaults };
}

/**
 * Read a store from JSON (localStorage or an imported file). Anything that is
 * not a valid preset is dropped instead of breaking the page.
 */
export function parseStore(raw: string | null): PresetStore {
  if (!raw) return emptyStore();
  try {
    const data = JSON.parse(raw) as Partial<PresetStore>;
    const presets = (Array.isArray(data.presets) ? data.presets : [])
      .filter(
        (p): p is BuildPreset =>
          !!p && typeof p.id === "string" && typeof p.name === "string" && typeof p.characterId === "string" &&
          !!p.build && typeof p.build === "object" && !!p.build.mainStats,
      )
      // A file from before roll counts holds substat totals; upgradeSlot turns them into rolls.
      .map((p) => ({ ...p, build: upgradeSlot(p.build) }));
    const ids = new Set(presets.map((p) => p.id));
    const defaults: Record<string, string> = {};
    for (const [charId, presetId] of Object.entries(data.defaults ?? {})) {
      if (typeof presetId === "string" && ids.has(presetId)) defaults[charId] = presetId;
    }
    return { version: 1, presets, defaults };
  } catch {
    return emptyStore();
  }
}

/**
 * Add an imported file's presets to the store. A preset with the same id is
 * replaced by the imported one; defaults only fill characters that have none.
 */
export function mergeStores(current: PresetStore, incoming: PresetStore): { store: PresetStore; added: number } {
  const incomingIds = new Set(incoming.presets.map((p) => p.id));
  const presets = [...current.presets.filter((p) => !incomingIds.has(p.id)), ...incoming.presets];
  const defaults = { ...incoming.defaults, ...current.defaults };
  return { store: { version: 1, presets, defaults }, added: incoming.presets.length };
}
