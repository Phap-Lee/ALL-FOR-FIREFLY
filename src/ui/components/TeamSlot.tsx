/**
 * One team slot: character, build preset, technique toggle, buff target, eidolon, light cone, relic sets, main stats, substats.
 * It is a "controlled" component: it gets the slot config as a prop and reports
 * every change through onChange; App.tsx owns the state.
 */
import { useState } from "react";
import type { Catalog, CatalogCharacter, CatalogSet } from "../contract";
import { statsForSlot, traceBonusesForSlot } from "../adapter";
import { CharacterPicker } from "./CharacterPicker";
import { Picker, type PickerOption } from "./Picker";
import { ElementTag, PathTag, Stars, Thumb } from "./Badges";
import { PresetBar } from "./PresetBar";
import { switchCharacter, switchLightCone, type PresetStore } from "../presets";
import { activeTargets, allowsSecondTarget, buffTargetSlots, finalityLeaderSlot, type Lineup } from "../teamPlan";
import {
  formatStat,
  MAIN_STAT_OPTIONS,
  MAX_TOTAL_ROLLS,
  maxRollsFor,
  STAT_LABEL,
  SUBSTAT_KEYS,
  substatValue,
  totalRolls,
  withMainStat,
  type MainSlot,
  type SlotConfig,
  type StatKey,
  type SubstatKey,
} from "../gear";

interface Props {
  index: number;
  color: string;
  slot: SlotConfig;
  catalog: Catalog;
  /** The characters in all slots, for the "Buff target" dropdown. */
  team: Lineup;
  onChange: (next: SlotConfig) => void;
  /** Saved build presets (shared by all slots) and how to change them. */
  presets: PresetStore;
  onPresetsChange: (next: PresetStore) => void;
}

export function TeamSlot({ index, color, slot, catalog, team, onChange, presets, onPresetsChange }: Props) {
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
          // With no preset, the Eidolon starts at the rarity default: 4★ and standard 5★ = E6, other 5★ = E0 (rarityDefaults.ts),
          // and a 5★ gets its signature light cone at S1 when the sim has it.
          onChange={(id) => onChange(switchCharacter(slot, id, presets, catalog.characters.find((c) => c.id === id)))}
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
                {finalityLeaderSlot(team) === index && <span className="leader-tag">Finality Leader</span>}
              </div>
              <div className="slot-stats">
                <Stat label="HP" value={stats.hp.toFixed(0)} />
                <Stat label="ATK" value={stats.atk.toFixed(0)} />
                <Stat label="DEF" value={stats.def.toFixed(0)} />
                <Stat label="SPD" value={stats.spd.toFixed(1)} />
                <Stat label="CR" value={pct(stats.critRate)} />
                <Stat label="CD" value={pct(stats.critDmg)} />
                <Stat label="Break Effect" value={pct(stats.breakEffect)} />
                <Stat label="ER" value={pct(stats.energyRegen)} />
                <Stat label="Effect Hit Rate" value={pct(stats.effectHit)} />
                <Stat label="Effect RES" value={pct(stats.effectRes)} />
                <Stat label={`${char.element} DMG`} value={pct(stats.dmgBonus)} />
                {char.path === "Elation" && <Stat label="Elation" value={pct(stats.elation)} />}
              </div>
              {/* What the stat Traces give. The stats above already count it. */}
              <div className="slot-traces" title="Bonuses from this character's stat Traces, all unlocked. The stats above already include them.">
                <span className="stat-label">Stat Traces</span>
                {traceBonusesForSlot(slot).map((t) => (
                  <span key={t.label} className="trace">{t.label} +{t.flat ? t.value : pct(t.value)}</span>
                ))}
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

          {/* Only characters with a beta rework (BETA_KITS in src/kits/index.ts). Off = the live kit. */}
          {char.betaVersion && (
            <label className="check" title="Plays the reworked kit from the beta instead of the live one. Its numbers can change until release.">
              <input type="checkbox" checked={slot.beta ?? false} onChange={(e) => set("beta", e.target.checked)} />
              Beta changes: {char.betaVersion}
            </label>
          )}

          {/* Only supports whose kit lets you pick (CharacterKit.buffTarget), and only with a teammate to pick. */}
          {char.buffTarget && buffTargetSlots(team, index).length > 0 && (
            <BuffTargets index={index} slot={slot} team={team} rules={char.buffTarget} onChange={onChange} />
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
                    // 3★/4★ light cones start at S5, 5★ at S1 (rarityDefaults.ts).
                    onChange={(id) => onChange(switchLightCone(slot, id, catalog.lightCones.find((l) => l.id === id)?.rarity))}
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
                        onChange={(e) => onChange(withMainStat(slot, ms, e.target.value as StatKey))}
                      >
                        {MAIN_STAT_OPTIONS[ms].map((k) => <option key={k} value={k}>{STAT_LABEL[k]}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend>Substat rolls (all 6 relics, every roll = Avg)</legend>
                <RollCounter used={totalRolls(slot.substatRolls)} />
                <div className="subs">
                  {SUBSTAT_KEYS.map((k) => (
                    <SubstatRolls
                      key={k}
                      stat={k}
                      rolls={slot.substatRolls[k] ?? 0}
                      max={maxRollsFor(k, slot.mainStats)}
                      onChange={(n) => set("substatRolls", { ...slot.substatRolls, [k]: n })}
                    />
                  ))}
                </div>
              </fieldset>
              <p className="note">
                Stats above are out-of-combat (like the character screen). Stat Traces and always-on set and light cone
                bonuses are counted. So are bonuses to all DMG that depend only on this character's stats or Max
                Energy. Other bonuses with a condition and buffs only apply during the fight.
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/**
 * The "Buff target" dropdown, and a second one when the kit allows two teammates at this Eidolon (Himeko • Nova from E2 on).
 * Choosing "Automatic" in the first one clears both. Nobody can be in both: each list leaves out the other's pick.
 */
function BuffTargets({ index, slot, team, rules, onChange }: Pick<Props, "index" | "slot" | "team" | "onChange"> & { rules: NonNullable<CatalogCharacter["buffTarget"]> }) {
  const [first, second] = activeTargets(team, index, slot);
  const pick = (value: string) => (value === "" ? undefined : Number(value));
  // Both are written every time. When the second pick moved up (the first one's slot is empty), it is saved as the first.
  // Below the Eidolon for two, the second pick is kept for when you go back up.
  const two = allowsSecondTarget(team, index, slot.eidolon);
  const setFirst = (value: string) => onChange({ ...slot, buffTarget: pick(value), secondTarget: value === "" ? undefined : two ? second : slot.secondTarget });
  const options = (without?: number) =>
    buffTargetSlots(team, index).filter((i) => i !== without).map((i) => <option key={i} value={i}>Slot {i + 1}: {team[i]!.name}</option>);

  return (
    <div className="buff-target">
      <label>
        {rules.label ?? "Buff target"} ({rules.uses})
        <select value={first ?? ""} onChange={(e) => setFirst(e.target.value)}>
          <option value="">Automatic ({rules.auto})</option>
          {options(second)}
        </select>
      </label>
      {two && buffTargetSlots(team, index).length > 1 && (
        <label>
          Second pick (from E{rules.secondFrom} on)
          <select value={second ?? ""} disabled={first === undefined} onChange={(e) => onChange({ ...slot, buffTarget: first, secondTarget: pick(e.target.value) })}>
            <option value="">{first === undefined ? "Automatic" : "Nobody else"}</option>
            {options(first)}
          </select>
        </label>
      )}
    </div>
  );
}

/**
 * One substat: how many times it rolled across the six relics, with − / + buttons.
 * The value under it is rolls × the Avg roll from SUBSTAT_ROLL in gear.ts.
 * `max` is the most rolls it can have (6 per relic it can appear on).
 */
function SubstatRolls({ stat, rolls, max, onChange }: { stat: SubstatKey; rolls: number; max: number; onChange: (n: number) => void }) {
  const clamp = (n: number) => Math.max(0, Math.min(max, Math.round(n) || 0));
  return (
    <div className="roll">
      <span className="roll-label">{STAT_LABEL[stat]}</span>
      <div className="roll-ctl">
        <button className="small secondary" aria-label={`One less ${STAT_LABEL[stat]} roll`} disabled={rolls <= 0}
          onClick={() => onChange(clamp(rolls - 1))}>−</button>
        <input
          type="number"
          aria-label={`${STAT_LABEL[stat]} rolls`}
          step={1}
          min={0}
          max={max}
          value={rolls}
          onChange={(e) => onChange(clamp(Number(e.target.value)))}
        />
        <button className="small secondary" aria-label={`One more ${STAT_LABEL[stat]} roll`} disabled={rolls >= max}
          onClick={() => onChange(clamp(rolls + 1))}>+</button>
      </div>
      <span className="roll-value">{rolls ? `+${formatStat(stat, substatValue(stat, rolls))}` : "\u00a0"}</span>
    </div>
  );
}

/** "16 / 54 rolls used": a +15 5★ relic has at most 9 rolls (4 starting + 5 upgrades). */
function RollCounter({ used }: { used: number }) {
  const over = used > MAX_TOTAL_ROLLS;
  return (
    <p className={over ? "roll-count over" : "roll-count"}>
      {used} / {MAX_TOTAL_ROLLS} rolls used
      {over && ". That is more than six +15 5★ relics can hold."}
    </p>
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
