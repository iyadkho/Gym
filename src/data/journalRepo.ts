import type { DateStr, JournalEntry, JournalQuestion, JournalTemplate, PersonalCode } from '../domain/types';
import { db, type VisionGymDB } from './db';
import { createSettingsRepo, SETTING_KEYS } from './settingsRepo';
import { newId, nowIso, stamp } from './util';

export type EntryPatch = Partial<Pick<JournalEntry, 'answers' | 'goals' | 'courage' | 'scores'>>;

export function createJournalRepo(database: VisionGymDB = db) {
  const settings = createSettingsRepo(database);
  return {
    async getTemplate(kind: JournalTemplate['id']): Promise<JournalTemplate | undefined> {
      return database.journalTemplates.get(kind);
    },
    async saveTemplate(kind: JournalTemplate['id'], patch: { title?: string; subtitle?: string; questions?: JournalQuestion[] }): Promise<void> {
      const existing = await database.journalTemplates.get(kind);
      if (existing) await database.journalTemplates.update(kind, { ...patch, updatedAt: nowIso() });
      else await database.journalTemplates.add(stamp({ id: kind, title: patch.title ?? kind, subtitle: patch.subtitle ?? '', questions: patch.questions ?? [] }));
    },

    async entryFor(date: DateStr, kind: JournalEntry['kind']): Promise<JournalEntry | undefined> {
      return (await database.journalEntries.where('date').equals(date).toArray()).find((e) => e.kind === kind);
    },
    async listEntries(): Promise<JournalEntry[]> {
      return (await database.journalEntries.toArray()).sort((a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind));
    },
    /** Eintrag eines Tages anlegen oder ergänzen (ein Eintrag pro Tag und Art). */
    async saveEntry(date: DateStr, kind: JournalEntry['kind'], patch: EntryPatch): Promise<void> {
      await database.transaction('rw', database.journalEntries, async () => {
        const existing = (await database.journalEntries.where('date').equals(date).toArray()).find((e) => e.kind === kind);
        if (existing) await database.journalEntries.update(existing.id, { ...patch, updatedAt: nowIso() });
        else await database.journalEntries.add(stamp({ id: newId(), date, kind, answers: {}, goals: [], courage: null, scores: {}, ...patch }));
      });
    },

    async personalCode(): Promise<PersonalCode | undefined> {
      return settings.get<PersonalCode>(SETTING_KEYS.personalCode);
    },
    async savePersonalCode(code: PersonalCode): Promise<void> {
      await settings.set(SETTING_KEYS.personalCode, code);
    },
    async courageChallenges(): Promise<string[]> {
      return (await settings.get<string[]>(SETTING_KEYS.courageChallenges)) ?? [];
    },
    async saveCourageChallenges(list: string[]): Promise<void> {
      await settings.set(SETTING_KEYS.courageChallenges, list);
    },
    async scoreDimensions(): Promise<string[]> {
      return (await settings.get<string[]>(SETTING_KEYS.scoreDimensions)) ?? ['Disziplin', 'Produktivität', 'Emotionale Kontrolle', 'Gesundheit & Pflege', 'Spiritualität'];
    },
  };
}

export const journalRepo = createJournalRepo();
