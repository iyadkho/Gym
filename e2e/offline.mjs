// Automatischer Abnahmetest Phase 1 (Chromium, iPhone-Format):
// 1. App laden, Service Worker aktiv  2. Flugmodus  3. komplette Montag-Einheit loggen
// 4. Neustart: Daten noch da  5. Export  6. Export in leerer App einspielen  7. personal.json-Import
//
// Voraussetzung: `npm run build`. Start: `npm run e2e`.
// Gegen die Live-App: `E2E_URL=https://iyadkho.github.io/Gym/ npm run e2e`.
// Playwright ist im Cloud-Container vorinstalliert (nicht in package.json).

import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const PORT = 4179;
const URL = process.env.E2E_URL ?? `http://localhost:${PORT}/Gym/`;
const tmp = mkdtempSync(join(tmpdir(), 'visiongym-e2e-'));

function assert(cond, msg) {
  if (!cond) throw new Error(`FEHLER: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(URL);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Preview-Server startet nicht');
}

const server = process.env.E2E_URL ? null : spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
let browser;
try {
  if (!process.env.E2E_URL) await waitForServer();
  browser = await chromium.launch();
  const contextOptions = { ...devices['iPhone 13'], timezoneId: 'Europe/Zurich', locale: 'de-CH', acceptDownloads: true };

  console.log('1. App laden und Service Worker aktivieren');
  const ctx = await browser.newContext(contextOptions);
  let page = await ctx.newPage();
  const errors = [];
  const watch = (p) => {
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('dialog', (d) => d.accept());
  };
  watch(page);
  await page.goto(URL);
  await page.getByText('Wochenstand').waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.getByText('Wochenstand').waitFor();
  assert(await page.evaluate(() => !!navigator.serviceWorker.controller), 'Service Worker kontrolliert die Seite');

  console.log('2. Flugmodus');
  await ctx.setOffline(true);
  await page.reload();
  await page.getByText('Wochenstand').waitFor();
  assert(true, 'App startet offline');

  console.log('3. Komplette Montag-Einheit loggen (offline)');
  await page.getByRole('button', { name: 'Mo – Torso A starten' }).click();
  const viewport = page.viewportSize();
  for (let i = 1; i <= 17; i++) {
    await page.getByTestId('current-exercise').waitFor();
    await page.getByRole('button', { name: 'Gewicht plus 2,5 kg' }).click();
    const save = page.getByRole('button', { name: 'Satz speichern' });
    const box = await save.boundingBox();
    if (i === 2) {
      // Zwei-Tap-Regel: Speichern ist auch bei laufendem Timer ohne Scrollen erreichbar (über der Navigationsleiste).
      assert(box && box.y + box.height < viewport.height - 70, 'Satz speichern ist bei laufendem Timer ohne Scrollen sichtbar');
    }
    await save.click();
    if (i === 1) {
      const t = await page.getByTestId('rest-timer').textContent();
      assert(t === '3:00' || t === '2:59', `Pausentimer startet mit 3:00 (Klimmzüge), angezeigt: ${t}`);
    }
  }
  await page.getByText('Alle Sätze sind erledigt.').waitFor();
  assert((await page.getByTestId('set-progress').textContent()) === '17 von 17 Sätzen', '17 von 17 Sätzen geloggt');
  await page.getByText('Geschafft').locator('..').getByRole('button', { name: 'Einheit beenden' }).click();
  await page.getByTestId('week-progress').waitFor();
  assert((await page.getByTestId('week-progress').textContent()) === '1 von 4 Einheiten', 'Wochenstand 1 von 4');

  console.log('4. Neustart der App (offline)');
  await page.close();
  page = await ctx.newPage();
  watch(page);
  await page.goto(URL);
  await page.getByTestId('week-progress').waitFor();
  assert((await page.getByTestId('week-progress').textContent()) === '1 von 4 Einheiten', 'Daten nach Neustart noch da');

  console.log('5. Export (offline)');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Backup exportieren' }).click()]);
  const backupPath = join(tmp, download.suggestedFilename());
  await download.saveAs(backupPath);
  assert(/^visiongym-backup-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename()), `Datei ${download.suggestedFilename()}`);
  await page.getByRole('status').waitFor();
  assert((await page.getByTestId('last-backup').textContent()) !== 'noch keines', 'Datum des letzten Backups gesetzt');

  console.log('6. Export in leerer App einspielen');
  const fresh = await browser.newContext(contextOptions);
  const p2 = await fresh.newPage();
  watch(p2);
  await p2.goto(`${URL}#/einstellungen`);
  await p2.getByTestId('data-counts').waitFor();
  assert((await p2.getByTestId('data-counts').textContent()).startsWith('0 Einheiten · 0 Sätze'), 'neue App ist leer');
  await p2.getByTestId('import-input').setInputFiles(backupPath);
  await p2.getByText('Backup eingespielt').waitFor();
  await p2.getByText('1 Einheit · 17 Sätze').waitFor();
  assert(true, 'Backup eingespielt: 1 Einheit, 17 Sätze');
  await p2.getByRole('button', { name: 'Heute' }).click();
  assert((await p2.getByTestId('week-progress').textContent()) === '1 von 4 Einheiten', 'Wochenstand nach Import 1 von 4');

  console.log('7. personal.json-Import (Beispieldatei)');
  const personalPath = join(tmp, 'personal-beispiel.json');
  writeFileSync(personalPath, JSON.stringify({
    kind: 'visiongym-personal', version: 1,
    habits: [{ id: 'habit-test', name: 'Test', period: 'week', targetCount: 1 }],
    goals: [{ id: 'goal-test', title: 'Test', type: 'boolean', deadline: '2027-12-31' }],
  }));
  await p2.getByRole('button', { name: 'Einstellungen' }).click();
  await p2.getByTestId('import-input').setInputFiles(personalPath);
  await p2.getByText('1 Habit und 1 Ziel importiert').waitFor();
  await p2.getByText('1 Einheit · 17 Sätze · 1 Habit · 1 Ziel').waitFor();
  assert(true, 'personal.json ergänzt Habits und Ziele, Trainingsdaten bleiben');

  assert(errors.length === 0, `keine JavaScript-Fehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  console.log('\nAbnahmetest Phase 1: bestanden');
} finally {
  await browser?.close();
  server?.kill();
}
