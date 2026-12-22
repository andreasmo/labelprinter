import { expect, test } from "bun:test";
import { defaultPacSettings, normalizeIssuer, sanitizePacSettings } from "../shared/pacid";
import type { PacElement, PacSettings } from "../shared/types";
import { autoColumn, buildPacId, encodeValue, pacMatrix, scaleRotate } from "../web/src/lib/pacid";
import { rowVars, tableFromText } from "../web/src/lib/vars";

const settings = (p: Partial<PacSettings> = {}): PacSettings => ({ ...defaultPacSettings(), issuer: "METTORIUS.COM", ...p });
const el = (p: Partial<PacElement> = {}): PacElement => ({
  id: "x", type: "pacid", x: 0, y: 0, rotation: 0, symbology: "qrcode", module: 3, marker: "bottom", category: "-MD", sources: {}, extra: [], ...p,
});

test("Beispiel aus der Spezifikation, Spalten per Konvention", () => {
  const t = tableFromText("Seriennummer\tModell\n210263\tbal500\n");
  expect(buildPacId(el(), settings(), rowVars(t, 0))).toEqual({ url: "HTTPS://PAC.METTORIUS.COM/-MD/240:BAL500/21:210263", empty: false, errors: [], warnings: [] });
});

test("Konvention: Schlüssel vor Spaltennamen, Schreibweise egal, eigene Namen", () => {
  const s = settings();
  expect(autoColumn("-MS", "240", "Produktnummer", ["Artikel", "PAC-240"], s)).toBe("PAC-240");
  expect(autoColumn("-MS", "240", "Produktnummer", ["artikel nr."], s)).toBe("artikel nr.");
  expect(autoColumn("-MS", "240", "Produktnummer", ["Rohstoff"], s)).toBeNull();
  s.columnNames["240"] = ["Rohstoff"];
  expect(autoColumn("-MS", "240", "Produktnummer", ["Rohstoff"], s)).toBe("Rohstoff");
});

test("Explizite Zuordnung, fester Text, Weglassen und Zusatzsegment", () => {
  const e = el({
    category: "-MS",
    sources: { "240": { mode: "text", value: "R-{{Nr}}" }, "10": { mode: "column", value: "los" }, "21": { mode: "off" } },
    extra: [{ key: "SMP", source: { mode: "column", value: "Probe" } }],
  });
  const vars = { Nr: "4711", Los: "A1", ID: "nicht verwenden", Probe: "7", _nr: "1" };
  expect(buildPacId(e, settings(), vars).url).toBe("HTTPS://PAC.METTORIUS.COM/-MS/240:R-4711/10:A1/SMP:7");
});

test("Eigene Kategorie", () => {
  const s = sanitizePacSettings({ ...settings(), categories: [{ key: "-mr", name: "Mischung", segments: [{ key: "rez", label: "Rezeptur", required: true }] }] });
  expect(buildPacId(el({ category: "-MR" }), s, { Rezeptur: "R1" }).url).toBe("HTTPS://PAC.METTORIUS.COM/-MR/REZ:R1");
  expect(buildPacId(el({ category: "-MR" }), s, { Andere: "R1" }).errors[0]).toContain("Rezeptur (REZ)");
});

test("Fehlendes und Leeres", () => {
  const s = settings();
  expect(buildPacId(el(), settings({ issuer: "" }), { Modell: "A" }).errors[0]).toContain("Domain");
  expect(buildPacId(el(), s).errors[0]).toContain("Keine Spalte");
  expect(buildPacId(el(), s, { Modell: "", SN: "1" }).errors[0]).toContain("Modellcode (240) ist leer");
  expect(buildPacId(el(), s, { Modell: " ", SN: "" })).toMatchObject({ empty: true, url: "", errors: [] });
  const r = buildPacId(el(), s, { Modell: "A", SN: "" });
  expect(r.url).toEndWith("/-MD/240:A");
  expect(r.warnings[0]).toContain("Seriennummer (21)");
  expect(buildPacId(el({ extra: [{ key: "21", source: { mode: "text", value: "1" } }] }), s, { Modell: "A" }).errors[0]).toContain("doppelt");
  expect(buildPacId(el(), s, { Modell: "A".repeat(260) }).errors[0]).toContain("256");
});

test("Sonderzeichen werden URL-kodiert, ß und Umlaute bleiben erhalten", () => {
  expect(encodeValue("a/b:c*d e%", true)).toBe("A%2FB%3AC%2AD%20E%25");
  expect(decodeURIComponent(encodeValue("Größe µ", true))).toBe("GRößE µ");
  expect(encodeValue("aB", false)).toBe("aB");
});

test("Domain normalisieren", () => {
  expect(normalizeIssuer(" https://pac.Firma.de/ ")).toBe("FIRMA.DE");
  expect(normalizeIssuer("müller.de")).toBe("XN--MLLER-KVA.DE");
  expect(normalizeIssuer("")).toBe("");
  for (const bad of ["firma", "firma.de/pfad", "a b.de", "192.168.1.1", "-x.de", "firma..de"]) expect(() => normalizeIssuer(bad)).toThrow();
});

test("Einstellungen: alte Datei, Doppeltes, Ungültiges", () => {
  expect(sanitizePacSettings(undefined)).toEqual(defaultPacSettings());
  const cat = (key: string, segs = ["A"]) => ({ categories: [{ key, segments: segs.map((k) => ({ key: k })) }] });
  expect(() => sanitizePacSettings(cat("-MS"))).toThrow("gibt es schon");
  expect(() => sanitizePacSettings(cat("MR"))).toThrow("beginnen");
  expect(() => sanitizePacSettings(cat("-MR", ["A", "a"]))).toThrow("doppelt");
  expect(() => sanitizePacSettings(cat("-MR", []))).toThrow("mindestens");
});

test("Markierung: Lage, Abstand und Muster", () => {
  const url = "HTTPS://PAC.METTORIUS.COM/-MD/240:BAL500/21:210263";
  const plain = pacMatrix(url, "qrcode", "none");
  expect([plain.w, plain.h]).toEqual([29, 29]);
  const row = (m: typeof plain, y: number, x = 0, n = m.w) => [...m.data.slice(y * m.w + x, y * m.w + x + n)].map((v) => (v ? "#" : ".")).join("");
  const b = pacMatrix(url, "qrcode", "bottom");
  expect([b.w, b.h]).toEqual([29, 38]);
  for (let y = 29; y < 33; y++) expect(row(b, y)).toBe(".".repeat(29));
  expect(row(b, 33)).toBe("####...###...####............");
  expect(row(b, 35)).toBe("####..#####.#.......#.....#..");
  const r = pacMatrix(url, "qrcode", "right");
  expect([r.w, r.h]).toEqual([38, 29]);
  expect(row(r, 0, 29, 9)).toBe("....####.");
  expect(pacMatrix(url, "datamatrix", "right").w).toBe(26 + 1 + 5);
});

test("Skalieren und Drehen", () => {
  const src = { w: 2, h: 1, data: Uint8Array.from([1, 0]) };
  expect([...scaleRotate(src, 2, 0).data]).toEqual([1, 1, 0, 0, 1, 1, 0, 0]);
  expect(scaleRotate(src, 1, 90)).toEqual({ w: 1, h: 2, data: Uint8Array.from([1, 0]) });
  expect([...scaleRotate(src, 1, 180).data]).toEqual([0, 1]);
  expect([...scaleRotate(src, 1, 270).data]).toEqual([0, 1]);
});

test("Spaltennamen je Kategorie haben Vorrang", () => {
  const s = sanitizePacSettings({ ...settings(), rev: 99, columnNames: { "-MD/REF": ["Resource"], REF: ["Platz"], "x/y/z": ["nein"], "MD/REF": ["nein"] } });
  expect(Object.keys(s.columnNames)).toEqual(["-MD/REF", "REF"]);
  expect(autoColumn("-MD", "REF", "REF", ["Platz", "resource"], s)).toBe("resource");
  expect(autoColumn("-MS", "REF", "REF", ["Platz", "resource"], s)).toBe("Platz");
});

test("Pflichtsegment einer Standardkategorie bewusst weglassen", () => {
  const e = el({ sources: { "240": { mode: "off" } }, extra: [{ key: "REF", source: { mode: "column", value: "Anlage" } }] });
  const r = buildPacId(e, settings(), { Anlage: "R1" });
  expect(r.url).toBe("HTTPS://PAC.METTORIUS.COM/-MD/REF:R1");
  expect(r.warnings[0]).toContain("laut PAC-CAT Pflicht");
});

test("Neue Startwerte kommen genau einmal in alte Einstellungen", () => {
  const old: any = { issuer: "A.DE", columnNames: { "240": ["Rohstoff"], "21": [] } };
  const up = sanitizePacSettings(old);
  expect(up.columnNames).toMatchObject({ "240": ["Rohstoff"], "21": [], "-MS/240": ["TestMedium"], "-MS/21": ["TestMediumStock"], "-MD/7300": ["Resource"] });
  expect(up.categories.map((c) => c.key)).toEqual(["-XSP", "-XPS"]);
  up.categories = [];
  up.columnNames["-MS/21"] = [];
  expect(sanitizePacSettings(up)).toMatchObject({ categories: [], columnNames: { "-MS/21": [] } });
  // Stand 0.4.1: nur die neueren Startwerte kommen dazu, eine selbst angelegte Kategorie bleibt
  const own = { key: "-XSP", name: "Regal", segments: [{ key: "REG", label: "Regal", required: true }] };
  const v2 = sanitizePacSettings({ rev: 2, categories: [own], columnNames: { "21": ["SN", "TestMediumStock"] } });
  expect(v2.categories.map((c) => c.name)).toEqual(["Regal", "Probenset"]);
  expect(v2.columnNames["21"]).toEqual(["SN"]);
});

test("Mitgelieferte Zuordnungen: TestMedium, StoragePlace, PreparedSample, Resource", () => {
  const vars = { TestMedium: "M1", TestMediumStock: "S1", StoragePlace: "L-01", PreparedSample: "P9", Resource: "R7" };
  const id = (p: Partial<PacElement>) => buildPacId(el(p), settings(), vars);
  expect(id({ category: "-MS" }).url).toEndWith("/-MS/240:M1/21:S1");
  expect(id({ category: "-XSP" }).url).toEndWith("/-XSP/7300:L-01");
  expect(id({ category: "-XPS" }).url).toEndWith("/-XPS/7300:P9");
  expect(id({ category: "-MD" }).errors[0]).toContain("Modellcode (240)");
  expect(id({ category: "-MD", sources: { "240": { mode: "off" } } }).url).toEndWith("/-MD/7300:R7");
  // in 0.4.1 von Hand angelegtes Zusatzsegment darf nicht als doppelt gelten
  expect(id({ category: "-MD", sources: { "240": { mode: "off" } }, extra: [{ key: "7300", source: { mode: "auto" } }] })).toMatchObject({ errors: [], url: "HTTPS://PAC.METTORIUS.COM/-MD/7300:R7" });
});
