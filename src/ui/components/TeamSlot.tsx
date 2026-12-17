/**
 * One team slot: character, build preset, technique toggle, eidolon, light cone, relic sets, main stats, substats.
 * It is a "controlled" component: it gets the slot config as a prop and reports
 * every change through onChange; App.tsx owns the state.
 */
import { useState } from "react";
import type { Catalog, CatalogSet } from "../contract";
import { statsForSlot } from "../adapter";
import { CharacterPicker } from "./CharacterPicker";
import { Picker, type PickerOption } from "./Picker";
import { ElementTag, PathTag, Stars, Thumb } from "./Badges";
import { PresetBar } from "./PresetBar";
import { switchCharacter, type PresetStore } from "../presets";
import {
  MAIN_STAT_OPTIONS,
  PERCENT_STATS,
  STAT_LABEL,
  SUBSTAT_KEYS,
  type MainSlot,
  type SlotConfig,
  type StatKey,
} from "../gear";

interface Props {
  index: number;
  color: string;
  slot: SlotConfig;
  catalog: Catalog;
  onChange: (next: SlotConfig) => void;
  /** Saved build presets (shared by all slots) and how to change them. */
  presets: PresetStore;
  onPresetsChange: (next: PresetStore) => void;
}

export function TeamSlot({ index, color, slot, catalog, onChange, presets, onPresetsChange }: Props) {
  const [open, setOpen] = useState(false);
  const char = catalog.characters.find((c) => c.id === slot.characterId);
  const stats = statsForSlot(catalog, slot);
  const set = <K extends keyof SlotConfig>(key: K, value: SlotConfig[K]) => onChange({ ...slot, [key]: value });

  return (
    <section className="slot">
      <header className="slot-head">
        <span className="slot-key" style={{ background: color }} aria-hidden />
        <span className="slot-num">Slot {index + 1}</span>
        <CharacterPicker
          value={slot.characterId}
          characters={catalog.characters}
          // Picking a character loads its default preset, if it has one (presets.ts).
          onChange={(id) => onChange(switchCharacter(slot, id, presets))}
          ariaLabel={`Character in slot ${index + 1}`}
        />
      </header>

      {char && stats && (
        <>
          <div className="slot-hero">
            <Thumb src={char.image} alt={char.name} shape="portrait" rarity={char.rarity} size={64} />
            <div className="slot-hero-info">
              <div className="slot-hero-tags">
                <Stars rarity={char.rarity} />
                <ElementTag element={char.element} />
                <PathTag path={char.path} />
              </div>
              <div className="slot-stats">
                <Stat label="ATK" value={stats.atk.toFixed(0)} />
                <Stat label="SPD" value={stats.spd.toFixed(1)} />
                <Stat label="CR" value={pct(stats.critRate)} />
                <Stat label="CD" value={pct(stats.critDmg)} />
                <Stat label="ER" value={pct(stats.energyRegen)} />
              </div>
            </div>
          </div>

          <PresetBar
            index={index}
            slot={{ ...slot, characterId: char.id }}
            characterName={char.name}
            store={presets}
            onSlotChange={onChange}
            onStoreChange={onPresetsChange}
          />

          <label className="check">
            <input
              type="checkbox"
              checked={slot.technique ?? true}
              onChange={(e) => set("technique", e.target.checked)}
            />
            Technique used before the fight
          </label>

          {/* Only characters with an EX Eidolon (Affinitive Eidolon) get this toggle. It works at any Eidolon level. */}
          {char.exEidolon && (
            <label className="check" title={char.exEidolon.text}>
              <input
                type="checkbox"
                checked={slot.exEidolon ?? false}
                onChange={(e) => set("exEidolon", e.target.checked)}
              />
              EX Eidolon: {char.exEidolon.name}
            </label>
          )}

          <button className="link" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? "Hide gear" : "Edit gear"}
          </button>

          {open && (
            <div className="gear">
              <div className="row">
                <label>
                  Eidolon
                  <select value={slot.eidolon} onChange={(e) => set("eidolon", Number(e.target.value))}>
                    {[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>E{n}</option>)}
                  </select>
                </label>
                {/* A <div>, not a <label>: a label would re-click the picker button when an option is clicked. */}
                <div className="field grow">
                  <span>Light cone</span>
                  {/* Same Path first (the passive only works there), best rarity first, A to Z. */}
                  <Picker
                    value={slot.lightConeId}
                    options={lightConeOptions(catalog, char.path)}
                    onChange={(id) => set("lightConeId", id)}
                    emptyLabel="(none)"
                    ariaLabel={`Light cone in slot ${index + 1}`}
                    searchPlaceholder="Search light cones"
                  />
                </div>
                <label>
                  Superimp.
                  <select value={slot.superimposition} onChange={(e) => set("superimposition", Number(e.target.value))}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>S{n}</option>)}
                  </select>
                </label>
              </div>

              <div className="row">
                <div className="field grow">
                  <span>Relic set (4pc)</span>
                  <Picker
                    value={slot.relicSet}
                    options={setOptions(catalog.relicSets)}
                    onChange={(id) => set("relicSet", id)}
                    emptyLabel="(none)"
                    ariaLabel={`Relic set in slot ${index + 1}`}
                    searchPlaceholder="Search relic sets"
                  />
                </div>
                <div className="field grow">
                  <span>Planar set</span>
                  <Picker
                    value={slot.planarSet}
                    options={setOptions(catalog.planarSets)}
                    onChange={(id) => set("planarSet", id)}
                    emptyLabel="(none)"
                    ariaLabel={`Planar set in slot ${index + 1}`}
                    searchPlaceholder="Search planar sets"
                  />
                </div>
              </div>

              <fieldset>
                <legend>Main stats (+15)</legend>
                <div className="row">
                  {(Object.keys(MAIN_STAT_OPTIONS) as MainSlot[]).map((ms) => (
                    <label key={ms}>
                      {ms.charAt(0).toUpperCase() + ms.slice(1)}
                      <select
                        value={slot.mainStats[ms]}
                        onChange={(e) => set("mainStats", { ...slot.mainStats, [ms]: e.target.value as StatKey })}
                      >
                        {MAIN_STAT_OPTIONS[ms].map((k) => <option key={k} value={k}>{STAT_LABEL[k]}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend>Substat totals (all 6 relics)</legend>
                <div className="subs">
                  {SUBSTAT_KEYS.map((k) => (
                    <SubstatInput
                      key={k}
                      stat={k}
                      value={slot.substats[k] ?? 0}
                      onChange={(v) => set("substats", { ...slot.substats, [k]: v })}
                    />
                  ))}
                </div>
              </fieldset>
              <p className="note">
                Stats above are out-of-combat (like the character screen). Set effects and light cone passives are
                applied by the engine during the fight.
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function SubstatInput({ stat, value, onChange }: { stat: StatKey; value: number; onChange: (v: number) => void }) {
  const isPct = PERCENT_STATS.has(stat);
  // Percent stats are stored as fractions (0.3) but typed as percents (30).
  const shown = isPct ? +(value * 100).toFixed(2) : value;
  return (
    <label>
      {STAT_LABEL[stat]}
      {isPct ? " %" : ""}
      <input
        type="number"
        step={isPct ? 0.1 : 1}
        min={0}
        value={shown}
        onChange={(e) => {
          const n = Number(e.target.value) || 0;
          onChange(isPct ? n / 100 : n);
        }}
      />
    </label>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span className="stat">
      <span className="stat-label">{label}</span> {value}
    </span>
  );
}

/** Light cones: same Path as the character first (passive works), then the rest; each part 5★ first, A to Z. */
function lightConeOptions(catalog: Catalog, path: string): PickerOption[] {
  const sorted = [...catalog.lightCones].sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name));
  return [true, false].flatMap((same) =>
    sorted
      .filter((l) => (l.path === path) === same)
      .map((l) => ({
        id: l.id,
        label: l.name,
        thumb: { src: l.image, shape: "cone" as const, rarity: l.rarity },
        detail: (
          <>
            <Stars rarity={l.rarity} />
            {!same && <PathTag path={l.path} iconOnly />}
          </>
        ),
        group: same ? `${path} light cones` : "Other Paths (passive off)",
      })),
  );
}

/** Relic and planar sets, A to Z, on a 5★ card (every set here drops up to 5★, like in game). */
function setOptions(sets: CatalogSet[]): PickerOption[] {
  return [...sets]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ id: s.id, label: s.name, thumb: { src: s.image, shape: "square" as const, rarity: 5 } }));
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
