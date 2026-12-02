// Automatischer Abnahmetest Phase 1 + 2 + 3 (Chromium, iPhone-Format):
// 1. App laden, Service Worker aktiv  2. Flugmodus  3. komplette Montag-Einheit loggen
// 4. Neustart: Daten noch da  5. Export  6. Export in leerer App einspielen  7. personal.json-Import
// 8. Körpergewicht  9. Bestleistungen  10. Steigerungshinweis, Variante  11. Dashboard  12. Plan-Editor
// 13.–16. Habits: anlegen, am richtigen Tag, abhaken, Check-in, Bilanz, umbenennen, pausieren, Quote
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

/** Einstellungen liegen ab Phase 3 hinter dem Zahnrad auf 'Heute'. */
async function openSettings(p) {
  await p.getByRole('button', { name: 'Heute', exact: true }).click();
  await p.getByRole('button', { name: 'Einstellungen', exact: true }).click();
}

/** Kürzel des heutigen und morgigen Wochentags in Europe/Zurich (Mo … So). */
function weekdayShorts() {
  const names = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const idx = (d) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Zurich', weekday: 'short' }).format(d));
  const now = new Date();
  return { today: names[idx(now)], tomorrow: names[idx(new Date(now.getTime() + 24 * 3600 * 1000))] };
}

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
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await page.getByTestId('kpi-workouts').waitFor();
  assert((await page.getByTestId('kpi-workouts').textContent()) === '1', 'Dashboard lädt offline (1 Einheit)');

  console.log('5. Export (offline)');
  await openSettings(page);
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
  await p2.getByRole('button', { name: 'Heute', exact: true }).click();
  assert((await p2.getByTestId('week-progress').textContent()) === '1 von 4 Einheiten', 'Wochenstand nach Import 1 von 4');

  console.log('7. personal.json-Import (Beispieldatei)');
  const personalPath = join(tmp, 'personal-beispiel.json');
  writeFileSync(personalPath, JSON.stringify({
    kind: 'visiongym-personal', version: 1,
    habits: [{ id: 'habit-test', name: 'Test', period: 'week', targetCount: 1 }],
    goals: [{ id: 'goal-test', title: 'Test', type: 'boolean', deadline: '2027-12-31' }],
  }));
  await openSettings(p2);
  await p2.getByTestId('import-input').setInputFiles(personalPath);
  await p2.getByText('1 Habit und 1 Ziel importiert').waitFor();
  await p2.getByText('1 Einheit · 17 Sätze · 1 Habit · 1 Ziel').waitFor();
  assert(true, 'personal.json ergänzt Habits und Ziele, Trainingsdaten bleiben');

  // ------------------------------------------------------------------ Phase 2
  console.log('8. Körpergewicht auf Heute');
  await p2.getByRole('button', { name: 'Heute', exact: true }).click();
  await p2.getByLabel('Körpergewicht in kg').fill('80,5');
  await p2.getByRole('button', { name: 'Speichern' }).click();
  await p2.getByTestId('bodyweight-week').waitFor();
  assert((await p2.getByTestId('bodyweight-week').textContent()) === '80,5 kg', 'Körpergewicht 80,5 kg für diese Woche gespeichert');
  await p2.getByRole('button', { name: 'Körpergewicht dieser Woche ändern' }).click();
  await p2.getByLabel('Körpergewicht in kg').fill('79');
  await p2.getByRole('button', { name: 'Speichern' }).click();
  await p2.getByTestId('bodyweight-week').filter({ hasText: '79 kg' }).waitFor();
  assert(true, 'Körpergewicht auf Heute korrigiert: 79 kg');

  console.log('9. Bestleistungen im Training (zweite Montag-Einheit)');
  // Erste Montag-Einheit (Schritt 3): Satz 1 = 2,5 kg, Satz 2 = 5 kg (Seitheben Satz 3 = 7,5 kg), Wdh. = repMin.
  // Geplant für diese Einheit (Satz → Eingabe → erwartete Bestleistung):
  const plan2 = {
    'Klimmzüge unterstützt#1': { kg: '0', record: 'Neue Bestleistung: Klimmzüge unterstützt 0 kg × 6' }, // weniger Unterstützung als 2,5
    'Brustgestütztes Rudern#1': { kg: '7,5', record: 'Neue Bestleistung: Brustgestütztes Rudern 7,5 kg × 6' }, // 7,5×6 > 5×6
    'Schrägbank-Brustpresse#1': { reps: '10' }, // 2,5×10 ≈ 3,3 < 5×6 = 6 → keine Bestleistung
    'Schrägbank-Brustpresse#2': { reps: '10', record: 'Neue Bestleistung: Schrägbank-Brustpresse 5 kg × 10' }, // 5×10 ≈ 6,7 > 6
  };
  await p2.getByRole('button', { name: 'Mo – Torso A starten' }).click();
  const count = new Map();
  let lastToast = null;
  for (let guard = 0; guard < 40; guard++) {
    if (await p2.getByText('Alle Sätze sind erledigt.').isVisible()) break;
    await p2.getByTestId('current-exercise').waitFor();
    const name = (await p2.getByTestId('current-exercise').textContent()).trim();
    count.set(name, (count.get(name) ?? 0) + 1);
    const step = plan2[`${name}#${count.get(name)}`] ?? {};
    if (step.kg) await p2.getByLabel('Gewicht in kg').fill(step.kg);
    if (step.reps) await p2.getByLabel('Wiederholungen', { exact: true }).fill(step.reps);
    await p2.getByRole('button', { name: 'Satz speichern' }).click();
    await p2.getByTestId('set-progress').filter({ hasText: `${[...count.values()].reduce((a, b) => a + b, 0)} von` }).waitFor();
    const toast = (await p2.getByTestId('record-toast').count()) ? (await p2.getByTestId('record-toast').textContent()).trim() : null;
    if (step.record) {
      assert(toast === step.record, `Bestleistung: "${toast}"`);
    } else if (toast !== null && toast !== lastToast) {
      throw new Error(`FEHLER: unerwartete Bestleistung bei ${name} Satz ${count.get(name)}: "${toast}"`);
    }
    lastToast = toast;
  }
  assert(true, 'keine falschen Bestleistungen bei den übrigen 14 Sätzen');
  await p2.getByText('Geschafft').locator('..').getByRole('button', { name: 'Einheit beenden' }).click();
  await p2.getByTestId('week-progress').waitFor();

  console.log('10. Steigerungshinweis und Variante wechseln');
  await p2.getByRole('button', { name: 'Do – Torso B starten' }).click();
  await p2.getByRole('button', { name: 'Schrägbank-Brustpresse Satz 1' }).click();
  await p2.getByTestId('increase-hint').waitFor();
  assert((await p2.getByTestId('increase-hint').textContent()).includes('Gewicht erhöhen'), 'Hinweis "Gewicht erhöhen" nach allen Sätzen mit 10 Wdh.');
  await p2.getByRole('button', { name: 'Variante wechseln' }).click();
  await p2.getByTestId('swap-list').getByRole('button', { name: /Einarmiges Lat-Rudern/ }).click();
  await p2.getByTestId('current-exercise').filter({ hasText: 'Einarmiges Lat-Rudern' }).waitFor();
  assert(true, 'Variante gewechselt: Einarmiges Lat-Rudern statt Schrägbank-Brustpresse');
  await p2.getByRole('button', { name: 'Variante ↻' }).click();
  await p2.getByRole('button', { name: 'Zurück zu Schrägbank-Brustpresse' }).click();
  await p2.getByTestId('current-exercise').filter({ hasText: 'Schrägbank-Brustpresse' }).waitFor();
  assert(true, 'Zurück zur ursprünglichen Übung');
  await p2.getByRole('button', { name: 'Einheit verwerfen' }).click();
  await p2.getByTestId('week-progress').waitFor();

  console.log('11. Dashboard');
  await p2.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await p2.getByTestId('kpi-workouts').waitFor();
  assert((await p2.getByTestId('kpi-workouts').textContent()) === '2', 'Dashboard: 2 Einheiten');
  assert((await p2.getByTestId('kpi-records').textContent()) === '3', 'Dashboard: 3 Bestleistungen (Klimmzüge, Rudern, Schrägbank)');
  assert((await p2.getByTestId('volume-total').textContent()) === '34 / 72 Sätze', 'Wochenvolumen 34 / 72 Sätze');
  await p2.getByTestId('overall-progress').waitFor();
  assert(true, `Gesamtentwicklung angezeigt: ${await p2.getByTestId('overall-progress').textContent()}`);
  await p2.getByRole('button', { name: 'Einträge anzeigen und ändern' }).click();
  await p2.getByTestId('bodyweight-entries').getByRole('button', { name: /ändern$/ }).first().click();
  await p2.getByLabel(/^Körpergewicht vom .* ändern$/).fill('78,6');
  await p2.getByTestId('bodyweight-entries').getByRole('button', { name: 'Speichern' }).click();
  await p2.getByTestId('bodyweight-entries').getByText('78,6 kg').waitFor();
  assert(true, 'Körpergewicht im Dashboard korrigiert: 78,6 kg');

  console.log('12. Plan-Editor');
  await openSettings(p2);
  await p2.getByRole('button', { name: 'Plan bearbeiten' }).click();
  await p2.getByRole('button', { name: '+ Neue Übung' }).click();
  await p2.getByLabel('Name der Übung').fill('Wadenheben');
  await p2.getByLabel('Muskelgruppe').fill('Waden');
  await p2.getByRole('button', { name: 'Übung anlegen' }).click();
  await p2.getByRole('button', { name: '+ Trainingstag hinzufügen' }).click();
  await p2.getByLabel('Name des Trainingstags').fill('Extra');
  await p2.getByLabel('Wochentag').selectOption('6');
  await p2.getByRole('button', { name: 'Tag anlegen' }).click();
  await p2.getByRole('button', { name: 'Sa – Extra aufklappen' }).click();
  await p2.getByLabel('Übung zu Extra hinzufügen').selectOption({ label: 'Wadenheben (Waden)' });
  await p2.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await p2.getByText('1 Übung · 2 Sätze').waitFor();
  assert(true, 'Neue Übung und neuer Trainingstag angelegt');
  await p2.getByRole('button', { name: 'Heute', exact: true }).click();
  assert((await p2.getByTestId('week-progress').textContent()) === '2 von 5 Einheiten', 'Wochenstand zählt den neuen Tag: 2 von 5');
  await openSettings(p2);
  await p2.getByRole('button', { name: 'Plan bearbeiten' }).click();
  await p2.getByRole('button', { name: 'Extra entfernen' }).click();
  await p2.getByRole('button', { name: 'Heute', exact: true }).click();
  assert((await p2.getByTestId('week-progress').textContent()) === '2 von 4 Einheiten', 'Tag entfernt: wieder 2 von 4');


  // ------------------------------------------------------------------ Phase 3
  console.log('13. Habit ohne Code-Änderung anlegen – erscheint am richtigen Tag (Abnahme Phase 3)');
  const wd = weekdayShorts();
  async function createHabit(fields) {
    await p2.getByRole('button', { name: 'Habits', exact: true }).click();
    await p2.getByRole('button', { name: '+ Neu' }).click();
    await p2.getByLabel('Name des Habits').fill(fields.name);
    await p2.getByLabel('Ziel pro Periode').fill(String(fields.target ?? 1));
    if (fields.unit) await p2.getByLabel('Einheit').fill(fields.unit);
    if (fields.input) await p2.getByRole('radio', { name: fields.input }).click();
    for (const d of fields.days ?? []) await p2.getByRole('button', { name: `Wochentag ${d}` }).click();
    await p2.getByRole('button', { name: 'Habit anlegen' }).click();
    await p2.getByRole('button', { name: `${fields.name} öffnen` }).waitFor();
  }
  await createHabit({ name: 'Französisch', unit: 'Minuten', input: 'Wert eingeben', days: [wd.today] });
  await createHabit({ name: 'Spanisch', days: [wd.tomorrow] });
  await p2.getByRole('button', { name: 'Heute', exact: true }).click();
  const todayList = p2.getByTestId('habits-today');
  await todayList.getByRole('button', { name: 'Französisch', exact: true }).waitFor();
  assert(true, `Französisch (geplant: ${wd.today}) erscheint heute`);
  assert((await todayList.getByRole('button', { name: 'Spanisch', exact: true }).count()) === 0, `Spanisch (geplant: ${wd.tomorrow}) erscheint heute nicht`);

  console.log('14. Abhaken mit Wert, rückgängig machen, Check-in');
  await todayList.getByRole('button', { name: 'Französisch', exact: true }).click();
  await p2.getByLabel('Französisch: Wert in Minuten').fill('25');
  await todayList.getByRole('button', { name: 'Speichern' }).click();
  await todayList.getByRole('button', { name: 'Französisch (erledigt)' }).waitFor();
  assert((await todayList.getByText('heute 25 Minuten').count()) === 1, 'Französisch mit 25 Minuten abgehakt');
  await todayList.getByRole('button', { name: 'Französisch (erledigt)' }).click(); // Dialog wird bestätigt
  await todayList.getByRole('button', { name: 'Französisch', exact: true }).waitFor();
  assert(true, 'Abhaken rückgängig gemacht');
  await todayList.getByRole('button', { name: 'Französisch', exact: true }).click();
  await p2.getByLabel('Französisch: Wert in Minuten').fill('30');
  await todayList.getByRole('button', { name: 'Speichern' }).click();
  await todayList.getByRole('button', { name: 'Französisch (erledigt)' }).waitFor();

  await createHabit({ name: 'Ohne Tage' });
  await p2.getByRole('button', { name: 'Heute', exact: true }).click();
  assert((await todayList.getByRole('button', { name: 'Ohne Tage', exact: true }).count()) === 0, 'Habit ohne Wochentage erscheint nicht auf "Heute"');

  await createHabit({ name: 'Wochen-Check-in', input: 'Check-in', days: [wd.today] });
  await p2.getByRole('button', { name: 'Heute', exact: true }).click();
  await todayList.getByRole('button', { name: 'Wochen-Check-in', exact: true }).click();
  await p2.getByRole('radio', { name: 'Wohlbefinden 7' }).click();
  await p2.getByLabel('Wichtigste Erkenntnis').fill('Früher schlafen hilft');
  await todayList.getByRole('button', { name: 'Speichern' }).click();
  await todayList.getByText('heute Wohlbefinden 7/10').waitFor();
  assert(true, 'Wochen-Check-in: Wohlbefinden 7/10 mit Erkenntnis gespeichert');

  console.log('15. Habits-Seite: Quote, Serie, Bilanz, Umbenennen ohne Verlust, Pausieren');
  await p2.getByRole('button', { name: 'Habits', exact: true }).click();
  const card = p2.getByRole('button', { name: 'Französisch öffnen' });
  assert((await card.textContent()).includes('1 / 1'), 'Quote diese Woche 1 / 1');
  assert((await card.textContent()).includes('Serie: 1 Woche'), 'Serie: 1 Woche');
  await card.click();
  assert((await p2.getByTestId('balance-detail').textContent()).startsWith('1 von'), `Bilanz: ${await p2.getByTestId('balance-detail').textContent()}`);
  await p2.getByRole('button', { name: 'Bearbeiten' }).click();
  await p2.getByLabel('Name des Habits').fill('Französisch A1');
  await p2.getByRole('button', { name: 'Speichern' }).click();
  await p2.getByRole('heading', { name: 'Französisch A1' }).waitFor();
  assert((await p2.getByTestId('habit-history').textContent()).includes('30 Minuten'), 'umbenannt: Verlauf (30 Minuten) bleibt erhalten');
  await p2.getByRole('button', { name: 'Zurück zu Habits' }).click();
  await p2.getByRole('button', { name: 'Spanisch öffnen' }).click();
  await p2.getByRole('button', { name: 'Pausieren' }).click();
  await p2.getByRole('button', { name: 'Fortsetzen' }).waitFor();
  await p2.getByRole('button', { name: 'Zurück zu Habits' }).click();
  await p2.getByText('Pausiert (1)').waitFor();
  assert(true, 'Spanisch pausiert');

  console.log('16. Dashboard: Habit-Quote');
  await p2.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await p2.getByTestId('habit-quota-avg').waitFor();
  const q = await p2.getByTestId('habit-quota-avg').textContent();
  assert(/^\d+ %$/.test(q), `Habit-Quote angezeigt: ${q}`);

  assert(errors.length === 0, `keine JavaScript-Fehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  console.log('\nAbnahmetest Phase 1 + 2 + 3: bestanden');
} finally {
  await browser?.close();
  server?.kill();
}
