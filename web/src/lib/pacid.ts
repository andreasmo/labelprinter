// PAC-ID aus Zeilendaten bauen und als 2D-Code mit PAC-Markierung rastern. DOM-frei, damit testbar.
import bwipjs from "bwip-js/browser";
import { SEGMENT_KEY_RE, STANDARD_CATEGORIES } from "../../../shared/pacid";
import type { PacCategory, PacElement, PacSegmentDef, PacSettings, PacSource } from "../../../shared/types";
import { blitOr, createMono, type Mono } from "./raster";
import { applyVars, type Vars } from "./vars";

export interface PacBuild {
  /** Fertige PAC-ID, leer wenn errors gefüllt ist oder die Zeile keine Werte hat */
  url: string;
  /** Alle Segmente dieser Zeile sind leer → Element auslassen */
  empty: boolean;
  errors: string[];
  warnings: string[];
}

export function allCategories(s: PacSettings): PacCategory[] {
  return [...STANDARD_CATEGORIES, ...s.categories];
}

/**
 * Segmente einer Kategorie. Standardkategorien bekommen zusätzlich die Segmente, für die in den Einstellungen
 * Spaltennamen je Kategorie gepflegt sind („-MD/7300“), sofern sie nicht schon von Hand am Element hängen.
 */
export function categorySegments(cat: PacCategory, s: PacSettings, extra: PacElement["extra"]): PacSegmentDef[] {
  if (!STANDARD_CATEGORIES.includes(cat)) return cat.segments;
  const added = Object.entries(s.columnNames)
    .filter(([k, names]) => k.startsWith(`${cat.key}/`) && names.length)
    .map(([k, names]): PacSegmentDef => ({ key: k.slice(cat.key.length + 1), label: names[0], required: false }))
    .filter((d) => ![...cat.segments, ...extra].some((x) => x.key === d.key));
  return [...cat.segments, ...added];
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Spalte per Konvention: Segment-Schlüssel („240“, „PAC-240“), dann gepflegte Spaltennamen, dann Bezeichnung. */
export function autoColumn(category: string, key: string, label: string, columns: string[], s: PacSettings): string | null {
  for (const cand of [key, `PAC${key}`, ...(s.columnNames[`${category}/${key}`] ?? []), ...(s.columnNames[key] ?? []), label]) {
    const n = norm(cand);
    const hit = n && columns.find((c) => norm(c) === n);
    if (hit) return hit;
  }
  return null;
}

/** Zeichen, die in einem Segment-Wert nicht stehen dürfen, werden URL-kodiert (auch „:“, „/“ und „*“). */
export function encodeValue(value: string, uppercase: boolean): string {
  // Nur a–z: toUpperCase() würde z. B. „ß“ zu „SS“ verändern
  const v = uppercase ? value.replace(/[a-z]+/g, (m) => m.toUpperCase()) : value;
  return v.replace(/[^A-Za-z0-9\-+._$!'(),]/gu, (c) =>
    [...new TextEncoder().encode(c)].map((b) => "%" + b.toString(16).toUpperCase().padStart(2, "0")).join(""),
  );
}

export function buildPacId(e: PacElement, s: PacSettings, vars: Vars = {}): PacBuild {
  const errors: string[] = [];
  const warnings: string[] = [];
  const done = (url = "", empty = false): PacBuild => ({ url, empty, errors, warnings });

  if (!s.issuer) errors.push("PAC-ID: In den Einstellungen fehlt die Domain des Ausstellers");
  const cat = allCategories(s).find((c) => c.key === e.category);
  if (!cat) {
    errors.push(`PAC-ID: Kategorie ${e.category} ist nicht angelegt`);
    return done();
  }

  const columns = Object.keys(vars).filter((k) => !k.startsWith("_"));
  const segments = [
    ...categorySegments(cat, s, e.extra).map((d) => ({ ...d, source: e.sources[d.key] ?? ({ mode: "auto" } as PacSource) })),
    ...e.extra.map((x) => ({ key: x.key, label: x.key, required: false, source: x.source })),
  ];
  const seen = new Set<string>();
  const parts: string[] = [];
  const blank: typeof segments = [];
  const encoded = new Set<string>();

  for (const g of segments) {
    const title = g.label === g.key ? g.key : `${g.label} (${g.key})`;
    if (!SEGMENT_KEY_RE.test(g.key)) {
      errors.push(`PAC-ID: Segment-Schlüssel „${g.key}“ ist ungültig (erlaubt: A–Z, 0–9, - und +)`);
      continue;
    }
    if (seen.has(g.key)) {
      errors.push(`PAC-ID: Segment ${g.key} ist doppelt`);
      continue;
    }
    seen.add(g.key);

    let value = "";
    if (g.source.mode === "auto") {
      const col = autoColumn(cat.key, g.key, g.label, columns, s);
      if (col == null) {
        if (g.required) errors.push(`PAC-ID: Keine Spalte für ${title} gefunden`);
        continue;
      }
      value = vars[col];
    } else if (g.source.mode === "column") {
      const want = g.source.value.trim().toLowerCase();
      const col = columns.find((c) => c.toLowerCase() === want);
      if (col == null) {
        errors.push(`PAC-ID: Spalte „${g.source.value}“ für ${title} gibt es nicht`);
        continue;
      }
      value = vars[col];
    } else if (g.source.mode === "text") {
      const r = applyVars(g.source.value, vars);
      if (r.missing.length) {
        errors.push(`PAC-ID: Unbekannte Variable: ${r.missing.map((m) => `{{${m}}}`).join(", ")}`);
        continue;
      }
      value = r.text;
    } else {
      // Von PAC-CAT verlangte Segmente lassen sich bewusst weglassen, selbst definierte Pflichtsegmente nicht
      if (g.required && STANDARD_CATEGORIES.includes(cat)) warnings.push(`${title} ist laut PAC-CAT Pflicht und wird weggelassen.`);
      else if (g.required) errors.push(`PAC-ID: ${title} ist Pflicht`);
      continue;
    }

    value = value.trim();
    if (!value) {
      blank.push(g);
      continue;
    }
    const enc = encodeValue(value, s.uppercase);
    if (enc.includes("%")) for (const c of value) if (encodeValue(c, false).startsWith("%")) encoded.add(c);
    parts.push(`${g.key}:${enc}`);
  }

  if (errors.length) return done();
  if (!parts.length) {
    // wie bei Text und Barcode: Zeile ohne Werte → Element auslassen
    if (blank.length) return done("", true);
    errors.push("PAC-ID: Es ist kein Segment zugeordnet");
    return done();
  }
  for (const g of blank) {
    if (g.required) errors.push(`PAC-ID: ${g.label} (${g.key}) ist leer`);
    else warnings.push(`${g.label === g.key ? g.key : `${g.label} (${g.key})`} ist in dieser Zeile leer und fehlt in der PAC-ID.`);
  }
  const identifier = [cat.key, ...parts].join("/");
  if (identifier.length > 256) errors.push(`PAC-ID: ${identifier.length} Zeichen, erlaubt sind höchstens 256`);
  if (errors.length) return done();

  const url = `HTTPS://PAC.${s.issuer}/${identifier}`;
  if (encoded.size) warnings.push(`Zeichen ${[...encoded].map((c) => (c === " " ? "Leerzeichen" : `„${c}“`)).join(", ")} werden URL-kodiert (%…).`);
  if (!/^[0-9A-Z $%*+\-./:]+$/.test(url)) warnings.push("Kleinbuchstaben oder Zeichen wie _ ( ) machen den QR-Code größer.");
  if (s.issuer.length + identifier.length > 100) warnings.push("Länger als die empfohlenen 100 Zeichen, der Code wird groß.");
  return done(url);
}

// 5×5-Felder der vorgeschriebenen Markierung „PAC“, aufgefüllt mit Punkten
const MARKER = {
  P: ["####.", "#...#", "####.", "#....", "#...."],
  A: [".###.", "#...#", "#####", "#...#", "#...#"],
  C: [".####", "#....", "#....", "#....", ".####"],
  ".": [".....", ".....", "..#..", ".....", "....."],
};

/** QR-Code oder DataMatrix ohne Ruhezone, 1 Pixel = 1 Modul. */
export function codeMatrix(text: string, symbology: "qrcode" | "datamatrix"): Mono {
  const raw = (bwipjs as any).raw({ bcid: symbology, text, ...(symbology === "qrcode" ? { eclevel: "M" } : {}) })[0] as { pixs: ArrayLike<number>; pixx: number; pixy: number };
  return { w: raw.pixx, h: raw.pixy, data: Uint8Array.from(raw.pixs, (v) => (v ? 1 : 0)) };
}

/** 2D-Code plus Markierung, 1 Pixel = 1 Modul. Die Ruhezone um das Ganze ist nicht enthalten. */
export function pacMatrix(url: string, symbology: PacElement["symbology"], marker: PacElement["marker"]): Mono {
  const code = codeMatrix(url, symbology);
  if (marker === "none") return code;
  const { w, h } = code;
  const gap = symbology === "qrcode" ? 4 : 1; // Abstand = Ruhezone des Codes
  const side = gap + 5;
  const m = createMono(w + (marker === "right" ? side : 0), h + (marker === "bottom" ? side : 0));
  blitOr(m, code, 0, 0);
  const count = Math.floor(((marker === "right" ? h : w) + 1) / 6);
  for (let i = 0; i < count; i++) {
    const glyph = MARKER[("PAC"[i] ?? ".") as keyof typeof MARKER];
    const ox = marker === "right" ? w + gap : i * 6;
    const oy = marker === "right" ? i * 6 : h + gap;
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if (glyph[y][x] === "#") m.data[(oy + y) * m.w + ox + x] = 1;
  }
  return m;
}

/** Ganzzahlig vergrößern und in 90°-Schritten im Uhrzeigersinn drehen (pixelgenau). */
export function scaleRotate(src: Mono, k: number, rotation: 0 | 90 | 180 | 270): Mono {
  const swap = rotation % 180 !== 0;
  const out = createMono((swap ? src.h : src.w) * k, (swap ? src.w : src.h) * k);
  for (let y = 0; y < out.h; y++)
    for (let x = 0; x < out.w; x++) {
      const mx = Math.floor(x / k);
      const my = Math.floor(y / k);
      const [sx, sy] =
        rotation === 90 ? [my, src.h - 1 - mx] : rotation === 180 ? [src.w - 1 - mx, src.h - 1 - my] : rotation === 270 ? [src.w - 1 - my, mx] : [mx, my];
      out.data[y * out.w + x] = src.data[sy * src.w + sx];
    }
  return out;
}

export function pacMono(e: PacElement, url: string): Mono {
  return scaleRotate(pacMatrix(url, e.symbology, e.marker), Math.max(1, Math.round(e.module)), e.rotation);
}
