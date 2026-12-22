// Playwright-Durchlauf PAC-ID: Einstellungen, Serie mit Konvention und fester Zuordnung, Druck, ZPL-Datei.
// Braucht einen laufenden Dienst mit einem angelegten Drucker (siehe README, „Testen ohne Drucker“).
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const URL = process.env.ZPL_URL || "http://127.0.0.1:8910/";
mkdirSync("test-results", { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const logs = [];
page.on("pageerror", (e) => logs.push("PAGEERROR: " + e.message));
page.on("console", (m) => m.type() === "error" && logs.push(m.text()));
const ok = (cond, msg) => {
  console.log(cond ? "ok  " : "FEHLER", msg);
  if (!cond) process.exitCode = 1;
};
await page.goto(URL);

// Element ohne Aussteller → Hinweis, von dort in die Einstellungen
await page.click("nav >> text=Designer");
await page.click(".toolbar button:has-text('Leeren')");
await page.click(".toolbar button:has-text('PAC-ID')");
await page.waitForSelector(".props .warn:has-text('Domain')");
await page.click("button:has-text('PAC-ID-Einstellungen')");
await page.fill("label.field:has-text('Domain des Ausstellers') input", "https://pac.beispiel-firma.de/");
await page.click("button:has-text('Kategorie')");
await page.fill("[aria-label='Kategorie-Schlüssel'] >> nth=-1", "-mr");
await page.fill("[aria-label='Bezeichnung der Kategorie'] >> nth=-1", "Mischung");
await page.fill("[aria-label='Segment-Schlüssel'] >> nth=-1", "REZ");
await page.fill("[aria-label='Bezeichnung des Segments'] >> nth=-1", "Rezeptur");
await page.click(".actions-card button:has-text('Speichern') >> visible=true");
await page.waitForSelector(".toast-ok");
await page.waitForTimeout(400);
await page.screenshot({ path: "test-results/30-pac-einstellungen.png", fullPage: true });

// Serie: Spalten werden per Konvention erkannt
await page.click("nav >> text=Designer");
await page.click(".toolbar button:has-text('Serie')");
await page.locator(".paste-target").evaluate((el, text) => {
  const dt = new DataTransfer();
  dt.setData("text/plain", text);
  el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
}, "Artikel-Nr\tCharge\tGebinde\tRezept\tAnzahl\nR-4711\ta/1 ü\t7\tM1\t1\nR-4712\tB2\t\tM2\t2\n");
await page.click(".layers li");
await page.waitForTimeout(500);
const url = () => page.locator(".pac-url").innerText();
ok((await url()) === "HTTPS://PAC.BEISPIEL-FIRMA.DE/-MS/240:R-4711/10:A%2F1%20%C3%BC/21:7", await url());
await page.screenshot({ path: "test-results/31-pac-serie.png" });
await page.click(".designer-tab .print-bar .btn.primary");
await page.waitForSelector(".toast-ok:has-text('3 Serienetiketten')");

// ZPL-Datei statt Druck
await page.click(".designer-tab .more-menu > button");
await page.screenshot({ path: "test-results/32-zpl-menue.png" });
const [dl] = await Promise.all([page.waitForEvent("download"), page.click(".more-items button")]);
await dl.saveAs("test-results/pac.zpl");
ok(dl.suggestedFilename() === "etikett.zpl", dl.suggestedFilename());

// Eigene Kategorie: „Rezept“ passt nicht zur Konvention → gesperrt, dann feste Zuordnung
await page.selectOption("label.field:has-text('Kategorie') select", "-MR");
await page.waitForSelector(".props .warn:has-text('Rezeptur')");
await page.click(".designer-tab .print-bar .btn.primary");
ok(await page.waitForSelector(".toast-err:has-text('Abgebrochen')").then(() => true), "Druck ohne Pflichtsegment abgelehnt");
await page.selectOption("[aria-label='Wert für Rezeptur']", { label: "Spalte Rezept" });
await page.waitForTimeout(400);
ok((await url()) === "HTTPS://PAC.BEISPIEL-FIRMA.DE/-MR/REZ:M1", await url());
await page.selectOption("label.field:has-text('Code') select", "datamatrix");
await page.click("[role=radio]:has-text('Rechts') >> nth=-1");
await page.waitForTimeout(400);
await page.screenshot({ path: "test-results/33-pac-datamatrix.png" });
await page.click(".designer-tab .print-bar .btn.primary");
await page.waitForTimeout(1500);

// Einstellungen überleben einen Neustart der Seite
await page.reload();
await page.click("nav >> text=Einstellungen");
ok((await page.locator(".printer-list li:has-text('PAC-ID')").innerText()).includes("BEISPIEL-FIRMA.DE"), "Domain gespeichert");
ok(logs.length === 0, logs.join("\n") || "keine Konsolenfehler");
await browser.close();
