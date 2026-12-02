import { describe, expect, it } from 'vitest';
import { BACKUP_KIND, backupFileName, detectImport, PERSONAL_KIND, TABLE_NAMES } from './backup';

const emptyTables = Object.fromEntries(TABLE_NAMES.map((t) => [t, []]));

describe('detectImport', () => {
  it('erkennt ein Backup', () => {
    const res = detectImport({ kind: BACKUP_KIND, app: 'VisionGym', schemaVersion: 1, exportedAt: 'x', tables: emptyTables }, 1);
    expect(res.kind).toBe('backup');
  });

  it('ergänzt fehlende Tabellen im Backup als leer', () => {
    const res = detectImport({ kind: BACKUP_KIND, schemaVersion: 1, tables: {} }, 1);
    expect(res.kind === 'backup' && res.file.tables.setLogs).toEqual([]);
  });

  it('lehnt Backups einer neueren Schema-Version ab', () => {
    const res = detectImport({ kind: BACKUP_KIND, schemaVersion: 2, tables: emptyTables }, 1);
    expect(res.kind).toBe('invalid');
  });

  it('lehnt Datensätze ohne Pflichtfelder ab', () => {
    const res = detectImport({ kind: BACKUP_KIND, schemaVersion: 1, tables: { ...emptyTables, setLogs: [{ id: 'a' }] } }, 1);
    expect(res).toMatchObject({ kind: 'invalid' });
    expect(res.kind === 'invalid' && res.error).toContain('setLogs');
  });

  it('erkennt personal.json', () => {
    const res = detectImport({
      kind: PERSONAL_KIND,
      version: 1,
      habits: [{ id: 'h1', name: 'Englisch', period: 'week', targetCount: 2 }],
      goals: [{ id: 'g1', title: 'Bücher', type: 'number', deadline: '2027-12-31' }],
    }, 1);
    expect(res.kind).toBe('personal');
  });

  it('personal.json mit falscher period wird abgelehnt', () => {
    const res = detectImport({ kind: PERSONAL_KIND, habits: [{ id: 'h', name: 'x', period: 'day', targetCount: 1 }], goals: [] }, 1);
    expect(res.kind).toBe('invalid');
  });

  it('unbekannte Dateien werden abgelehnt', () => {
    expect(detectImport({ foo: 1 }, 1).kind).toBe('invalid');
    expect(detectImport([1, 2], 1).kind).toBe('invalid');
    expect(detectImport(null, 1).kind).toBe('invalid');
  });
});

describe('backupFileName', () => {
  it('mit Datum', () => {
    expect(backupFileName('2026-12-01')).toBe('visiongym-backup-2026-12-01.json');
  });
});

describe('Update-Datei (nur einzelne Felder ändern)', () => {
  it('erkennt ein gültiges Update', () => {
    const res = detectImport({ kind: 'visiongym-update', version: 1, habits: [{ id: 'h1', weekdays: [2, 4], targetCount: 2 }] }, 3);
    expect(res.kind).toBe('update');
  });

  it('lehnt unbekannte Felder und falsche Wochentage ab', () => {
    expect(detectImport({ kind: 'visiongym-update', habits: [{ id: 'h1', farbe: 'rot' }] }, 3).kind).toBe('invalid');
    expect(detectImport({ kind: 'visiongym-update', habits: [{ id: 'h1', weekdays: [0, 8] }] }, 3).kind).toBe('invalid');
    expect(detectImport({ kind: 'visiongym-update', habits: [{ weekdays: [1] }] }, 3).kind).toBe('invalid');
    expect(detectImport({ kind: 'visiongym-update', habits: [{ id: 'h1', targetCount: 0 }] }, 3).kind).toBe('invalid');
  });
});
