import { expect, test } from "bun:test";
import { sanitizeTemplate } from "../server/settings";
import { migrateElements, type DesignElement } from "../shared/types";
import { codeMatrix } from "../web/src/lib/pacid";

const bar = (symbology: string, extra = {}) => ({ id: "1", type: "barcode", x: 0, y: 0, rotation: 0, symbology, data: "A", module: 3, height: 10, showText: true, ...extra }) as DesignElement;

test("Alte 2D-Codes werden genau einmal umgerechnet, 1D bleibt", () => {
  const once = migrateElements([bar("qrcode"), bar("datamatrix"), bar("code128")]);
  expect(once.map((e: any) => e.module)).toEqual([6, 6, 3]);
  expect(migrateElements(once)).toEqual(once);
  // 1D-Code, der erst nach dem Update zum QR-Code wird, darf nicht verdoppelt werden
  expect((migrateElements([{ ...once[2], symbology: "qrcode" } as DesignElement])[0] as any).module).toBe(3);
});

test("Gespeicherte Vorlagen werden beim Laden umgerechnet", () => {
  expect((sanitizeTemplate({ name: "A", elements: [bar("qrcode")] }).elements[0] as any).module).toBe(6);
});

test("Matrix hat genau ein Pixel pro Modul", () => {
  expect(codeMatrix("A", "qrcode").w).toBe(21);
  expect(codeMatrix("A", "datamatrix").w).toBe(10);
});
