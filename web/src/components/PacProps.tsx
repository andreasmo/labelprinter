import type { PacElement, PacSettings, PacSource } from "../../../shared/types";
import { WELL_KNOWN_KEYS } from "../../../shared/pacid";
import type { ElementBox } from "../lib/designer";
import { allCategories, autoColumn, categorySegments, type PacBuild } from "../lib/pacid";
import { Field, Icon, Num, Segmented } from "./ui";

const AUTO: PacSource = { mode: "auto" };

/** Auswahl, woher der Wert eines Segments kommt */
function SourceSelect(props: { category: string; segKey: string; label: string; canOmit: boolean; source: PacSource; columns: string[]; settings: PacSettings; onChange: (s: PacSource) => void }) {
  const { source } = props;
  const auto = autoColumn(props.category, props.segKey, props.label, props.columns, props.settings);
  const current = source.mode === "column" ? props.columns.find((c) => c.trim().toLowerCase() === source.value.trim().toLowerCase()) : undefined;
  return (
    <>
      <select
        aria-label={`Wert für ${props.label}`}
        value={source.mode === "column" ? `col:${current ?? source.value}` : source.mode}
        onChange={(ev) => {
          const v = (ev.target as HTMLSelectElement).value;
          if (v.startsWith("col:")) props.onChange({ mode: "column", value: v.slice(4) });
          else if (v === "text") props.onChange({ mode: "text", value: source.mode === "column" ? `{{${source.value}}}` : "" });
          else props.onChange({ mode: v as "auto" | "off" });
        }}
      >
        <option value="auto">{auto ? `Auto: ${auto}` : "Auto: keine Spalte"}</option>
        {props.columns
          .filter((c) => c.trim())
          .map((c) => (
            <option value={`col:${c}`}>Spalte {c}</option>
          ))}
        {source.mode === "column" && !current && <option value={`col:${source.value}`}>Spalte {source.value} (fehlt)</option>}
        <option value="text">Fester Text …</option>
        {props.canOmit && <option value="off">Weglassen</option>}
      </select>
      {source.mode === "text" && (
        <input
          class="pac-text"
          value={source.value}
          placeholder="Text, auch mit {{Spalte}}"
          aria-label={`Fester Text für ${props.label}`}
          onInput={(ev) => props.onChange({ mode: "text", value: (ev.target as HTMLInputElement).value })}
        />
      )}
    </>
  );
}

export function PacProps(props: {
  e: PacElement;
  settings: PacSettings;
  columns: string[];
  build?: PacBuild;
  dpi: number;
  box?: ElementBox;
  set: (p: Partial<PacElement>) => void;
  onOpenSettings: () => void;
}) {
  const { e, set, settings, build } = props;
  const cats = allCategories(settings);
  const std = cats.length - settings.categories.length;
  const cat = cats.find((c) => c.key === e.category);
  const mm = (dots: number) => ((dots * 25.4) / props.dpi).toFixed(1).replace(".", ",");
  const setExtra = (i: number, patch: Partial<PacElement["extra"][number]>) => set({ extra: e.extra.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const option = (c: (typeof cats)[number]) => (
    <option value={c.key}>
      {c.key} · {c.name}
    </option>
  );
  return (
    <>
      {build?.url && <p class="pac-url">{build.url}</p>}
      {build?.empty && <p class="muted small">Zeile ohne Werte: Der Code wird auf diesem Etikett ausgelassen.</p>}
      {build?.url && build.warnings.map((w) => <p class="warn">{w}</p>)}
      <Field label="Kategorie">
        <select value={e.category} onChange={(ev) => set({ category: (ev.target as HTMLSelectElement).value })}>
          {!cat && <option value={e.category}>{e.category} (nicht angelegt)</option>}
          <optgroup label="Standard (PAC-CAT)">{cats.slice(0, std).map(option)}</optgroup>
          {settings.categories.length > 0 && <optgroup label="Eigene">{cats.slice(std).map(option)}</optgroup>}
        </select>
      </Field>
      {cat && categorySegments(cat, settings, e.extra).map((d) => (
        <div class="pac-seg" key={`${cat.key}/${d.key}`}>
          <span>
            {d.label}
            {d.required && " *"} <span class="pac-key">{d.key}</span>
          </span>
          <SourceSelect
            category={cat.key}
            segKey={d.key}
            label={d.label}
            canOmit={!d.required || cats.indexOf(cat) < std}
            source={e.sources[d.key] ?? AUTO}
            columns={props.columns}
            settings={settings}
            onChange={(s) => set({ sources: { ...e.sources, [d.key]: s } })}
          />
        </div>
      ))}
      {e.extra.map((x, i) => (
        <div class="pac-seg extra">
          <input value={x.key} list="pac-keys" placeholder="Schlüssel" aria-label="Segment-Schlüssel" onInput={(ev) => setExtra(i, { key: (ev.target as HTMLInputElement).value.trim().toUpperCase() })} />
          <SourceSelect category={e.category} segKey={x.key} label={x.key} canOmit source={x.source} columns={props.columns} settings={settings} onChange={(source) => setExtra(i, { source })} />
          <button class="btn ghost icon tiny" style={{ gridColumn: 3, gridRow: 1 }} title="Segment entfernen" onClick={() => set({ extra: e.extra.filter((_, j) => j !== i) })}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
      <datalist id="pac-keys">
        {WELL_KNOWN_KEYS.map((k) => (
          <option value={k.key}>{k.label}</option>
        ))}
      </datalist>
      <div class="actions">
        <button class="btn ghost small" onClick={() => set({ extra: [...e.extra, { key: "", source: AUTO }] })}>
          <Icon name="plus" size={14} /> Weiteres Segment
        </button>
        <button class="btn ghost small" onClick={props.onOpenSettings}>
          <Icon name="cog" size={14} /> PAC-ID-Einstellungen
        </button>
      </div>
      <div class="row">
        <Field label="Code">
          <select value={e.symbology} onChange={(ev) => set({ symbology: (ev.target as HTMLSelectElement).value as PacElement["symbology"] })}>
            <option value="qrcode">QR-Code</option>
            <option value="datamatrix">DataMatrix</option>
          </select>
        </Field>
        <Field label="Modulbreite" hint={build?.url && props.box ? `Größe ${mm(props.box.w)} × ${mm(props.box.h)} mm` : "Druckpunkte pro Modul"}>
          <Num value={e.module} onChange={(v) => set({ module: Math.max(1, Math.round(v ?? 3)) })} min={1} max={20} unit="Dots" />
        </Field>
      </div>
      <Field label="PAC-Markierung" hint={e.marker === "none" ? "Die Spezifikation schreibt die Markierung vor." : undefined}>
        <Segmented
          small
          value={e.marker}
          onChange={(v) => set({ marker: v })}
          options={[
            { value: "bottom", label: "Unten" },
            { value: "right", label: "Rechts" },
            { value: "none", label: "Keine" },
          ]}
        />
      </Field>
    </>
  );
}
