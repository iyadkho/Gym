# VisionGym

Web-App für den iPhone-Homescreen: Krafttraining, Habits und Ziele 2027–2030.
Alle Daten bleiben lokal auf dem Gerät (IndexedDB). Es gibt keinen Server und kein Konto.

**App:** https://iyadkho.github.io/Gym/

- Spec: [`docs/spec.md`](docs/spec.md)
- Entscheidungen: [`docs/decisions.md`](docs/decisions.md)
- Trainingsplan (Startdaten): [`seed/plan.json`](seed/plan.json)

## Entwicklung

```bash
npm ci
npm run dev        # Entwicklungsserver
npm test           # Unit-Tests (Vitest)
npm run build      # Produktions-Build nach dist/
npm run e2e        # Abnahmetest offline (braucht Build + Playwright/Chromium)
```

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/domain/` | reine Logik und Typen, ohne React und ohne Datenbank |
| `src/data/` | Dexie-Schema, Repositories, Startdaten, Backup |
| `src/features/` | ein Ordner pro Bereich mit Screens |
| `src/ui/` | wiederverwendbare Bausteine |

Features greifen nur über Repositories auf die Datenbank zu.

## Datenschutz

Im Repo liegt nur Code. `personal.json` und `docs/spec.private.md` stehen in `.gitignore` und werden nie committet.
