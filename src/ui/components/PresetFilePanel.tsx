/**
 * PresetFilePanel — back up and restore build presets as a .json file.
 *
 * Presets live in this browser's localStorage. Clearing site data, or using
 * another browser or computer, starts with none. "Export" downloads them all as
 * one file; "Import" adds a file's presets to the ones you have (a preset that is
 * already here is replaced by the file's copy; your defaults stay).
 */
import { useRef, useState } from "react";
import { mergeStores, parseStore, type PresetStore } from "../presets";

interface Props {
  store: PresetStore;
  onChange: (next: PresetStore) => void;
}

export function PresetFilePanel({ store, onChange }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const count = store.presets.length;

  const exportFile = () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "hsr-sim-presets.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importFile = async (file: File) => {
    const incoming = parseStore(await file.text());
    if (!incoming.presets.length) {
      setMessage(`No presets found in ${file.name}.`);
      return;
    }
    const { store: next, added } = mergeStores(store, incoming);
    onChange(next);
    setMessage(`Imported ${added} preset${added === 1 ? "" : "s"} from ${file.name}.`);
  };

  return (
    <section className="slot preset-file">
      <div className="preset-file-row">
        <span>
          <strong>Build presets</strong>{" "}
          <span className="note-inline">{count ? `${count} saved in this browser` : "none saved yet"}</span>
        </span>
        <div className="preset-actions">
          <button className="small secondary" onClick={exportFile} disabled={!count}>Export</button>
          <button className="small secondary" onClick={() => fileInput.current?.click()}>Import</button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importFile(file);
              e.target.value = ""; // so the same file can be picked again
            }}
          />
        </div>
      </div>
      {message && <p className="note" role="status">{message}</p>}
    </section>
  );
}
