import { useEffect, useState } from "preact/hooks";
import { STANDARD_CATEGORIES, WELL_KNOWN_KEYS } from "../../../shared/pacid";
import type { PacCategory, PacSegmentDef, PacSettings } from "../../../shared/types";
import { api } from "../api";
import { Field, Icon, toast } from "./ui";

const LINKS: [string, string][] = [
  ["https://labfreed.org/building-blocks/pac-id/", "Was ist eine PAC-ID?"],
  ["https://labfreed.org/building-blocks/pac-cat/", "Kategorien (PAC-CAT)"],
  ["https://github.com/ApiniLabs/PAC-ID", "Spezifikation PAC-ID"],
  ["https://github.com/ApiniLabs/PAC-CAT", "Spezifikation PAC-CAT"],
  ["https://github.com/ApiniLabs/PAC-ID/blob/main/well-known-id-segment-keys.md", "Empfohlene Segment-Schlüssel"],
  ["https://ref.gs1.org/ai/", "GS1-Schlüssel"],
];

const value = (e: Event) => (e.target as HTMLInputElement).value;

export function PacSettingsForm(props: { settings: PacSettings; readonly: boolean; onSaved: () => void }) {
  const ro = props.readonly;
  const [draft, setDraft] = useState<PacSettings>(props.settings);
  // Spaltennamen als Text halten, damit sich Kommas normal tippen lassen
  const toText = (s: PacSettings) => Object.fromEntries(Object.entries(s.columnNames).map(([k, v]) => [k, v.join(", ")]));
  const [names, setNames] = useState<Record<string, string>>(() => toText(props.settings));
  const stored = JSON.stringify(props.settings);
  useEffect(() => {
    setDraft(props.settings);
    setNames(toText(props.settings));
  }, [stored]);

  const current: PacSettings = {
    ...draft,
    columnNames: Object.fromEntries(Object.entries(names).map(([k, v]) => [k, v.split(/[,;]/).map((x) => x.trim()).filter(Boolean)])),
  };
  const dirty = JSON.stringify(current) !== stored;
  const set = (patch: Partial<PacSettings>) => setDraft((d) => ({ ...d, ...patch }));
  const setCat = (i: number, patch: Partial<PacCategory>) => set({ categories: draft.categories.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const setSeg = (i: number, k: number, patch: Partial<PacSegmentDef>) => setCat(i, { segments: draft.categories[i].segments.map((s, j) => (j === k ? { ...s, ...patch } : s)) });

  // Alle Schlüssel, für die sich Spaltennamen pflegen lassen
  // (Standardkategorien gemeinsam, eigene je Kategorie), dazu alle bereits gepflegten
  const labels = new Map<string, Set<string>>();
  const addLabel = (key: string, label: string) => {
    if (!labels.has(key)) labels.set(key, new Set());
    if (label) labels.get(key)!.add(label);
  };
  for (const c of STANDARD_CATEGORIES) for (const s of c.segments) addLabel(s.key, s.label);
  for (const c of draft.categories) for (const s of c.segments) if (s.key && c.key.length > 1) addLabel(`${c.key}/${s.key}`, s.label);
  for (const [k, v] of Object.entries(names)) if (v || labels.has(k)) addLabel(k, "");

  async function save() {
    try {
      await api.savePacSettings(current);
      toast("PAC-ID-Einstellungen gespeichert", "ok");
      props.onSaved();
    } catch (e: any) {
      toast(e.message, "err");
    }
  }

  return (
    <>
      <div class="card">
        <h3>PAC-ID</h3>
        <p class="hint">
          Eine PAC-ID ist eine weltweit eindeutige Kennung in Form einer Webadresse. Im Designer fügst du sie über „PAC-ID“ als QR-Code ein, die Werte kommen aus den Spalten der Serie.
        </p>
        <p class="pac-links small">
          {LINKS.map(([href, label]) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {label}
            </a>
          ))}
        </p>
        <Field label="Domain des Ausstellers" hint={`Ergibt HTTPS://PAC.${draft.issuer.trim().replace(/^(https?:\/\/)?(pac\.)?/i, "").toUpperCase() || "FIRMA.DE"}/… Die Domain sollte euch gehören.`}>
          <input value={draft.issuer} disabled={ro} placeholder="firma.de" onInput={(e) => set({ issuer: value(e) })} />
        </Field>
        <label class="check">
          <input type="checkbox" checked={draft.uppercase} disabled={ro} onChange={(e) => set({ uppercase: (e.target as HTMLInputElement).checked })} /> Werte in Großbuchstaben umwandeln (empfohlen, kleinerer
          QR-Code)
        </label>
      </div>

      <div class="card">
        <h3>Automatische Spaltenzuordnung</h3>
        <p class="hint">
          Heißt eine Spalte wie einer dieser Namen, wird sie dem Segment zugeordnet. Der Schlüssel selbst als Spaltenname („240“ oder „PAC-240“) geht immer. Der erste Treffer gewinnt, Groß- und Kleinschreibung ist egal. Einträge wie „-MD/7300“ gelten nur für diese Kategorie.
        </p>
        <div class="pac-names">
          {[...labels].map(([key, l]) => (
            <>
              <span class="pac-key" title={[...l].join(", ")}>
                {key}
              </span>
              <input value={names[key] ?? ""} disabled={ro} placeholder={[...l].join(", ")} aria-label={`Spaltennamen für ${key}`} onInput={(e) => setNames({ ...names, [key]: value(e) })} />
            </>
          ))}
        </div>
      </div>

      <div class="card">
        <h3>Eigene Kategorien</h3>
        <p class="hint">Nur nötig, wenn keine Standardkategorie passt. Zusätzliche Segmente zu einer Standardkategorie fügst du direkt am Element im Designer hinzu.</p>
        {draft.categories.map((c, i) => (
          <div class="pac-cat">
            <div class="pac-cat-row">
              <input value={c.key} disabled={ro} placeholder="-MR" aria-label="Kategorie-Schlüssel" onInput={(e) => setCat(i, { key: value(e).toUpperCase() })} />
              <input value={c.name} disabled={ro} placeholder="Bezeichnung, z. B. Mischung" aria-label="Bezeichnung der Kategorie" onInput={(e) => setCat(i, { name: value(e) })} />
              <span />
              <button class="btn ghost icon tiny" disabled={ro} title="Kategorie löschen" onClick={() => set({ categories: draft.categories.filter((_, j) => j !== i) })}>
                <Icon name="trash" size={14} />
              </button>
            </div>
            {c.segments.map((s, k) => (
              <div class="pac-cat-row">
                <input
                  value={s.key}
                  disabled={ro}
                  list="pac-setting-keys"
                  placeholder="Schlüssel"
                  aria-label="Segment-Schlüssel"
                  onInput={(e) => {
                    const key = value(e).toUpperCase();
                    const known = WELL_KNOWN_KEYS.find((w) => w.key === key);
                    setSeg(i, k, { key, ...(known && !s.label ? { label: known.label } : {}) });
                  }}
                />
                <input value={s.label} disabled={ro} placeholder="Bezeichnung" aria-label="Bezeichnung des Segments" onInput={(e) => setSeg(i, k, { label: value(e) })} />
                <label class="check">
                  <input type="checkbox" checked={s.required} disabled={ro} onChange={(e) => setSeg(i, k, { required: (e.target as HTMLInputElement).checked })} /> Pflicht
                </label>
                <button class="btn ghost icon tiny" disabled={ro} title="Segment löschen" onClick={() => setCat(i, { segments: c.segments.filter((_, j) => j !== k) })}>
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))}
            <div>
              <button class="btn ghost small" disabled={ro} onClick={() => setCat(i, { segments: [...c.segments, { key: "", label: "", required: false }] })}>
                <Icon name="plus" size={14} /> Segment
              </button>
            </div>
          </div>
        ))}
        <datalist id="pac-setting-keys">
          {WELL_KNOWN_KEYS.map((k) => (
            <option value={k.key}>{k.label}</option>
          ))}
        </datalist>
        <div>
          <button class="btn ghost small" disabled={ro} onClick={() => set({ categories: [...draft.categories, { key: "-", name: "", segments: [{ key: "", label: "", required: true }] }] })}>
            <Icon name="plus" size={14} /> Kategorie
          </button>
        </div>
        <details class="pac-details">
          <summary class="muted small">Standardkategorien ansehen</summary>
          <table class="pac-std">
            {STANDARD_CATEGORIES.map((c) => (
              <tr>
                <td class="pac-key">{c.key}</td>
                <td>{c.name}</td>
                <td class="muted">{c.segments.map((s) => `${s.key} ${s.label}${s.required ? " *" : ""}`).join(" · ")}</td>
              </tr>
            ))}
          </table>
        </details>
      </div>

      <div class="card actions-card">
        <div class="actions">
          <button class="btn primary" disabled={ro || !dirty} onClick={save}>
            <Icon name="save" /> Speichern
          </button>
        </div>
      </div>
    </>
  );
}
