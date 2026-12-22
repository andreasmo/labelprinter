// Gemeinsame Typen für Frontend und Server.

/** Standard-Rohdruckport. Zebra lauscht auf 6101 und 9100; 6101 ist bei uns der Standard. */
export const DEFAULT_PORT = 6101;
/** Ports, die „Erkennen“ ausprobiert, wenn der eingetragene abgelehnt wird. */
export const RAW_PORTS = [6101, 9100];

/** Ein logischer Drucker = physischer Drucker (IP) + Etikettenformat + Justage. */
export interface PrinterConfig {
  id: string;
  name: string;
  host: string;
  port: number; // Raw/ZPL-Port, Standard 6101 (alternativ 9100)
  dpi: number; // 152 | 203 | 300 | 600
  widthMm: number;
  heightMm: number;
  /** ^LS – horizontale Verschiebung in Dots (positiv = nach links) */
  labelShift: number;
  /** ^LT – vertikale Verschiebung in Dots (-120..120) */
  labelTop: number;
  /** ~SD – Schwärzung 0..30, null = Druckereinstellung lassen */
  darkness: number | null;
  /** ^PR – Druckgeschwindigkeit in Zoll/s, null = lassen */
  speed: number | null;
  /** ^MT – T = Thermotransfer, D = Thermodirekt, null = lassen */
  mediaType: "T" | "D" | null;
  /** ^POI – Ausdruck um 180° drehen */
  rotate180: boolean;
  /** Grafikkompression im ^GFA-Befehl */
  encoding: "acs" | "z64";
  notes?: string;
}

export type DesignElementType = "text" | "barcode" | "box" | "image" | "pacid";

export interface DesignElementBase {
  id: string;
  type: DesignElementType;
  /** Position linke obere Ecke in mm */
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
}

export interface TextElement extends DesignElementBase {
  type: "text";
  text: string;
  /** Schrifthöhe in mm (Versalhöhe ~ 0,7 davon) */
  size: number;
  font: string;
  bold: boolean;
  italic: boolean;
  /** 0 = keine Begrenzung, sonst Umbruchbreite in mm */
  maxWidth: number;
  align: "left" | "center" | "right";
  inverse: boolean;
}

export interface BarcodeElement extends DesignElementBase {
  type: "barcode";
  symbology: "code128" | "ean13" | "code39" | "qrcode" | "datamatrix" | "gs1-128" | "interleaved2of5";
  data: string;
  /** Modulbreite in Dots (ganzzahlig = scharf) */
  module: number;
  /** Fehlt bei Elementen von vor 0.4.1: dort druckten 2D-Codes doppelt so breit wie in module angegeben (siehe migrateElements) */
  moduleUnit?: "dots";
  /** Balkenhöhe in mm (bei 2D ignoriert) */
  height: number;
  showText: boolean;
}

export interface BoxElement extends DesignElementBase {
  type: "box";
  width: number;
  height: number;
  /** Linienstärke in mm, 0 = gefüllt */
  thickness: number;
  radius: number;
}

export interface ImageElement extends DesignElementBase {
  type: "image";
  /** data:-URL */
  src: string;
  width: number;
  /** Höhe ergibt sich aus Seitenverhältnis wenn 0 */
  height: number;
  dither: DitherMethod;
  threshold: number;
}

/** Woher der Wert eines PAC-ID-Segments kommt. „auto“ = Spalte per Namenskonvention suchen. */
export type PacSource = { mode: "auto" } | { mode: "column"; value: string } | { mode: "text"; value: string } | { mode: "off" };

export interface PacElement extends DesignElementBase {
  type: "pacid";
  symbology: "qrcode" | "datamatrix";
  /** Modulbreite in Dots */
  module: number;
  /** Lage der von der Spezifikation verlangten PAC-Markierung */
  marker: "bottom" | "right" | "none";
  /** Kategorie-Schlüssel, z. B. "-MS" */
  category: string;
  /** Segment-Schlüssel → Quelle; fehlt ein Eintrag, gilt „auto“ */
  sources: Record<string, PacSource>;
  /** Zusätzliche Segmente hinter denen der Kategorie */
  extra: { key: string; source: PacSource }[];
}

export type DesignElement = TextElement | BarcodeElement | BoxElement | ImageElement | PacElement;

export interface PacSegmentDef {
  key: string;
  label: string;
  required: boolean;
}

export interface PacCategory {
  key: string;
  name: string;
  segments: PacSegmentDef[];
}

/** Übergreifende PAC-ID-Einstellungen */
export interface PacSettings {
  /** Stand der mitgelieferten Startwerte; ältere Einstellungen werden beim Laden einmalig ergänzt */
  rev: number;
  /** Domain des Ausstellers ohne „PAC.“, z. B. "FIRMA.DE" */
  issuer: string;
  /** Werte in Großbuchstaben umwandeln (kleinerer QR-Code) */
  uppercase: boolean;
  /** Eigene Kategorien zusätzlich zu den Standardkategorien */
  categories: PacCategory[];
  /** Segment-Schlüssel („240“) oder Kategorie/Segment („-MD/240“, hat Vorrang) → Spaltennamen, die automatisch zugeordnet werden */
  columnNames: Record<string, string[]>;
}

/** Datentabelle für Serienetiketten: Spaltennamen sind die Variablen ({{Spalte}}). */
export interface DataTable {
  columns: string[];
  rows: string[][];
}

export interface Template {
  id: string;
  name: string;
  elements: DesignElement[];
  /** Optional: gespeicherte Seriendaten */
  data?: DataTable;
  /** Spalte, die die Anzahl Etiketten pro Zeile angibt */
  qtyColumn?: string | null;
  updatedAt?: string;
}

export interface Settings {
  version: 1;
  printers: PrinterConfig[];
  templates: Template[];
  pacId: PacSettings;
}

export type DitherMethod = "threshold" | "floyd" | "atkinson" | "bayer";

export interface ServerInfo {
  name: string;
  version: string;
  mode: "local" | "server";
  readonly: boolean;
  dataFile: string;
}

export interface PrinterStatus {
  ok: boolean;
  reachable: boolean;
  error?: string;
  paperOut?: boolean;
  paused?: boolean;
  headOpen?: boolean;
  ribbonOut?: boolean;
  thermalTransfer?: boolean;
  formatsInBuffer?: number;
  labelsRemaining?: number;
  raw?: string;
}

export interface ProbeResult {
  ok: boolean;
  error?: string;
  model?: string;
  firmware?: string;
  dpi?: number;
  printWidthDots?: number;
  labelLengthDots?: number;
  /** Port, auf dem der Drucker tatsächlich geantwortet hat (kann vom angefragten abweichen) */
  port?: number;
  raw?: string;
}

export function newPrinter(): PrinterConfig {
  return {
    id: crypto.randomUUID(),
    name: "Neuer Drucker",
    host: "",
    port: DEFAULT_PORT,
    dpi: 203,
    widthMm: 100,
    heightMm: 50,
    labelShift: 0,
    labelTop: 0,
    darkness: null,
    speed: null,
    mediaType: "T",
    rotate180: false,
    encoding: "acs",
  };
}

/** 2D-Codes von vor 0.4.1 auf echte Dots umrechnen, damit sie gleich groß drucken wie bisher. */
export function migrateElements(elements: DesignElement[]): DesignElement[] {
  return elements.map((e) => {
    if (e?.type !== "barcode" || e.moduleUnit === "dots") return e;
    const twoD = e.symbology === "qrcode" || e.symbology === "datamatrix";
    return { ...e, module: twoD ? Math.max(1, Math.round(e.module)) * 2 : e.module, moduleUnit: "dots" };
  });
}

export function mmToDots(mm: number, dpi: number): number {
  return Math.round((mm * dpi) / 25.4);
}

export function labelDots(p: Pick<PrinterConfig, "widthMm" | "heightMm" | "dpi">) {
  return { w: mmToDots(p.widthMm, p.dpi), h: mmToDots(p.heightMm, p.dpi) };
}
