import type { Timestamps } from '../domain/types';

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(): string {
  return crypto.randomUUID();
}

export function stamp<T extends object>(row: T, at = nowIso()): T & Timestamps {
  return { ...row, createdAt: at, updatedAt: at };
}
