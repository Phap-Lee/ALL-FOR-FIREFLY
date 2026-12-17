/**
 * Picker — a dropdown you can type into. Replaces the plain <select> wherever
 * the list is long (characters, light cones, relic sets, planar sets).
 *
 * How it works:
 *   - Closed, it is a button showing the current choice.
 *   - Click it (or press Enter / Space / ArrowDown on it) and a panel opens
 *     under it with a search box that already has focus, so you can just type.
 *   - The list shrinks as you type (rules in ../search.ts). ArrowUp/ArrowDown
 *     move the highlight, Enter picks it, Escape or a click outside closes.
 *   - `filters` is an optional slot above the list: CharacterPicker puts its
 *     Path / Element / Rarity chips there. The Picker itself does not know
 *     about chips; the parent filters `options` before passing them in.
 *
 * Accessibility: the search box is a "combobox" that controls a "listbox", and
 * aria-activedescendant tells screen readers which option is highlighted while
 * focus stays in the search box (the standard pattern for searchable lists).
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { matchesName } from "../search";
import { Thumb, type ThumbShape } from "./Badges";

export interface PickerOption {
  /** The value reported through onChange. */
  id: string;
  /** Main text; the search matches against this. */
  label: string;
  /** Shown after the label: plain text, or rich content like <Stars> and <ElementTag>. */
  detail?: ReactNode;
  /** Picture before the label (see Badges.tsx <Thumb>). */
  thumb?: { src?: string; shape: ThumbShape; rarity?: number };
  /** Small outlined tag, e.g. "unreleased". */
  badge?: string;
  /** Options with the same group are listed under one heading. Keep them next to each other. */
  group?: string;
}

interface Props {
  value: string | null;
  options: PickerOption[];
  onChange: (id: string | null) => void;
  /** Text of the "nothing selected" entry, e.g. "(none)". */
  emptyLabel: string;
  ariaLabel: string;
  searchPlaceholder?: string;
  /** Extra controls above the list (filter chips). */
  filters?: ReactNode;
  /** Total before filtering, for the "12 of 25" count. Defaults to options.length. */
  total?: number;
  /** Shown in the trigger for a value that is not in `options` (filtered out by chips). */
  selectedFallback?: PickerOption;
  className?: string;
}

export function Picker({
  value,
  options,
  onChange,
  emptyLabel,
  ariaLabel,
  searchPlaceholder = "Search by name",
  filters,
  total,
  selectedFallback,
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  // The "(none)" entry is always first, then whatever matches the search.
  const shown = useMemo<PickerOption[]>(
    () => [{ id: "", label: emptyLabel }, ...options.filter((o) => matchesName(o.label, query))],
    [options, query, emptyLabel],
  );
  const selected = options.find((o) => o.id === value) ?? (value ? selectedFallback : undefined);

  // Each time it opens: clear the search, highlight the current choice, focus the search box.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(Math.max(0, shown.findIndex((o) => o.id === (value ?? ""))));
    searchRef.current?.focus();
    // Runs only when `open` changes; `shown` and `value` are read once here on purpose.
  }, [open]);

  // Click outside closes.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // Keep the highlighted row visible while arrowing through a long list.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  // Chips can shrink the list under the highlight; never point past the end.
  const act = Math.min(active, shown.length - 1);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  const pick = (o: PickerOption | undefined) => {
    if (!o) return;
    onChange(o.id || null);
    close();
  };

  const onSearchKey = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive(Math.min(shown.length - 1, act + 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive(Math.max(0, act - 1));
        break;
      case "Enter":
        e.preventDefault();
        pick(shown[act]);
        break;
      case "Escape":
        e.preventDefault();
        close();
        break;
    }
  };

  const matchCount = shown.length - 1;
  const totalCount = total ?? options.length;

  return (
    <div className={`picker ${className ?? ""}`} ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className="picker-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="picker-value">
          {selected ? (
            <>
              {selected.thumb && <Thumb {...selected.thumb} alt={selected.label} size={24} />}
              <span className="picker-label">{selected.label}</span>
              {selected.detail && <span className="picker-detail">{selected.detail}</span>}
            </>
          ) : (
            <span className="picker-placeholder">{emptyLabel}</span>
          )}
        </span>
        <span className="picker-caret" aria-hidden>
          ▾
        </span>
      </button>

      {open && (
        <div className="picker-panel">
          <input
            ref={searchRef}
            className="picker-search"
            type="search"
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={`${listId}-${act}`}
            aria-label={`${ariaLabel}: search`}
            placeholder={searchPlaceholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              // Highlight the first real match, so Enter picks it.
              setActive(1);
            }}
            onKeyDown={onSearchKey}
          />
          {filters}
          <div className="picker-count">
            {matchCount === totalCount ? `${totalCount} total` : `${matchCount} of ${totalCount}`}
          </div>
          <ul className="picker-list" role="listbox" id={listId} ref={listRef} aria-label={ariaLabel}>
            {shown.map((o, i) => {
              const header = i > 0 && o.group && o.group !== shown[i - 1]?.group ? o.group : null;
              return (
                <li key={o.id || "__none"} role="presentation">
                  {header && (
                    <div className="picker-group" role="presentation">
                      {header}
                    </div>
                  )}
                  <div
                    id={`${listId}-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={o.id === (value ?? "")}
                    className={`picker-option${i === act ? " active" : ""}${o.id === (value ?? "") ? " selected" : ""}`}
                    // mousedown, not click: picks before the search box loses focus.
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(o);
                    }}
                    onMouseMove={() => setActive(i)}
                  >
                    {o.thumb && <Thumb {...o.thumb} alt={o.label} />}
                    <span className={o.id ? "picker-label" : "picker-placeholder"}>{o.label}</span>
                    {o.detail && <span className="picker-detail">{o.detail}</span>}
                    {o.badge && <span className="status status-beta">{o.badge}</span>}
                  </div>
                </li>
              );
            })}
            {matchCount === 0 && <li className="picker-empty">No match{query ? ` for "${query}"` : ""}.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

/** One on/off filter button. Used for the Path / Element / Rarity rows. */
export function Chip({
  on,
  onClick,
  children,
  title,
  color,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  title?: string;
  /** Element or rarity colour: used for the border, and the fill when the chip is on. */
  color?: string;
}) {
  return (
    <button
      type="button"
      className={`chip${on ? " on" : ""}`}
      style={color ? ({ "--chip-color": color } as React.CSSProperties) : undefined}
      aria-pressed={on}
      title={title}
      // Keep focus in the search box so typing still works after clicking a chip.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
