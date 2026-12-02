import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { backupRepo } from '../../data/backupRepo';
import { SCHEMA_VERSION } from '../../data/db';
import { settingsRepo, SETTING_KEYS } from '../../data/settingsRepo';
import { backupFileName, detectImport } from '../../domain/backup';
import { formatShortDate, toZurichDate } from '../../domain/dates';
import { navigate } from '../../app/navigation';
import { Button, Card, Screen, SectionTitle } from '../../ui/components';

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

type Message = { tone: 'ok' | 'error'; text: string } | null;

export function SettingsScreen() {
  const lastBackupAt = useLiveQuery(() => settingsRepo.get<string>(SETTING_KEYS.lastBackupAt), []);
  const counts = useLiveQuery(() => backupRepo.counts(), []);
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(null));
  }, []);

  async function exportBackup() {
    setBusy(true);
    setMessage(null);
    try {
      const now = new Date();
      const data = await backupRepo.exportAll(now);
      const name = backupFileName(toZurichDate(now));
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const file = new File([blob], name, { type: 'application/json' });

      // iPhone: Teilen-Menü öffnen ("In Dateien sichern"). Sonst normaler Download.
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'VisionGym-Backup' });
        } catch (err) {
          if ((err as DOMException).name === 'AbortError') {
            setMessage({ tone: 'error', text: 'Export abgebrochen.' });
            return;
          }
          throw err;
        }
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
      await backupRepo.markBackupDone(now);
      setMessage({ tone: 'ok', text: `Backup "${name}" erstellt.` });
    } catch (err) {
      setMessage({ tone: 'error', text: `Export fehlgeschlagen: ${(err as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  async function importFile(file: File) {
    setBusy(true);
    setMessage(null);
    try {
      let json: unknown;
      try {
        json = JSON.parse(await file.text());
      } catch {
        setMessage({ tone: 'error', text: 'Die Datei ist kein gültiges JSON.' });
        return;
      }
      const detected = detectImport(json, SCHEMA_VERSION);
      if (detected.kind === 'invalid') {
        setMessage({ tone: 'error', text: detected.error });
        return;
      }
      if (detected.kind === 'backup') {
        const t = detected.file.tables;
        const ok = window.confirm(
          `Backup vom ${formatShortDate(toZurichDate(new Date(detected.file.exportedAt)))} einspielen?\n\n` +
            `${t.workouts.length} Einheiten, ${t.setLogs.length} Sätze, ${t.habits.length} Habits, ${t.goals.length} Ziele.\n\n` +
            'ALLE aktuellen Daten in der App werden dabei ersetzt.',
        );
        if (!ok) return;
        await backupRepo.replaceWithBackup(detected.file);
        setMessage({ tone: 'ok', text: 'Backup eingespielt. Alle Daten wurden ersetzt.' });
      } else if (detected.kind === 'update') {
        const ok = window.confirm(
          `Update einspielen?\n\n${detected.file.habits.length} Habits werden angepasst (z. B. Wochentage). ` +
            'Nur die Felder in der Datei ändern sich, Einträge und übrige Einstellungen bleiben.',
        );
        if (!ok) return;
        const res = await backupRepo.applyUpdate(detected.file);
        setMessage({
          tone: res.missing.length ? 'error' : 'ok',
          text:
            `${plural(res.updated.length, 'Habit', 'Habits')} aktualisiert.` +
            (res.missing.length ? ` Nicht gefunden (zuerst personal.json importieren?): ${res.missing.join(', ')}.` : ''),
        });
      } else {
        const ok = window.confirm(
          `personal.json importieren?\n\nNeue Einträge werden angelegt. Bestehende werden nur dort ergänzt, wo noch etwas fehlt – ` +
            'deine Änderungen in der App bleiben erhalten. Trainingsdaten bleiben unverändert.',
        );
        if (!ok) return;
        const res = await backupRepo.importPersonal(detected.file);
        setMessage({
          tone: 'ok',
          text:
            `personal.json importiert: ${res.added} neu, ${res.completed} ergänzt. ` +
            `(${plural(res.habits, 'Habit', 'Habits')}, ${plural(res.goals, 'Ziel', 'Ziele')}` +
            `${res.routines ? `, ${plural(res.routines, 'Routine', 'Routinen')} mit ${res.steps} Schritten` : ''}` +
            `${res.adhkar ? `, ${res.adhkar} Adhkar` : ''})`,
        });
      }
    } catch (err) {
      setMessage({ tone: 'error', text: `Import fehlgeschlagen: ${(err as Error).message}` });
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  return (
    <Screen title="Einstellungen" back={{ label: 'Heute', onClick: () => navigate('heute') }}>
      <Card>
        <SectionTitle>Trainingsplan</SectionTitle>
        <p className="text-sm text-muted">Übungen, Trainingstage, Reihenfolge, Sätze und Supersätze bearbeiten.</p>
        <Button variant="secondary" size="lg" className="w-full mt-4" onClick={() => navigate('einstellungen', 'plan')}>
          Plan bearbeiten
        </Button>
      </Card>

      <Card>
        <SectionTitle>Backup</SectionTitle>
        <p className="text-muted">
          Letztes Backup:{' '}
          <span className="text-ink font-medium" data-testid="last-backup">
            {lastBackupAt ? formatShortDate(toZurichDate(new Date(lastBackupAt))) : 'noch keines'}
          </span>
        </p>
        <p className="text-sm text-muted mt-2">
          Exportiert alle Daten als JSON-Datei. Auf dem iPhone im Teilen-Menü „In Dateien sichern“ wählen.
        </p>
        <Button size="lg" className="w-full mt-4" disabled={busy} onClick={exportBackup}>
          Backup exportieren
        </Button>
      </Card>

      <Card>
        <SectionTitle>Import</SectionTitle>
        <p className="text-sm text-muted">
          Ein Backup ersetzt alle Daten. personal.json fügt Habits und Ziele hinzu. Eine Update-Datei ändert nur einzelne Einstellungen.
        </p>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          data-testid="import-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importFile(f);
          }}
        />
        <Button variant="secondary" size="lg" className="w-full mt-4" disabled={busy} onClick={() => fileInput.current?.click()}>
          Datei importieren
        </Button>
      </Card>

      {message && (
        <p
          role="status"
          className={`rounded-2xl px-4 py-3 ${message.tone === 'ok' ? 'bg-accent-soft text-accent' : 'bg-crit/10 text-crit'}`}
        >
          {message.text}
        </p>
      )}

      <Card>
        <SectionTitle>Daten auf diesem Gerät</SectionTitle>
        {counts && (
          <p className="text-muted" data-testid="data-counts">
            {plural(counts.workouts, 'Einheit', 'Einheiten')} · {plural(counts.setLogs, 'Satz', 'Sätze')} ·{' '}
            {plural(counts.habits, 'Habit', 'Habits')} · {plural(counts.goals, 'Ziel', 'Ziele')}
          </p>
        )}
        <p className="text-sm text-muted mt-2">
          {persisted === true
            ? 'Dauerhafter Speicher ist aktiv.'
            : persisted === false
              ? 'Der Browser hat dauerhaften Speicher nicht bestätigt. Die App vom Homescreen aus nutzen und regelmässig ein Backup machen.'
              : ''}
        </p>
        <p className="text-sm text-muted mt-2">Alle Daten bleiben auf diesem Gerät. Es gibt keinen Server und kein Konto.</p>
      </Card>

      <p className="text-center text-xs text-muted">VisionGym · Phase 2 · Schema v{SCHEMA_VERSION}</p>
    </Screen>
  );
}
