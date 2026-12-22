// PAC-ID / PAC-CAT: Standardkategorien, Spaltenkonvention und Prüfung der Einstellungen (Frontend + Server).
// Spezifikation: https://github.com/ApiniLabs/PAC-ID und https://github.com/ApiniLabs/PAC-CAT
import type { PacCategory, PacSegmentDef, PacSettings } from "./types";

const seg = (key: string, label: string, required = false): PacSegmentDef => ({ key, label, required });
const dataSegments = () => [seg("21", "ID", true)];
const processorSegments = () => [seg("21", "Instanz", true), seg("240", "Systemcode")];

/** Vordefinierte Kategorien aus PAC-CAT; die Reihenfolge der Segmente ist Teil der Spezifikation. */
export const STANDARD_CATEGORIES: PacCategory[] = [
  {
    key: "-MS",
    name: "Substanz, Probe, Produkt",
    segments: [seg("240", "Produktnummer", true), seg("10", "Charge"), seg("20", "Gebindegröße"), seg("21", "Gebindenummer"), seg("250", "Aliquot")],
  },
  { key: "-MD", name: "Gerät", segments: [seg("240", "Modellcode", true), seg("21", "Seriennummer")] },
  {
    key: "-MC",
    name: "Verbrauchsmaterial",
    segments: [seg("240", "Produktcode", true), seg("10", "Charge"), seg("20", "Packungsgröße"), seg("21", "Seriennummer"), seg("250", "Aliquot")],
  },
  {
    key: "-MX",
    name: "Sonstiges Material",
    segments: [seg("240", "Produktcode", true), seg("10", "Charge"), seg("20", "Packungsgröße"), seg("21", "Seriennummer"), seg("250", "Aliquot")],
  },
  { key: "-DR", name: "Ergebnis, Bericht, CoA", segments: dataSegments() },
  { key: "-DM", name: "Methode, Rezept, SOP", segments: dataSegments() },
  { key: "-DC", name: "Kalibrierung", segments: dataSegments() },
  { key: "-DP", name: "Fortschritt, Live-Daten", segments: dataSegments() },
  { key: "-DS", name: "Stammdaten, Datenblatt", segments: dataSegments() },
  { key: "-DX", name: "Sonstige Daten", segments: dataSegments() },
  { key: "-PS", name: "Software", segments: processorSegments() },
  { key: "-PX", name: "Sonstiges System", segments: processorSegments() },
  { key: "-X", name: "Sonstiges", segments: dataSegments() },
];

/** Empfohlene Segment-Schlüssel (GS1 Application Identifier und PAC-ID-COMMONS) */
export const WELL_KNOWN_KEYS: { key: string; label: string }[] = [
  { key: "01", label: "GTIN" },
  { key: "10", label: "Charge" },
  { key: "20", label: "Produktvariante" },
  { key: "21", label: "Seriennummer" },
  { key: "240", label: "Produktnummer" },
  { key: "250", label: "Sekundäre Seriennummer" },
  { key: "RNA", label: "Lauf-ID (absolut)" },
  { key: "RNR", label: "Lauf-ID (relativ)" },
  { key: "SMP", label: "Proben-ID" },
  { key: "EXP", label: "Experiment-ID" },
  { key: "RST", label: "Ergebnis-ID" },
  { key: "MTD", label: "Methoden-ID" },
  { key: "RPT", label: "Berichts-ID" },
  { key: "TS", label: "Zeitstempel" },
  { key: "V", label: "Version" },
];

/** Aktueller Stand der Startwerte. Neue Startwerte: Nummer erhöhen und in ADDED_NAMES bzw. ADDED_CATEGORIES eintragen. */
const REV = 3;
const ADDED_NAMES: { rev: number; key: string; names: string[] }[] = [
  { rev: 3, key: "-MS/240", names: ["TestMedium"] },
  { rev: 3, key: "-MS/21", names: ["TestMediumStock"] },
  { rev: 3, key: "-XSP/7300", names: ["StoragePlace"] },
  { rev: 3, key: "-XPS/7300", names: ["PreparedSample"] },
  { rev: 3, key: "-MD/7300", names: ["Resource"] },
];
/** Mitgelieferte eigene Kategorien (keine PAC-CAT-Standardkategorien), lassen sich ändern und löschen */
const ADDED_CATEGORIES: { rev: number; category: PacCategory }[] = [
  { rev: 3, category: { key: "-XSP", name: "Lagerplatz", segments: [seg("7300", "Lagerplatz", true)] } },
  { rev: 3, category: { key: "-XPS", name: "Probenset", segments: [seg("7300", "Probenset", true)] } },
];

function upgradeCategories(categories: PacCategory[], from: number): PacCategory[] {
  const added = ADDED_CATEGORIES.filter((a) => a.rev > from && !categories.some((c) => c.key === a.category.key));
  return [...categories, ...added.map((a) => structuredClone(a.category))];
}

/** Ergänzt Startwerte, die nach dem gespeicherten Stand dazugekommen sind; später Gelöschtes kommt nicht zurück. */
function upgradeNames(columnNames: Record<string, string[]>, from: number) {
  if (from === 2) {
    // 0.4.1 hatte diese Namen für alle Kategorien eingetragen, sie gelten aber nur für -MS
    for (const [key, name] of [["240", "TestMedium"], ["21", "TestMediumStock"]])
      if (columnNames[key]) columnNames[key] = columnNames[key].filter((n) => n !== name);
  }
  for (const a of ADDED_NAMES) {
    if (a.rev <= from) continue;
    const have = columnNames[a.key] ?? [];
    const lower = have.map((n) => n.toLowerCase());
    columnNames[a.key] = [...have, ...a.names.filter((n) => !lower.includes(n.toLowerCase()))];
  }
  return columnNames;
}

export function defaultPacSettings(): PacSettings {
  return {
    rev: REV,
    issuer: "",
    uppercase: true,
    categories: upgradeCategories([], 1),
    columnNames: upgradeNames({
      "240": ["Produktnummer", "Artikelnummer", "Artikel-Nr", "Artikel", "Materialnummer", "Material-Nr", "Modell", "Produkt", "Material"],
      "10": ["Charge", "Chargennummer", "Chargen-Nr", "Batch", "Lot"],
      "20": ["Gebindegröße", "Packungsgröße"],
      "21": ["Seriennummer", "Serien-Nr", "SN", "Gebindenummer", "Gebinde-Nr", "Gebinde", "Behälter", "Container", "ID"],
      "250": ["Aliquot"],
    }, 1),
  };
}

export const SEGMENT_KEY_RE = /^[A-Z0-9][A-Z0-9+-]*$/;
export const CATEGORY_KEY_RE = /^-[A-Z][A-Z0-9+-]*$/;

/** Akzeptiert auch „https://pac.firma.de/“ und liefert „FIRMA.DE“. Leer bleibt leer, Ungültiges wirft. */
export function normalizeIssuer(input: string): string {
  const s = input
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "")
    .replace(/^pac\./i, "");
  if (!s) return "";
  const bad = new Error(`„${input.trim()}“ ist keine gültige Domain (Beispiel: firma.de)`);
  if (/[\s/:?#@\\%]/.test(s)) throw bad;
  let host: string;
  try {
    host = new URL(`https://${s}`).hostname; // wandelt Umlautdomains in Punycode um
  } catch {
    throw bad;
  }
  const labels = host.split(".");
  if (labels.length < 2 || /^[\d.]+$/.test(host) || host.length > 249 || !labels.every((l) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(l))) throw bad;
  return host.toUpperCase();
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown, max: number): any[] => (Array.isArray(v) ? v.slice(0, max) : []);

export function sanitizePacSettings(raw: any): PacSettings {
  const def = defaultPacSettings();
  if (!raw || typeof raw !== "object") return def;

  const taken = new Set(STANDARD_CATEGORIES.map((c) => c.key));
  const categories = list(raw.categories, 100).map((c): PacCategory => {
    const key = text(c?.key, 20).toUpperCase();
    if (!CATEGORY_KEY_RE.test(key)) throw new Error(`Kategorie „${key}“: Der Schlüssel muss mit „-“ und einem Buchstaben beginnen, z. B. -MR`);
    if (taken.has(key)) throw new Error(`Kategorie ${key} gibt es schon`);
    taken.add(key);
    const used = new Set<string>();
    const segments = list(c?.segments, 30).map((s): PacSegmentDef => {
      const k = text(s?.key, 20).toUpperCase();
      if (!SEGMENT_KEY_RE.test(k)) throw new Error(`Kategorie ${key}: Segment-Schlüssel „${k}“ ist ungültig (erlaubt: A–Z, 0–9, - und +)`);
      if (used.has(k)) throw new Error(`Kategorie ${key}: Segment ${k} ist doppelt`);
      used.add(k);
      return { key: k, label: text(s?.label, 100) || k, required: !!s?.required };
    });
    if (!segments.length) throw new Error(`Kategorie ${key} braucht mindestens ein Segment`);
    return { key, name: text(c?.name, 100) || key, segments };
  });

  const rev = Number(raw.rev) || 1;
  let columnNames = def.columnNames;
  if (raw.columnNames && typeof raw.columnNames === "object") {
    columnNames = {};
    for (const [k, names] of Object.entries(raw.columnNames).slice(0, 200)) {
      const key = k.trim().toUpperCase();
      const [cat, seg] = key.includes("/") ? key.split("/", 2) : [null, key];
      if (SEGMENT_KEY_RE.test(seg) && (cat === null || CATEGORY_KEY_RE.test(cat))) columnNames[key] = list(names, 50).map((n) => text(n, 200)).filter(Boolean);
    }
    upgradeNames(columnNames, rev);
  }
  return { rev: REV, issuer: normalizeIssuer(text(raw.issuer, 300)), uppercase: raw.uppercase !== false, categories: upgradeCategories(categories, rev), columnNames };
}
