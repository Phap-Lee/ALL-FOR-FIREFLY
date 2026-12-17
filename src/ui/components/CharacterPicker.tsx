/**
 * CharacterPicker — the slot's character dropdown, with name search plus
 * Path / Element / Rarity filter chips (rules in ../search.ts).
 *
 * The chips are built from the catalog itself, so a new character with a new
 * Path or Element gets its chip automatically.
 *
 * Chip choices live in this component's state, so each slot remembers its own
 * filters while the page is open (handy when filling a slot with "Harmony"
 * and the next with "Abundance"). They are not saved to localStorage.
 */
import { useMemo, useState } from "react";
import type { CatalogCharacter } from "../contract";
import {
  ELEMENT_ORDER,
  NO_FILTERS,
  PATH_ORDER,
  distinct,
  filterCharacters,
  toggle,
  type CharacterFilters,
} from "../search";
import { ElementTag, PathTag, Stars } from "./Badges";
import { Chip, Picker, type PickerOption } from "./Picker";
import { elementColor, rarityColor } from "../theme";

interface Props {
  value: string | null;
  characters: CatalogCharacter[];
  onChange: (id: string | null) => void;
  ariaLabel: string;
}

export function CharacterPicker({ value, characters, onChange, ariaLabel }: Props) {
  const [f, setF] = useState<CharacterFilters>(NO_FILTERS);

  const paths = useMemo(() => distinct(characters.map((c) => c.path), PATH_ORDER), [characters]);
  const elements = useMemo(() => distinct(characters.map((c) => c.element), ELEMENT_ORDER), [characters]);
  const rarities = useMemo(() => [...new Set(characters.map((c) => c.rarity))].sort((a, b) => b - a), [characters]);

  // Chips filter here; the typed name is matched inside Picker. 5-stars first, then A to Z.
  const options = useMemo(
    () =>
      filterCharacters(characters, { ...f, query: "" })
        .sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name))
        .map(toOption),
    [characters, f],
  );
  const current = characters.find((c) => c.id === value);
  const anyChip = f.paths.length + f.elements.length + f.rarities.length > 0;

  const filters = (
    <div className="chip-rows">
      <ChipRow label="Rarity">
        {rarities.map((r) => (
          <Chip
            key={r}
            on={f.rarities.includes(r)}
            onClick={() => setF({ ...f, rarities: toggle(f.rarities, r) })}
            title={`${r}-star`}
            color={rarityColor(r).star}
          >
            {r}★
          </Chip>
        ))}
      </ChipRow>
      <ChipRow label="Path">
        {paths.map((p) => (
          <Chip key={p} on={f.paths.includes(p)} onClick={() => setF({ ...f, paths: toggle(f.paths, p) })}>
            <PathTag path={p} />
          </Chip>
        ))}
      </ChipRow>
      <ChipRow label="Element">
        {elements.map((el) => (
          <Chip
            key={el}
            on={f.elements.includes(el)}
            onClick={() => setF({ ...f, elements: toggle(f.elements, el) })}
            color={elementColor(el).main}
          >
            <ElementTag element={el} />
          </Chip>
        ))}
      </ChipRow>
      {anyChip && (
        <button type="button" className="link chip-clear" onMouseDown={(e) => e.preventDefault()} onClick={() => setF(NO_FILTERS)}>
          Clear filters
        </button>
      )}
    </div>
  );

  return (
    <Picker
      value={value}
      options={options}
      onChange={onChange}
      emptyLabel="(empty)"
      ariaLabel={ariaLabel}
      searchPlaceholder="Search characters"
      filters={filters}
      total={characters.length}
      selectedFallback={current && toOption(current)}
    />
  );
}

function toOption(c: CatalogCharacter): PickerOption {
  return {
    id: c.id,
    label: c.name,
    thumb: { src: c.image, shape: "portrait", rarity: c.rarity },
    detail: (
      <>
        <Stars rarity={c.rarity} />
        <ElementTag element={c.element} iconOnly />
        <PathTag path={c.path} iconOnly />
      </>
    ),
    badge: c.unreleased ? "unreleased" : undefined,
  };
}

function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="chip-row" role="group" aria-label={label}>
      <span className="chip-row-label">{label}</span>
      <div className="chips">{children}</div>
    </div>
  );
}
