/**
 * PresetBar — the "Build preset" row in a team slot.
 *
 *   [ Crit Seele (default) ▾ ]  Changed   [Save] [Save as new] [Make default] [Rename] [Delete]
 *
 * - The dropdown lists this character's presets; choosing one loads it into the slot.
 * - "Save" overwrites the loaded preset with the slot's current gear. It is only
 *   on when the gear differs from the preset ("Changed" shows then).
 * - "Save as new" asks for a name and stores the current gear as a new preset.
 * - The default preset is the one that loads when you pick this character in any
 *   slot. A character's first preset becomes its default.
 *
 * All the rules live in ../presets.ts; this file only wires buttons to them.
 */
import { useState } from "react";
import type { SlotConfig } from "../gear";
import {
  addPreset,
  applyPreset,
  deletePreset,
  findPreset,
  presetsFor,
  renamePreset,
  setDefaultPreset,
  slotMatchesPreset,
  suggestName,
  updatePreset,
  type PresetStore,
} from "../presets";

interface Props {
  index: number;
  slot: SlotConfig & { characterId: string };
  characterName: string;
  store: PresetStore;
  onSlotChange: (next: SlotConfig) => void;
  onStoreChange: (next: PresetStore) => void;
}

export function PresetBar({ index, slot, characterName, store, onSlotChange, onStoreChange }: Props) {
  // null = buttons; "new" / "rename" = the name box is open.
  const [naming, setNaming] = useState<null | "new" | "rename">(null);
  const [name, setName] = useState("");

  const list = presetsFor(store, slot.characterId);
  const loaded = findPreset(store, slot.presetId);
  // A preset of another character can't be "loaded" here (can happen after a manual edit of storage).
  const current = loaded && loaded.characterId === slot.characterId ? loaded : undefined;
  const changed = current ? !slotMatchesPreset(slot, current) : false;
  const isDefault = current ? store.defaults[slot.characterId] === current.id : false;

  const startNaming = (mode: "new" | "rename") => {
    setName(mode === "rename" && current ? current.name : suggestName(store, slot.characterId, characterName));
    setNaming(mode);
  };

  const confirmName = () => {
    if (naming === "new") {
      const { store: next, preset } = addPreset(store, slot, name);
      onStoreChange(next);
      onSlotChange({ ...slot, presetId: preset.id });
    } else if (naming === "rename" && current) {
      onStoreChange(renamePreset(store, current.id, name));
    }
    setNaming(null);
  };

  const remove = () => {
    if (!current) return;
    if (!window.confirm(`Delete the preset "${current.name}"? The slot keeps its gear.`)) return;
    onStoreChange(deletePreset(store, current.id));
    onSlotChange({ ...slot, presetId: undefined });
  };

  if (naming) {
    return (
      <div className="preset-bar">
        <label className="grow">
          {naming === "new" ? "Name for the new preset" : "New name"}
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") confirmName();
              if (e.key === "Escape") setNaming(null);
            }}
          />
        </label>
        <div className="preset-actions">
          <button className="small" onClick={confirmName} disabled={!name.trim()}>
            {naming === "new" ? "Save" : "Rename"}
          </button>
          <button className="small secondary" onClick={() => setNaming(null)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="preset-bar">
      <label className="grow">
        <span>
          Build preset {changed && <span className="status preset-changed">Changed</span>}
        </span>
        <select
          aria-label={`Build preset in slot ${index + 1}`}
          value={current?.id ?? ""}
          onChange={(e) => {
            const p = findPreset(store, e.target.value);
            onSlotChange(p ? applyPreset(slot, p) : { ...slot, presetId: undefined });
          }}
        >
          <option value="">{list.length ? "(not saved as a preset)" : "(no presets yet)"}</option>
          {list.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {store.defaults[slot.characterId] === p.id ? " (default)" : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="preset-actions">
        {current && (
          <button className="small" onClick={() => onStoreChange(updatePreset(store, current.id, slot))} disabled={!changed}
            title="Overwrite this preset with the slot's current gear">
            Save
          </button>
        )}
        <button className={current ? "small secondary" : "small"} onClick={() => startNaming("new")}>
          Save as new
        </button>
        {current && !isDefault && (
          <button className="small secondary" onClick={() => onStoreChange(setDefaultPreset(store, current.id))}
            title={`Load this preset whenever ${characterName} is picked`}>
            Make default
          </button>
        )}
        {current && (
          <>
            <button className="small secondary" onClick={() => startNaming("rename")}>Rename</button>
            <button className="small secondary" onClick={remove}>Delete</button>
          </>
        )}
      </div>
    </div>
  );
}
